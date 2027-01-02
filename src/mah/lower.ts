/**
 * Lowering: the .mah layout tags become email HTML.
 *
 * - `<box>`  → one table (`table > tr > td`); the author's class
 *   and style go on the td.
 * - `<row>` / `<col>`     → one table, one td per column; gap is padding on all
 *   but the first; stacking uses shared generated classes.
 * - `<btn>`               → one-cell table with the link (finished in post.ts).
 * - `main`, `header`, `footer`, `article`… → `div`.
 *
 * Everything else passes through. Compiler declarations go in a temporary
 * attribute so the inliner can rank them below the author's own `style`.
 */
import { INLINE_TAGS, MahAttr, MahDiagnostic, MahElement, MahNode, MAH_TAGS, cloneNode, el, getAttr, hasAttr, isBlankText, isComponentTag, isElement, lineCol, removeAttr, setAttr, text } from './ast';
import { CssItem, Decl, GENERATED_STYLE_ATTR, parseDecls, printStyle } from './css';
import { directiveKind } from './editor/directives';
import { isBlockContent } from './format';
import { withGap } from './boxGap';
import { ColGap, colGapOf, layColumns } from './columns';
import { MARK } from './marks';

export interface LowerContext {
  /** `<body trim-end>`. */
  trimEnd?: boolean;
  /** Classes that only say something on a device (`deviceClasses` in `css.ts`); asked for with `trim-end`. */
  deviceClasses?: (styles: LoweredDocument['styles']) => Set<string>;
  /** Classes with a fill, a border or padding (`paintClasses` in `css.ts`); the same. */
  paintClasses?: (styles: LoweredDocument['styles']) => Set<string>;
  file: string;
  src?: string;
  diagnostics: MahDiagnostic[];
  /** Default stack width for rows, px. */
  stackAt: number;
  /** The email's content width, px (default 600). */
  width?: number;
  /** The email is written right to left. */
  rtl?: boolean;
}

/** Written right to left. */
const RTL = /^(?:ar|arc|ckb|dv|fa|he|iw|ks|ps|sd|ug|ur|yi)(?![a-z])/i;
export const isRtl = (dir: string | null | undefined, lang: string | null | undefined): boolean => (dir ? /^\s*rtl\s*$/i.test(dir) : RTL.test(lang || ''));

export interface StylesheetRef {
  /** `<link href>` (resolved by the compiler) or inline `<style>` text. */
  href?: string;
  css?: string;
  /** The `<style media>` / `<link media>` query, when it narrows the sheet. */
  media?: string;
}

export interface LoweredDocument {
  title: string;
  preheader: string;
  lang: string;
  dir?: string;
  width: number;
  stackAt: number;
  /** Directives before the content (`#set`, `##`), printed before the doctype. */
  leading: MahNode[];
  styles: StylesheetRef[];
  /** Other head elements (meta, link…), passed through. */
  head: MahNode[];
  /** `<body>` class/style, for the email's root element. */
  rootAttrs: MahAttr[];
  /** `<body text-color>`: the colour of paragraphs and lists without a class that sets one. */
  textColor?: string;
  /** `<body link-color>`: the colour of links that don't set their own. */
  linkColor?: string;
  /** `<body link-underline>`: `none`, or `hover` (only under the pointer). */
  linkUnderline?: 'none' | 'hover';
  /** `<body link-hover>`: the colour of text links under the pointer. */
  linkHover?: string;
  /** `<body trim-end>`: the last text of a box or column has no space under it. */
  trimEnd?: boolean;
  /** `<body phone-text>`: body text a little smaller than this (px) grows to it on phones. */
  phoneText?: number;
  body: MahNode[];
  generatedCss: CssItem[];
  /** A picture has another one for dark mode. */
  darkPictures?: boolean;
}

export { px, MARK };

/** `data-mah-at` on every element that has a source offset. */
function markPositions(nodes: MahNode[]): void {
  for (const n of nodes) {
    if (n.type !== 'element') continue;
    if (n.start !== undefined) n.attrs.push({ name: MARK.at, value: String(n.start) });
    if (n.name !== 'svg') markPositions(n.children);
  }
}

/** An Outlook-only comment (`<!--[if mso]>…<![endif]-->`). */
export const mso = (html: string): MahNode => ({ type: 'comment', value: `<!--[if mso]>${html}<![endif]-->` });
/** What only clients other than classic Outlook see. */
export const notMso = (nodes: MahNode[]): MahNode[] => [{ type: 'comment', value: '<!--[if !mso]><!-->' }, ...nodes, { type: 'comment', value: '<!--<![endif]-->' }];

/** `padding` shorthand → [top, right, bottom, left] as written. */
export function sides(value: string): string[] {
  const v = value.trim().split(/\s+/);
  return [v[0], v[1] ?? v[0], v[2] ?? v[0], v[3] ?? v[1] ?? v[0]];
}

/** A YouTube video's id from its URL (watch, youtu.be, embed, shorts). */
export function youtubeId(url: string): string | undefined {
  const m = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(url);
  return m?.[1];
}

/** `<!--[if …]>` and the `<!--<![endif]-->` half of a revealed conditional. */
export const isConditional = (comment: string) => /^<!--\s*(\[|<!)/.test(comment);
/** `https://…`, `//…`: a URL the client fetches, not a project file. */
const REMOTE = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;
/** A media attribute that narrows the sheet (`all`, `screen` and empty don't). */
const narrowMedia = (m: string | null | undefined) => (m && !/^\s*(all|screen)?\s*$/i.test(m) ? m.trim() : undefined);

/** A component file (`components/…`): its `<content>` areas are filled by callers. */
export const isComponentPath = (file: string) => /(^|\/)components\//.test(file);

const BLOCKISH_TO_DIV = new Set(['main', 'header', 'footer', 'article', 'aside', 'nav', 'figure', 'figcaption', 'hgroup', 'address']);

const px = (v: string | null | undefined): number | undefined => {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(px)?\s*$/.exec(v || '');
  return m ? Number(m[1]) : undefined;
};

const TABLE_ATTRS = (width: string | null): MahAttr[] => [
  { name: 'role', value: 'presentation' },
  ...(width ? [{ name: 'width', value: width }] : []),
  { name: 'cellpadding', value: '0' },
  { name: 'cellspacing', value: '0' },
  { name: 'border', value: '0' },
];

function gen(node: MahElement, decls: string): void {
  if (!decls) return;
  const prev = node.attrs.find((a) => a.name === GENERATED_STYLE_ATTR);
  if (prev) prev.value = `${prev.value};${decls}`;
  else node.attrs.push({ name: GENERATED_STYLE_ATTR, value: decls });
}

function addClass(attrs: MahAttr[], ...names: string[]): void {
  const list = names.filter(Boolean);
  if (!list.length) return;
  const a = attrs.find((x) => x.name === 'class');
  if (a) a.value = [a.value, ...list].filter(Boolean).join(' ');
  else attrs.push({ name: 'class', value: list.join(' ') });
}

/** Screens from this width down are tablets, unless a row or block says otherwise (`tablet-at`). */
export const TABLET_AT = 991;

export interface RowInfo {
  gap: number;
  /** One under the other on desktop (and in Outlook). */
  under: boolean;
  /** Where that changes, from wide to narrow. */
  steps: { bp: number; under: boolean }[];
  rtl: boolean;
  /** The text direction of its columns, where the row itself goes the other way. */
  textDir?: 'ltr' | 'rtl';
  valign: string;
  /** Stacked, the last column is on top: the width that starts at. */
  reverseAt?: number;
}

export interface MediaRule {
  bp: number;
  selector: string;
  decls: Record<string, string>;
}

const HOVER_ATTRS = ['hover-bg', 'hover-color', 'hover-border'];
const DATA_TABLE_ATTRS = ['stripe', 'cell-padding', 'lines'];

/** A short, stable class suffix for a string. */
function hashKey(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36).slice(0, 6);
}

function setStyleAttr(n: MahElement, value: string): void {
  const a = n.attrs.find((x) => x.name === 'style');
  if (a) a.value = value;
  else n.attrs.push({ name: 'style', value });
}

export const ROW_ATTRS = new Set(['gap', 'no-stack', 'stack-at', 'stack-on', 'tablet-at', 'dir', 'valign', 'width', 'align', 'class', 'style', 'id', 'fluid', 'stack-reverse']);

/** How an element shows when a phone reveals it (`hide-on="desktop"`): its own display. */
function displayOf(name: string): { display: string; key: string } {
  // Lists and dividers become tables (outlook.ts).
  if (['table', 'ul', 'ol', 'hr'].includes(name)) return { display: 'table', key: 't' };
  if (name === 'tr') return { display: 'table-row', key: 'r' };
  if (name === 'td' || name === 'th') return { display: 'table-cell', key: 'c' };
  if (name === 'img') return { display: 'block', key: '' };
  if (['a', 'span', 'b', 'strong', 'em', 'i', 'u', 'small', 'sup', 'sub', 'font'].includes(name)) return { display: 'inline', key: 'i' };
  return { display: 'block', key: '' };
}

export interface Hide {
  on: 'mobile' | 'desktop';
  bp: number;
}

const attrOf = (attrs: MahAttr[], name: string) => attrs.find((a) => a.name === name)?.value;

/** A row's layout settings (shared by the compiler and the editor canvas). */
export function rowInfo(attrs: MahAttr[], defaultStackAt: number, emailRtl = false): RowInfo {
  const stackAt = px(attrOf(attrs, 'stack-at')) ?? defaultStackAt;
  const on = attrOf(attrs, 'stack-on');
  let under = false;
  const steps: RowInfo['steps'] = [];
  if (on !== undefined) {
    const has = (device: string) => new RegExp(`(^|[\\s,])${device}($|[\\s,])`, 'i').test(on || '');
    under = has('desktop');
    const tablet = has('tablet');
    const tabletAt = px(attrOf(attrs, 'tablet-at')) ?? TABLET_AT;
    if (tablet !== under && tabletAt > stackAt) steps.push({ bp: tabletAt, under: tablet });
    if (has('mobile') !== (steps.length ? tablet : under)) steps.push({ bp: stackAt, under: has('mobile') });
  } else if (!attrs.some((a) => a.name === 'no-stack')) steps.push({ bp: stackAt, under: true });
  const dir = (attrOf(attrs, 'dir') || '').toLowerCase();
  const reverse = attrs.some((a) => a.name === 'stack-reverse') && !under && steps.length > 0;
  return {
    gap: px(attrOf(attrs, 'gap')) ?? 0,
    under,
    steps,
    ...rowDirection(dir === 'rtl' || (dir !== 'ltr' && emailRtl), emailRtl),
    valign: attrOf(attrs, 'valign') || 'top',
    ...(reverse ? { reverseAt: steps[0].bp } : {}),
  };
}

const rowDirection = (rtl: boolean, emailRtl: boolean): Pick<RowInfo, 'rtl' | 'textDir'> => ({ rtl, textDir: rtl === emailRtl ? undefined : emailRtl ? 'rtl' : 'ltr' });

/** A row with rounded corners: its cells' colours and pictures end there too. */
export const ROUNDED_ROW = 'border-collapse:separate;overflow:hidden';
export const hasRadius = (attrs: MahAttr[]): boolean => /(^|[;\s])border-radius\s*:/.test(attrOf(attrs, 'style') || '');

/** The row's `<table>` attributes, and the author attributes it keeps. */
export function rowTable(attrs: MahAttr[], info: RowInfo): { tableAttrs: MahAttr[]; own: MahAttr[] } {
  const width = attrOf(attrs, 'width');
  const tableAttrs = TABLE_ATTRS(width === 'auto' ? null : width ? String(px(width) ?? width) : '100%');
  const align = attrOf(attrs, 'align');
  if (align) tableAttrs.push({ name: 'align', value: align });
  if (info.rtl || info.textDir) tableAttrs.push({ name: 'dir', value: info.rtl ? 'rtl' : 'ltr' });
  const own = attrs.filter((a) => ['class', 'style', 'id'].includes(a.name) || a.name.startsWith('data-') || a.name.startsWith('aria-'));
  const style = own.find((a) => a.name === 'style');
  if (style && hasRadius(attrs)) own[own.indexOf(style)] = { name: 'style', value: `${ROUNDED_ROW};${style.value}` };
  return { tableAttrs, own };
}

const UNDER = { display: 'block', width: '100%', 'max-width': '100%', 'box-sizing': 'border-box' };

/** The media rules that stack a row's cells, or put them side by side again. */
export function stackRules(info: RowInfo): MediaRule[] {
  return info.steps.map(({ bp, under }) => (under ? { bp, selector: `.mah-s${bp}`, decls: UNDER } : { bp, selector: `.mah-b${bp}`, decls: { display: 'table-cell', 'max-width': 'none' } }));
}

/** Where a column has the row's gap before it: on desktop, and at each of the row's steps. */
export interface ColPlace {
  desk: boolean;
  steps: boolean[];
  /** What a column without a width gets where the columns are beside each other only from a step on. */
  share?: string;
}

/** That of each column: none before the first one a screen shows, or where it isn't there itself. */
export function colPlaces(cols: MahAttr[][], row: RowInfo, stackAt: number): ColPlace[] {
  const seen = { desk: 0, steps: row.steps.map(() => 0) };
  const places = cols.map((attrs) => {
    const on = (attrOf(attrs, 'hide-on') || '').trim().toLowerCase();
    const at = px(attrOf(attrs, 'hide-at')) ?? stackAt;
    const shown = { desk: on !== 'desktop', steps: row.steps.map(({ bp }) => (on === 'mobile' ? at < bp : on !== 'desktop' || at >= bp)) };
    const place: ColPlace = { desk: shown.desk && seen.desk > 0, steps: shown.steps.map((s, k) => s && seen.steps[k] > 0) };
    seen.desk += Number(shown.desk);
    shown.steps.forEach((s, k) => (seen.steps[k] += Number(s)));
    return place;
  });
  const beside = row.steps.findIndex((s) => !s.under);
  const free = beside >= 0 && cols.every((c) => !widthOf(c));
  return free ? places.map((p) => ({ ...p, share: `${Math.floor(10000 / Math.max(1, seen.steps[beside])) / 100}%` })) : places;
}

/** A column's own width: a number of px, or as it is written. */
export const widthOf = (attrs: MahAttr[]): string | null => {
  const width = attrOf(attrs, 'width');
  return width && !/fr$/.test(width) && width !== 'auto' ? String(px(width) ?? width) : null;
};

/** One `<col>` as a `<td>`: attributes, generated style, and its media rules. Its gap comes later (`columns.ts`). */
export function colCell(colAttrs: MahAttr[], row: RowInfo, share?: string): { attrs: MahAttr[]; style: string; rules: MediaRule[] } {
  const valign = attrOf(colAttrs, 'valign') || row.valign;
  const attrs: MahAttr[] = [];
  const rules: MediaRule[] = [];
  const w = widthOf(colAttrs);
  if (w && !row.under) attrs.push({ name: 'width', value: w });
  attrs.push({ name: 'valign', value: valign });
  colAttrs.forEach((a) => !['width', 'valign'].includes(a.name) && attrs.push({ ...a }));
  if (row.textDir) attrs.push({ name: 'dir', value: row.textDir });
  const classes: string[] = [];
  const decls: string[] = [`vertical-align:${valign}`];
  const wide = w ? (/%$/.test(w) ? w : `${w}px`) : undefined;
  // (A block is as wide as its place by itself: with a width, Yahoo, which drops an inline `box-sizing`, would add its padding.)
  if (row.under) decls.push('display:block');
  else if (wide) decls.push(`width:${wide}`);
  row.steps.forEach(({ bp, under }) => {
    classes.push(under ? `mah-s${bp}` : `mah-b${bp}`);
    if (under) return;
    const width = wide ?? share ?? 'auto';
    const cls = `mah-w${bp}-${width.replace('%', 'p').replace(/[^\w]/g, '_')}`;
    classes.push(cls);
    rules.push({ bp, selector: `.${cls}`, decls: { width } });
  });
  addClass(attrs, ...Array.from(new Set(classes)));
  return { attrs, style: decls.join(';'), rules };
}

/** The rule of an image that fills its place on phones (`<img full-at>`). */
export const FILL = { width: '100%', 'max-width': '100%', height: 'auto', 'box-sizing': 'border-box' };
/** `full-at`: its width, or the one columns around it stack at when it has none. */
export const fullAtOf = (value: string | null | undefined, stackAt: number): number | undefined => (value === undefined ? undefined : (px(value) ?? (value?.trim() ? undefined : stackAt)));

/**
 * A row's columns the other way round, as written beside each other on
 * desktop but with the last one first in the email. A condition goes as a
 * whole, its branches turned round too. Undefined where that would change
 * what the code does (a loop, a `#set`).
 */
export function reversed(nodes: MahNode[]): MahNode[] | undefined {
  const units: MahNode[][] = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (isBlankText(n) || (n.type === 'comment' && !isConditional(n.value))) continue;
    if (n.type !== 'directive') {
      units.push([n]);
      continue;
    }
    if (directiveKind(n.value) !== 'if') return undefined;
    const unit: MahNode[] = [n];
    let branch: MahNode[] = [];
    let depth = 1;
    for (i++; i < nodes.length; i++) {
      const k = nodes[i];
      const kind = k.type === 'directive' ? directiveKind(k.value) : undefined;
      if (kind === 'if' || kind === 'foreach') depth++;
      if (kind === 'end') depth--;
      if (depth === 0 || (depth === 1 && (kind === 'else' || kind === 'elseif'))) {
        const turned = reversed(branch);
        if (!turned) return undefined;
        unit.push(...turned, k);
        branch = [];
        if (depth === 0) break;
      } else branch.push(k);
    }
    if (depth) return undefined;
    units.push(unit);
  }
  return units.reverse().flat();
}

class Lowerer {
  private media = new Map<number, Map<string, Decl[]>>();
  /** Rules outside `@media` (button hover colours), in the order they were made. */
  private plain = new Map<string, Decl[]>();

  /** What changes in dark mode. */
  private dark = new Map<string, Record<string, string>>();

  /** Classes that don't keep a text from being trimmed. */
  deviceOnly = new Set<string>();
  /** Classes with a fill, a border or padding. */
  painted = new Set<string>();
  /** What stands right in the email. */
  outer = new Set<MahNode>();
  /** Where the columns around what is being lowered stack. */
  private colStack?: number;

  constructor(private ctx: LowerContext) {}

  warn(code: string, message: string, node?: MahElement) {
    this.ctx.diagnostics.push({
      level: 'warning',
      code,
      message,
      file: this.ctx.file,
      ...(this.ctx.src !== undefined && node?.start !== undefined ? lineCol(this.ctx.src, node.start) : {}),
    });
  }

  rule(bp: number, selector: string, decls: Record<string, string>): void {
    const at = this.media.get(bp) || (this.media.set(bp, new Map()), this.media.get(bp)!);
    if (!at.has(selector)) at.set(selector, Object.entries(decls).map(([prop, value]) => ({ prop, value, important: true })));
  }

  /** Boxes with a gap so far. */
  private boxes = 0;

  /** A rule for every client (not behind a breakpoint). */
  plainRule(selector: string, decls: Record<string, string>): void {
    if (!this.plain.has(selector)) this.plain.set(selector, Object.entries(decls).map(([prop, value]) => ({ prop, value, important: true })));
  }

  generatedCss(): CssItem[] {
    const plain: CssItem[] = Array.from(this.plain).map(([selector, decls]) => ({ type: 'rule' as const, selector, decls }));
    return [
      ...plain,
      ...Array.from(this.media.keys())
        .sort((a, b) => b - a)
        .map((bp) => ({
          type: 'at' as const,
          name: 'media',
          prelude: `(max-width: ${bp}px)`,
          rules: Array.from(this.media.get(bp)!).map(([selector, decls]) => ({ type: 'rule' as const, selector, decls })),
        })),
      ...this.darkCss(),
    ];
  }

  hasDark(): boolean {
    return this.dark.size > 0;
  }

  private darkCss(): CssItem[] {
    if (!this.dark.size) return [];
    const rules = (prefix: string): CssItem[] =>
      Array.from(this.dark, ([selector, decls]) => ({ type: 'rule' as const, selector: prefix + selector, decls: Object.entries(decls).map(([prop, value]) => ({ prop, value, important: true })) }));
    return [{ type: 'at', name: 'media', prelude: '(prefers-color-scheme: dark)', rules: rules('') }, ...rules('[data-ogsc] '), ...rules('[data-ogsb] ')];
  }

  /** `inline`: they stand in a line of text or a link. */
  nodes(list: MahNode[], inline = false): MahNode[] {
    const out: MahNode[] = [];
    for (const n of list) {
      // Author notes stay in the source; Outlook conditionals stay in the output.
      if (n.type === 'comment' && !isConditional(n.value)) continue;
      if (n.type !== 'element') {
        out.push(n);
        continue;
      }
      const hide = this.takeHide(n);
      let lowered = this.element(n, inline);
      // Two pictures (`dark-src`): hidden as one.
      if (hide && lowered.filter(isElement).length > 1) lowered = [el(inline ? 'span' : 'div', [], lowered)];
      out.push(...(hide ? this.hidden(lowered, hide) : lowered));
    }
    return out;
  }

  /** `hide-on="mobile|desktop"` (and `hide-at="Npx"`), taken off the element. */
  takeHide(n: MahElement): Hide | undefined {
    const on = getAttr(n, 'hide-on');
    const at = px(getAttr(n, 'hide-at'));
    removeAttr(n, 'hide-on');
    removeAttr(n, 'hide-at');
    if (on === undefined) return undefined;
    const v = (on || '').trim().toLowerCase();
    if (v !== 'mobile' && v !== 'desktop') {
      this.warn('mah/hide-on', `hide-on takes "mobile" or "desktop", not "${on}".`, n);
      return undefined;
    }
    return { on: v, bp: at ?? this.ctx.stackAt };
  }

  /**
   * Hidden on phones: a class that hides it below the breakpoint. Hidden on
   * desktop: hidden inline (and from Outlook, which never sees it: it's in a
   * non-Outlook comment), shown on phones by a class.
   */
  hidden(nodes: MahNode[], hide: Hide, stacked = false): MahNode[] {
    const target = nodes.find(isElement);
    if (!target) return nodes;
    if (hide.on === 'mobile') {
      const cls = `mah-hm${hide.bp}`;
      this.rule(hide.bp, `.${cls}`, { display: 'none' });
      addClass(target.attrs, cls);
      return nodes;
    }
    const { display, key } = stacked ? displayOf('div') : displayOf(target.name);
    const cls = `mah-hd${key}${hide.bp}`;
    this.rule(hide.bp, `.${cls}`, { display, 'max-height': 'none', overflow: 'visible' });
    addClass(target.attrs, cls);
    const own = target.attrs.find((a) => a.name === 'style');
    const decls = 'display:none;mso-hide:all;max-height:0;overflow:hidden';
    if (own) own.value = [own.value, decls].filter(Boolean).join(';');
    else target.attrs.push({ name: 'style', value: decls });
    target.attrs.push({ name: MARK.hidden, value: null });
    return notMso(nodes);
  }

  element(n: MahElement, inline = false): MahNode[] {
    switch (n.name) {
      case 'box':
        return [this.box(n)];
      case 'row':
        return [this.row(n)];
      case 'col':
        this.warn('mah/col-outside-row', '<col> belongs inside a <row>; rendered as a div.', n);
        return [{ ...n, name: 'div', children: this.nodes(n.children) }];
      case 'btn':
        return [this.btn(n)];
      case 'raw':
        // An escape hatch: its HTML goes out exactly as written (no inlining, no Outlook passes).
        return n.children.length ? [{ type: 'comment', value: n.children.map((c) => ('value' in c ? c.value : '')).join('') }] : [];
      case 'blockquote':
        return [this.quote(n)];
      case 'table':
        if (DATA_TABLE_ATTRS.some((a) => hasAttr(n, a))) return [this.dataTable(n)];
        return [{ ...n, children: this.nodes(n.children) }];
      case 'content':
        // In a component file it shows its fallback (what callers see when they fill nothing).
        if (!isComponentPath(this.ctx.file)) this.warn('mah/content-outside-component', '<content> only has a meaning inside a component file.', n);
        return this.nodes(n.children);
      case 'each':
        // In a component file its body shows once, as one item would.
        if (!isComponentPath(this.ctx.file)) this.warn('mah/each-outside-component', '<each> only has a meaning inside a component file (use #foreach for data).', n);
        return this.nodes(n.children);
      case 'item':
        this.warn('mah/item-outside-component', '<item> belongs directly inside a component use with an <each> list.', n);
        return this.nodes(n.children);
      case 'include':
        return [];
      case 'img':
        return this.img(n, inline);
      case 'grid':
        return [this.grid(n)];
      case 'menu':
        return [this.menu(n)];
      case 'social':
        return [this.social(n)];
      case 'video':
        return this.video(n);
      case 'svg':
        this.warn('mah/svg', 'Gmail and classic Outlook don’t show inline <svg>: export it as a PNG (PNG fixer) and use an <img>.', n);
        return [{ ...n, children: this.nodes(n.children) }];
      case 'script':
        this.warn('mah/script', 'Email clients never run <script>; it was left out of the output.', n);
        return [];
      default:
        // A component use that didn't expand (reported already).
        if (isComponentTag(n.name)) return [];
        if (BLOCKISH_TO_DIV.has(n.name)) return [{ ...n, name: 'div', children: this.nodes(n.children) }];
        if (n.name.includes('-') && !MAH_TAGS.has(n.name)) this.warn('mah/unknown-tag', `<${n.name}> is not an email tag; passed through as is.`, n);
        return [{ ...n, children: this.nodes(n.children, INLINE_TAGS.has(n.name) || /^(p|h[1-6])$/.test(n.name)) }];
    }
  }

  /**
   * With `trim-end`: the last text without a class (one for a
   * device only doesn't count) or a margin of its own has
   * no space under it. A condition at the end has one in each of its branches.
   */
  trimmed(children: MahNode[]): MahNode[] {
    if (!this.ctx.trimEnd) return children;
    const out = children.slice();
    const styled = (n: MahElement) => (getAttr(n, 'class') || '').split(/\s+/).some((name) => name && !this.deviceOnly.has(name));
    /** Trims the last block before `end`; returns where the look back stopped. */
    const trim = (end: number): void => {
      let i = end - 1;
      while (i >= 0 && (isBlankText(out[i]) || out[i].type === 'comment')) i--;
      const last = out[i];
      if (!last) return;
      if (last.type === 'directive') {
        if (directiveKind(last.value) !== 'end') return;
        let depth = 0;
        for (let k = i, stop = i; k >= 0; k--) {
          const n = out[k];
          if (n.type !== 'directive') continue;
          const kind = directiveKind(n.value);
          if (kind === 'end') depth++;
          else if (kind === 'if' || kind === 'foreach' || /^#\{?(macro|define)\b/i.test(n.value.trim())) depth--;
          const branch = depth === 1 && (kind === 'else' || kind === 'elseif');
          if (branch || depth === 0) {
            // A loop's last text is followed by the next one.
            if (branch || kind === 'if') trim(stop);
            stop = k;
          }
          if (depth === 0) return;
        }
        return;
      }
      if (!isElement(last) || !/^(p|h[1-6]|ul|ol)$/.test(last.name) || styled(last)) return;
      const own = parseDecls(getAttr(last, 'style') || '');
      if (own.some((d) => d.prop === 'margin' || d.prop === 'margin-bottom')) return;
      const next = { ...last, attrs: last.attrs.map((a) => ({ ...a })) };
      setStyleAttr(next, printStyle([...own, { prop: 'margin-bottom', value: '0', important: false }]));
      out[i] = next;
    };
    trim(out.length);
    return out;
  }

  /** A band nobody sees the edges of: the space under its last text parts it from the next. */
  private isPlainBand(n: MahElement): boolean {
    if (!this.outer.has(n)) return false;
    if ((getAttr(n, 'class') || '').split(/\s+/).some((name) => this.painted.has(name))) return false;
    return !parseDecls(getAttr(n, 'style') || '').some((d) => /^(background|border|padding)/.test(d.prop) && !/radius|collapse/.test(d.prop));
  }

  /**
   * `<box>`: table > tr > td, author class/style on the td. Right in the email
   * it can be wider than it (`max-width`, `full-bleed`: a width says nothing
   * then); anywhere else those do nothing.
   */
  box(n: MahElement): MahElement {
    const outer = this.outer.has(n);
    const bleed = outer && hasAttr(n, 'full-bleed');
    const wide = outer ? px(getAttr(n, 'max-width')) : undefined;
    const width = bleed || wide !== undefined ? undefined : getAttr(n, 'width');
    const align = getAttr(n, 'align');
    const tableAttrs = TABLE_ATTRS(width ? String(px(width) ?? width) : '100%');
    if (width && align) tableAttrs.push({ name: 'align', value: align });
    const id = getAttr(n, 'id');
    if (id) tableAttrs.push({ name: 'id', value: id });
    const tdAttrs = n.attrs.filter((a) => !['width', 'id', 'max-width', 'gap'].includes(a.name) && !(width && a.name === 'align'));
    // `height`: at least this tall, `valign` places the content (the middle when it isn't set). The px count the padding, as in Word.
    const height = px(getAttr(n, 'height'));
    const gap = px(getAttr(n, 'gap'));
    if (gap === undefined && hasAttr(n, 'gap')) this.warn('mah/box-gap', `gap on a <box> is in px, like gap="16px", not "${getAttr(n, 'gap') ?? ''}".`, n);
    const content = gap !== undefined ? withGap(n.children, gap, ++this.boxes, (list) => this.nodes(list)) : this.nodes(this.isPlainBand(n) ? n.children : this.trimmed(n.children));
    const emailWidth = this.ctx.width ?? 600;
    // A full-bleed band: its background across the window, its content at the email's width.
    const inner = bleed
      ? [
          mso(`<table role="presentation" align="center" width="${emailWidth}" cellpadding="0" cellspacing="0" border="0"><tr><td>`),
          el('div', [{ name: GENERATED_STYLE_ATTR, value: `max-width:${emailWidth}px;margin:0 auto` }, { name: MARK.ghost, value: null }], content),
          mso('</td></tr></table>'),
        ]
      : content;
    const td = el(
      'td',
      tdAttrs.filter((a) => a.name !== 'full-bleed'),
      inner,
    );
    if (height !== undefined) {
      td.attrs.find((a) => a.name === 'height')!.value = String(height);
      hasAttr(td, 'valign') || td.attrs.push({ name: 'valign', value: 'middle' });
      gen(td, `height:${height}px;box-sizing:border-box`);
    }
    const table = el('table', [...tableAttrs, { name: MARK.box, value: null }], [el('tr', [], [td])]);
    if (bleed) table.attrs.push({ name: MARK.wide, value: 'full' });
    else if (wide !== undefined) table.attrs.push({ name: MARK.wide, value: String(wide) });
    else if (getAttr(n, 'max-width') !== undefined) this.warn('mah/max-width', 'max-width (px) only applies to a <box> right in the email.', n);
    if (hasAttr(n, 'full-bleed') && !outer) this.warn('mah/full-bleed', 'full-bleed only applies to a <box> right in the email.', n);
    if (width && px(width) !== undefined) gen(table, `width:${px(width)}px;max-width:100%`);
    return table;
  }

  row(n: MahElement): MahElement {
    let info = rowInfo(n.attrs, this.ctx.stackAt, this.ctx.rtl);
    let children = n.children;
    if (hasAttr(n, 'stack-reverse')) {
      const turned = info.reverseAt ? reversed(n.children) : undefined;
      if (turned) {
        children = turned;
        info = { ...info, ...rowDirection(!info.rtl, !!this.ctx.rtl) };
      } else this.warn('mah/stack-reverse', info.reverseAt ? 'stack-reverse can’t turn round columns a loop or a #set is between: they stay in their order.' : 'stack-reverse is for a row that is side by side on desktop and stacks on phones.', n);
    }
    const stackedAt = info.steps.find((s) => s.under)?.bp;
    const { tableAttrs, own } = rowTable(n.attrs, info);
    n.attrs.forEach((a) => !ROW_ATTRS.has(a.name) && !a.name.startsWith('data-') && !a.name.startsWith('aria-') && this.warn('mah/row-attr', `<row> has no ${a.name} attribute.`, n));
    stackRules(info).forEach((r) => this.rule(r.bp, r.selector, r.decls));
    const cells: MahNode[] = [];
    let index = 0;
    const around = this.colStack;
    this.colStack = stackedAt ?? around;
    const places = colPlaces(children.filter(isElement).map((c) => (c.name === 'col' ? c.attrs : [])), info, this.ctx.stackAt);
    for (const c of children) {
      if (isBlankText(c)) continue;
      if (c.type !== 'element') {
        cells.push(c);
        continue;
      }
      if (c.name !== 'col') {
        this.warn('mah/row-child', `<row> holds <col> elements; <${c.name}> was put in a column of its own.`, c);
      }
      const col = c.name === 'col' ? c : el('col', [], [c]);
      // Outlook has no columns that stack: a row of the table for each.
      if (info.under && index > 0 && getAttr(col, 'hide-on') !== 'desktop') cells.push({ type: 'comment', value: '<!--[if mso]></tr><tr><![endif]-->' });
      const cell = this.col(col, places[index++], info);
      if (isElement(cell) && cell.name === 'mah-cells') cells.push(...cell.children);
      else cells.push(cell);
    }
    this.colStack = around;
    const share = !info.under && getAttr(n, 'width') !== 'auto';
    const table = el('table', [...tableAttrs, ...own], [el('tr', share ? [{ name: MARK.cols, value: null }] : [], cells)]);
    table.attrs.push({ name: MARK.spacedRow, value: null });
    if (hasAttr(n, 'fluid')) {
      if (hasAttr(n, 'stack-on')) this.warn('mah/fluid', 'A fluid row stacks by itself on phones; with stack-on it follows that instead.', n);
      else if (!info.steps.length) this.warn('mah/fluid', 'A fluid row stacks by itself; with no-stack it stays a table.', n);
      else table.attrs.push({ name: MARK.fluid, value: String(info.gap) });
    }
    return table;
  }

  col(c: MahElement, place: ColPlace, row: RowInfo): MahNode {
    const hide = this.takeHide(c);
    const cell = colCell(c.attrs, row, place.share);
    cell.rules.forEach((r) => this.rule(r.bp, r.selector, r.decls));
    const td = el('td', cell.attrs, this.nodes(this.trimmed(c.children)));
    gen(td, cell.style);
    if (row.gap && (place.desk || place.steps.some(Boolean))) {
      const gap: ColGap = { px: row.gap, near: row.rtl ? 'right' : 'left', under: row.under, desk: place.desk, steps: row.steps.map(({ bp, under }, k) => ({ bp, under, on: place.steps[k] })) };
      td.attrs.push({ name: MARK.colGap, value: JSON.stringify(gap) });
    }
    if (!hide) return td;
    // Where the row stacks it is a block like the other columns, as wide as the screen.
    const at = row.steps.filter((x) => x.bp >= hide.bp).pop();
    const out = this.hidden([td], hide, at ? at.under : row.under);
    // One node in the row: a desktop-hidden cell travels with its comments.
    return out.length === 1 ? out[0] : el('mah-cells', [], out);
  }

  btn(n: MahElement): MahElement {
    // In px, or a share of the place it's in (`100%`).
    const share = /^\s*(\d+(?:\.\d+)?%)\s*$/.exec(getAttr(n, 'width') || '')?.[1];
    const width = share ?? px(getAttr(n, 'width'));
    const align = getAttr(n, 'align');
    const fullAt = fullAtOf(getAttr(n, 'full-at'), this.colStack ?? this.ctx.stackAt);
    const tableAttrs = TABLE_ATTRS(width ? String(width) : null);
    if (align) tableAttrs.push({ name: 'align', value: align });
    const tclass: MahAttr[] = [];
    addClass(tclass, 'mah-btn', fullAt ? `mah-full-${fullAt}` : '');
    if (fullAt) {
      this.rule(fullAt, `.mah-full-${fullAt}`, { width: '100%' });
      this.rule(fullAt, `.mah-full-${fullAt} a`, { display: 'block' });
    }
    const hover = this.hoverClass(getAttr(n, 'hover-bg'), getAttr(n, 'hover-color'), getAttr(n, 'hover-border'));
    if (hover) addClass(tclass, hover);
    const aAttrs = n.attrs.filter((a) => !['width', 'align', 'full-at', 'outlook-width', ...HOVER_ATTRS].includes(a.name));
    if (!hasAttr(n, 'href')) this.warn('mah/btn-href', '<btn> has no href.', n);
    const a = el('a', aAttrs, this.nodes(n.children, true));
    gen(a, `display:${width ? 'block' : 'inline-block'};text-decoration:none;text-align:center`);
    const td = el('td', [{ name: 'align', value: 'center' }], [a]);
    const word = px(getAttr(n, 'outlook-width'));
    return el('table', [...tableAttrs, ...tclass, { name: MARK.btn, value: width ? String(width) : null }, ...(word ? [{ name: MARK.wordWidth, value: String(word) }] : [])], [el('tr', [], [td])]);
  }

  /**
   * Hover colours (`hover-bg`, `hover-color`, `hover-border`): a class on the
   * button's table and a rule in `<style>` (Apple Mail, Gmail web, Outlook.com;
   * the others keep the button as it is).
   */
  hoverClass(bg?: string | null, color?: string | null, border?: string | null): string | undefined {
    const clean = (v?: string | null) => (v && v.trim() && !/[;{}<>]/.test(v) ? v.trim() : undefined);
    const b = clean(bg);
    const c = clean(color);
    const bc = clean(border);
    if (!b && !c && !bc) return undefined;
    const key = hashKey(`${b}|${c}|${bc}`);
    const cls = `mah-bh${key}`;
    const cell: Record<string, string> = {};
    if (b) cell['background-color'] = b;
    if (bc) cell['border-color'] = bc;
    if (Object.keys(cell).length) this.plainRule(`.${cls}:hover td`, cell);
    if (c) this.plainRule(`.${cls}:hover a`, { color: c });
    return cls;
  }

  /**
   * `<grid cols="3" gap row-gap>`: its children, `cols` to a row, in equal
   * columns (the last row's empty cells keep the widths, and hide on phones
   * where the columns stack). Rows are `row-gap` apart: cell padding, never
   * margins.
   */
  grid(n: MahElement): MahElement {
    const cols = Math.max(1, Math.min(12, Math.floor(Number(getAttr(n, 'cols') ?? 2)) || 2));
    const gap = getAttr(n, 'gap') ?? '0';
    const rowGap = px(getAttr(n, 'row-gap') ?? gap) ?? 0;
    const phoneCols = this.phoneCols(n, cols);
    const at = px(getAttr(n, 'stack-at')) ?? this.ctx.stackAt;
    const noStack = hasAttr(n, 'no-stack') || phoneCols !== undefined;
    if (n.children.some((c) => c.type === 'directive')) {
      this.warn('mah/grid-velocity', 'Velocity lines inside a <grid> are kept, but a loop can’t make more cells: put the loop around rows instead.', n);
    }
    const items: MahNode[] = [];
    const between: MahNode[][] = [];
    let pending: MahNode[] = [];
    for (const c of n.children) {
      if (isBlankText(c) || c.type === 'comment') continue;
      if (c.type === 'directive') {
        pending.push(c);
        continue;
      }
      between.push(pending);
      pending = [];
      items.push(c.type === 'element' ? c : el('div', [], [c]));
    }
    const width = `${Number((100 / cols).toFixed(4))}%`;
    const rowAttrs: MahAttr[] = [{ name: 'gap', value: gap }];
    for (const name of ['valign', 'stack-at', 'dir']) {
      const v = getAttr(n, name);
      if (v !== undefined) rowAttrs.push({ name, value: v });
    }
    if (noStack) rowAttrs.push({ name: 'no-stack', value: null });
    if (hasAttr(n, 'fluid') && phoneCols === undefined) rowAttrs.push({ name: 'fluid', value: null });
    const trs: MahNode[] = [];
    for (let start = 0, r = 0; start < items.length; start += cols, r++) {
      const cells: MahNode[] = [];
      for (let k = 0; k < cols; k++) {
        const item = items[start + k];
        if (item) cells.push(...(between[start + k] ?? []), el('col', [{ name: 'width', value: width }], [item]));
        else cells.push(el('col', [{ name: 'width', value: width }, ...(noStack && !phoneCols ? [] : [{ name: 'hide-on', value: 'mobile' }, { name: 'hide-at', value: String(at) }])], []));
      }
      const around = this.colStack;
      if (phoneCols) this.colStack = at;
      const row = this.row(el('row', rowAttrs.map((a) => ({ ...a })), cells));
      this.colStack = around;
      const td = el('td', [], [phoneCols ? this.phoneRow(row, { start, cols: phoneCols, at, gap: px(gap) ?? 0, rowGap }) : row]);
      if (r > 0 && rowGap) gen(td, `padding-top:${rowGap}px`);
      const tr = el('tr', [], [td]);
      if (phoneCols) [tr, td].forEach((x) => addClass(x.attrs, `mah-gm${at}`));
      trs.push(tr);
    }
    trs.push(...pending);
    const own = n.attrs.filter((a) => ['class', 'style', 'id'].includes(a.name) || a.name.startsWith('data-') || a.name.startsWith('aria-'));
    addClass(own, 'mah-grid');
    return el('table', [...TABLE_ATTRS('100%'), ...own, { name: MARK.spacedRow, value: null }], phoneCols ? [el('tbody', [{ name: 'class', value: `mah-gm${at}` }], trs)] : trs);
  }

  /** `<grid mobile-cols>`: how many cells a row on phones, when that isn't all of them under each other. */
  private phoneCols(n: MahElement, cols: number): number | undefined {
    const value = getAttr(n, 'mobile-cols');
    if (value === undefined) return undefined;
    const count = Number(value);
    if (!Number.isInteger(count) || count < 1) {
      this.warn('mah/mobile-cols', `mobile-cols is a number of cells, like 2, not "${value ?? ''}".`, n);
      return undefined;
    }
    if (count === 1) return undefined;
    if (hasAttr(n, 'fluid')) this.warn('mah/fluid', 'A grid with mobile-cols follows that on phones; fluid does nothing beside it.', n);
    return Math.min(count, cols);
  }

  /**
   * A row of a grid with `mobile-cols`: on phones every table part around the
   * cells is a plain block, so the cells of all rows float on in lines of
   * `cols`. Their spacing is on a div in each: cells of one width, also where
   * an inbox has no `box-sizing`.
   */
  private phoneRow(table: MahElement, g: { start: number; cols: number; at: number; gap: number; rowGap: number }): MahElement {
    const part = `mah-gm${g.at}`;
    const [near, far] = this.ctx.rtl ? ['right', 'left'] : ['left', 'right'];
    const tidy = (v: number) => (v ? `${Number(v.toFixed(2))}px` : '0');
    const tr = table.children[0] as MahElement;
    this.rule(g.at, `.${part}`, { display: 'block', width: '100%', padding: '0' });
    const width = `${Math.floor(10000 / g.cols) / 100}%`;
    this.rule(g.at, `.mah-gc${g.cols}-${g.at}`, { display: 'block', float: near, width, 'max-width': width, padding: '0' });
    tr.children.filter(isElement).forEach((td, i) => {
      const between = colGapOf(td);
      if (between) setAttr(td, MARK.colGap, JSON.stringify({ ...between, plain: true }));
      // (An empty cell at the end is hidden there.)
      if (!td.children.length) return;
      const k = g.start + i;
      const across = k % g.cols;
      addClass(td.attrs, `mah-gc${g.cols}-${g.at}`);
      if (!across) {
        this.rule(g.at, `.mah-gl${g.at}`, { clear: 'both' });
        addClass(td.attrs, `mah-gl${g.at}`);
      }
      const space = { [`padding-${near}`]: tidy((g.gap * across) / g.cols), [`padding-${far}`]: tidy((g.gap * (g.cols - 1 - across)) / g.cols), 'padding-top': tidy(k >= g.cols ? g.rowGap : 0) };
      if (Object.values(space).every((v) => v === '0')) return;
      const cls = `mah-gs${g.at}-${hashKey(JSON.stringify(space))}`;
      this.rule(g.at, `.${cls}`, space);
      td.children = [el('div', [{ name: 'class', value: cls }], td.children)];
    });
    [table, tr].forEach((x) => addClass(x.attrs, part));
    table.children = [el('tbody', [{ name: 'class', value: part }], table.children)];
    return table;
  }

  /**
   * `<menu separator="|" item-padding="5px 15px" align="center">` of links:
   * on one line, onto more where they don't fit (inline-blocks), with the
   * separator between them on desktop. Classic Outlook, which has no padding
   * on inline elements, gets a table of the same cells. `layout="vertical"`:
   * one link a row.
   */
  menu(n: MahElement): MahElement {
    const align = (getAttr(n, 'align') || 'center').toLowerCase();
    const pad = getAttr(n, 'item-padding') || '5px 15px';
    const [top, , bottom] = sides(pad);
    const separator = getAttr(n, 'separator') ?? '';
    const sepColor = getAttr(n, 'separator-color');
    const linkColor = getAttr(n, 'link-color');
    const items = n.children.filter((c) => !isBlankText(c) && c.type !== 'comment');
    // The menu's link colour, unless a link has its own.
    if (linkColor) {
      for (const c of items) {
        if (!isElement(c) || c.name !== 'a') continue;
        const own = parseDecls(getAttr(c, 'style') || '');
        if (!own.some((d) => d.prop === 'color')) setStyleAttr(c, printStyle([...own, { prop: 'color', value: linkColor, important: false }]));
      }
    }
    const own = n.attrs.filter((a) => ['class', 'style', 'id'].includes(a.name) || a.name.startsWith('data-') || a.name.startsWith('aria-'));
    addClass(own, 'mah-menu');
    const lowered = (c: MahNode) => (c.type === 'element' ? this.nodes([c]) : [c]);
    if ((getAttr(n, 'layout') || '').toLowerCase() === 'vertical') {
      const rows = items.map((c) => {
        if (c.type === 'directive') return c;
        const td = el('td', [{ name: 'align', value: align }], lowered(c));
        gen(td, `padding:${pad}`);
        return el('tr', [], [td]);
      });
      return el('table', [...TABLE_ATTRS('100%'), ...own, { name: MARK.spacedRow, value: null }], rows);
    }
    const cellOpen = (padding: string) => mso(`<td style="padding:${padding}">`);
    const sepBp = this.ctx.stackAt;
    const line: MahNode[] = [mso(`<table role="presentation" align="${align}" cellpadding="0" cellspacing="0" border="0"><tr>`)];
    let index = 0;
    for (const c of items) {
      if (c.type === 'directive') {
        line.push(c);
        continue;
      }
      if (index++ > 0 && separator) {
        const span = el('span', [{ name: 'class', value: `mah-menu-sep mah-hm${sepBp}` }, { name: 'aria-hidden', value: 'true' }], [text(separator)]);
        gen(span, `display:inline-block;padding:${top} 0 ${bottom}${sepColor ? `;color:${sepColor}` : ''}`);
        line.push(cellOpen(`${top} 0 ${bottom}`), span, mso('</td>'));
      }
      const nodes = lowered(c);
      const item = nodes.find(isElement);
      if (item) gen(item, `display:inline-block;padding:${pad}`);
      line.push(cellOpen(pad), ...nodes, mso('</td>'));
    }
    if (separator) this.rule(sepBp, `.mah-hm${sepBp}`, { display: 'none' });
    line.push(mso('</tr></table>'));
    const td = el('td', [{ name: 'align', value: align }], line);
    return el('table', [...TABLE_ATTRS('100%'), ...own, { name: MARK.spacedRow, value: null }], [el('tr', [], [td])]);
  }

  /**
   * `<social size="32" gap="8px" align="center">` of linked icons
   * (`<a href><img></a>`, or `<a href icon="…">`): one table row of
   * cells, side by side on phones too.
   */
  social(n: MahElement): MahElement {
    const size = px(getAttr(n, 'size')) ?? 32;
    const gap = px(getAttr(n, 'gap')) ?? 8;
    const align = getAttr(n, 'align') || 'center';
    const own = n.attrs.filter((a) => ['class', 'style', 'id'].includes(a.name) || a.name.startsWith('data-') || a.name.startsWith('aria-'));
    addClass(own, 'mah-social');
    const cells: MahNode[] = [];
    let index = 0;
    for (const c of n.children) {
      if (isBlankText(c) || c.type === 'comment') continue;
      if (c.type !== 'element') {
        cells.push(c);
        continue;
      }
      const icon = getAttr(c, 'icon');
      if (icon !== undefined && c.name === 'a' && !c.children.some(isElement)) {
        const label = getAttr(c, 'title') || getAttr(c, 'aria-label') || '';
        removeAttr(c, 'icon');
        c.children = [el('img', [{ name: 'src', value: icon }, { name: 'width', value: String(size) }, { name: 'height', value: String(size) }, { name: 'alt', value: label }])];
      }
      const sizeImg = (x: MahElement) => {
        if (x.name === 'img') {
          if (!hasAttr(x, 'width')) x.attrs.push({ name: 'width', value: String(size) });
          if (!hasAttr(x, 'height')) x.attrs.push({ name: 'height', value: String(size) });
        }
        x.children.forEach((k) => isElement(k) && sizeImg(k));
      };
      sizeImg(c);
      const td = el('td', [{ name: 'valign', value: 'middle' }], this.nodes([c]));
      if (index++ > 0 && gap) gen(td, `padding-${this.ctx.rtl ? 'right' : 'left'}:${gap}px`);
      cells.push(td);
    }
    return el('table', [...TABLE_ATTRS(null), { name: 'align', value: align }, ...own, { name: MARK.spacedRow, value: null }], [el('tr', [], cells)]);
  }

  /**
   * `<video src poster width alt>`: email can't play a video, so it's its
   * poster linked to it (a YouTube video's own thumbnail when there's no
   * poster). Without either, a link with its title.
   */
  video(n: MahElement): MahNode[] {
    const src = getAttr(n, 'src') || getAttr(n, 'href') || '';
    const id = youtubeId(src);
    const poster = getAttr(n, 'poster') || getAttr(n, 'thumbnail') || (id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : '');
    const title = getAttr(n, 'title') || getAttr(n, 'alt') || '';
    if (!src) this.warn('mah/video-src', '<video> has no src (the page the poster links to).', n);
    const linkAttrs: MahAttr[] = [{ name: 'href', value: src }];
    if (title) linkAttrs.push({ name: 'title', value: title });
    const target = getAttr(n, 'target');
    if (target) linkAttrs.push({ name: 'target', value: target });
    if (!poster) {
      this.warn('mah/video-poster', 'This video has no poster and isn’t on YouTube: email shows a link. Give it poster="…".', n);
      return [el('a', linkAttrs, [text(title || src)])];
    }
    const width = getAttr(n, 'width') ?? String(this.ctx.width ?? 600);
    const imgAttrs: MahAttr[] = [
      { name: 'src', value: poster },
      { name: 'width', value: String(px(width) ?? width) },
      ...(getAttr(n, 'height') ? [{ name: 'height', value: String(px(getAttr(n, 'height')) ?? getAttr(n, 'height')) }] : []),
      { name: 'alt', value: getAttr(n, 'alt') ?? (title || 'Play video') },
      ...n.attrs.filter((a) => ['class', 'style', 'id'].includes(a.name)),
    ];
    return [el('div', [{ name: 'class', value: 'mah-video' }], [el('a', linkAttrs, [el('img', imgAttrs)])])];
  }

  /** `<img>`, with a second one for dark mode (`dark-src`). `inline`: in a text or a link. */
  img(n: MahElement, inline = false): MahNode[] {
    const src = getAttr(n, 'src') || '';
    const darkSrc = getAttr(n, 'dark-src')?.trim();
    for (const one of [src, darkSrc || '']) if (/\.svg(?:[?#]|$)/i.test(one)) this.warn('mah/img-svg', 'Classic Outlook shows an SVG image as broken and Gmail drops it: use a PNG.', n);
    const align = (getAttr(n, 'align') || '').toLowerCase();
    const block = ['left', 'center', 'right'].includes(align);
    const attrs = n.attrs
      .filter((a) => !(block && a.name === 'align') && a.name !== 'dark-src' && a.name !== 'full-at')
      .map((a) => ((a.name === 'width' || a.name === 'height') && px(a.value) !== undefined ? { name: a.name, value: String(px(a.value)) } : { ...a }))
      // A bare `alt` (a decorative picture) goes out as alt="".
      .map((a) => (a.name === 'alt' && a.value === null ? { name: 'alt', value: '' } : a));
    const fullAt = fullAtOf(getAttr(n, 'full-at'), this.colStack ?? this.ctx.stackAt);
    if (fullAt) {
      this.rule(fullAt, `.mah-fi${fullAt}`, FILL);
      addClass(attrs, `mah-fi${fullAt}`);
    }
    const img: MahElement = { ...n, attrs };
    const pictures = darkSrc ? this.darkPair(img, darkSrc, inline && !block) : [img];
    // `align` on an image is a float in HTML: as a block, it sits in a cell aligned that way (Word too).
    if (!block) return pictures;
    return [el('table', TABLE_ATTRS('100%'), [el('tr', [], [el('td', [{ name: 'align', value: align }], pictures)])])];
  }

  /**
   * The picture for dark mode after the other one: hidden where nothing asks
   * for it (and from Outlook), and the two swapped where an inbox has dark
   * rules. Outlook.com marks what it darkens instead: a text's colour with
   * `data-ogsc`, a background with `data-ogsb`; a picture may be in either only.
   */
  private darkPair(img: MahElement, src: string, inline: boolean): MahNode[] {
    const light: MahElement = { ...img, attrs: img.attrs.map((a) => ({ ...a })) };
    addClass(light.attrs, 'mah-light');
    // (Its id stays on the first: a page has each once.)
    const dark: MahElement = { ...img, attrs: img.attrs.filter((a) => a.name !== 'id').map((a) => (a.name === 'src' ? { name: 'src', value: src } : { ...a })) };
    const cls = inline ? 'mah-darki' : 'mah-dark';
    this.dark.set('.mah-light', { display: 'none' });
    this.dark.set(`.${cls}`, { display: inline ? 'inline' : 'block', 'max-height': 'none', overflow: 'visible' });
    const holder = el(inline ? 'span' : 'div', [{ name: 'class', value: cls }, { name: 'style', value: 'display:none;mso-hide:all;max-height:0;overflow:hidden' }, { name: MARK.hidden, value: null }], [dark]);
    return [light, ...notMso([holder])];
  }

  /** `<blockquote>`: a box (Word ignores a blockquote's margins and indents it its own way). */
  quote(n: MahElement): MahElement {
    const table = this.box({ ...n, name: 'box', attrs: n.attrs.filter((a) => a.name !== 'cite') });
    const td = (table.children[0] as MahElement).children[0] as MahElement;
    addClass(td.attrs, 'mah-quote');
    return table;
  }

  /**
   * A data table (`<table stripe cell-padding lines>`): the cells get the
   * padding, a line under each row and every other body row the stripe
   * colour (on the cells, where Outlook keeps it). Header cells (`<th>`)
   * line up left unless they have an `align`. Anything the author styles wins.
   */
  dataTable(n: MahElement): MahElement {
    const stripe = getAttr(n, 'stripe');
    const pad = getAttr(n, 'cell-padding');
    const lines = getAttr(n, 'lines');
    const attrs = n.attrs.filter((a) => !DATA_TABLE_ATTRS.includes(a.name)).map((a) => ({ ...a }));
    for (const [name, value] of [['cellpadding', '0'], ['cellspacing', '0'], ['border', '0'], ['width', '100%']]) {
      if (!attrs.some((a) => a.name === name)) attrs.push({ name, value });
    }
    const table = el('table', [...attrs, { name: MARK.spacedRow, value: null }], this.nodes(n.children));
    gen(table, 'border-collapse:collapse');
    let loop = false;
    let bodyRow = 0;
    const rows = (list: MahNode[], head: boolean) => {
      for (const c of list) {
        if (c.type === 'directive') loop = true;
        if (!isElement(c)) continue;
        if (c.name === 'thead') rows(c.children, true);
        else if (c.name === 'tbody' || c.name === 'tfoot') rows(c.children, false);
        else if (c.name === 'tr') {
          const cells = c.children.filter(isElement).filter((x) => x.name === 'td' || x.name === 'th');
          const isHead = head || (cells.length > 0 && cells.every((x) => x.name === 'th'));
          const striped = !isHead && stripe && bodyRow++ % 2 === 1;
          for (const cell of cells) {
            const decls: string[] = [];
            if (pad) decls.push(`padding:${pad}`);
            if (lines) decls.push(`border-bottom:${lines}`);
            // A browser centres header cells; `align` on one still places it.
            if (cell.name === 'th' && !getAttr(cell, 'align')) decls.push('text-align:left');
            if (striped) decls.push(`background-color:${stripe}`);
            gen(cell, decls.join(';'));
          }
        }
      }
    };
    rows(table.children, false);
    if (loop && stripe) this.warn('mah/table-velocity', 'Rows a Velocity loop makes all get the same stripe: the compiler only sees the loop once.', n);
    return table;
  }
}

/** Every `href="#name"` in the nodes (links to a place in the email). */
export function anchorLinks(nodes: MahNode[], out = new Set<string>()): Set<string> {
  for (const n of nodes) {
    if (!isElement(n)) continue;
    const href = getAttr(n, 'href');
    if (href && /^#[^\s#]+$/.test(href.trim())) out.add(href.trim().slice(1));
    anchorLinks(n.children, out);
  }
  return out;
}

/**
 * Places a link in the email points to (`<a href="#prices">` → the element
 * with `id="prices"`) also get `<a name="prices"></a>`: Word (classic Outlook)
 * jumps to a named anchor, not to an id.
 */
function addAnchors(nodes: MahNode[]): void {
  const links = anchorLinks(nodes);
  if (!links.size) return;
  const named = (id: string) => el('a', [{ name: 'name', value: id }], []);
  // A block of its own that takes no room (Word would give an empty paragraph a line).
  const holder = (id: string) => el('div', [{ name: 'style', value: 'font-size:0;line-height:0;mso-line-height-rule:exactly' }], [named(id)]);
  const walk = (list: MahNode[]) => {
    for (let k = 0; k < list.length; k++) {
      const n = list[k];
      if (!isElement(n)) continue;
      const id = getAttr(n, 'id');
      if (id && links.has(id) && !(n.name === 'a' && getAttr(n, 'name') === id)) {
        links.delete(id);
        if (VOID_ANCHOR.has(n.name) || !n.children.some((c) => !isBlankText(c))) list.splice(k++, 0, holder(id));
        else if (isBlockContent(n)) n.children.unshift(holder(id));
        else n.children.unshift(named(id));
      }
      walk(n.children);
    }
  };
  walk(nodes);
}

const VOID_ANCHOR = new Set(['img', 'hr', 'br', 'grid', 'menu', 'social', 'video', 'table', 'row', 'btn', 'ul', 'ol']);

/** Split the expanded document into head settings and lowered body content. */
export function lowerDocument(nodes: MahNode[], ctx: Omit<LowerContext, 'stackAt'>): LoweredDocument {
  let list = nodes;
  let lang = 'en';
  let dir: string | undefined;
  const html = list.find((n): n is MahElement => n.type === 'element' && n.name === 'html');
  if (html) {
    lang = getAttr(html, 'lang') || lang;
    dir = getAttr(html, 'dir') || undefined;
    const i = list.indexOf(html);
    list = [...list.slice(0, i), ...html.children, ...list.slice(i + 1)];
  }

  const out: LoweredDocument = {
    title: '',
    preheader: '',
    lang,
    dir,
    width: 600,
    stackAt: 600,
    leading: [],
    styles: [],
    head: [],
    rootAttrs: [],
    body: [],
    generatedCss: [],
  };

  const headEl = list.find((n): n is MahElement => n.type === 'element' && n.name === 'head');
  const bodyEl = list.find((n): n is MahElement => n.type === 'element' && n.name === 'body');

  if (headEl) {
    const headWarn = (code: string, message: string, node: MahElement) =>
      ctx.diagnostics.push({ level: 'warning', code, message, file: ctx.file, ...(ctx.src !== undefined && node.start !== undefined ? lineCol(ctx.src, node.start) : {}) });
    for (const h of headEl.children) {
      // Outlook conditionals and Velocity stay in the head; author notes don't reach the output.
      if (h.type === 'comment') {
        if (isConditional(h.value)) out.head.push(h);
        continue;
      }
      if (h.type === 'directive') {
        out.head.push(h);
        continue;
      }
      if (h.type !== 'element') continue;
      const media = narrowMedia(getAttr(h, 'media'));
      if (h.name === 'title') out.title = h.children.map((c) => (c.type === 'text' ? c.value : '')).join('').trim();
      else if (h.name === 'meta' && getAttr(h, 'name') === 'preheader') out.preheader = getAttr(h, 'content') || '';
      else if (h.name === 'script') headWarn('mah/script', 'Email clients never run <script>; it was left out of the output.', h);
      else if (h.name === 'link' && (getAttr(h, 'rel') || '').toLowerCase() === 'stylesheet') {
        const href = getAttr(h, 'href') || '';
        if (REMOTE.test(href)) {
          // A web font or hosted sheet: passed through, never compiled.
          out.head.push(h);
          headWarn('mah/remote-stylesheet', `${href} is loaded by the client, not inlined; most email clients ignore it.`, h);
        } else out.styles.push({ href, ...(media ? { media } : {}) });
      } else if (h.name === 'style') out.styles.push({ css: h.children.map((c) => (c.type === 'text' ? c.value : '')).join(''), ...(media ? { media } : {}) });
      else out.head.push(h);
    }
  }

  let content: MahNode[];
  if (bodyEl) {
    out.width = px(getAttr(bodyEl, 'width')) ?? out.width;
    out.stackAt = px(getAttr(bodyEl, 'stack-at')) ?? out.stackAt;
    out.rootAttrs = bodyEl.attrs.filter((a) => a.name === 'class' || a.name === 'style');
    // The email's language and direction may sit on <body> (the file has no <html>).
    out.lang = getAttr(bodyEl, 'lang') || out.lang;
    out.dir = getAttr(bodyEl, 'dir') || out.dir;
    out.textColor = getAttr(bodyEl, 'text-color') || undefined;
    out.linkColor = getAttr(bodyEl, 'link-color') || undefined;
    out.linkHover = getAttr(bodyEl, 'link-hover') || undefined;
    const underline = (getAttr(bodyEl, 'link-underline') || '').trim().toLowerCase();
    if (underline === 'none' || underline === 'hover') out.linkUnderline = underline;
    out.trimEnd = hasAttr(bodyEl, 'trim-end');
    if (hasAttr(bodyEl, 'phone-text')) out.phoneText = px(getAttr(bodyEl, 'phone-text')) ?? 16;
    const before = list.slice(0, list.indexOf(bodyEl));
    out.leading = before.filter((n) => n.type === 'directive');
    content = bodyEl.children;
  } else {
    content = list.filter((n) => n !== headEl);
    let k = 0;
    while (k < content.length && (content[k].type === 'directive' || isBlankText(content[k]) || content[k].type === 'declaration')) k++;
    out.leading = content.slice(0, k).filter((n) => n.type === 'directive');
    content = content.slice(k);
  }
  content = content.filter((n) => n.type !== 'declaration');

  addAnchors(content);
  markPositions(content);
  const lowerer = new Lowerer({ ...ctx, stackAt: out.stackAt, width: out.width, trimEnd: out.trimEnd, rtl: isRtl(out.dir, out.lang) });
  if (out.trimEnd && ctx.deviceClasses) lowerer.deviceOnly = ctx.deviceClasses(out.styles);
  if (out.trimEnd && ctx.paintClasses) lowerer.painted = ctx.paintClasses(out.styles);
  lowerer.outer = new Set(content);
  out.body = lowerer.nodes(content);
  out.generatedCss = lowerer.generatedCss();
  out.darkPictures = lowerer.hasDark();
  return out;
}

export interface PreviewOptions {
  width?: number;
  stackAt?: number;
  file?: string;
  rtl?: boolean;
}
const previewer = (o: PreviewOptions) => new Lowerer({ file: o.file || '', diagnostics: [], stackAt: o.stackAt ?? 600, width: o.width ?? 600, rtl: o.rtl });

/** A built-in block lowered for the canvas: its markup with the compiler's styles inline, and its rules. */
function preview(node: MahElement, opts: PreviewOptions): { nodes: MahNode[]; css: CssItem[] } {
  const lowerer = previewer(opts);
  const out = lowerer.nodes([cloneNode(node)]);
  const clean = (list: MahNode[]): MahNode[] =>
    list.flatMap((n): MahNode[] => {
      if (n.type === 'comment') return [];
      if (n.type !== 'element') return [n];
      const gen = getAttr(n, GENERATED_STYLE_ATTR);
      const own = getAttr(n, 'style');
      const attrs = n.attrs.filter((a) => a.name !== GENERATED_STYLE_ATTR && a.name !== 'style');
      const style = printStyle([...parseDecls(gen || ''), ...parseDecls(own || '')]);
      if (style) attrs.push({ name: 'style', value: style });
      const made = { ...n, attrs, children: clean(n.children) };
      if (made.name === 'tr') layColumns(made, opts.width ?? 600, (...r) => lowerer.rule(...r));
      made.children.forEach((c) => isElement(c) && (c.attrs = c.attrs.filter((a) => !a.name.startsWith('data-mah-'))));
      return [made];
    });
  const nodes = clean(out);
  nodes.forEach((n) => isElement(n) && (n.attrs = n.attrs.filter((a) => !a.name.startsWith('data-mah-'))));
  return { nodes, css: lowerer.generatedCss() };
}

/** The rules for phones a built-in block brings along, for the canvas. */
export function primitiveCss(node: MahElement, opts: PreviewOptions = {}): CssItem[] {
  return preview(node, opts).css.filter((it) => it.type === 'at' && !/color-scheme/.test(it.prelude));
}

/**
 * What a built-in block (`<grid>`, `<menu>`, `<social>`, `<video>`) compiles
 * to, for the canvas: its lowered markup with the compiler's styles inline
 * and Outlook's comments left out.
 */
export const primitivePreview = (node: MahElement, opts: PreviewOptions = {}): MahNode[] => preview(node, opts).nodes;
