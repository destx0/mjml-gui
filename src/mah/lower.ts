/**
 * Lowering: the .mah layout tags become email HTML.
 *
 * - `<section>`, `<box>`  → one table (`table > tr > td`); the author's class
 *   and style go on the td.
 * - `<row>` / `<col>`     → one table, one td per column; gap is padding on all
 *   but the first; stacking uses shared generated classes.
 * - `<btn>`               → one-cell table with the link (finished in post.ts).
 * - `main`, `header`, `footer`, `article`… → `div`.
 *
 * Everything else passes through. Compiler declarations go in a temporary
 * attribute so the inliner can rank them below the author's own `style`.
 */
import { MahAttr, MahDiagnostic, MahElement, MahNode, MAH_TAGS, el, getAttr, hasAttr, isBlankText, isComponentTag, lineCol } from './ast';
import { CssItem, Decl, GENERATED_STYLE_ATTR } from './css';

export interface LowerContext {
  file: string;
  src?: string;
  diagnostics: MahDiagnostic[];
  /** Default stack width for rows, px. */
  stackAt: number;
}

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
  body: MahNode[];
  generatedCss: CssItem[];
}

export { px };

export const MARK = {
  box: 'data-mah-box',
  btn: 'data-mah-btn',
  /** A `<section max-width>` that sits outside the content column (value: px). */
  wide: 'data-mah-wide',
};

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

export interface RowInfo {
  gap: number;
  noStack: boolean;
  stackAt: number;
  rtl: boolean;
  valign: string;
}

export interface MediaRule {
  bp: number;
  selector: string;
  decls: Record<string, string>;
}

const ROW_ATTRS = new Set(['gap', 'no-stack', 'stack-at', 'dir', 'valign', 'width', 'align', 'class', 'style', 'id']);

const attrOf = (attrs: MahAttr[], name: string) => attrs.find((a) => a.name === name)?.value;

/** A row's layout settings (shared by the compiler and the editor canvas). */
export function rowInfo(attrs: MahAttr[], defaultStackAt: number): RowInfo {
  return {
    gap: px(attrOf(attrs, 'gap')) ?? 0,
    noStack: attrs.some((a) => a.name === 'no-stack'),
    stackAt: px(attrOf(attrs, 'stack-at')) ?? defaultStackAt,
    rtl: (attrOf(attrs, 'dir') || '').toLowerCase() === 'rtl',
    valign: attrOf(attrs, 'valign') || 'top',
  };
}

/** The row's `<table>` attributes, and the author attributes it keeps. */
export function rowTable(attrs: MahAttr[], info: RowInfo): { tableAttrs: MahAttr[]; own: MahAttr[] } {
  const width = attrOf(attrs, 'width');
  const tableAttrs = TABLE_ATTRS(width === 'auto' ? null : width ? String(px(width) ?? width) : '100%');
  const align = attrOf(attrs, 'align');
  if (align) tableAttrs.push({ name: 'align', value: align });
  if (info.rtl) tableAttrs.push({ name: 'dir', value: 'rtl' });
  const own = attrs.filter((a) => ['class', 'style', 'id'].includes(a.name) || a.name.startsWith('data-') || a.name.startsWith('aria-'));
  return { tableAttrs, own };
}

/** The media rule that stacks a row's cells. */
export function stackRules(info: RowInfo): MediaRule[] {
  if (info.noStack) return [];
  return [{ bp: info.stackAt, selector: `.mah-s${info.stackAt}`, decls: { display: 'block', width: '100%', 'max-width': '100%', 'box-sizing': 'border-box' } }];
}

/** One `<col>` as a `<td>`: attributes, generated style, and its media rules. */
export function colCell(colAttrs: MahAttr[], index: number, row: RowInfo): { attrs: MahAttr[]; style: string; rules: MediaRule[] } {
  const width = attrOf(colAttrs, 'width');
  const valign = attrOf(colAttrs, 'valign') || row.valign;
  const attrs: MahAttr[] = [];
  const rules: MediaRule[] = [];
  const w = width && !/fr$/.test(width) && width !== 'auto' ? (px(width) !== undefined ? String(px(width)) : width) : null;
  if (w) attrs.push({ name: 'width', value: w });
  attrs.push({ name: 'valign', value: valign });
  colAttrs.forEach((a) => !['width', 'valign'].includes(a.name) && attrs.push({ ...a }));
  if (row.rtl) attrs.push({ name: 'dir', value: 'ltr' });
  const classes: string[] = [];
  const decls: string[] = [`vertical-align:${valign}`];
  if (w) decls.push(`width:${/%$/.test(w) ? w : w + 'px'}`);
  if (index > 0 && row.gap) {
    const side = row.rtl ? 'right' : 'left';
    decls.push(`padding-${side}:${row.gap}px`);
    if (!row.noStack) {
      const cls = `mah-g${row.rtl ? 'r' : ''}${row.gap}`;
      classes.push(cls);
      rules.push({ bp: row.stackAt, selector: `.mah-s${row.stackAt}.${cls}`, decls: { [`padding-${side}`]: '0', 'padding-top': `${row.gap}px` } });
    }
  }
  if (!row.noStack) classes.unshift(`mah-s${row.stackAt}`);
  addClass(attrs, ...classes);
  return { attrs, style: decls.join(';'), rules };
}

class Lowerer {
  private media = new Map<number, Map<string, Decl[]>>();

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

  generatedCss(): CssItem[] {
    return Array.from(this.media.keys())
      .sort((a, b) => b - a)
      .map((bp) => ({
        type: 'at' as const,
        name: 'media',
        prelude: `(max-width: ${bp}px)`,
        rules: Array.from(this.media.get(bp)!).map(([selector, decls]) => ({ type: 'rule' as const, selector, decls })),
      }));
  }

  nodes(list: MahNode[]): MahNode[] {
    const out: MahNode[] = [];
    for (const n of list) {
      // Author notes stay in the source; Outlook conditionals stay in the output.
      if (n.type === 'comment' && !isConditional(n.value)) continue;
      if (n.type !== 'element') {
        out.push(n);
        continue;
      }
      out.push(...this.element(n));
    }
    return out;
  }

  element(n: MahElement): MahNode[] {
    switch (n.name) {
      case 'section':
      case 'box':
        return [this.box(n)];
      case 'row':
        return [this.row(n)];
      case 'col':
        this.warn('mah/col-outside-row', '<col> belongs inside a <row>; rendered as a div.', n);
        return [{ ...n, name: 'div', children: this.nodes(n.children) }];
      case 'btn':
        return [this.btn(n)];
      case 'content':
        // In a component file it shows its fallback (what callers see when they fill nothing).
        if (!isComponentPath(this.ctx.file)) this.warn('mah/content-outside-component', '<content> only has a meaning inside a component file.', n);
        return this.nodes(n.children);
      case 'include':
        return [];
      case 'img':
        return [this.img(n)];
      case 'script':
        this.warn('mah/script', 'Email clients never run <script>; it was left out of the output.', n);
        return [];
      default:
        // A component use that didn't expand (reported already).
        if (isComponentTag(n.name)) return [];
        if (BLOCKISH_TO_DIV.has(n.name)) return [{ ...n, name: 'div', children: this.nodes(n.children) }];
        if (n.name.includes('-') && !MAH_TAGS.has(n.name)) this.warn('mah/unknown-tag', `<${n.name}> is not an email tag; passed through as is.`, n);
        return [{ ...n, children: this.nodes(n.children) }];
    }
  }

  /** `<section>` / `<box>`: table > tr > td, author class/style on the td. */
  box(n: MahElement): MahElement {
    const width = getAttr(n, 'width');
    const align = getAttr(n, 'align');
    const tableAttrs = TABLE_ATTRS(n.name === 'box' && width ? String(px(width) ?? width) : '100%');
    if (n.name === 'box' && width && align) tableAttrs.push({ name: 'align', value: align });
    const id = getAttr(n, 'id');
    if (id) tableAttrs.push({ name: 'id', value: id });
    const tdAttrs = n.attrs.filter((a) => !['width', 'id', 'max-width'].includes(a.name) && !(n.name === 'box' && width && a.name === 'align'));
    const td = el('td', tdAttrs, this.nodes(n.children));
    const table = el('table', [...tableAttrs, { name: MARK.box, value: null }], [el('tr', [], [td])]);
    const wide = px(getAttr(n, 'max-width'));
    if (n.name === 'section' && wide !== undefined) table.attrs.push({ name: MARK.wide, value: String(wide) });
    else if (getAttr(n, 'max-width') !== undefined) this.warn('mah/max-width', 'max-width (px) only applies to a top-level <section>.', n);
    if (n.name === 'box' && width && px(width) !== undefined) gen(table, `width:${px(width)}px;max-width:100%`);
    return table;
  }

  row(n: MahElement): MahElement {
    const info = rowInfo(n.attrs, this.ctx.stackAt);
    const { tableAttrs, own } = rowTable(n.attrs, info);
    n.attrs.forEach((a) => !ROW_ATTRS.has(a.name) && !a.name.startsWith('data-') && !a.name.startsWith('aria-') && this.warn('mah/row-attr', `<row> has no ${a.name} attribute.`, n));
    stackRules(info).forEach((r) => this.rule(r.bp, r.selector, r.decls));
    const cells: MahNode[] = [];
    let index = 0;
    for (const c of n.children) {
      if (isBlankText(c)) continue;
      if (c.type !== 'element') {
        cells.push(c);
        continue;
      }
      if (c.name !== 'col') {
        this.warn('mah/row-child', `<row> holds <col> elements; <${c.name}> was put in a column of its own.`, c);
      }
      const col = c.name === 'col' ? c : el('col', [], [c]);
      cells.push(this.col(col, index++, info));
    }
    const table = el('table', [...tableAttrs, ...own], [el('tr', [], cells)]);
    return table;
  }

  col(c: MahElement, index: number, row: RowInfo): MahElement {
    const cell = colCell(c.attrs, index, row);
    cell.rules.forEach((r) => this.rule(r.bp, r.selector, r.decls));
    const td = el('td', cell.attrs, this.nodes(c.children));
    gen(td, cell.style);
    return td;
  }

  btn(n: MahElement): MahElement {
    const width = px(getAttr(n, 'width'));
    const align = getAttr(n, 'align');
    const fullAt = px(getAttr(n, 'full-at'));
    const tableAttrs = TABLE_ATTRS(width ? String(width) : null);
    if (align) tableAttrs.push({ name: 'align', value: align });
    const tclass: MahAttr[] = [];
    addClass(tclass, 'mah-btn', fullAt ? `mah-full-${fullAt}` : '');
    if (fullAt) {
      this.rule(fullAt, `.mah-full-${fullAt}`, { width: '100%' });
      this.rule(fullAt, `.mah-full-${fullAt} a`, { display: 'block' });
    }
    const aAttrs = n.attrs.filter((a) => !['width', 'align', 'full-at'].includes(a.name));
    if (!hasAttr(n, 'href')) this.warn('mah/btn-href', '<btn> has no href.', n);
    const a = el('a', aAttrs, this.nodes(n.children));
    gen(a, `display:${width ? 'block' : 'inline-block'};text-decoration:none;text-align:center`);
    const td = el('td', [{ name: 'align', value: 'center' }], [a]);
    return el('table', [...tableAttrs, ...tclass, { name: MARK.btn, value: width ? String(width) : null }], [el('tr', [], [td])]);
  }

  img(n: MahElement): MahElement {
    const attrs = n.attrs.map((a) => (a.name === 'width' || a.name === 'height') && px(a.value) !== undefined ? { name: a.name, value: String(px(a.value)) } : { ...a });
    return { ...n, attrs };
  }
}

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

  const lowerer = new Lowerer({ ...ctx, stackAt: out.stackAt });
  out.body = lowerer.nodes(content);
  out.generatedCss = lowerer.generatedCss();
  return out;
}
