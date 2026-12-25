/**
 * Find and replace in the text people see on the canvas. A match may run
 * across tags (`<b>Hel</b>lo`): the tags stay, only the words change. Velocity
 * code is left alone unless the search is for code itself (`$name`). Text of a
 * component changes as it does by hand (componentEdit.ts): what was given to it
 * here, its file, or a version of its own.
 */
import type { Component, Editor } from 'grapesjs';
import { batch } from 'grapesjs';
import { templateRanges } from '../../outputMode';
import type { MahNode } from '../ast';
import { cloneNode } from '../ast';
import { printInline } from '../format';
import { parseMah } from '../parse';
import { ownerOf } from './componentEdit';
import { T, decodeEntities, inlineSource } from './convert';

export interface FindOptions {
  matchCase?: boolean;
}

/** Between two blocks, at a line break, in place of code: no search runs across. */
const STOP = '\0';
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'big', 'cite', 'code', 'del', 'em', 'font', 'i', 'ins', 'kbd', 'mark', 'q', 's', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'time', 'u', 'wbr']);
const TAG = /<!--[\s\S]*?-->|<\/?([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const SPACE = /[\s\u00a0]/;
/** Attributes of a component's items that aren't words. */
const NOT_WORDS = /^(href|src|url|link|class|style|id|into|align|width|height|color|icon|image|target|rel)$|-?(url|color|src)$/i;

/** Text as read, and where each of its characters is written. */
class Read<At> {
  text = '';
  at: At[] = [];
  /** False: more white space after white space, which reads as one. */
  add(ch: string, at: At): boolean {
    if (SPACE.test(ch)) {
      if (this.text.endsWith(' ')) return false;
      ch = ' ';
    }
    for (let i = 0; i < ch.length; i++) {
      this.text += ch[i];
      this.at.push(at);
    }
    return true;
  }
  stop(at: At): void {
    this.text.endsWith(STOP) || this.add(STOP, at);
  }
}

const isCodeSearch = (query: string) => /[$#{}]/.test(query);

/** Each character of `raw`, entities as one, without Velocity code (a stop) unless that is what's looked for. */
function eachChar(raw: string, code: boolean, entities: boolean, add: (ch: string, from: number, to: number) => void, stop: (at: number) => void): void {
  const skip = code ? [] : templateRanges(raw);
  let next = 0;
  for (let i = 0; i < raw.length; ) {
    while (next < skip.length && skip[next][1] <= i) next++;
    if (next < skip.length && i >= skip[next][0]) {
      stop(i);
      i = skip[next][1];
      continue;
    }
    const entity = entities && raw[i] === '&' ? /^&(?:#\d+|#x[\da-f]+|[a-z][\da-z]*);/i.exec(raw.slice(i, i + 32))?.[0] : undefined;
    const len = entity ? entity.length : 1;
    add(entity ? decodeEntities(entity) : raw[i], i, i + len);
    i += len;
  }
}

interface Spot {
  from: number;
  to: number;
  /** In an attribute's value. */
  attr?: boolean;
}

/** The words of a piece of source. */
function readSource(html: string, code: boolean): Read<Spot> {
  const out = new Read<Spot>();
  const words = (from: number, to: number, attr = false) => eachChar(html.slice(from, to), code, true, (ch, a, b) => {
        if (out.add(ch, { from: from + a, to: from + b, attr })) return;
        const before = out.at[out.at.length - 1];
        if (before.to === from + a) before.to = from + b;
      }, (at) => out.stop({ from: from + at, to: from + at }));
  let last = 0;
  for (const m of html.matchAll(TAG)) {
    words(last, m.index!);
    last = m.index! + m[0].length;
    const name = (m[1] || '').toLowerCase();
    if (!name || INLINE.has(name)) continue;
    out.stop({ from: last, to: last });
    if (name !== 'item' || m[0][1] === '/') continue;
    // What an item of a component's list says is in its attributes.
    const start = m.index! + m[0].length - 1 - m[2].length;
    for (const a of m[2].matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const value = a[2] ?? a[3];
      if (NOT_WORDS.test(a[1]) || /^\s*(https?:|mailto:|tel:|cid:|#[\da-f]{3,8}\s*$)/i.test(value)) continue;
      const from = start + a.index! + a[0].length - 1 - value.length;
      words(from, from + value.length, true);
      out.stop({ from: from + value.length, to: from + value.length });
    }
  }
  words(last, html.length);
  return out;
}

/** The words on the canvas in these nodes. */
function readDom(roots: Node[], code: boolean): Read<{ node: Text; from: number; to: number }> {
  const out = new Read<{ node: Text; from: number; to: number }>();
  const none = { node: undefined as unknown as Text, from: 0, to: 0 };
  const walk = (n: Node) => {
    if (n.nodeType === 3) return eachChar(n.nodeValue || '', code, false, (ch, from, to) => void out.add(ch, { node: n as Text, from, to }), () => out.stop(none));
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    if (tag === 'style' || tag === 'script') return;
    // A variable drawn with a value of the test data.
    if (!code && el.classList.contains('mjtpl')) return out.stop(none);
    const inline = INLINE.has(tag);
    inline || out.stop(none);
    el.childNodes.forEach(walk);
    inline || out.stop(none);
  };
  roots.forEach((r) => (walk(r), out.stop(none)));
  return out;
}

const lower = (s: string) => Array.from(s, (c) => (c.toLowerCase().length === c.length ? c.toLowerCase() : c)).join('');

/** Where `query` is, as [from, to) of what was read. */
function spansOf(text: string, query: string, o: FindOptions): [number, number][] {
  const want = query.replace(/[\s\u00a0]+/g, ' ');
  if (!want || want.includes(STOP)) return [];
  const [hay, needle] = o.matchCase ? [text, want] : [lower(text), lower(want)];
  const out: [number, number][] = [];
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) out.push([i, i + needle.length]);
  return out;
}

const escapeWords = (s: string, attr: boolean) => {
  const text = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return attr ? text.replace(/"/g, '&quot;').replace(/'/g, '&#39;') : text;
};

const EMPTY = /<(b|i|em|strong|u|s|span|font|a)\b(?:"[^"]*"|'[^']*'|[^'">])*><\/\1>/i;
const EMPTY_ALL = new RegExp(EMPTY.source, 'gi');

/** `html` with the matches named in `which` (all: undefined) replaced. */
export function replaceIn(html: string, query: string, by: string, o: FindOptions = {}, which?: Set<number>): string {
  const read = readSource(html, isCodeSearch(query));
  const cuts: { from: number; to: number; put: string }[] = [];
  spansOf(read.text, query, o).forEach(([from, to], n) => {
    if (which && !which.has(n)) return;
    let first = true;
    let end = -1;
    // (An entity may be two characters.)
    for (let i = from; i < to; i++) {
      const spot = read.at[i];
      if (spot.from < end) continue;
      cuts.push({ from: spot.from, to: spot.to, put: first ? escapeWords(by, !!spot.attr) : '' });
      first = false;
      end = spot.to;
    }
  });
  let out = '';
  let last = 0;
  cuts.forEach((c) => {
    out += html.slice(last, c.from) + c.put;
    last = c.to;
  });
  out += html.slice(last);
  // `<b>` around a word that is gone.
  return EMPTY.test(html) ? out : out.replace(EMPTY_ALL, '');
}

export const countIn = (html: string, query: string, o: FindOptions = {}): number => spansOf(readSource(html, isCodeSearch(query)).text, query, o).length;

/** A piece of text that is written in one place. */
interface Unit {
  cmp: Component;
  source: string;
  roots: () => Node[];
  write: (next: string) => void;
}

export interface Hit {
  unit: Unit;
  /** Which of the unit's matches. */
  n: number;
}

const elOf = (c: Component): Node[] => {
  const el = c.getEl?.() as Node | undefined;
  return el ? [el] : [];
};

/** The nodes of a menu, a grid or a component's items: those that don't change stay the same ones. */
function innerUnit(cmp: Component, nodes: MahNode[], roots: () => Node[], put: (next: MahNode[]) => void): Unit {
  return {
    cmp,
    source: printInline(nodes),
    roots,
    write(next) {
      const parsed = parseMah(next).doc.children;
      const same = parsed.length === nodes.length;
      put(parsed.map((n, i) => (same && printInline([n]) === printInline([nodes[i]]) ? cloneNode(nodes[i]) : n)));
    },
  };
}

function unitsIn(editor: Editor): Unit[] {
  const out: Unit[] = [];
  const isItem = (n: MahNode) => n.type === 'element' && n.name === 'item';
  const walk = (list: Component[]): void =>
    list.forEach((c) => {
      const type = String(c.get('type'));
      if (type === T.directive || type === T.comment || (c.get('mahOrigin') as { whole?: string } | undefined)?.whole) return;
      if (type === T.prim) {
        const inner = (c.get('mahInner') as MahNode[]) || [];
        out.push(innerUnit(c, inner, () => elOf(c), (next) => c.set('mahInner', next)));
        return;
      }
      if (type === T.include) {
        const inner = (c.get('mahInner') as MahNode[]) || [];
        const items = inner.filter(isItem);
        if (items.length) {
          // Drawn by its `<each>`: those pieces are no blocks of their own.
          const drawn = () => {
            const found: Node[] = [];
            const look = (k: Component) => ((k.get('mahOrigin') as { whole?: string } | undefined)?.whole ? found.push(...elOf(k)) : k.get('type') !== T.include && k.components().forEach(look));
            c.components().forEach(look);
            return found;
          };
          out.push(
            innerUnit(c, items, drawn, (next) => {
              const now = ((c.get('mahInner') as MahNode[]) || []).slice();
              const fresh = next.filter(isItem);
              c.set('mahInner', now.map((n) => (isItem(n) ? fresh.shift() ?? n : n)));
            }),
          );
        }
      } else if (type === 'textnode') {
        const raw = c.get('mahText') as string | undefined;
        const content = String(c.get('content') ?? '');
        const source = raw !== undefined && decodeEntities(raw) === content ? raw : escapeWords(content, false);
        out.push({ cmp: c, source, roots: () => elOf(c), write: (next) => c.set({ content: decodeEntities(next), mahText: next } as never) });
        return;
      } else if (type === T.text || type === T.btn) {
        out.push({
          cmp: c,
          source: inlineSource(c, editor),
          roots: () => elOf(c),
          write(next) {
            if (c.components().length) c.components('');
            c.set('content', next);
          },
        });
        return;
      } else if (c.get('mahInline')) return;
      walk(c.components().models);
    });
  const root = editor.getWrapper();
  root && walk(root.components().models);
  return out;
}

/** Every place on the canvas that says `query`, from top to bottom. */
export function findText(editor: Editor, query: string, o: FindOptions = {}): Hit[] {
  if (!query) return [];
  return unitsIn(editor).flatMap((unit) => Array.from({ length: countIn(unit.source, query, o) }, (_, n) => ({ unit, n })));
}

/** Where the matches are drawn; one that can't be told apart is its whole block. */
export function rangesOf(hits: Hit[], query: string, o: FindOptions = {}): Map<Hit, Range> {
  const out = new Map<Hit, Range>();
  const units = new Map<Unit, Hit[]>();
  hits.forEach((x) => units.set(x.unit, [...(units.get(x.unit) || []), x]));
  units.forEach((list, unit) => {
    const roots = unit.roots();
    const doc = roots[0]?.ownerDocument;
    if (!doc) return;
    const read = readDom(roots, isCodeSearch(query));
    const spans = spansOf(read.text, query, o);
    list.forEach((x) => {
      const range = doc.createRange();
      const span = spans[x.n];
      if (span) {
        const [a, b] = [read.at[span[0]], read.at[span[1] - 1]];
        range.setStart(a.node, a.from);
        range.setEnd(b.node, b.to);
      } else range.selectNodeContents(roots[0]);
      out.set(x, range);
    });
  });
  return out;
}

/** The components a block is drawn by, from the outside in. */
const ownersOf = (c: Component): Component[] => {
  const out: Component[] = [];
  for (let o = ownerOf(c); o; o = ownerOf(o)) out.unshift(o);
  return out;
};

/** The block people would select for it. */
export const blockOf = (hit: Hit): Component => {
  const own = ownersOf(hit.unit.cmp)[0];
  if (own) return own;
  return hit.unit.cmp.get('type') === 'textnode' ? hit.unit.cmp.parent() || hit.unit.cmp : hit.unit.cmp;
};

/** Replace these matches, as one step to undo. */
export function replaceText(editor: Editor, hits: Hit[], query: string, by: string, o: FindOptions = {}): void {
  const units = new Map<Unit, Set<number>>();
  hits.forEach((x) => (units.get(x.unit) || units.set(x.unit, new Set()).get(x.unit)!).add(x.n));
  const was = editor.getSelectedAll().slice();
  // Components are open for changes while they are selected, the outer ones first.
  const chains = Array.from(units.keys(), (u) => ownersOf(u.cmp)).filter((l) => l.length);
  const deep = Math.max(0, ...chains.map((l) => l.length));
  for (let i = 0; i < deep; i++) editor.select(Array.from(new Set(chains.map((l) => l[Math.min(i, l.length - 1)]))));
  batch(
    () =>
      void editor.UndoManager.group(() =>
        units.forEach((which, unit) => {
          const next = replaceIn(unit.source, query, by, o, which);
          next === unit.source || unit.write(next);
        }),
      ),
  );
  // Once their files are written (right after this).
  deep && setTimeout(() => editor.getWrapper() && editor.select(was.filter((c) => c.collection)));
}
