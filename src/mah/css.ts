/**
 * CSS for the compiler: a small parser and printer, selector specificity, and
 * the inliner that applies rules to the email tree the way a browser would.
 *
 * - Rules whose selectors match elements are inlined and removed from
 *   `<style>`. Rules with `:hover`, pseudo-elements and the like, rules that
 *   match nothing (client markup such as `#MessageViewBody a`), and every
 *   at-rule (`@media`, `@font-face`…) stay in `<style>`.
 * - Inside `@media`/`@supports` every declaration gets `!important`, since
 *   desktop values are inline.
 */
import { selectAll } from 'css-select';
import { parse as parseSelector, stringify as stringifySelector } from 'css-what';
import { MahElement, MahNode, getAttr, hasAttr } from './ast';

export interface Decl {
  prop: string;
  value: string;
  important: boolean;
}

export interface CssRule {
  type: 'rule';
  selector: string;
  decls: Decl[];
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
    if (c === '"' || c === "'") quote = c;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (!depth) return i;
    }
  }
  return css.length;
}

export function parseDecls(body: string): Decl[] {
  const out: Decl[] = [];
  let i = 0;
  while (i < body.length) {
    let end = scanTo(body, i, ';');
    if (end < 0) end = body.length;
    const part = body.slice(i, end).trim();
    i = end + 1;
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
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
  while (i < css.length) {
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
    if (prelude) items.push({ type: 'rule', selector: prelude.replace(/\s+/g, ' '), decls: parseDecls(body) });
  }
  return items;
}

export function parseCss(css: string): CssItem[] {
  return parseItems(stripComments(css));
}

const declText = (d: Decl) => `${d.prop}: ${d.value}${d.important ? ' !important' : ''};`;

/** Readable CSS: one rule per line, at-rule contents indented. */
export function printCss(items: CssItem[], indent = ''): string {
  const lines: string[] = [];
  for (const it of items) {
    if (it.type === 'rule') {
      if (it.decls.length) lines.push(`${indent}${it.selector} { ${it.decls.map(declText).join(' ')} }`);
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

/** Inline `style` text: `a:b;c:d`. */
export const printStyle = (decls: Decl[]) => decls.map((d) => `${d.prop}:${d.value}${d.important ? ' !important' : ''}`).join(';');

/** Mark every declaration inside `@media`/`@supports` important. */
export function importantInMedia(items: CssItem[], inside = false): void {
  for (const it of items) {
    if (it.type === 'rule') {
      if (inside) it.decls.forEach((d) => (d.important = true));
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
  return ordered.filter((d, k) => last.get(d.prop) === k).map((d) => ({ ...d, important: false }));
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
    if (it.type !== 'rule') {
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
