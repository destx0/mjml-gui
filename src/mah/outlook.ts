/**
 * Passes for classic Outlook (Word), after CSS is inlined:
 *
 * - Lists (`<ul>`, `<ol>`) become tables: a row per item, its marker in a
 *   cell as wide as the indent. Word ignores a list's padding and indents
 *   and spaces lists its own way.
 * - `<hr>` becomes a table with a top border on an empty cell Word can't
 *   make taller (Word draws an `<hr>` as its own grey rule).
 * - Layout: each element's width as Word lays it out, from the email's
 *   width down through tables, cells and padding. With it, an image wider
 *   than its place is scaled to fit (Word would widen the column), a
 *   `<row fluid>` becomes fluid-hybrid, and a background image gets a VML
 *   rectangle (Word shows no CSS or `background` images).
 * - Text styles: Word doesn't carry font, size, colour or line height into
 *   a table. Text that inherits them across one gets them again through a
 *   class in an Outlook-only stylesheet, so other clients (and their `@media`
 *   rules) are untouched. Unitless line heights get `mso-line-height-alt`
 *   in px (Word drops them).
 * - `url()` in inline styles is written unquoted: Gmail and Outlook.com drop
 *   a whole `style` attribute with a quoted one.
 */
import { MahAttr, MahDiagnostic, MahElement, MahNode, INLINE_TAGS, el, getAttr, hasAttr, isElement, lineCol, text, setAttr } from './ast';
import { toHex } from './color';
import { CssAtRule, CssItem, Decl, desktopQuery, parseDecls, printStyle, setStyle } from './css';
import { AddRule, colGapOf, columnWidths, layColumns, paints } from './columns';
import { printTight } from './format';
import { MARK, mso, sides } from './lower';
import { SHARE, SHARE_OF, marginBox, plainColor, spaced, takeTwins } from './post';

const decls = (n: MahElement) => parseDecls(getAttr(n, 'style') || '');
const lastValue = (list: Decl[], prop: string) => {
  for (let k = list.length - 1; k >= 0; k--) if (list[k].prop === prop) return list[k].value;
  return undefined;
};
const pxOf = (v: string | null | undefined): number | undefined => {
  if (v === undefined || v === null) return undefined;
  if (/^\s*0\s*$/.test(v)) return 0;
  const m = /^\s*(-?\d+(?:\.\d+)?)(px)?\s*$/.exec(v);
  return m ? Number(m[1]) : undefined;
};
const addClass = (n: MahElement, ...names: string[]) => {
  const list = names.filter(Boolean);
  if (!list.length) return;
  const a = n.attrs.find((x) => x.name === 'class');
  if (a) a.value = [...(a.value || '').split(/\s+/).filter(Boolean), ...list.filter((c) => !(a.value || '').split(/\s+/).includes(c))].join(' ');
  else n.attrs.push({ name: 'class', value: list.join(' ') });
};
const TABLE: MahAttr[] = [
  { name: 'role', value: 'presentation' },
  { name: 'width', value: '100%' },
  { name: 'cellpadding', value: '0' },
  { name: 'cellspacing', value: '0' },
  { name: 'border', value: '0' },
];
const tableAttrs = (extra: MahAttr[] = []) => [...TABLE.map((a) => ({ ...a })), ...extra];

export interface PassContext {
  diagnostics: MahDiagnostic[];
  file: string;
  src?: string;
  /** Whether a media query gives something around this element another font size. */
  resized?: (n: MahElement) => boolean;
}

/* ------------------------------------------------------------------ lists */

const TEXT_PROPS = ['font-family', 'font-size', 'font-weight', 'font-style', 'color', 'line-height', 'letter-spacing', 'text-align', 'text-transform'];
const MARKER_GAP = 8;

const ROMAN: [number, string][] = [
  [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
];
function roman(n: number): string {
  let out = '';
  for (const [v, s] of ROMAN) while (n >= v) (out += s), (n -= v);
  return out;
}
function alpha(n: number): string {
  let out = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(97 + ((n - 1) % 26)) + out;
  return out;
}

/** The list's marker style: `list-style-type`, `list-style`, or `<ol type>`. */
function markerType(n: MahElement, list: Decl[]): string {
  const explicit = lastValue(list, 'list-style-type') ?? lastValue(list, 'list-style')?.split(/\s+/).find((t) => !/^(inside|outside|url\(|none$)/.test(t) || t === 'none');
  if (explicit) return explicit.trim().toLowerCase();
  const type = getAttr(n, 'type');
  if (n.name === 'ol') return { a: 'lower-alpha', A: 'upper-alpha', i: 'lower-roman', I: 'upper-roman' }[type || ''] || 'decimal';
  return 'disc';
}

function marker(type: string, number: number): string {
  switch (type) {
    case 'none':
      return '';
    case 'circle':
      return '&#9702;';
    case 'square':
      return '&#9642;';
    case 'disc':
      return '&bull;';
    case 'lower-alpha':
    case 'lower-latin':
      return `${alpha(number)}.`;
    case 'upper-alpha':
    case 'upper-latin':
      return `${alpha(number).toUpperCase()}.`;
    case 'lower-roman':
      return `${roman(number)}.`;
    case 'upper-roman':
      return `${roman(number).toUpperCase()}.`;
    default:
      return `${number}.`;
  }
}

/** The indent: the list's left padding (40px, a browser's, when it sets none) plus its left margin. */
function indentOf(list: Decl[]): number {
  let pad: number | undefined;
  let margin: number | undefined;
  for (const d of list) {
    if (d.prop === 'padding') pad = pxOf(sides(d.value)[3]);
    else if (d.prop === 'padding-left') pad = pxOf(d.value);
    else if (d.prop === 'margin') margin = pxOf(sides(d.value)[3]);
    else if (d.prop === 'margin-left') margin = pxOf(d.value);
  }
  return (pad ?? 40) + (margin ?? 0);
}

function listTable(n: MahElement, ctx: PassContext): MahNode[] {
  const list = decls(n);
  const ordered = n.name === 'ol';
  if (ordered && n.children.some((c) => c.type === 'directive')) {
    ctx.diagnostics.push({
      level: 'warning',
      code: 'mah/list-velocity',
      message:
        'A condition or loop inside a numbered list: its numbers aren’t known until the data is in, so it can’t become a table and mail clients number and indent it their own way. If the number of items changes, write the whole list separately in each #if / #else branch.',
      file: ctx.file,
    });
    return [n];
  }
  const type = markerType(n, list);
  const indent = indentOf(list);
  const reversed = hasAttr(n, 'reversed');
  const items = n.children.filter((c) => isElement(c) && c.name === 'li') as MahElement[];
  let number = Number(getAttr(n, 'start') ?? (reversed ? items.length : 1));
  if (!Number.isFinite(number)) number = 1;

  // The list's own box: text styles on the table (they reach the cells again by the text pass), spacing around it.
  const margin = marginBox(list);
  const own = list.filter((d) => !/^(margin|padding)(-|$)/.test(d.prop) && !/^list-style/.test(d.prop));
  const rows: MahNode[] = [];
  for (const c of n.children) {
    if (c.type === 'text' && !c.value.trim()) continue;
    if (c.type === 'comment') continue;
    if (c.type !== 'element' || c.name !== 'li') {
      // Velocity lines between items; anything else gets a row without a marker.
      if (c.type === 'directive') rows.push(c);
      else rows.push(el('tr', [], [el('td', [], []), el('td', [], [c])]));
      continue;
    }
    const li = c;
    const ld = decls(li);
    const value = Number(getAttr(li, 'value'));
    if (getAttr(li, 'value') !== undefined && Number.isFinite(value)) number = value;
    const m = marginBox(ld);
    const gaps: Decl[] = [];
    if (pxOf(m[0])) gaps.push({ prop: 'padding-top', value: `${pxOf(m[0])}px`, important: false });
    if (pxOf(m[2])) gaps.push({ prop: 'padding-bottom', value: `${pxOf(m[2])}px`, important: false });
    const textDecls = ld.filter((d) => TEXT_PROPS.includes(d.prop) && d.prop !== 'text-align');
    const markerText = marker(type, number);
    number += reversed ? -1 : 1;
    const markerTd = el(
      'td',
      [
        { name: 'aria-hidden', value: 'true' },
        { name: 'width', value: String(indent) },
        { name: 'valign', value: 'top' },
        { name: 'align', value: 'right' },
        {
          name: 'style',
          value: printStyle([
            { prop: 'width', value: `${indent}px`, important: false },
            { prop: 'padding-right', value: `${Math.min(MARKER_GAP, indent)}px`, important: false },
            { prop: 'text-align', value: 'right', important: false },
            { prop: 'box-sizing', value: 'border-box', important: false },
            ...textDecls,
            ...gaps,
          ]),
        },
      ],
      markerText ? [text(markerText)] : [],
    );
    const contentDecls = [...ld.filter((d) => !/^margin(-|$)/.test(d.prop) && !/^list-style/.test(d.prop) && d.prop !== 'display'), ...gaps];
    const contentAttrs: MahAttr[] = [{ name: 'valign', value: 'top' }];
    for (const a of li.attrs) if (!['style', 'value', 'class'].includes(a.name)) contentAttrs.push({ ...a });
    const td = el('td', contentAttrs, li.children);
    addClass(td, ...(getAttr(li, 'class') || '').split(/\s+/), 'mah-li');
    if (contentDecls.length) td.attrs.push({ name: 'style', value: printStyle(contentDecls) });
    rows.push(el('tr', [{ name: 'role', value: 'listitem' }], indent ? [markerTd, td] : [td]));
  }
  const twins = takeTwins(n);
  const attrs = tableAttrs([{ name: 'role', value: 'list' }]);
  attrs.splice(0, 1);
  for (const a of n.attrs) if (['id', 'dir'].includes(a.name) || a.name.startsWith('data-') || a.name.startsWith('aria-')) attrs.push({ ...a });
  const table = el('table', attrs, rows);
  addClass(table, ...(getAttr(n, 'class') || '').split(/\s+/), `mah-${n.name}`);
  if (own.length) setStyle(table, own);
  return spaced([table], margin, twins);
}

/** `<ul>` / `<ol>` → tables, innermost first. */
export function lowerLists(nodes: MahNode[], ctx: PassContext): MahNode[] {
  return nodes.flatMap((n) => {
    if (!isElement(n)) return [n];
    n.children = lowerLists(n.children, ctx);
    return n.name === 'ul' || n.name === 'ol' ? listTable(n, ctx) : [n];
  });
}

/* ---------------------------------------------------------------- dividers */

function divider(hr: MahElement): MahNode[] {
  const list = decls(hr);
  const val = (p: string) => lastValue(list, p);
  let line = val('border-top');
  const border = val('border');
  if (!line && border && !/^\s*(none|0|0px)\b/.test(border)) line = border;
  const w = val('border-top-width') ?? val('border-width');
  const st = val('border-top-style') ?? val('border-style');
  const co = val('border-top-color') ?? val('border-color');
  if (!line && (w || st || co)) line = `${w || '1px'} ${st || 'solid'} ${co || '#cccccc'}`;
  const height = pxOf(val('height'));
  const fill = plainColor(val('background-color') ?? val('background'));
  if ((!line || /^\s*(none|0|0px)\b/.test(line)) && height && fill) line = `${height}px solid ${fill}`;
  if (!line || /^\s*(none|0|0px)\b/.test(line)) line = '1px solid #cccccc';
  const margin = marginBox(list);
  const anyMargin = margin.some((m) => m !== undefined);
  const width = val('width') ?? getAttr(hr, 'width') ?? undefined;
  const widthPx = pxOf(width);
  const percent = width && /%\s*$/.test(width) ? width.trim() : undefined;
  // A browser centres an <hr>; an auto margin on one side only pushes it to the other.
  const autoL = margin[3]?.trim() === 'auto';
  const autoR = margin[1]?.trim() === 'auto';
  const align = (getAttr(hr, 'align') || '').toLowerCase() || (autoL && !autoR ? 'right' : autoR && !autoL ? 'left' : 'center');
  const attrs = TABLE.map((a) => ({ ...a }));
  attrs.find((a) => a.name === 'width')!.value = widthPx !== undefined ? String(widthPx) : percent || '100%';
  if (widthPx !== undefined || percent) attrs.push({ name: 'align', value: align });
  for (const a of hr.attrs) if (a.name === 'id' || a.name.startsWith('aria-') || a.name.startsWith('data-')) attrs.push({ ...a });
  const twins = takeTwins(hr);
  const table = el('table', attrs, [
    el('tr', [], [
      el('td', [{ name: 'style', value: `border-top:${line};font-size:0;line-height:0;mso-line-height-rule:exactly` }], [text('&nbsp;')]),
    ]),
  ]);
  addClass(table, ...(getAttr(hr, 'class') || '').split(/\s+/), 'mah-hr');
  if (widthPx !== undefined) setStyle(table, [{ prop: 'max-width', value: '100%', important: false }]);
  // A browser's <hr> is 8px from what's around it.
  const space = anyMargin ? [margin[0], undefined, margin[2], undefined] : ['8px', undefined, '8px', undefined];
  return spaced([table], space, twins);
}

export function lowerDividers(nodes: MahNode[]): MahNode[] {
  return nodes.flatMap((n) => {
    if (!isElement(n)) return [n];
    n.children = lowerDividers(n.children);
    return n.name === 'hr' ? divider(n) : [n];
  });
}

/* ------------------------------------------------- selectors and url() */

/**
 * Rules left in `<style>` (`@media`, `:hover`) that name a tag the compiler
 * replaced (`li` → `.mah-li`) follow it. On a list item, margins are the
 * cells' padding.
 */
export function rewriteSelectors(items: CssItem[], map: Record<string, string>): void {
  const names = Object.keys(map);
  if (!names.length) return;
  const re = new RegExp(`(^|[\\s>+~(,])(${names.join('|')})(?=$|[\\s.#:\\[>+~),])`, 'g');
  for (const it of items) {
    if (it.type === 'at') {
      if (it.rules) rewriteSelectors(it.rules, map);
      continue;
    }
    const next = it.selector.replace(re, (_m, pre, tag) => `${pre}${map[tag]}`);
    if (next === it.selector) continue;
    if (/(^|[\s>+~(,])li\b/.test(it.selector)) it.decls = it.decls.map((d) => ({ ...d, prop: d.prop.replace(/^margin/, 'padding') }));
    it.selector = next;
  }
}

/** `url("a b.png")` → `url(a%20b.png)` (a Velocity reference is left as written). */
export function unquoteUrls(style: string): string {
  return style.replace(/url\(\s*(["'])(.*?)\1\s*\)/gi, (whole, _q, url: string) => {
    if (url.includes('$') && /[\s"'()\\]/.test(url)) return whole;
    // eslint-disable-next-line no-control-regex
    return `url(${url.replace(/["'()\\\s\u0000-\u001f\u007f]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`)})`;
  });
}

/* ------------------------------------------------------------------ layout */

interface Flow {
  /** Width Word gives this element's content, px (unknown: undefined). */
  avail?: number;
  /** Tables (and Outlook-only tables) around this point. */
  depth: number;
  /** Inherited text styles, and the depth each was set at. */
  inh: Record<string, { value: string; depth: number }>;
}

export interface LayoutResult {
  /** Rules for the Outlook-only stylesheet. */
  msoCss: string;
  /** Rules the fluid rows need in `<style>`. */
  css: CssItem[];
  /** Rules for the gaps of stacked rows, to go with those that stack them. */
  phoneCss: CssAtRule[];
}

/** Font size in px from a value and the inherited size. */
function fontPx(value: string | undefined, inherited: number | undefined): number | undefined {
  if (!value) return inherited;
  const v = value.trim();
  const p = pxOf(v);
  if (p !== undefined) return p;
  const em = /^(\d*\.?\d+)(em|rem)$/.exec(v);
  if (em) return Number(em[1]) * (em[2] === 'rem' ? 16 : inherited ?? 16);
  const pct = /^(\d*\.?\d+)%$/.exec(v);
  if (pct) return (Number(pct[1]) / 100) * (inherited ?? 16);
  const pt = /^(\d*\.?\d+)pt$/.exec(v);
  if (pt) return (Number(pt[1]) * 4) / 3;
  return undefined;
}

/** A unitless or % line height in px at this font size. */
function lineHeightPx(value: string, size: number | undefined): string | undefined {
  if (size === undefined) return undefined;
  const v = value.trim();
  const factor = /^\d*\.?\d+$/.test(v) ? Number(v) : /^(\d*\.?\d+)%$/.test(v) ? Number(v.slice(0, -1)) / 100 : /^(\d*\.?\d+)em$/.test(v) ? Number(v.slice(0, -2)) : undefined;
  return factor === undefined ? undefined : `${Math.round(factor * size)}px`;
}

/** What a browser sets on these itself (so they never inherit it): not copied. */
const HEADING = ['font-size', 'font-weight', 'line-height'];
const OWN_STYLES: Record<string, string[]> = { h1: HEADING, h2: HEADING, h3: HEADING, h4: HEADING, h5: HEADING, h6: HEADING, th: ['font-weight', 'text-align'], small: ['font-size'], big: ['font-size'] };

/** A heading's line height is inherited (a factor of its own size): copied only where that size is known. */
const ownStyle = (tag: string, prop: string, list: Decl[]) =>
  !!OWN_STYLES[tag]?.includes(prop) && !(prop === 'line-height' && list.some((d) => d.prop === 'font-size'));

const holdsText = (n: MahElement) =>
  !['table', 'tbody', 'thead', 'tfoot', 'tr', 'style', 'script', 'title', 'head', 'raw'].includes(n.name) &&
  !INLINE_TAGS.has(n.name) &&
  n.children.some((c) => (c.type === 'text' && c.value.replace(/&nbsp;|&#160;|&zwnj;|&#847;/g, '').trim() !== '') || (isElement(c) && INLINE_TAGS.has(c.name) && !['img', 'br', 'wbr'].includes(c.name)));

/** Horizontal padding + border of a box, px. */
function insetX(list: Decl[]): number {
  let left = 0;
  let right = 0;
  for (const d of list) {
    if (d.prop === 'padding') {
      const s = sides(d.value);
      right = pxOf(s[1]) ?? 0;
      left = pxOf(s[3]) ?? 0;
    } else if (d.prop === 'padding-left') left = pxOf(d.value) ?? 0;
    else if (d.prop === 'padding-right') right = pxOf(d.value) ?? 0;
  }
  const bw = (v: string | undefined) => {
    if (!v || /^\s*none\b/.test(v)) return 0;
    const m = /(\d+(?:\.\d+)?)px/.exec(v);
    return m ? Number(m[1]) : 0;
  };
  const border = lastValue(list, 'border');
  const bl = lastValue(list, 'border-left') ?? border;
  const br = lastValue(list, 'border-right') ?? border;
  return left + right + bw(bl) + bw(br);
}

/** The width a table's attribute or style gives it inside `avail`. */
function tableWidth(n: MahElement, avail: number | undefined): number | undefined {
  const list = decls(n);
  const attr = getAttr(n, 'width');
  let w: number | undefined;
  const pct = attr && /^\s*(\d+(?:\.\d+)?)%\s*$/.exec(attr);
  if (pct) w = avail !== undefined ? (avail * Number(pct[1])) / 100 : undefined;
  else if (pxOf(attr) !== undefined) w = pxOf(attr);
  else w = avail;
  const sw = pxOf(lastValue(list, 'width'));
  if (sw !== undefined) w = sw;
  const max = pxOf(lastValue(list, 'max-width'));
  if (max !== undefined && (w === undefined || max < w)) w = max;
  if (w !== undefined && avail !== undefined) w = Math.min(w, avail);
  return w;
}

/**
 * A cell's `width` attribute is its whole width for Word (padding inside it); its CSS `width` is its content's
 * for browsers. A px cell with side padding gets the attribute browsers' width adds up to, so both draw it the same.
 */
function wordCellWidth(td: MahElement): void {
  const attr = td.attrs.find((a) => a.name === 'width');
  const css = pxOf(lastValue(decls(td), 'width'));
  // (With border-box sizing the CSS width holds the padding already.)
  if (!attr || css === undefined || pxOf(attr.value) !== css || lastValue(decls(td), 'box-sizing') === 'border-box') return;
  const inset = insetX(decls(td));
  if (inset > 0) attr.value = String(css + inset);
}

/** Each cell's width in a row of `width` px: px and % cells first, the rest share what's left. */
function cellWidths(cells: MahElement[], width: number | undefined): (number | undefined)[] {
  if (width === undefined) return cells.map((c) => pxOf(getAttr(c, 'width')));
  const known = cells.map((c) => {
    const a = getAttr(c, 'width') ?? lastValue(decls(c), 'width');
    const pct = a && /^\s*(\d+(?:\.\d+)?)%\s*$/.exec(a);
    if (pct) return (width * Number(pct[1])) / 100;
    return pxOf(a);
  });
  const used = known.reduce<number>((s, w) => s + (w ?? 0), 0);
  const free = known.filter((w) => w === undefined).length;
  const share = free ? Math.max(0, (width - used) / free) : 0;
  return known.map((w) => w ?? share);
}

interface VmlFill {
  url: string;
  color?: string;
  type: 'tile' | 'frame';
  aspect?: string;
  position?: string;
}

function backgroundOf(list: Decl[]): VmlFill | undefined {
  const img = lastValue(list, 'background-image') ?? lastValue(list, 'background');
  const m = img && /url\(\s*(["']?)(.*?)\1\s*\)/i.exec(img);
  if (!m || !m[2]) return undefined;
  const shorthand = lastValue(list, 'background') || '';
  const size = lastValue(list, 'background-size') ?? (/\/\s*(cover|contain)/.exec(shorthand)?.[1] || '');
  const repeat = lastValue(list, 'background-repeat') ?? (/(no-repeat|repeat-x|repeat-y|repeat)/.exec(shorthand)?.[1] || 'repeat');
  const pos = lastValue(list, 'background-position') ?? (/\b(center|top|bottom|left|right)(\s+(center|top|bottom|left|right))?/.exec(shorthand)?.[0] || '');
  const color = toHex(plainColor(lastValue(list, 'background-color')) || plainColor(shorthand.replace(/url\([^)]*\)/i, '')));
  const keyword = (t: string) => ({ left: 0, top: 0, center: 0.5, right: 1, bottom: 1 })[t as 'left'];
  let position: string | undefined;
  if (pos) {
    const words = pos.trim().split(/\s+/);
    let x = 0.5;
    let y = 0.5;
    for (const w of words) {
      if (w === 'left' || w === 'right') x = keyword(w)!;
      else if (w === 'top' || w === 'bottom') y = keyword(w)!;
    }
    if (words.length === 1 && words[0] === 'center') (x = 0.5), (y = 0.5);
    position = `${x},${y}`;
  }
  const frame = /cover|contain/.test(size) || repeat === 'no-repeat';
  return {
    url: m[2],
    color,
    type: frame ? 'frame' : 'tile',
    aspect: /cover/.test(size) ? 'atleast' : /contain/.test(size) ? 'atmost' : undefined,
    position: frame ? position || '0.5,0.5' : undefined,
  };
}

const attrEscape = (s: string) => s.replace(/&(?![a-z#0-9]+;)/gi, '&amp;').replace(/"/g, '&quot;');

/**
 * A cell with a background image: the `background` attribute and CSS for
 * the clients that take either, a VML rectangle filled with the picture
 * around its content for Word. The cell's padding moves inside the
 * rectangle (on an Outlook-only cell), so the picture fills it all.
 */
function vmlBackground(td: MahElement, fill: VmlFill, width: number | undefined): void {
  const list = decls(td);
  if (!hasAttr(td, 'background') && !fill.url.includes('$')) td.attrs.push({ name: 'background', value: fill.url });
  const height = pxOf(getAttr(td, 'height')) ?? pxOf(lastValue(list, 'height'));
  const pad = list.filter((d) => /^padding(-|$)/.test(d.prop));
  // A full-bleed band's width is the window's: the rectangle spans it.
  const style = `${width !== undefined ? `width:${Math.round(width)}px;` : 'mso-width-percent:1000;'}${height !== undefined ? `height:${height}px;` : ''}`;
  const fillAttrs = [
    `type="${fill.type}"`,
    `src="${attrEscape(fill.url)}"`,
    fill.color ? `color="${fill.color}"` : '',
    fill.aspect ? `aspect="${fill.aspect}"` : '',
    fill.position ? `origin="${fill.position}" position="${fill.position}"` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const textbox = `<v:textbox inset="0,0,0,0"${height === undefined ? ' style="mso-fit-shape-to-text:true"' : ''}>`;
  // With a height, the content's place in it too: a VML text box has no vertical alignment of its own for tables.
  const valign = getAttr(td, 'valign') || 'middle';
  const inner =
    pad.length || height !== undefined
      ? `<table role="presentation" width="100%"${height !== undefined ? ` height="${height}"` : ''} cellpadding="0" cellspacing="0" border="0"><tr><td${height !== undefined ? ` height="${height}" valign="${valign}"` : ''}${pad.length ? ` style="${printStyle(pad)}"` : ''}>`
      : '';
  const open = `<!--[if gte mso 9]><v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="${style}"><v:fill ${fillAttrs} />${textbox}${inner}<![endif]-->`;
  const close = `<!--[if gte mso 9]>${inner ? '</td></tr></table>' : ''}</v:textbox></v:rect><![endif]-->`;
  if (pad.length) setStyle(td, [...list, { prop: 'mso-padding-alt', value: '0', important: false }]);
  td.children = [{ type: 'comment', value: open }, ...td.children, { type: 'comment', value: close }];
  td.attrs.push({ name: MARK.ghost, value: null });
}

/** What a padding side comes to. */
function padding(list: Decl[], side: 'right' | 'bottom' | 'left'): string {
  const at = { right: 1, bottom: 2, left: 3 }[side];
  return list.reduce((was, d) => (d.prop === 'padding' ? sides(d.value)[at] : d.prop === `padding-${side}` ? d.value : was), '0');
}

const classesOf = (n: MahElement) => (getAttr(n, 'class') || '').split(/\s+/).filter(Boolean);
const mediaRule = (prelude: string, selector: string, prop: string, value: string): CssItem => ({
  type: 'at',
  name: 'media',
  prelude,
  rules: [{ type: 'rule', selector, decls: [{ prop, value, important: true }] }],
});

/**
 * A fluid-hybrid row: each column an inline-block div as wide as its
 * desktop width at most and 100% otherwise, so the columns sit side by
 * side where there's room and stack where there isn't, without `<style>`
 * (Gmail apps with other accounts, which drop `calc()` too: no help there).
 * Word, which ignores a div's width, gets an Outlook-only table of the same
 * widths.
 *
 * The gap is on the far side of the column before it and under it: a column
 * that wraps starts where the first one does, with space above it. (In a row
 * that runs against its text, wrapped columns start at the other side: there
 * it is beside the column itself.) It is never in a column's own colour.
 * Where media queries work nothing wraps: the columns are a share of the row,
 * also in a reading pane narrower than the email, and the gap under them goes.
 *
 * `fontSize`: what the text in it inherits, set again on each column, as the
 * row's own is 0 (a line break a sending service adds between two columns
 * would push the last one down). Undefined: left alone.
 *
 * `aligned`: a text alignment is set around it, which places columns that wrap too.
 */
function fluidRow(table: MahElement, widths: number[], room: number, gap: number, fontSize: number | undefined, aligned = false): CssItem[] {
  const tr = table.children.find(isElement);
  if (!tr) return [];
  const rtl = (getAttr(table, 'dir') || '').toLowerCase() === 'rtl';
  const [near, far] = rtl ? (['right', 'left'] as const) : (['left', 'right'] as const);
  const cols = tr.children
    .filter((c): c is MahElement => isElement(c) && c.name === 'td')
    .map((td, i) => {
      const list = decls(td).filter((d) => !['vertical-align', 'width'].includes(d.prop) && !(d.prop === 'display' && d.value !== 'none'));
      const between = colGapOf(td);
      return {
        td,
        list,
        gapped: !!between?.desk,
        gappedOnPhone: !!between?.steps.some((s) => s.under && s.on),
        painted: paints(td),
        width: Math.floor((widths[i] ?? 0) + 0.01),
        offDesktop: lastValue(list, 'display') === 'none',
        offPhone: classesOf(td).some((c) => /^mah-hm\d/.test(c)),
        far: 0,
        near: 0,
        under: 0,
      };
    });
  const shown = cols.filter((c) => !c.offDesktop);
  // What rounding down left over: a px each, so the columns fill the row and never pass it.
  const all = widths.reduce((s, w, i) => s + (cols[i]?.offDesktop ? 0 : w), 0);
  for (let k = 0, left = Math.floor(all + 0.01) - shown.reduce((s, c) => s + c.width, 0); k < left && shown.length; k++) shown[k % shown.length].width++;
  // A row that runs against its text: columns that wrap still start where the text does.
  const textDir = (getAttr(cols[0]?.td ?? table, 'dir') || '').toLowerCase();
  const turned = !!textDir && (textDir === 'rtl') !== rtl;
  shown.forEach((c, i) => {
    if (!i || !c.gapped) return;
    if (turned) c.near = gap;
    else shown[i - 1].far = gap;
  });
  const onPhone = cols.filter((c) => !c.offPhone);
  onPhone.forEach((c, i) => i && c.gappedOnPhone && (onPhone[i - 1].under = gap));

  const rules = new Map<string, CssItem[]>();
  const out: MahNode[] = [mso(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${rtl ? ' dir="rtl"' : ''}><tr>`)];
  for (const c of tr.children) {
    const col = cols.find((x) => x.td === c);
    if (!col) {
      out.push(c);
      continue;
    }
    const { td } = col;
    const side = col.near ? near : far;
    const between = col.near || col.far;
    // With its gap.
    const width = col.width + between;
    const valign = getAttr(td, 'valign') || 'top';
    const dir = getAttr(td, 'dir');
    const names = classesOf(td);
    const plus = (side: 'left' | 'right' | 'bottom', px: number): { decl: Decl[]; own: string } => {
      // (Around its colour, not in it.)
      const own = col.painted ? '0' : padding(col.list, side);
      const n = pxOf(own);
      // (An own padding that isn't in px stays as it is.)
      return px && n !== undefined ? { decl: [{ prop: `padding-${side}`, value: `${n + px}px`, important: false }], own: own === '0' ? '0' : own } : { decl: [], own };
    };
    const beside = plus(side, between);
    const below = plus('bottom', col.under);
    const stackAt = Number(names.map((n) => /^mah-s(\d+)$/.exec(n)?.[1]).find(Boolean));
    const add = (name: string, prelude: string, prop: string, value: string) => {
      names.push(name);
      rules.set(name, [mediaRule(prelude, `.${name}`, prop, value)]);
    };
    const key = (v: string) => v.replace(/[^\w]/g, '_');
    if (stackAt && room && !col.offDesktop) {
      const share = `${Math.floor((width / room) * 10000 + 0.001) / 100}%`;
      add(`mah-fw${stackAt}-${key(share.replace('%', 'p'))}`, desktopQuery(stackAt + 1), 'width', share);
    }
    const aroundIt = names.length;
    if (stackAt && beside.decl.length) add(`mah-f${side[0]}${stackAt}-${key(beside.own)}`, `(max-width: ${stackAt}px)`, `padding-${side}`, beside.own);
    if (stackAt && below.decl.length) add(`mah-fb${stackAt}-${key(below.own)}`, desktopQuery(stackAt + 1), 'padding-bottom', below.own);
    const gapNames = names.splice(aroundIt);

    // Its own in em or % is of what's around the row, not of the row's 0.
    const own = lastValue(col.list, 'font-size');
    const size = fontSize === undefined || (!own && lastValue(col.list, 'font')) ? undefined : fontPx(own, fontSize);
    const font: Decl[] = size === undefined ? [] : [{ prop: 'font-size', value: `${Math.round(size * 100) / 100}px`, important: false }];
    const list = font.length ? col.list.filter((d) => d.prop !== 'font-size') : col.list;
    // Yahoo drops an inline `box-sizing`: what has padding or a border is a div inside the one with the width.
    const ours = (d: Decl) => col.offDesktop && ['display', 'max-height', 'overflow', 'mso-hide'].includes(d.prop);
    const gaps = [...beside.decl, ...below.decl];
    const apart = col.painted && gaps.length > 0;
    if (!apart) names.push(...gapNames);
    const look = [...list.filter((d) => !ours(d)), ...(apart ? [] : gaps)];
    const inside = look.some((d) => /^(padding|border)(-|$)/.test(d.prop) && !/^border-(radius|collapse)$/.test(d.prop));
    const outer = (name: string) => /^mah-(s|hm|hd[a-z]?|fw)\d/.test(name);
    const classAttr = (of: string[]): MahAttr[] => (of.length ? [{ name: 'class', value: of.join(' ') }] : []);
    const attrs = td.attrs.filter((a) => !['width', 'valign', 'style', 'class', 'dir'].includes(a.name));
    let children = td.children;
    if (inside || apart) {
      const inner = el('div', [...classAttr(names.filter((n) => !outer(n))), ...attrs], children);
      setStyle(inner, look);
      children = [inner];
      if (apart) {
        const holder = el('div', classAttr(gapNames), children);
        setStyle(holder, gaps);
        children = [holder];
      }
    }
    const div = el('div', [...classAttr(inside || apart ? names.filter(outer) : names), ...(dir ? [{ name: 'dir', value: dir }] : []), ...(inside || apart ? [] : attrs)], children);
    setStyle(div, [
      ...(col.offDesktop ? [] : [{ prop: 'display', value: 'inline-block', important: false }]),
      { prop: 'vertical-align', value: valign, important: false },
      { prop: 'width', value: '100%', important: false },
      { prop: 'max-width', value: `${width}px`, important: false },
      ...font,
      ...list.filter(ours),
      ...(inside || apart ? [] : look),
    ]);
    div.attrs.push({ name: MARK.ghost, value: null });
    // Hidden on desktop: no cell for Outlook.
    if (col.offDesktop) {
      out.push(div);
      continue;
    }
    const cell = apart ? col.width : width;
    const msoStyle = printStyle([{ prop: 'width', value: `${cell}px`, important: false }, ...font, ...list, ...(apart ? [] : beside.decl)]);
    const space = apart && between ? `<td width="${between}" style="width:${between}px;font-size:0;line-height:0">&nbsp;</td>` : '';
    out.push(mso(`${side === near ? space : ''}<td width="${cell}" valign="${valign}"${dir ? ` dir="${dir}"` : ''} style="${msoStyle}">`), div, mso(`</td>${side === far ? space : ''}`));
  }
  out.push(mso('</tr></table>'));
  // Printed with nothing between the columns: a space would push the last one onto a line of its own.
  const holder = el('td', [], out);
  const start = !aligned && turned ? (rtl ? 'left' : 'right') : undefined;
  setStyle(holder, [...(fontSize !== undefined ? [{ prop: 'font-size', value: '0', important: false }] : []), ...(start ? [{ prop: 'text-align', value: start, important: false }] : [])]);
  printTight.add(holder);
  tr.children = [holder];
  return Array.from(rules.values()).flat();
}

export function layoutPass(roots: MahNode[], ctx: PassContext): LayoutResult {
  const css: CssItem[] = [];
  const classes = new Map<string, string>();
  const rules: string[] = [];
  const classFor = (copy: Decl[]) => {
    const body = printStyle(copy);
    let name = classes.get(body);
    if (!name) {
      name = `mah-o${classes.size}`;
      classes.set(body, name);
      rules.push(`.${name} { ${copy.map((d) => `${d.prop}: ${d.value};`).join(' ')} }`);
    }
    return name;
  };

  // A row's own rules for phones go with the others of their width (`compile.ts`).
  const phone = new Map<number, Map<string, Decl[]>>();
  const rule: AddRule = (bp, selector, of) => {
    const at = phone.get(bp) ?? (phone.set(bp, new Map()), phone.get(bp)!);
    at.set(selector, Object.entries(of).map(([prop, value]) => ({ prop, value, important: true })));
  };

  const visit = (n: MahElement, flow: Flow): void => {
    let list = decls(n);
    const sizeOf = (f: Flow) => fontPx(f.inh['font-size']?.value, undefined);
    const ownSize = fontPx(lastValue(list, 'font-size'), sizeOf(flow));

    // Text that inherits a style across a table gets it again, for Word only.
    if (holdsText(n)) {
      const copy: Decl[] = [];
      for (const prop of TEXT_PROPS) {
        const from = flow.inh[prop];
        if (!from || from.depth >= flow.depth || list.some((d) => d.prop === prop) || ownStyle(n.name, prop, list)) continue;
        let value = from.value;
        if (prop === 'line-height') value = lineHeightPx(value, ownSize) ?? value;
        if (prop === 'line-height' && !/px$/.test(value)) continue;
        copy.push({ prop, value, important: false });
      }
      if (copy.some((d) => d.prop === 'line-height')) copy.push({ prop: 'mso-line-height-rule', value: 'exactly', important: false });
      // First: of several classes Word reads only the first.
      if (copy.length) setAttr(n, 'class', [classFor(copy), ...(getAttr(n, 'class') || '').split(/\s+/).filter(Boolean)].join(' '));
    }

    // Unitless line heights: px for Word.
    const lh = lastValue(list, 'line-height');
    if (lh && !list.some((d) => d.prop === 'mso-line-height-alt')) {
      const alt = lineHeightPx(lh, ownSize);
      if (alt && alt !== '0px') {
        list = [...list, { prop: 'mso-line-height-alt', value: alt, important: false }];
        setStyle(n, list);
      }
    }

    // What the children inherit.
    const inh = { ...flow.inh };
    for (const prop of TEXT_PROPS) {
      const v = lastValue(list, prop);
      if (v === undefined || v === 'inherit') continue;
      inh[prop] = { value: prop === 'font-size' && ownSize !== undefined ? `${Math.round(ownSize * 100) / 100}px` : v, depth: flow.depth };
    }

    // Widths.
    let avail = flow.avail;
    let depth = flow.depth;
    if (n.name === 'img') {
      const w = pxOf(getAttr(n, 'width'));
      if (w !== undefined && avail !== undefined && w > avail + 1) {
        const fit = Math.floor(avail);
        const h = pxOf(getAttr(n, 'height'));
        n.attrs.find((a) => a.name === 'width')!.value = String(fit);
        if (h !== undefined) n.attrs.find((a) => a.name === 'height')!.value = String(Math.round((h * fit) / w));
        ctx.diagnostics.push({
          level: 'warning',
          code: 'mah/img-too-wide',
          message: `Image ${getAttr(n, 'src') || ''} is ${w}px wide in a ${fit}px place; Outlook would widen the column, so it was scaled to ${fit}px.`,
          file: ctx.file,
          ...(ctx.src !== undefined && hasAttr(n, MARK.at) ? lineCol(ctx.src, Number(getAttr(n, MARK.at))) : {}),
        });
      }
      return;
    }
    if (n.name === 'table') {
      avail = tableWidth(n, avail);
      depth++;
      if (hasAttr(n, MARK.fluid)) {
        const tr = n.children.find(isElement);
        const tds = (tr?.children || []).filter((c): c is MahElement => isElement(c) && c.name === 'td');
        // (A column hidden on desktop has no width there.)
        const shown = tds.filter((td) => lastValue(decls(td), 'display') !== 'none');
        // No width to go by (an auto-width row somewhere unusual): it stays a table that stacks with media queries.
        if (avail !== undefined) {
          const room = avail;
          const gaps = shown.reduce((s, td) => s + (colGapOf(td)?.desk ? colGapOf(td)!.px : 0), 0);
          const known = cellWidths(shown, Math.max(0, room - gaps));
          const content = tr ? columnWidths(tr, room) : undefined;
          const at = new Map(shown.map((td, i) => [td, content?.get(td) ?? known[i] ?? 0]));
          css.push(...fluidRow(n, tds.map((td) => at.get(td) ?? room), room, Number(getAttr(n, MARK.fluid)) || 0, ctx.resized?.(n) ? undefined : fontPx(inh['font-size']?.value, 16), !!inh['text-align']));
        }
      }
    } else if (n.name === 'tr') {
      layColumns(n, avail, rule);
      const cells = n.children.filter((c): c is MahElement => isElement(c) && (c.name === 'td' || c.name === 'th'));
      cells.forEach(wordCellWidth);
      const widths = cellWidths(cells, avail);
      cells.forEach((c, i) => visit(c, { avail: widths[i], depth, inh }));
      n.children.filter((c): c is MahElement => isElement(c) && c.name !== 'td' && c.name !== 'th').forEach((c) => visit(c, { avail, depth, inh }));
      return;
    } else {
      const max = pxOf(lastValue(list, 'max-width'));
      if (max !== undefined) avail = avail === undefined ? max : Math.min(avail, max);
      const w = pxOf(lastValue(list, 'width'));
      if (w !== undefined && n.name !== 'td' && n.name !== 'th') avail = avail === undefined ? w : Math.min(avail, w);
      if (n.name === 'td' || n.name === 'th') {
        const fill = backgroundOf(list);
        if (fill) vmlBackground(n, fill, avail);
        list = decls(n);
      }
      if (avail !== undefined) avail = Math.max(0, avail - insetX(list));
      // Inside an Outlook-only table: the ghost table, a fluid column's cell, a VML box.
      if (hasAttr(n, MARK.ghost)) depth++;
    }
    for (const c of n.children) {
      if (isElement(c)) visit(c, { avail, depth, inh });
      // A button as wide as a share of its place: its drawn shape needs that in px.
      else if (c.type === 'comment' && c.value.includes(SHARE)) c.value = c.value.replace(SHARE_OF, (_m, pct: string, or: string) => String(avail === undefined ? Number(or) : Math.floor((avail * Number(pct)) / 100)));
    }
  };

  for (const r of roots) if (isElement(r)) visit(r, { depth: 0, inh: {} });
  const phoneCss = Array.from(phone).map(([bp, at]) => ({ type: 'at' as const, name: 'media', prelude: `(max-width: ${bp}px)`, rules: Array.from(at).map(([selector, list]) => ({ type: 'rule' as const, selector, decls: list })) }));
  return { msoCss: rules.join('\n'), css, phoneCss };
}

/** Temporary `data-mah-*` markers out (`positions` keeps `data-mah-at`); `url()` unquoted in every style. */
export function finish(nodes: MahNode[], positions = false): void {
  for (const n of nodes) {
    if (!isElement(n)) continue;
    n.attrs = n.attrs.filter((a) => !a.name.startsWith('data-mah-') || (positions && a.name === MARK.at));
    const style = n.attrs.find((a) => a.name === 'style');
    if (style?.value && /url\(\s*["']/i.test(style.value)) style.value = unquoteUrls(style.value);
    finish(n.children, positions);
  }
}
