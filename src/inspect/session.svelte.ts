/**
 * One Inspector at work: what is picked, what is known about it, and the
 * changes made from it. The views read it; the editor and Studio are behind
 * its host.
 */
import { plural } from '../core/dom';
import { normSelector, unprefixSelectorPart } from '../htmlTools/devtools/sourcePatch';
import { isScrubbing } from '../core/scrub';
import { type Applied, type Look, lookOf, nodesOf, sideSaid, splitSelectors } from './cascade';
import { type NewDecl, type Side, add, remove, setName, setValue, toggle, withSide } from './edits';
import { type Fix, type Trouble, declTroubles, fixFor } from './inbox';
import { boxOf, createHighlight, pickIn, shownInstead, tryOn } from './live';
import { type InspectTab, inspectPrefs } from './prefs';
import { readDecls } from './sheets';
import { type Row, labelOf, openAtFirst, pathTo, rowsOf, wordsOf } from './tree';
import type { IDecl, INode, IRule, InspectDoc, InspectHost, SourceEdit } from './types';
import { keep } from '../core/fuzzy';

/** A selector as it is written and as an inbox's page has it (`.rps_1 .x_cta`), made alike. */
const plainSelector = (part: string) => normSelector(unprefixSelectorPart(part));

/** Where new declarations go. */
export type Home = Applied;

export class InspectSession {
  doc = $state.raw<InspectDoc | null>(null);
  node = $state.raw<INode | null>(null);
  look = $state.raw<Look | null>(null);
  open = $state.raw<Set<string>>(new Set());
  query = $state('');
  picking = $state(false);
  prefs = $state.raw(inspectPrefs.get());
  /** Up when something on screen may be another: what is measured is measured again. */
  seen = $state(0);
  /** The property whose reasons are open in Why. */
  asked = $state<string | null>(null);

  rows: Row[] = $derived.by(() => {
    if (!this.doc) return [];
    if (!this.query.trim()) return rowsOf(this.doc.roots, this.open);
    return keep(this.doc.nodes, this.query, wordsOf).map((node) => ({ node, shell: [], depth: 0, open: false, more: false }));
  });

  #el: Element | null = null;
  #nth = 0;
  #light = createHighlight();
  #unpick: (() => void) | null = null;
  #untry: (() => void) | null = null;
  #writing: Promise<unknown> = Promise.resolve();
  #offPrefs: () => void;

  constructor(readonly host: InspectHost) {
    this.#offPrefs = inspectPrefs.subscribe((p) => (this.prefs = p));
  }

  /* ---------- reading ---------- */

  /** The email changed, or another one is open. */
  refresh() {
    // What is being tried is on screen: read when it is over.
    if (isScrubbing() && this.#untry) return;
    const before = this.doc;
    const doc = this.host.read();
    const carry = before && doc && (doc.carry?.(before) ?? ((key: string) => (doc.byKey.has(key) ? key : undefined)));
    this.doc = doc;
    if (!doc) {
      this.node = null;
      this.look = null;
      this.#el = null;
      this.#light.clear();
      return;
    }
    const open = carry ? [...this.open].flatMap((k) => carry(k) ?? []) : [];
    this.open = open.length ? new Set(open) : openAtFirst(doc.roots);
    const key = carry && this.node ? carry(this.node.key) : undefined;
    this.node = (key && doc.byKey.get(key)) || null;
    this.#read();
  }

  /** Only what is on screen changed (another width, inbox or draw). */
  redrawn() {
    clearTimeout(this.#late);
    if (this.#untry) return;
    this.#read();
  }

  #read() {
    const { doc, node } = this;
    const all = node ? this.host.els(node) : [];
    // Of a loop's rows the same one, also when the page is another.
    if (!this.#el?.isConnected || !all.includes(this.#el)) this.#el = all[this.#nth] || all[0] || null;
    else this.#nth = all.indexOf(this.#el);
    this.#readMedia();
    this.look = doc && node?.kind === 'element' ? lookOf(doc, node, (n) => this.host.styleOf(n), (q, rule) => this.#media(q, rule), this.#nth) : null;
    this.seen++;
  }

  /** The selectors the page has: an inbox may have dropped some. `inside`: in an `@media`. */
  #kept: { inside: Set<string>; all: Map<string, number>; outside: Map<string, number> } | null = null;
  #readMedia() {
    this.#kept = null;
    if (!this.doc || this.doc.mediaWins || !this.host.inbox()) return;
    const [inside, all, outside] = [new Set<string>(), new Map<string, number>(), new Map<string, number>()];
    const count = (into: Map<string, number>, x: string) => into.set(x, (into.get(x) ?? 0) + 1);
    const walk = (rules: CSSRuleList, within: boolean) => {
      for (const r of rules as unknown as Iterable<CSSRule & { cssRules?: CSSRuleList; selectorText?: string; media?: MediaList }>) {
        if (r.selectorText)
          splitSelectors(r.selectorText).forEach((x) => {
            count(all, plainSelector(x));
            if (within) inside.add(plainSelector(x));
          });
        if (r.cssRules?.length) walk(r.cssRules, within || !!r.media);
      }
    };
    for (const sheet of this.host.win()?.document.styleSheets ?? []) {
      try {
        walk(sheet.cssRules, false);
      } catch {
        // From another place: not ours to read.
      }
    }
    this.doc.rules.forEach((r) => r.media.length || splitSelectors(r.selector).forEach((x) => count(outside, plainSelector(x))));
    this.#kept = { inside, all, outside };
  }

  #media(query: string, rule: IRule): boolean | 'skipped' {
    try {
      const win = this.host.win();
      if (!win?.matchMedia(query).matches) return false;
      const kept = this.#kept;
      if (!kept) return true;
      // Some inboxes take a rule out of its `@media` (Outlook.com and `screen`).
      if (splitSelectors(rule.selector).map(plainSelector).some((x) => kept.inside.has(x) || (kept.all.get(x) ?? 0) > (kept.outside.get(x) ?? 0))) return true;
      // Its classes may have been given shorter names on the way.
      const names = (rule.selector.match(/\.(?:\\.|[\w-])+/g) ?? []).map((c) => c.slice(1).replace(/\\/g, ''));
      return names.every((c) => win.document.querySelector(`[class*="${CSS.escape(c)}"]`)) ? 'skipped' : true;
    } catch {
      return false;
    }
  }

  /** What is picked, on screen. */
  get el(): Element | null {
    return this.#el;
  }

  /* ---------- picking ---------- */

  pick(n: INode | null, el?: Element | null, quiet = false) {
    // One the browser made isn't in the code: what it is in.
    while (n && !n.ref) n = n.parent;
    if (n && this.doc) {
      const closed = pathTo(n).filter((k) => !this.open.has(k));
      if (closed.length) this.open = new Set([...this.open, ...closed]);
    }
    const other = n !== this.node;
    this.node = n;
    this.#el = el ?? null;
    this.#nth = 0;
    if (other) this.asked = null;
    this.#read();
    if (!quiet) this.host.picked(n, this.#el);
  }
  /** Picked on the page. */
  pickEl(el: Element | null, quiet = false): boolean {
    const n = this.host.nodeOf(el);
    if (!n) return false;
    const at = this.host.els(n).find((x) => x.contains(el)) ?? el;
    this.query = '';
    this.pick(n, at, quiet);
    return true;
  }
  fold(n: INode, on = !this.open.has(n.key), deep = false) {
    const next = new Set(this.open);
    const set = (x: INode) => {
      on ? next.add(x.key) : next.delete(x.key);
      if (deep) x.children.forEach(set);
    };
    set(n);
    this.open = next;
  }

  setPicking(on: boolean) {
    if (on === this.picking && (!on || this.#unpick)) return;
    this.#unpick?.();
    this.#unpick = null;
    this.picking = on;
    this.#light.clear();
    const win = on ? this.host.win() : null;
    if (!win) return;
    this.#unpick = pickIn(win, {
      hover: (el) => {
        const n = this.host.nodeOf(el);
        n && el ? this.#light.show([this.host.els(n).find((x) => x.contains(el)) ?? el], labelOf(n)) : this.#light.clear();
      },
      pick: (el) => this.pickEl(el),
      stop: () => this.setPicking(false),
    });
  }
  /** Another page is on screen: the same clicks count there. */
  rebind() {
    if (!this.picking) return;
    this.#unpick?.();
    this.#unpick = null;
    this.setPicking(true);
  }

  light(n: INode | null) {
    n ? this.#light.show(this.host.els(n), labelOf(n)) : this.#light.clear();
  }
  lightRule(a: Applied | null) {
    if (!a || !this.doc || !a.rule.selector) return this.#light.clear();
    this.#light.show(nodesOf(this.doc, a.rule).flatMap((n) => this.host.els(n)));
  }

  /* ---------- changing ---------- */

  /** A rule others have too, changed for this element alone. */
  alone = (a: Applied) => this.prefs.only && !!a.rule.selector && a.uses > 1 && !a.inherited;
  setOnly = (only: boolean) => inspectPrefs.set({ only });
  setTab = (tab: InspectTab) => inspectPrefs.set({ tab });

  canEdit = (a: Applied): string | undefined => (a.rule.selector ? (a.rule.block ? undefined : 'Written by a loop or a mixin: change it in the code') : a.node.locked);

  #text(a: Applied): { text: string; block: { start: number; end: number } } | null {
    if (!a.rule.selector) {
      const text = this.host.styleOf(a.node);
      return { text, block: { start: 0, end: text.length } };
    }
    const { block } = a.rule;
    return block && this.doc ? { text: this.doc.file(block.path), block } : null;
  }

  /** One after the other: each is made from what the one before left. */
  #do(job: () => Promise<string | void> | undefined): Promise<void> {
    const run = async () => {
      const waits = this.host.settles && !!this.#untry;
      if (!waits) this.endTry();
      const done = job();
      const why = await done;
      if (why) this.host.say(why);
      if (waits) !done || why ? this.endTry() : this.#settle();
      this.refresh();
    };
    const next = this.#writing.then(run, run);
    this.#writing = next;
    return next;
  }

  /** `a` as it is now: a change before this one may have moved it. */
  #now(a: Applied): Applied | undefined {
    return this.look?.applied.find((x) => x.rule.key === a.rule.key && x.node.key === a.node.key);
  }

  #edit(a: Applied, make: (text: string, block: { start: number; end: number }, decls: IDecl[]) => SourceEdit[]): Promise<string | void> | undefined {
    const at = this.#text(a);
    if (!at) return undefined;
    const edits = make(at.text, at.block, a.rule.decls).filter((e) => at.text.slice(e.start, e.end) !== e.text);
    if (!edits.length) return undefined;
    if (a.rule.selector) return this.host.writeFile(a.rule.block!.path, edits);
    const css = [...edits].sort((x, y) => y.start - x.start).reduce((t, e) => t.slice(0, e.start) + e.text + t.slice(e.end), at.text);
    return this.host.writeStyle(a.node, css.trim() ? css : '');
  }

  /** A stylesheet's own names mean nothing in a tag: what they stand for. */
  #plain(a: Applied, value: string, d?: IDecl): string {
    if (!this.host.mah || !value.includes('var(')) return value;
    if (d && value === d.value) return d.final ?? value;
    const known = this.host.colors(a.rule.block?.path);
    return value.replace(/var\(\s*--[\w-]+\s*\)/g, (name) => known.find((c) => c.name === name)?.value ?? name);
  }

  /** In the picked element's own style: changed there, or added. */
  #own(list: NewDecl[]) {
    const own = this.look?.applied.find((a) => !a.rule.selector && !a.inherited);
    const n = this.node;
    if (!n || !own) return undefined;
    const css = this.host.styleOf(n);
    return this.#edit(own, (text, block) => {
      const decls = readDecls(css);
      const [there, fresh] = [list.filter((d) => decls.some((x) => !x.off && x.name === d.name)), list.filter((d) => !decls.some((x) => !x.off && x.name === d.name))];
      return [...there.map((d) => setValue(decls.filter((x) => !x.off && x.name === d.name).pop()!, d.value, !!d.important)), ...(fresh.length ? [add(fresh, text, block, decls)] : [])];
    });
  }

  change(a: Applied, d: IDecl, next: { name?: string; value?: string; important?: boolean }, alone = this.alone(a)) {
    const i = a.rule.decls.indexOf(d);
    return this.#do(() => {
      const value = next.value ?? d.value;
      const important = next.important ?? d.important;
      // Over a rule in @media only `!important` wins.
      if (alone) return this.#own([{ name: next.name ?? d.name, value: this.#plain(a, value, d), important: important || (!!a.rule.media.length && !!this.doc?.mediaWins) }]);
      const now = this.#now(a);
      const was = now?.rule.decls[i];
      if (!now || !was?.at) return undefined;
      return this.#edit(now, (text) => [...(next.name && next.name !== was.name ? [setName(was, next.name, text)] : []), ...(value !== was.value || important !== was.important ? [setValue(was, value, important)] : [])]);
    });
  }

  add(a: Applied, list: NewDecl[], after?: IDecl, alone = this.alone(a)) {
    const i = after ? a.rule.decls.indexOf(after) : -1;
    return this.#do(() => {
      if (alone) return this.#own(list.map((x) => ({ ...x, value: this.#plain(a, x.value) })));
      const now = this.#now(a);
      return now && this.#edit(now, (text, block, decls) => [add(list, text, block, decls, decls[i])]);
    });
  }

  toggle(a: Applied, d: IDecl) {
    const i = a.rule.decls.indexOf(d);
    return this.#do(() => {
      const now = this.#now(a);
      const was = now?.rule.decls[i];
      return now && was?.at ? this.#edit(now, (text) => [toggle(was, text)]) : undefined;
    });
  }
  remove(a: Applied, d: IDecl) {
    const i = a.rule.decls.indexOf(d);
    return this.#do(() => {
      const now = this.#now(a);
      const was = now?.rule.decls[i];
      return now && was?.at ? this.#edit(now, (text, block) => [remove(was, text, block)]) : undefined;
    });
  }

  fix(a: Applied, d: IDecl, fix: Fix) {
    return fix.value !== undefined ? this.change(a, d, { value: fix.value }, false) : this.add(a, fix.add!, d, false);
  }

  setAttr(name: string, value: string | null) {
    const n = this.node;
    return this.#do(() => (n ? this.host.writeAttr(this.node?.key === n.key ? this.node : n, name, value) : undefined));
  }
  setText(text: string) {
    const n = this.node;
    return this.#do(() => (n && this.host.writeText ? this.host.writeText(n, text) : undefined));
  }
  removeNode(n: INode) {
    const next = n.parent;
    return this.#do(async () => {
      const why = await this.host.remove(n);
      if (!why && next) this.pick(next);
      return why;
    });
  }

  /* ---------- trying ---------- */

  /** On screen only, until it is written or called off. */
  try(a: Applied | null, values: Record<string, string>) {
    clearTimeout(this.#late);
    this.endTry();
    const { doc, node } = this;
    if (!doc || !node) return;
    const nodes = a && a.rule.selector && !this.alone(a) ? nodesOf(doc, a.rule) : [a?.node ?? node];
    this.#light.clear();
    this.#untry = tryOn(nodes.flatMap((n) => this.host.els(n)), values);
    this.seen++;
  }
  /** Written: what was tried stays on screen until the page is drawn again. */
  #settle() {
    const back = this.#untry;
    this.#untry = null;
    if (!back) return;
    clearTimeout(this.#late);
    // It looks the same drawn again, or can't be drawn.
    this.#late = setTimeout(() => (back(), this.seen++), 3000);
  }
  #late: ReturnType<typeof setTimeout> | undefined;
  endTry() {
    if (!this.#untry) return;
    this.#untry();
    this.#untry = null;
    this.seen++;
  }

  /* ---------- the box ---------- */

  box() {
    void this.seen;
    const box = this.#el ? boxOf(this.#el) : undefined;
    // The canvas has the room beside the email as a border.
    return box && this.host.mah && !this.node?.parent ? { ...box, border: [0, 0, 0, 0] } : box;
  }
  side(box: 'margin' | 'padding', side: Side) {
    return this.look ? sideSaid(this.look, box, side) : undefined;
  }
  /** Where a side is written it changes; else it is the element's own from now on. */
  #sideHome(box: 'margin' | 'padding', side: Side, px: string): { a: Applied; name: string; value: string; d?: IDecl } | undefined {
    const at = this.side(box, side);
    const own = this.look?.applied.find((a) => !a.rule.selector && !a.inherited);
    if (!own) return undefined;
    if (at && !at.said.attr && at.said.decl.at && !this.canEdit(at.said.by)) return { a: at.said.by, d: at.said.decl, name: at.said.decl.name, value: at.said.decl.name === box ? withSide(at.said.decl.value, side, px) : px };
    return { a: own, name: `${box}-${side}`, value: px };
  }
  trySide(box: 'margin' | 'padding', side: Side, px: string) {
    const home = this.#sideHome(box, side, px);
    if (home) this.try(home.a, { [`${box}-${side}`]: px });
  }
  setSide(box: 'margin' | 'padding', side: Side, px: string) {
    this.endTry();
    const home = this.#sideHome(box, side, px);
    if (!home) return Promise.resolve();
    if (home.d) {
      // For this one alone a side is enough.
      if (this.alone(home.a)) return this.#do(() => this.#own([{ name: `${box}-${side}`, value: px }]));
      return this.change(home.a, home.d, { value: home.value });
    }
    return this.add(home.a, [{ name: home.name, value: home.value }], undefined, false);
  }

  /* ---------- the inbox ---------- */

  troubles(a: Applied, d: IDecl): Trouble[] {
    return declTroubles(a.node, d, { mah: this.host.mah, sheet: !!a.rule.selector });
  }
  fixOf(a: Applied, d: IDecl): Fix | undefined {
    if (!d.at || this.canEdit(a) || !this.doc) return undefined;
    const fix = fixFor(d, a.rule.decls, a.node === this.node ? (this.#el ?? undefined) : this.host.els(a.node)[0]);
    if (fix?.value === undefined || !a.rule.selector || a.uses < 2) return fix;
    // `1em` and a see-through colour are something else in each place: one value for all of them only where it is the same.
    const all = nodesOf(this.doc, a.rule).flatMap((n) => this.host.els(n));
    return all.every((el) => (fixFor(d, a.rule.decls, el) ?? fix).value === fix.value) ? fix : undefined;
  }
  /** What the inbox on screen shows instead of what is written, by the declaration that would count. */
  changed: Map<IDecl, string> = $derived.by(() => {
    void this.seen;
    const out = new Map<IDecl, string>();
    const el = this.#el;
    if (!this.look || !el || this.#untry || !this.host.inbox()) return out;
    this.look.props.forEach(([said], name) => {
      const { final } = said.decl;
      if (final === undefined || said.by.inherited || said.attr || said.decl.name !== name || /\$|#(if|set)|\d(%|v[wh])/.test(final)) return;
      const now = shownInstead(el, name, final);
      if (now !== undefined) out.set(said.decl, now);
    });
    return out;
  });

  usedBy = (a: Applied) => (a.uses === 1 ? 'Only this element' : plural(a.uses, 'element'));

  stop() {
    this.setPicking(false);
    this.endTry();
    this.#light.clear();
  }
  dispose() {
    this.stop();
    clearTimeout(this.#late);
    this.#offPrefs();
  }
}
