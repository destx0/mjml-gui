/**
 * A smaller email that looks the same: tables that only hold other blocks go,
 * neighbours with the same columns share one table, and styles that say
 * nothing new go or are said once. An export setting (`exportOptimize`), off
 * at first.
 *
 * Each step was printed from Classic Outlook (24 December 2026) and only what
 * came out unchanged there is used. What broke there and must stay out:
 *   - rows with different column widths in one table
 *   - a margin between two tables, padding on a `<div>`
 *   - Outlook's own wrapper table left out, or `cellpadding` / `cellspacing`
 *   - size or colour set on a `<div>` around a table
 *   - headings without `margin:0`
 *   - a three-digit colour in `bgcolor`
 *
 * The HTML is read into a tree of its own source and only what changes is
 * written anew. Text, comments (Outlook conditionals) and Velocity pass
 * through as they are; a tag with Velocity in it isn't touched. HTML whose
 * tags don't pair up (a branch that only opens one) is returned unchanged.
 */
import { CssItem, Decl, parseCss, parseDecls, printStyle } from './mah/css';
import { templateRanges } from './outputMode';
import { directiveKind } from './mah/editor/directives';

interface Leaf {
  kind: 'text' | 'note' | 'code';
  raw: string;
}
interface Attr {
  name: string;
  value: string | null;
  quote: string;
}
interface El {
  kind: 'el';
  name: string;
  attrs: Attr[];
  /** The opening tag as written; undefined once it changed. */
  raw?: string;
  close: string;
  children: Node[];
  parent: El | null;
  /** Velocity in its tag: left alone. */
  code: boolean;
}
type Node = Leaf | El;

const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
const RAW = /^(style|script|title|textarea|xmp|pre)$/;
const HEADING = /^h[1-6]$/;
const TEXT_BLOCK = /^(p|h[1-6])$/;
const isEl = (n: Node): n is El => n.kind === 'el';
const isBlank = (n: Node) => n.kind === 'text' && !n.raw.trim();

/* ---------- reading ---------- */

/** The source as a tree, or null where its tags don't pair up. */
function read(html: string): El | null {
  const code = templateRanges(html);
  let next = 0;
  const root: El = { kind: 'el', name: '', attrs: [], raw: '', close: '', children: [], parent: null, code: true };
  let at = root;
  let i = 0;
  let textFrom = 0;
  const text = (to: number) => {
    if (to > textFrom) at.children.push({ kind: 'text', raw: html.slice(textFrom, to) });
  };
  /** The end of the Velocity that starts at or before `k` and goes past it. */
  const codeAt = (k: number): number => {
    while (next < code.length && code[next][1] <= k) next++;
    return next < code.length && code[next][0] <= k ? code[next][1] : 0;
  };
  while (i < html.length) {
    const end = codeAt(i);
    if (end) {
      text(i);
      at.children.push({ kind: 'code', raw: html.slice(i, end) });
      i = textFrom = end;
      continue;
    }
    if (html[i] !== '<') {
      i++;
      continue;
    }
    if (html.startsWith('<!--', i)) {
      const stop = html.indexOf('-->', i + 4);
      if (stop < 0) return null;
      text(i);
      at.children.push({ kind: 'note', raw: html.slice(i, stop + 3) });
      i = textFrom = stop + 3;
      continue;
    }
    if (html[i + 1] === '!' || html[i + 1] === '?') {
      const stop = html.indexOf('>', i);
      if (stop < 0) return null;
      text(i);
      at.children.push({ kind: 'note', raw: html.slice(i, stop + 1) });
      i = textFrom = stop + 1;
      continue;
    }
    const closing = /^<\/([a-zA-Z][\w:-]*)\s*>/.exec(html.slice(i, i + 60));
    if (closing) {
      if (at === root || at.name !== closing[1].toLowerCase()) return null;
      text(i);
      at.close = closing[0];
      at = at.parent!;
      i = textFrom = i + closing[0].length;
      continue;
    }
    const opening = /^<([a-zA-Z][\w:-]*)/.exec(html.slice(i, i + 60));
    if (!opening) {
      i++;
      continue;
    }
    // To the tag's `>`, past quotes and Velocity.
    let k = i + opening[0].length;
    let quote = '';
    let hasCode = false;
    for (; k < html.length; k++) {
      const stop = codeAt(k);
      if (stop) {
        hasCode = true;
        k = stop - 1;
        continue;
      }
      const c = html[k];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '>') break;
    }
    if (k >= html.length) return null;
    text(i);
    const raw = html.slice(i, k + 1);
    const name = opening[1].toLowerCase();
    const el: El = { kind: 'el', name, attrs: hasCode ? [] : attrsOf(raw.slice(opening[0].length, -1)), raw, close: '', children: [], parent: at, code: hasCode };
    at.children.push(el);
    i = textFrom = k + 1;
    if (VOID.test(name) || /\/>$/.test(raw)) continue;
    if (RAW.test(name)) {
      const rest = new RegExp(`</${name}\\s*>`, 'i').exec(html.slice(i));
      if (!rest) return null;
      el.children.push({ kind: 'note', raw: html.slice(i, i + rest.index) });
      el.close = rest[0];
      i = textFrom = i + rest.index + rest[0].length;
      continue;
    }
    at = el;
  }
  text(html.length);
  return at === root && branchesFit(root) ? root : null;
}

function attrsOf(src: string): Attr[] {
  const out: Attr[] = [];
  for (const m of src.matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g)) {
    out.push({ name: m[1].toLowerCase(), value: m[2] ?? m[3] ?? m[4] ?? null, quote: m[3] !== undefined ? "'" : '"' });
  }
  return out;
}

/** Every `#if` and `#foreach` ends in the element it starts in. */
function branchesFit(el: El): boolean {
  let open = 0;
  for (const n of el.children) {
    if (isEl(n)) {
      if (!branchesFit(n)) return false;
    } else if (n.kind === 'code' && n.raw.startsWith('#')) {
      const kind = directiveKind(n.raw);
      if (kind === 'if' || kind === 'foreach') open++;
      else if (kind === 'end' && --open < 0) return false;
      else if ((kind === 'else' || kind === 'elseif') && !open) return false;
    }
  }
  return open === 0;
}

function write(n: Node, out: string[]): void {
  if (!isEl(n)) {
    out.push(n.raw);
    return;
  }
  out.push(n.raw ?? `<${n.name}${n.attrs.map((a) => (a.value === null ? ` ${a.name}` : ` ${a.name}=${a.quote}${a.value}${a.quote}`)).join('')}>`);
  for (const c of n.children) write(c, out);
  out.push(n.close);
}

/* ---------- helpers ---------- */

const attr = (el: El, name: string): string | undefined => el.attrs.find((a) => a.name === name)?.value ?? undefined;
const has = (el: El, name: string) => el.attrs.some((a) => a.name === name);
function drop(el: El, name: string): void {
  if (!has(el, name)) return;
  el.attrs = el.attrs.filter((a) => a.name !== name);
  el.raw = undefined;
}
const styleOf = (el: El): Decl[] => parseDecls(attr(el, 'style') ?? '');
function setStyle(el: El, decls: Decl[]): void {
  if (!decls.length) return drop(el, 'style');
  const value = printStyle(decls);
  const a = el.attrs.find((x) => x.name === 'style');
  if (a?.value === value) return;
  // The value keeps the kind of quote it had, so quotes inside it still fit.
  if (a) a.value = value;
  else el.attrs.push({ name: 'style', value, quote: value.includes('"') ? "'" : '"' });
  el.raw = undefined;
}
const valueOf = (decls: Decl[], prop: string): string | undefined => decls.filter((d) => d.prop === prop).pop()?.value;
const solid = (el: El): Node[] => el.children.filter((n) => !isBlank(n));
function each(el: El, fn: (el: El) => void): void {
  for (const c of el.children.slice()) {
    if (!isEl(c)) continue;
    fn(c);
    each(c, fn);
  }
}
const find = (el: El, test: (el: El) => boolean): El | undefined => {
  let hit: El | undefined;
  each(el, (n) => (hit ||= test(n) ? n : undefined));
  return hit;
};
const classes = (el: El) => (attr(el, 'class') ?? '').split(/\s+/).filter(Boolean);

/** `<table>` → its rows (through a `<tbody>`), or null where there's anything else in it. */
function rowsOf(table: El): El[] | null {
  let list = solid(table);
  if (list.length === 1 && isEl(list[0]) && list[0].name === 'tbody' && !list[0].attrs.length && !list[0].code) list = solid(list[0]);
  return list.length && list.every((r) => isEl(r) && r.name === 'tr' && !r.attrs.length && !r.code) ? (list as El[]) : null;
}
function cellsOf(row: El): El[] | null {
  const list = solid(row);
  return list.length && list.every((c) => isEl(c) && c.name === 'td' && !c.code) ? (list as El[]) : null;
}
/** A table of ours that says nothing but "no spacing, all the width". */
const isPlain = (t: El) =>
  t.name === 'table' &&
  !t.code &&
  attr(t, 'cellpadding') === '0' &&
  attr(t, 'cellspacing') === '0' &&
  attr(t, 'width') === '100%' &&
  t.attrs.every((a) => ['role', 'width', 'cellpadding', 'cellspacing'].includes(a.name) || (a.name === 'border' && a.value === '0')) &&
  (attr(t, 'role') ?? 'presentation') === 'presentation';
const onlyCell = (t: El): El | null => {
  const rows = rowsOf(t);
  const cells = rows?.length === 1 ? cellsOf(rows[0]) : null;
  return cells?.length === 1 ? cells[0] : null;
};

/** Whether a block may leave a margin at that edge, once nothing holds it in. */
function edge(n: Node | undefined, side: 'top' | 'bottom'): boolean {
  if (!n) return false;
  // Velocity, text and Outlook's comments: anything may be there.
  if (!isEl(n) || n.code) return true;
  // A class left after the clean-up has a rule for some screen.
  if (classes(n).some((c) => !/^mah-o\d+$/.test(c))) return true;
  const list = styleOf(n);
  let margin: string | undefined;
  for (const d of list) {
    if (d.prop === 'margin') {
      const v = d.value.split(/\s+/);
      margin = side === 'top' ? v[0] : (v[2] ?? v[0]);
    } else if (d.prop === `margin-${side}`) margin = d.value;
  }
  if (margin !== undefined ? !/^0(px)?$/.test(margin.trim()) : TEXT_BLOCK.test(n.name)) return true;
  if (n.name !== 'div' || list.some((d) => /^(padding|border|height|overflow)/.test(d.prop))) return false;
  const inner = solid(n);
  return edge(side === 'top' ? inner[0] : inner[inner.length - 1], side);
}

/* ---------- the email's own rules ---------- */

interface Rules {
  /** Rules that pick elements by their place (`a > b`, `:first-child`) or by table tags: tables stay. */
  tables: boolean;
  /** Properties a rule sets that isn't inline and may lose or win differently once a style moves. */
  props: Set<string>;
}

const HOOK = /^(#outlook|#MessageViewBody|#body|\.body|\.gmail|\.yshortcuts|\.ii|\.a3s|\.mso|\.ExternalClass|a\[x-apple|u\s*\+|\.mah-(ul|ol|grid|menu|social)$)/i;

function rulesOf(root: El): Rules | null {
  const out: Rules = { tables: true, props: new Set() };
  const styles: El[] = [];
  each(root, (el) => el.name === 'style' && styles.push(el));
  /** False where a rule reads what the styles say (`[style*=…]`). */
  const walk = (items: CssItem[]): boolean => {
    for (const it of items) {
      if (it.type === 'at') {
        if (it.rules && !walk(it.rules)) return false;
        continue;
      }
      for (const sel of it.selector.split(/,(?![^(]*\))/).map((s) => s.trim())) {
        if (/\[(style|bgcolor|border|valign|width)\b/i.test(sel)) return false;
        if (HOOK.test(sel)) continue;
        const reset = /^(table|td)$/i.test(sel) && it.decls.every((d) => /^(border-collapse|mso-table-[lr]space)$/.test(d.prop));
        if (/[>+~]|:(first|last|nth|only|empty|not|has)/.test(sel) || (/(^|[\s,])(table|tbody|tr|td)(?![\w-])/i.test(sel) && !reset)) out.tables = false;
        for (const d of it.decls) if (!d.important) out.props.add(d.prop === 'font' ? 'font-family' : d.prop);
      }
    }
    return true;
  };
  try {
    for (const s of styles) {
      const css = s.children.map((c) => (isEl(c) ? '' : c.raw)).join('');
      if (templateRanges(css).length) return null;
      if (!walk(parseCss(css))) return null;
    }
  } catch {
    return null;
  }
  return out;
}

/* ---------- tables ---------- */

/**
 * The cell around sets how its text looks or stands. Outlook doesn't pass
 * that into a table, so the content of one taken out would change there.
 */
function setsText(el: El | null): boolean {
  for (let n = el; n && n.name !== ''; n = n.parent) {
    if (n.name !== 'td' && n.name !== 'div') return n.name !== 'body';
    if (n.code || has(n, 'align') || styleOf(n).some((d) => /^(font|font-(size|weight|style)|line-height|color|text-(align|transform|indent)|letter-spacing|white-space)$/.test(d.prop))) return true;
    if (n.name === 'td' || attr(n, 'role') === 'article') return false;
  }
  return false;
}

/** One-cell tables that say nothing: their content stands on its own. */
function unwrapTables(root: El): void {
  each(root, (t) => {
    if (!isPlain(t) || !t.parent) return;
    const cell = onlyCell(t);
    if (!cell || cell.attrs.length) return;
    const inner = solid(cell);
    const block = (n: Node) =>
      isEl(n) && !n.code && (/^(table|div)$/.test(n.name) || TEXT_BLOCK.test(n.name)) && !/^(left|right)$/.test(attr(n, 'align') ?? '') && !styleOf(n).some((d) => /^(display|float|position)$/.test(d.prop));
    if (!inner.length || !inner.every(block) || floats(cell) || setsText(t.parent)) return;
    // The table kept its content's margins in; without it they'd merge with a neighbour's.
    const around = solid(t.parent);
    const at = around.indexOf(t);
    const alone = (side: 'top' | 'bottom') => {
      if (!edge(side === 'top' ? inner[0] : inner[inner.length - 1], side)) return true;
      const near = around[side === 'top' ? at - 1 : at + 1];
      return near ? !edge(near, side === 'top' ? 'bottom' : 'top') : t.parent!.name === 'td';
    };
    if (!alone('top') || !alone('bottom')) return;
    replace(t, cell.children);
  });
}

/** Something placed at a side: a table keeps it in, a plain block doesn't. */
const floats = (el: El) =>
  !!find(el, (n) => n.code || (/^(img|table)$/.test(n.name) && /^(left|right)$/.test(attr(n, 'align') ?? '')) || styleOf(n).some((d) => d.prop === 'float' && d.value !== 'none'));

function replace(el: El, nodes: Node[]): void {
  const list = el.parent!.children;
  list.splice(list.indexOf(el), 1, ...nodes);
  for (const n of nodes) if (isEl(n)) n.parent = el.parent;
}

/** A cell with only a one-cell table in it: one table, the paddings added up. */
function joinNested(root: El): void {
  each(root, (t) => {
    const outer = t.parent;
    if (!isPlain(t) || outer?.name !== 'td' || outer.code || has(outer, 'class') || solid(outer).length !== 1 || setsText(outer)) return;
    const cell = onlyCell(t);
    if (!cell || cell.attrs.some((a) => a.name !== 'style')) return;
    const a = styleOf(outer);
    const b = styleOf(cell);
    if (!b.length || !b.every((d) => /^padding(-|$)/.test(d.prop)) || [...a, ...b].some((d) => d.important)) return;
    const x = paddingOf(a);
    const y = paddingOf(b);
    if (!x || !y || a.some((d) => /^(width|height|mso-padding-alt)$/.test(d.prop)) || has(outer, 'width') || has(outer, 'height')) return;
    const sum = x.map((v, i) => v + y[i]);
    setStyle(outer, [...a.filter((d) => !/^padding(-|$)/.test(d.prop)), { prop: 'padding', value: shortBox(sum.map((v) => (v ? `${v}px` : '0'))), important: false }]);
    replace(t, cell.children);
  });
}

/** [top, right, bottom, left] in px; null for anything else. */
function paddingOf(list: Decl[]): number[] | null {
  const box = boxOf(list, 'padding', ['0', '0', '0', '0']);
  const px = box?.map((v) => (/^\d+(\.\d+)?px$|^0$/.test(v ?? '') ? parseFloat(v!) : NaN));
  return px && px.every((v) => !Number.isNaN(v)) ? px : null;
}

/** Tables under one another with the same columns: rows of one table. */
function joinNeighbours(root: El): void {
  const shape = (t: El): string | null => {
    const rows = rowsOf(t);
    if (!rows) return null;
    let same: string | null = null;
    for (const row of rows) {
      const cells = cellsOf(row);
      if (!cells || cells.some((c) => has(c, 'colspan') || has(c, 'rowspan') || classes(c).some((k) => !/^mah-[omt]\d+$/.test(k)))) return null;
      if (cells.filter((c) => !has(c, 'width')).length > 1) return null;
      const key = cells
        .map((c) => {
          const box = boxOf(styleOf(c), 'padding', ['0', '0', '0', '0']);
          // A fixed column's padding is part of its width.
          return cells.length > 1 ? `${attr(c, 'width') ?? '*'}/${box?.[1]}/${box?.[3]}/${valueOf(styleOf(c), 'width') ?? ''}` : (attr(c, 'width') ?? '*');
        })
        .join(',');
      if (same !== null && same !== key) return null;
      same = key;
    }
    return same;
  };
  const visit = (el: El) => {
    for (let i = 0; i < el.children.length; i++) {
      const t = el.children[i];
      if (!isEl(t)) continue;
      visit(t);
      if (!isPlain(t)) continue;
      const key = shape(t);
      if (key === null) continue;
      for (;;) {
        let k = i + 1;
        while (k < el.children.length && isBlank(el.children[k])) k++;
        const n = el.children[k];
        if (!n || !isEl(n) || !isPlain(n) || shape(n) !== key) break;
        visit(n);
        const rows = rowsOf(n)!;
        const last = rowsOf(t)!.pop()!;
        const into = last.parent!;
        into.children.splice(into.children.indexOf(last) + 1, 0, ...rows);
        for (const r of rows) r.parent = into;
        el.children.splice(i + 1, k - i);
      }
    }
  };
  visit(root);
}

/** Outlook's wrapper closed and opened again just the same: one wrapper. */
function joinWrappers(root: El): void {
  const CLOSE = /^<!--\[if mso\]>\s*<\/td>\s*<\/tr>\s*<\/table>\s*<!\[endif\]-->$/;
  const OPEN = /^<!--\[if mso\]>\s*<table\b[^>]*>\s*<tr>\s*<td>\s*<!\[endif\]-->$/;
  const visit = (el: El) => {
    let open = '';
    for (let i = 0; i < el.children.length; i++) {
      const n = el.children[i];
      if (isEl(n)) {
        visit(n);
        continue;
      }
      // Another branch may have opened something else.
      if (n.kind === 'code') open = '';
      if (n.kind !== 'note') continue;
      if (OPEN.test(n.raw)) open = n.raw;
      else if (CLOSE.test(n.raw) && open) {
        let k = i + 1;
        while (k < el.children.length && isBlank(el.children[k])) k++;
        const again = el.children[k];
        if (again?.kind === 'note' && again.raw === open) {
          el.children.splice(i, k - i + 1);
          i--;
        } else open = '';
      } else if (/\bmso\b|\[if/.test(n.raw) && /<\/?t(able|r|d)\b/.test(n.raw)) open = '';
    }
  };
  visit(root);
}

/* ---------- styles ---------- */

const SIDES = ['top', 'right', 'bottom', 'left'];

/** `padding` / `margin` as [top, right, bottom, left]; a side nothing sets is taken from `base`. */
function boxOf(list: Decl[], prop: string, base: (string | undefined)[]): (string | undefined)[] | null {
  const box = base.slice();
  for (const d of list) {
    if (d.prop === prop) {
      const v = d.value.trim().split(/\s+/);
      if (v.length > 4 || /[(]/.test(d.value)) return null;
      box.splice(0, 4, v[0], v[1] ?? v[0], v[2] ?? v[0], v[3] ?? v[1] ?? v[0]);
    } else if (d.prop.startsWith(`${prop}-`)) {
      const k = SIDES.indexOf(d.prop.slice(prop.length + 1));
      if (k >= 0) box[k] = d.value.trim();
    }
  }
  return box;
}
const shortBox = ([t, r, b, l]: (string | undefined)[]) => (r !== l ? `${t} ${r} ${b} ${l}` : t !== b ? `${t} ${r} ${b}` : t !== r ? `${t} ${r}` : `${t}`);

/** Said twice, or in four pieces: once. */
function tidyStyles(root: El): void {
  each(root, (el) => {
    if (el.code || !has(el, 'style')) return;
    let list = styleOf(el);
    if (!list.length) return;
    // The last of the same property counts. (Two kinds of value may be a fallback: both stay.)
    list = list.filter((d, i) => !list.slice(i + 1).some((x) => x.prop === d.prop && x.value === d.value && x.important === d.important));
    for (const prop of ['margin', 'padding']) {
      const mine = list.filter((d) => d.prop === prop || SIDES.some((s) => d.prop === `${prop}-${s}`));
      if (mine.length < 2 || mine.some((d) => d.important)) continue;
      const box = boxOf(mine, prop, [undefined, undefined, undefined, undefined]);
      if (!box || box.some((v) => v === undefined)) continue;
      const at = list.indexOf(mine[0]);
      list = list.filter((d) => !mine.includes(d));
      list.splice(at, 0, { prop, value: shortBox(box), important: false });
    }
    // `#aabbcc` → `#abc`, in styles only: Outlook doesn't read it in `bgcolor`.
    list = list.map((d) => (/url\(|["']|&/.test(d.value) ? d : { ...d, value: d.value.replace(/#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3(?![0-9a-f])/gi, '#$1$2$3') }));
    setStyle(el, list);
  });
}

/** What a tag or an attribute says already. */
function dropRepeats(root: El, rules: Rules): void {
  each(root, (el) => {
    if (el.code) return;
    const list = styleOf(el);
    const without = (prop: string) => setStyle(el, styleOf(el).filter((d) => d.prop !== prop));
    const once = (prop: string) => list.filter((d) => d.prop === prop).length === 1 && !list.some((d) => d.prop === prop && d.important) && !rules.props.has(prop);
    if (el.name === 'table' && attr(el, 'border') === '0' && !list.some((d) => d.prop.startsWith('border') && d.prop !== 'border-collapse' && d.prop !== 'border-radius')) drop(el, 'border');
    if (HEADING.test(el.name) && once('font-weight') && /^(bold|700)$/.test(valueOf(list, 'font-weight')!)) without('font-weight');
    if (el.name !== 'td') return;
    if (once('vertical-align') && valueOf(list, 'vertical-align') === attr(el, 'valign')) without('vertical-align');
    if (once('width') && valueOf(list, 'width') === `${attr(el, 'width')}px`) without('width');
    const fill = valueOf(list, 'background-color');
    if (fill && attr(el, 'bgcolor') && longHex(fill) === longHex(attr(el, 'bgcolor')!)) drop(el, 'bgcolor');
  });
}
const longHex = (v: string) => v.trim().toLowerCase().replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/, '#$1$1$2$2$3$3');

/** Text styles all of a cell's texts share, said once on the cell. (Not on a `<div>`: Outlook loses them at the next table.) */
function shareTextStyles(root: El, rules: Rules): void {
  each(root, (cell) => {
    if (cell.name !== 'td' || cell.code) return;
    const kids = solid(cell);
    if (kids.length < 2 || !kids.every((k): k is El => isEl(k) && !k.code && TEXT_BLOCK.test(k.name))) return;
    const own = styleOf(cell);
    if (own.some((d) => /\d(em|%|ex)\b/.test(d.value))) return;
    const texts = kids as El[];
    const headings = texts.some((k) => HEADING.test(k.name));
    for (const prop of ['font-size', 'line-height', 'color']) {
      if (rules.props.has(prop) || own.some((d) => d.prop === prop)) continue;
      // A heading's size is its own.
      if (headings && prop === 'font-size') continue;
      if (prop === 'line-height' && texts.some((k) => styleOf(k).some((d) => d.prop === 'mso-line-height-rule'))) continue;
      const values = texts.map((k) => styleOf(k).filter((d) => d.prop === prop));
      const value = values[0][0]?.value;
      if (!value || /(em|%)$/.test(value) || values.some((v) => v.length !== 1 || v[0].important || v[0].value !== value)) continue;
      own.push({ prop, value, important: false });
      for (const k of texts) setStyle(k, styleOf(k).filter((d) => d.prop !== prop));
    }
    setStyle(cell, own);
  });
}

/**
 * The email's main font once, on its outermost block, with a rule for
 * Outlook, which doesn't carry a font into a table. Text in another font
 * keeps its own.
 */
function shareFont(root: El, rules: Rules): void {
  if (rules.props.has('font-family')) return;
  const outer = find(root, (n) => n.name === 'div' && attr(n, 'role') === 'article');
  const head = find(root, (n) => n.name === 'head');
  if (!outer || outer.code || !head || styleOf(outer).some((d) => /^font(-family)?$/.test(d.prop))) return;
  const count = new Map<string, number>();
  let known = true;
  each(outer, (el) => {
    if (el.code) known = false;
    const list = styleOf(el);
    if (list.some((d) => d.prop === 'font')) known = false;
    const f = valueOf(list, 'font-family');
    if (f) count.set(f, (count.get(f) ?? 0) + 1);
  });
  const font = Array.from(count).sort((a, b) => b[1] - a[1])[0]?.[0];
  // It has to win back Outlook's rule.
  if (!font || count.get(font)! * (font.length + 13) < 2 * font.length + 120 || /[<>{}]/.test(font)) return;
  // Text that has no font from anywhere would get this one: then nothing is shared.
  const hasText = (el: El) => el.children.some((n) => !isEl(n) && ((n.kind === 'text' && n.raw.replace(/&nbsp;|&#\w+;|&zwnj;/g, '').trim()) || (n.kind === 'code' && !n.raw.startsWith('#'))));
  const check = (el: El, from: string | undefined): void => {
    const f = valueOf(styleOf(el), 'font-family') ?? from;
    if (!f && hasText(el) && !styleOf(el).some((d) => d.prop === 'display' && d.value === 'none')) known = false;
    el.children.forEach((c) => isEl(c) && check(c, f));
  };
  check(outer, undefined);
  if (!known) return;
  const OUTLOOK = /^(p|h[1-6]|td|li)$/;
  const apply = (el: El, before: string | undefined, now: string): void => {
    const list = styleOf(el);
    const own = list.filter((d) => d.prop === 'font-family');
    const f = own[own.length - 1]?.value ?? before;
    let mine = f ?? now;
    if (own.length === 1 && !own[0].important && f === font && now === font) setStyle(el, list.filter((d) => d.prop !== 'font-family'));
    else if (!own.length && f && f !== font && OUTLOOK.test(el.name) && !classes(el).some((c) => /^mah-o\d+$/.test(c))) {
      // Outlook's rule would reach it: said here.
      setStyle(el, [...list, { prop: 'font-family', value: f, important: false }]);
    } else if (!own.length) mine = now;
    el.children.forEach((c) => isEl(c) && apply(c, f, mine));
  };
  outer.children.forEach((c) => isEl(c) && apply(c, undefined, font));
  setStyle(outer, [{ prop: 'font-family', value: font, important: false }, ...styleOf(outer)]);
  const css = font.replace(/&quot;|&#34;/g, '"').replace(/&#39;|&apos;/g, "'");
  head.children.push({ kind: 'note', raw: `<!--[if mso]><style>p,h1,h2,h3,h4,h5,h6,td,li{font-family:${css}}</style><![endif]-->` });
}

/* ---------- all of it ---------- */

/** The email, smaller; as it was where it can't be read for certain. */
export function optimizeHtml(html: string): string {
  // Without a doctype tables don't pass text styles on: another set of rules.
  // (Velocity's own lines may come before it.)
  if (!/<!doctype html\b/i.test(html.slice(0, Math.max(0, html.search(/<html\b/i))))) return html;
  try {
    const root = read(html);
    const rules = root && rulesOf(root);
    if (!root || !rules) return html;
    if (rules.tables) {
      unwrapTables(root);
      joinNested(root);
      joinNeighbours(root);
    }
    joinWrappers(root);
    tidyStyles(root);
    shareTextStyles(root, rules);
    shareFont(root, rules);
    dropRepeats(root, rules);
    const out: string[] = [];
    write(root, out);
    const small = out.join('');
    return small.length < html.length ? small : html;
  } catch {
    return html;
  }
}
