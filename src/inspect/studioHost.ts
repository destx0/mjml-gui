/** The Inspector on Studio's email: its one file, edited where it is written; the preview draws itself again after. */
import { EL_PATH_ATTR, type SourceIndex, movedOffset, recordFor, scanSource } from '../htmlTools/devtools/sourceTag';
import { type SourceEdit, attrCutStart, patchAttribute, patchRemoveNode } from '../htmlTools/devtools/sourcePatch';
import { decodeWithMap } from '../htmlTools/devtools/sourcePatch';
import { toHexColor } from '../inspector/fields';
import { attrOf } from './tree';
import { plainSheet, readRules } from './sheets';
import { pageTree } from './pageTree';
import { refOf, sourceTree, treeTest } from './sourceTree';
import type { INode, InspectDoc, InspectHost } from './types';

export interface StudioHostParts {
  source(): string | null;
  applyEdits(edits: SourceEdit[]): boolean;
  reveal(start: number, end: number): void;
  say(text: string): void;
  undo(): void;
  redo(): void;
  inbox(): string;
  /** The frame on screen, what its elements are named after, and the page it was drawn from, named alike. */
  frame(): { frame: HTMLIFrameElement; index: SourceIndex; html?: string } | null;
  picked(el: Element | null): void;
}

const FONTS = ['Arial, Helvetica, sans-serif', 'Georgia, serif', 'Verdana, Geneva, sans-serif', 'Tahoma, sans-serif', "'Trebuchet MS', sans-serif", "'Times New Roman', serif", "'Courier New', monospace"];

/** What is written most, first. */
function common(text: string, re: RegExp, most: number): string[] {
  const count = new Map<string, number>();
  for (const m of text.matchAll(re)) {
    const v = m[1].trim();
    count.set(v, (count.get(v) || 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, most).map(([v]) => v);
}

/** The Outlook condition a stylesheet is in: browsers see a comment there. */
function onlyIn(source: string, at: number): string[] {
  const open = source.lastIndexOf('<!--[if', at);
  const m = open < 0 ? null : /^<!--(\[if[^\]]*\])>(?!<!-->|-->)/i.exec(source.slice(open, at));
  return m && !/<!\[endif\]/i.test(source.slice(open, at)) ? [m[1]] : [];
}

type StudioDoc = InspectDoc & { index: SourceIndex; html?: string };
/** `html`: the page drawn from it, if it is there already. */
export function studioDoc(source: string, known?: SourceIndex | null, html?: string): StudioDoc {
  const index = known?.source === source ? known : scanSource(source);
  const { roots, nodes } = sourceTree(index);
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const written = treeTest(roots);
  const page = html === undefined || typeof DOMParser === 'undefined' ? undefined : pageTree(html, byKey);
  const rules = readRules(
    index.styles.map((s) => plainSheet('', source.slice(s.start, s.end), s.start, onlyIn(source, s.openStart))),
    () => source,
  );
  return {
    index,
    html,
    page,
    roots,
    nodes,
    byKey,
    rules,
    mediaWins: false,
    test(selector) {
      const all = page?.all(selector);
      const tree = written(selector);
      if (!page || !all) return tree;
      let named: ReturnType<typeof page.named>;
      // What isn't on the page (Outlook's own, a branch not taken) is asked as it is written.
      return (n, at) => (at ? all.has(at) : page.has(n) ? (named ??= page.named(selector))!.has(n) : tree(n));
    },
    file: () => source,
    carry(before) {
      const old = (before as { index?: SourceIndex }).index;
      if (!old || old.source === source) return (key) => key;
      const at = new Map(nodes.map((n) => [`${n.tag}@${refOf(n).start}`, n.key]));
      return (key) => {
        const n = before.byKey.get(key);
        const same = nodes.length === before.nodes.length && this.byKey.get(key);
        if (n && same && same.tag === n.tag) return key;
        const start = n && movedOffset(old.source, source, refOf(n).start);
        return n && start !== null && start !== undefined ? at.get(`${n.tag}@${start}`) : undefined;
      };
    },
  };
}

/** What is between an element's tags, when that is only words. */
function innerOf(source: string, n: INode): { start: number; text: string } | undefined {
  const { rec } = refOf(n);
  if (!rec || rec.closeStart === undefined) return undefined;
  const all = source.slice(rec.openEnd, rec.closeStart);
  if (/<[a-z!/]/i.test(all) || /#(if|else|end|foreach|set|macro)\b/.test(all)) return undefined;
  return { start: rec.openEnd + /^\s*/.exec(all)![0].length, text: all.trim() };
}
/** Its words as they are read, and where each letter is in `raw`. */
function readWords(raw: string): { text: string; map: number[] } {
  const { text, map } = decodeWithMap(raw);
  const out = { text: '', map: [] as number[] };
  [...text.matchAll(/\s+|\S/g)].forEach((m) => {
    out.text += /\s/.test(m[0]) ? ' ' : m[0];
    out.map.push(map[m.index]);
  });
  out.map.push(raw.length);
  return out;
}
const escapeTyped = (text: string) => text.replace(/&(?!#?\w+;)/g, '&amp;').replace(/</g, '&lt;');
/** `was` into `now`, touching only what differs. */
function shortest(start: number, was: string, now: string): SourceEdit {
  const max = Math.min(was.length, now.length);
  let head = 0;
  while (head < max && was[head] === now[head]) head++;
  let tail = 0;
  while (tail < max - head && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
  return { start: start + head, end: start + was.length - tail, text: now.slice(head, now.length - tail) };
}

/** One attribute's text changed as little as can be: Velocity and entities around it stay as written. */
export function attrEdit(source: string, index: SourceIndex, id: string, name: string, value: string | null): { edit: SourceEdit | null; why?: string } {
  const attr = recordFor(index, id)?.attrs[name.toLowerCase()];
  // All of it was taken out, one by one.
  if (attr && name === 'style' && !value) return { edit: { start: attrCutStart(source, attr.start), end: attr.end, text: '' } };
  if (attr && !attr.bare && attr.quote && value !== null) {
    const raw = attr.rawValue;
    const quote = attr.quote;
    // Nothing in the part that stays was read as something else (`&quot;`).
    if (!/&[a-z#]/i.test(raw)) {
      const other = name === 'style' ? (quote === '"' ? "'" : '"') : quote === '"' ? '&quot;' : '&#39;';
      return { edit: shortest(attr.valueStart, raw, value.split(quote).join(other)) };
    }
  }
  const { edit, skipped } = patchAttribute(source, index, id, name, value === '' && name === 'style' ? null : value && decodeWithMap(value).text);
  return { edit, why: edit ? undefined : skipped };
}

export function studioHost(parts: StudioHostParts): InspectHost {
  let doc: ReturnType<typeof studioDoc> | null = null;
  const read = () => {
    const source = parts.source();
    if (source === null) return (doc = null);
    const shown = parts.frame();
    const index = [doc?.index, shown?.index].find((x) => x?.source === source) ?? scanSource(source);
    // Drawn from an email with other tags: its names are of other elements.
    const html = shown && shown.index.tags.length === index.tags.length ? shown.html : undefined;
    if (doc?.index !== index || doc.html !== html) doc = studioDoc(source, index, html);
    return doc;
  };
  const write = async (edits: (SourceEdit | null)[], why?: string): Promise<string | void> => {
    const list = edits.filter((e): e is SourceEdit => !!e);
    if (!list.length) return why && `Not written: ${why}`;
    // From the end: what comes before stays where it is.
    if (!parts.applyEdits(list.sort((a, b) => b.start - a.start))) return 'Not written: open the email’s code first';
  };
  /** The node in the code as it is now. */
  const at = (n: INode) => {
    const now = read();
    const node = now?.byKey.get(n.key);
    return now && node?.tag === n.tag ? { node, source: now.index.source, index: now.index, id: n.key } : null;
  };
  const GONE = 'Not written: the email changed meanwhile';
  const setAttr = (n: INode, name: string, value: string | null) => {
    const a = at(n);
    if (!a) return Promise.resolve(GONE);
    const { edit, why } = attrEdit(a.source, a.index, a.id, name, value);
    return write([edit], why);
  };
  return {
    mah: false,
    settles: true,
    read,
    els(n) {
      const shown = parts.frame();
      const d = shown?.frame.contentDocument;
      const rec = refOf(n)?.rec;
      if (!d || !rec || !doc) return [];
      let id: string | undefined = n.key;
      if (shown.index.source !== doc.index.source && shown.index.tags.length !== doc.index.tags.length) {
        const start = movedOffset(doc.index.source, shown.index.source, rec.openStart);
        id = shown.index.tags.find((t) => t.openStart === start && t.tagName === n.tag)?.id;
      }
      return id ? [...d.querySelectorAll(`[${EL_PATH_ATTR}="${id}"]`)] : [];
    },
    nodeOf(el) {
      const shown = parts.frame();
      const id = el?.closest(`[${EL_PATH_ATTR}]`)?.getAttribute(EL_PATH_ATTR);
      if (!shown || !id || !doc) return null;
      if (shown.index.source === doc.index.source || shown.index.tags.length === doc.index.tags.length) return doc.byKey.get(id) ?? null;
      const start = movedOffset(shown.index.source, doc.index.source, shown.index.byId[id]?.openStart ?? -1);
      return doc.nodes.find((n) => n.kind === 'element' && refOf(n).start === start) ?? null;
    },
    win: () => (parts.frame()?.frame.contentWindow as (Window & typeof globalThis) | null) ?? null,
    styleOf: (n) => attrOf(n, 'style') ?? '',
    writeStyle: (n, css) => setAttr(n, 'style', css || null),
    writeAttr: setAttr,
    writeFile: (_path, edits) => write(edits),
    textOf(n) {
      const inner = doc && innerOf(doc.index.source, n);
      return inner?.text ? readWords(inner.text).text : undefined;
    },
    async writeText(n, text) {
      const a = at(n);
      if (!a) return GONE;
      const inner = innerOf(a.source, a.node);
      if (!inner) return 'Not written: there are tags or conditions in it. Change it in the code';
      // Only what was typed changes: line ends, entities and Velocity around it stay as written.
      const was = readWords(inner.text);
      const { start, end, text: typed } = shortest(0, was.text, text);
      return write([{ start: inner.start + was.map[start], end: inner.start + was.map[end], text: escapeTyped(typed) }]);
    },
    async remove(n) {
      const a = at(n);
      if (!a) return GONE;
      const { edit, skipped } = patchRemoveNode(a.source, a.index, a.id);
      return write([edit], skipped);
    },
    undo: parts.undo,
    redo: parts.redo,
    openNode(n) {
      // One the browser made isn't written.
      if (!n.ref) return;
      const { rec, start, end } = refOf(n);
      parts.reveal(start, rec ? rec.openEnd : Math.min(end, start + n.tag.length));
    },
    openPlace: (p) => parts.reveal(p.start, p.end),
    picked(n, el) {
      if (n) this.openNode(n);
      parts.picked(el);
    },
    inbox: parts.inbox,
    colors: () =>
      common(doc?.index.source ?? '', /(#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?![0-9a-f])|rgba?\([\d\s,.%]+\))/gi, 60)
        .filter((c, i, all) => all.findIndex((x) => toHexColor(x) === toHexColor(c)) === i)
        .slice(0, 32)
        .map((value) => ({ value })),
    fonts: () => [...new Set([...common(doc?.index.source ?? '', /font-family\s*:\s*([^;"{}]+)/gi, 8), ...FONTS])],
    say: parts.say,
  };
}
