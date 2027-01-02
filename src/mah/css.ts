/**
 * CSS for the compiler: a small parser and printer, selector specificity, and
 * the inliner that applies rules to the email tree the way a browser would.
 *
 * - Rules whose selectors match elements are inlined and removed from
 *   `<style>`. Rules with `:hover`, pseudo-elements and the like, rules that
 *   match nothing (client markup such as `#MessageViewBody a`), and every
 *   at-rule (`@media`, `@font-face`…) stay in `<style>`.
 * - Velocity stays as written, where it is (`cssVelocity.ts`): a rule with a
 *   condition around it, or a variable in its selector, stays in `<style>`.
 * - Inside `@media`/`@supports` every declaration gets `!important`, since
 *   desktop values are inline.
 */
import { selectAll } from 'css-select';
import { parse as parseSelector, stringify as stringifySelector } from 'css-what';
import { MahElement, MahNode, getAttr, hasAttr } from './ast';
import { colonIn, declarationVelocity, hasVelocity, inBranches, needsStop, ruleVelocity, skipVelocity, valueWords } from './cssVelocity';

export interface Decl {
  prop: string;
  value: string;
  important: boolean;
  /** Velocity where a declaration would be (`#if($a) color: red; #end`, `$styles`): `value` is all of it, `prop` empty. */
  velocity?: true;
}

export interface CssRule {
  type: 'rule';
  selector: string;
  decls: Decl[];
  /** An `@media` rule of the email's text styles (`markTextStyles`): what a text or its class sets itself wins over it. */
  textStyle?: true;
  /** Velocity decides if or what it is for (`#if` around it, `.btn-$size`): it stays in `<style>`. */
  conditional?: true;
}

export interface CssAtRule {
  type: 'at';
  name: string;
  prelude: string;
  /** Nested rules (`@media`, `@supports`). */
  rules?: CssItem[];
  /** Declarations (`@font-face`, `@page`). */
  decls?: Decl[];
  /** Any other block (`@keyframes`), kept verbatim. */
  raw?: string;
  /** Not an at-rule but Velocity between rules (`#if($wide)`, `#end`, `$css`), as written. */
  velocity?: string;
}

export type CssItem = CssRule | CssAtRule;

const NESTING_AT = new Set(['media', 'supports', 'document', 'container', 'layer']);
const DECL_AT = new Set(['font-face', 'page', 'viewport']);

function stripComments(css: string): string {
  let out = '';
  let quote = '';
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      out += c;
      if (c === '\\') out += css[++i] ?? '';
      else if (c === quote) quote = '';
      continue;
    }
    if (c === '"' || c === "'") {
      quote = c;
      out += c;
      continue;
    }
    // Velocity's own notes print nothing.
    if (c === '#' && (css[i + 1] === '#' || css[i + 1] === '*')) {
      i = Math.max(i, skipVelocity(css, i) - 1);
      continue;
    }
    if (c === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? css.length : end + 1;
      continue;
    }
    out += c;
  }
  return out;
}

/** Index of the first `stop` char at depth 0 (outside strings, parens), or -1. */
function scanTo(css: string, from: number, stops: string): number {
  let quote = '';
  let paren = 0;
  for (let i = from; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
      continue;
    }
    const skipped = skipVelocity(css, i);
    if (skipped > i) {
      i = skipped - 1;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') paren++;
    else if (c === ')') paren--;
    else if (!paren && stops.includes(c)) return i;
  }
  return -1;
}

/** Index of the `}` matching the `{` at `open`. */
function matchBrace(css: string, open: number): number {
  let depth = 0;
  let quote = '';
  for (let i = open; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
      continue;
    }
    const skipped = skipVelocity(css, i);
    if (skipped > i) {
      i = skipped - 1;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (!depth) return i;
    }
  }
  return css.length;
}

export function parseDecls(text: string): Decl[] {
  // One turned off in the Inspector is a comment.
  const body = text.includes('/*') ? text.replace(/\/\*[\s\S]*?\*\//g, '') : text;
  const out: Decl[] = [];
  let i = 0;
  while (i < body.length) {
    if (/\s/.test(body[i])) {
      i++;
      continue;
    }
    const code = declarationVelocity(body, i);
    if (code) {
      if (code.text) out.push({ prop: '', value: code.text, important: false, velocity: true });
      i = code.end;
      continue;
    }
    let end = scanTo(body, i, ';');
    if (end < 0) end = body.length;
    const part = body.slice(i, end).trim();
    i = end + 1;
    const colon = colonIn(part);
    if (colon <= 0) continue;
    const name = part.slice(0, colon).trim();
    const prop = hasVelocity(name) ? name : name.toLowerCase();
    let value = part.slice(colon + 1).trim();
    const imp = /!\s*important\s*$/i.exec(value);
    if (imp) value = value.slice(0, imp.index).trim();
    if (prop && value) out.push({ prop, value, important: !!imp });
  }
  return out;
}

function parseItems(css: string): CssItem[] {
  const items: CssItem[] = [];
  let i = 0;
  /** `#if`s around what comes next. */
  let open = 0;
  while (i < css.length) {
    if (/\s/.test(css[i])) {
      i++;
      continue;
    }
    const code = ruleVelocity(css, i, open);
    if (code) {
      if (code.text) items.push({ type: 'at', name: '', prelude: '', velocity: code.text });
      open = Math.max(0, open + code.opens);
      i = code.end;
      continue;
    }
    const stop = scanTo(css, i, '{;}');
    if (stop < 0) break;
    const prelude = css.slice(i, stop).trim();
    if (css[stop] === '}') {
      i = stop + 1;
      continue;
    }
    if (css[stop] === ';') {
      if (prelude.startsWith('@')) {
        const name = /^@([\w-]+)/.exec(prelude)?.[1] || '';
        items.push({ type: 'at', name: name.toLowerCase(), prelude: prelude.slice(name.length + 1).trim() });
      }
      i = stop + 1;
      continue;
    }
    const close = matchBrace(css, stop);
    const body = css.slice(stop + 1, close);
    i = close + 1;
    if (prelude.startsWith('@')) {
      const name = (/^@([\w-]+)/.exec(prelude)?.[1] || '').toLowerCase();
      const rest = prelude.slice(name.length + 1).trim();
      if (NESTING_AT.has(name)) items.push({ type: 'at', name, prelude: rest, rules: parseItems(body) });
      else if (DECL_AT.has(name)) items.push({ type: 'at', name, prelude: rest, decls: parseDecls(body) });
      else items.push({ type: 'at', name, prelude: rest, raw: body.trim() });
      continue;
    }
    if (prelude) items.push({ type: 'rule', selector: prelude.replace(/\s+/g, ' '), decls: parseDecls(body), ...(open || hasVelocity(prelude) ? { conditional: true as const } : {}) });
  }
  return items;
}

export function parseCss(css: string): CssItem[] {
  return parseItems(stripComments(css));
}

const declText = (d: Decl) => (d.velocity ? `${d.value}${needsStop(d.value) ? ';' : ''}` : `${d.prop}: ${d.value}${d.important ? ' !important' : ''};`);

/** Readable CSS: one rule per line, at-rule contents indented. */
export function printCss(items: CssItem[], indent = ''): string {
  const lines: string[] = [];
  for (const it of items) {
    if (it.type === 'rule') {
      if (it.decls.length) lines.push(`${indent}${it.selector} { ${it.decls.map(declText).join(' ')} }`);
      continue;
    }
    if (it.velocity !== undefined) {
      lines.push(`${indent}${it.velocity}`);
      continue;
    }
    const head = `${indent}@${it.name}${it.prelude ? ' ' + it.prelude : ''}`;
    if (it.rules) {
      const inner = printCss(it.rules, indent + '  ');
      if (inner) lines.push(`${head} {`, inner, `${indent}}`);
    } else if (it.decls) lines.push(`${head} { ${it.decls.map(declText).join(' ')} }`);
    else if (it.raw !== undefined) lines.push(`${head} { ${it.raw.replace(/\s+/g, ' ')} }`);
    else lines.push(`${head};`);
  }
  return lines.join('\n');
}

/** Canvas only: a text alignment as a property its images can ask for (a block image doesn't follow `text-align`). */
export function alignMark(decls: Decl[]): Decl | undefined {
  const at = decls.filter((d) => d.prop === 'text-align').pop();
  return at && { ...at, prop: '--mah-at' };
}

/** Inline `style` text: `a:b;c:d`. */
export const printStyle = (decls: Decl[]) =>
  decls
    .map((d, i) => {
      const stop = i === decls.length - 1 ? '' : d.velocity && !needsStop(d.value) ? ' ' : ';';
      return `${d.velocity ? d.value : `${d.prop}:${d.value}${d.important ? ' !important' : ''}`}${stop}`;
    })
    .join('');

const SIDES = ['top', 'right', 'bottom', 'left'];

/** `margin: 0 0 16px` → its four sides; the same for padding. */
export function longhands(decls: Decl[]): Decl[] {
  return decls.flatMap((d) => {
    if (d.prop !== 'margin' && d.prop !== 'padding') return [d];
    const words = valueWords(d.value);
    if (!words) return [d];
    const [t, r = t, b = t, l = r] = words;
    return [t, r, b, l].map((value, i) => ({ ...d, prop: `${d.prop}-${SIDES[i]}`, value }));
  });
}

const PLAIN_TEXT_TAGS = /^(?:p|li|h[1-6])(?:\s*,\s*(?:p|li|h[1-6]))*$/;

/** The media query of the email's own desktop styles, as the Design panel writes it. One written by hand another way is left alone. */
export const desktopQuery = (min: number) => `screen and (min-width: ${min}px)`;
const DESKTOP_QUERY = /^screen and \(min-width: (\d+)px\)$/;
/** From which width on such a rule is for the desktop, or undefined. */
export const desktopFrom = (prelude: string): number | undefined => {
  const m = DESKTOP_QUERY.exec(prelude.trim());
  return m ? Number(m[1]) : undefined;
};

/**
 * The email's own text styles for a device: `@media (max-width) { h2 { … } }`
 * in its `<style>`. Media rules win over inline styles, so without this a text
 * with a size of its own would lose it there. `!important` still means it.
 */
export function markTextStyles(items: CssItem[]): CssItem[] {
  for (const it of items) {
    if (it.type !== 'at' || it.name !== 'media' || !it.rules || !(/max-width/i.test(it.prelude) || desktopFrom(it.prelude))) continue;
    for (const r of it.rules) {
      if (r.type !== 'rule' || r.conditional || !PLAIN_TEXT_TAGS.test(r.selector) || r.decls.some((d) => d.important)) continue;
      r.textStyle = true;
      r.decls = longhands(r.decls);
    }
  }
  return items;
}

/** Classes that give an element an edge to see: a fill, a border or space inside it. */
export function paintClasses(items: CssItem[]): Set<string> {
  const out = new Set<string>();
  items.forEach((it) => {
    if (it.type !== 'rule' || !it.decls.some((d) => /^(background|border|padding)/.test(d.prop) && !/radius|collapse/.test(d.prop) && !/^(0(px)?|none|transparent)( 0(px)?)*$/i.test(d.value.trim()))) return;
    // The element itself, not what it is in.
    it.selector.split(',').forEach((sel) => {
      for (const m of (sel.trim().split(/[\s>+~]+/).pop() || '').matchAll(/\.(-?[a-zA-Z_][\w-]*)/g)) out.add(m[1]);
    });
  });
  return out;
}

/**
 * Classes the stylesheets name only inside `@media`: what an element has of its
 * own on a device. They say nothing about how it looks elsewhere.
 */
export function deviceClasses(items: CssItem[]): Set<string> {
  const device = new Set<string>();
  const everywhere = new Set<string>();
  const walk = (list: CssItem[], inside: boolean): void =>
    list.forEach((it) => {
      if (it.type === 'rule') for (const m of it.selector.matchAll(/\.(-?[a-zA-Z_][\w-]*)/g)) (inside ? device : everywhere).add(m[1]);
      else if (it.rules) walk(it.rules, inside || it.name === 'media');
    });
  walk(items, false);
  everywhere.forEach((name) => device.delete(name));
  return device;
}

/** The declaration as `!important`, in each branch of a condition too. */
function makeImportant(d: Decl): Decl {
  if (d.velocity) return { ...d, value: inBranches(d.value, (text) => parseDecls(text).map((x) => declText(makeImportant(x))).join(' ')) };
  return { ...d, value: d.value.replace(/\s*!\s*important/gi, ''), important: true };
}

/** Mark every declaration inside `@media`/`@supports` important, and of rules a condition keeps in `<style>`: what they are for has inline styles. */
export function importantInMedia(items: CssItem[], inside = false): void {
  for (const it of items) {
    if (it.type === 'rule') {
      if (inside || it.conditional) it.decls = it.decls.map(makeImportant);
    } else if (it.rules) importantInMedia(it.rules, inside || it.name === 'media' || it.name === 'supports');
  }
}

// ---------------------------------------------------------------- specificity

type Spec = [number, number, number];

function specOf(tokens: ReturnType<typeof parseSelector>[number]): Spec {
  const s: Spec = [0, 0, 0];
  for (const t of tokens as any[]) {
    if (t.type === 'attribute') t.name === 'id' && t.action === 'equals' ? s[0]++ : s[1]++;
    else if (t.type === 'pseudo') {
      if (t.name === 'where') continue;
      if (Array.isArray(t.data)) {
        // :not(x), :is(x): the most specific argument.
        const inner = t.data.map(specOf).sort(cmpSpec).pop();
        if (inner) (s[0] += inner[0]), (s[1] += inner[1]), (s[2] += inner[2]);
      } else s[1]++;
    } else if (t.type === 'tag' || t.type === 'pseudo-element') s[2]++;
  }
  return s;
}

const cmpSpec = (a: Spec, b: Spec) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

export function specificity(selector: string): Spec {
  return parseSelector(selector).map(specOf).sort(cmpSpec).pop() || [0, 0, 0];
}

/** Pseudo-classes that depend on state or the client: never inlined. */
const DYNAMIC_PSEUDO = new Set(['hover', 'focus', 'active', 'visited', 'link', 'focus-within', 'focus-visible', 'target', 'checked', 'any-link']);

function inlinable(tokens: any[]): boolean {
  return tokens.every((t) => {
    if (t.type === 'pseudo-element') return false;
    if (t.type === 'pseudo') return !DYNAMIC_PSEUDO.has(t.name) && (!Array.isArray(t.data) || t.data.every(inlinable));
    return true;
  });
}

// ---------------------------------------------------------------- matching

export function makeAdapter(roots: MahNode[]) {
  const parents = new Map<MahNode, MahElement | null>();
  const walk = (list: MahNode[], parent: MahElement | null) =>
    list.forEach((n) => {
      parents.set(n, parent);
      if (n.type === 'element') walk(n.children, n);
    });
  walk(roots, null);
  const isTag = (n: MahNode): n is MahElement => n.type === 'element';
  const children = (n: MahNode) => (n.type === 'element' ? n.children : []);
  const findAll = (test: (e: MahElement) => boolean, nodes: MahNode[]): MahElement[] => {
    const out: MahElement[] = [];
    const visit = (list: MahNode[]) =>
      list.forEach((n) => {
        if (!isTag(n)) return;
        if (test(n)) out.push(n);
        visit(n.children);
      });
    visit(nodes);
    return out;
  };
  return {
    isTag,
    existsOne: (test: (e: MahElement) => boolean, elems: MahNode[]) => findAll(test, elems).length > 0,
    getAttributeValue: (e: MahElement, name: string) => {
      const v = getAttr(e, name);
      return v === undefined ? undefined : v ?? '';
    },
    getChildren: children,
    getName: (e: MahElement) => e.name,
    getParent: (n: MahNode) => parents.get(n) ?? null,
    getSiblings: (n: MahNode) => {
      const p = parents.get(n);
      return p ? p.children : roots;
    },
    getText: function getText(n: MahNode): string {
      return n.type === 'text' ? n.value : n.type === 'element' ? n.children.map(getText).join('') : '';
    },
    hasAttrib: (e: MahElement, name: string) => hasAttr(e, name),
    removeSubsets: (nodes: MahNode[]) => {
      const set = new Set(nodes);
      return nodes.filter((n, k) => {
        if (nodes.indexOf(n) !== k) return false;
        for (let p = parents.get(n); p; p = parents.get(p) ?? null) if (set.has(p)) return false;
        return true;
      });
    },
    findAll,
    findOne: (test: (e: MahElement) => boolean, elems: MahNode[]) => findAll(test, elems)[0] ?? null,
  };
}

/** Attribute holding compiler-generated declarations until inlining (below author `style`). */
export const GENERATED_STYLE_ATTR = 'data-mah-style';

interface Match {
  spec: Spec;
  order: number;
  decls: Decl[];
}

function cascade(list: Decl[]): Decl[] {
  const ordered = [...list.filter((d) => !d.important), ...list.filter((d) => d.important)];
  const last = new Map<string, number>();
  ordered.forEach((d, k) => last.set(d.prop, k));
  return ordered.filter((d, k) => d.velocity || last.get(d.prop) === k).map((d) => ({ ...d, important: false }));
}

/**
 * Inline `items` into the tree. Returns what must stay in `<style>`.
 * Every element's final `style` = matched rules (by specificity, then order),
 * generated declarations, its own `style`, then `!important` ones.
 */
export function inlineCss(roots: MahNode[], items: CssItem[]): CssItem[] {
  const adapter = makeAdapter(roots);
  const opts = { adapter: adapter as any, xmlMode: false };
  const matches = new Map<MahElement, Match[]>();
  const kept: CssItem[] = [];
  let order = 0;

  for (const it of items) {
    if (it.type !== 'rule' || it.conditional) {
      kept.push(it);
      continue;
    }
    let groups: any[][];
    try {
      groups = parseSelector(it.selector);
    } catch {
      kept.push(it);
      continue;
    }
    const keep: string[] = [];
    for (const g of groups) {
      const sel = stringifySelector([g]);
      if (!inlinable(g)) {
        keep.push(sel);
        continue;
      }
      let found: MahElement[] = [];
      try {
        found = selectAll(sel, roots as any, opts) as unknown as MahElement[];
      } catch {
        keep.push(sel);
        continue;
      }
      if (!found.length) {
        keep.push(sel);
        continue;
      }
      const m: Match = { spec: specOf(g), order: order++, decls: it.decls };
      found.forEach((e) => (matches.get(e) || (matches.set(e, []), matches.get(e)!)).push(m));
    }
    if (keep.length) kept.push({ type: 'rule', selector: keep.join(', '), decls: it.decls });
  }

  keepOwnLook(kept, roots, matches);

  const visit = (list: MahNode[]) =>
    list.forEach((n) => {
      if (n.type !== 'element') return;
      const ms = (matches.get(n) || []).sort((a, b) => cmpSpec(a.spec, b.spec) || a.order - b.order);
      const gen = getAttr(n, GENERATED_STYLE_ATTR);
      const own = getAttr(n, 'style');
      if (ms.length || gen || own) {
        const all = [...ms.flatMap((m) => m.decls), ...parseDecls(gen || ''), ...parseDecls(own || '')];
        const style = printStyle(cascade(all));
        n.attrs = n.attrs.filter((a) => a.name !== GENERATED_STYLE_ATTR && a.name !== 'style');
        if (style) n.attrs.push({ name: 'style', value: style });
      }
      visit(n.children);
    });
  visit(roots);
  return kept;
}

/**
 * A text's own look next to the email's text styles for a device: what it (or
 * its class) sets itself is said again after them, on a generated class.
 */
function keepOwnLook(kept: CssItem[], roots: MahNode[], matches: Map<MahElement, Match[]>): void {
  const medias = kept.filter((it): it is CssAtRule => it.type === 'at' && it.name === 'media' && !!it.rules);
  if (!medias.some((m) => m.rules!.some((r) => r.type === 'rule' && r.textStyle))) return;
  const texts: MahElement[] = [];
  const walk = (list: MahNode[]) => list.forEach((n) => n.type === 'element' && (texts.push(n), walk(n.children)));
  walk(roots);
  /** Properties a class of an element sets in a media block so far: those already win. */
  const narrow = new Map<string, Set<string>>();
  const names = new Map<string, string>();
  for (const media of medias) {
    const rules = media.rules!;
    // The desktop's says nothing about a narrower screen.
    const byClass = desktopFrom(media.prelude) ? new Map<string, Set<string>>() : narrow;
    rules.forEach((r) => {
      const cls = r.type === 'rule' && /^\.([\w-]+)$/.exec(r.selector)?.[1];
      if (cls) longhands((r as CssRule).decls).forEach((d) => (byClass.get(cls) || byClass.set(cls, new Set()).get(cls)!).add(d.prop));
    });
    const added: CssRule[] = [];
    let last = -1;
    rules.forEach((r, i) => {
      if (r.type !== 'rule' || !r.textStyle) return;
      last = i;
      const tags = r.selector.split(/\s*,\s*/);
      for (const el of texts) {
        if (!tags.includes(el.name)) continue;
        const classes = (getAttr(el, 'class') || '').split(/\s+/);
        const own = longhands([...(matches.get(el) || []).filter((m) => m.spec[0] || m.spec[1]).sort((a, b) => cmpSpec(a.spec, b.spec) || a.order - b.order).flatMap((m) => m.decls), ...parseDecls(getAttr(el, 'style') || '')]);
        const keep = r.decls.flatMap((d) => {
          const mine = own.filter((o) => o.prop === d.prop).pop();
          return mine && !classes.some((c) => byClass.get(c)?.has(d.prop)) ? [{ ...mine, important: false }] : [];
        });
        if (!keep.length) continue;
        const key = printStyle(keep);
        const name = names.get(key) || names.set(key, `mah-own${names.size + 1}`).get(key)!;
        if (!classes.includes(name)) {
          const at = el.attrs.find((a) => a.name === 'class');
          if (at) at.value = `${at.value} ${name}`;
          else el.attrs.push({ name: 'class', value: name });
        }
        if (!added.some((a) => a.selector === `.${name}`)) added.push({ type: 'rule', selector: `.${name}`, decls: keep });
      }
    });
    if (added.length) rules.splice(last + 1, 0, ...added);
  }
}

/** The value of one property in an inline style, or undefined. */
export function styleValue(node: MahElement, prop: string): string | undefined {
  const decls = parseDecls(getAttr(node, 'style') || '');
  for (let k = decls.length - 1; k >= 0; k--) if (decls[k].prop === prop) return decls[k].value;
  return undefined;
}

/** Replace an element's inline style. */
export function setStyle(node: MahElement, decls: Decl[]): void {
  node.attrs = node.attrs.filter((a) => a.name !== 'style');
  if (decls.length) node.attrs.push({ name: 'style', value: printStyle(decls) });
}
