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
import { MahAttr, MahDiagnostic, MahElement, MahNode, MAH_TAGS, el, getAttr, hasAttr, isBlankText, lineCol } from './ast';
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

export const MARK = {
  box: 'data-mah-box',
  btn: 'data-mah-btn',
  /** A `<section max-width>` that sits outside the content column (value: px). */
  wide: 'data-mah-wide',
};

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
      if (n.type === 'comment' && !/^<!--\s*(\[|<!)/.test(n.value)) continue;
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
        this.warn('mah/content-outside-component', '<content> only has a meaning inside a component file.', n);
        return this.nodes(n.children);
      case 'include':
        return [];
      case 'img':
        return [this.img(n)];
      default:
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
    const gap = px(getAttr(n, 'gap')) ?? 0;
    const noStack = hasAttr(n, 'no-stack');
    const stackAt = px(getAttr(n, 'stack-at')) ?? this.ctx.stackAt;
    const rtl = (getAttr(n, 'dir') || '').toLowerCase() === 'rtl';
    const valignRow = getAttr(n, 'valign') || 'top';
    const width = getAttr(n, 'width');
    const tableAttrs = TABLE_ATTRS(width === 'auto' ? null : width ? String(px(width) ?? width) : '100%');
    const align = getAttr(n, 'align');
    if (align) tableAttrs.push({ name: 'align', value: align });
    if (rtl) tableAttrs.push({ name: 'dir', value: 'rtl' });
    const own = n.attrs.filter((a) => ['class', 'style', 'id'].includes(a.name) || a.name.startsWith('data-') || a.name.startsWith('aria-'));
    const known = new Set(['gap', 'no-stack', 'stack-at', 'dir', 'valign', 'width', 'align', 'class', 'style', 'id']);
    n.attrs.forEach((a) => !known.has(a.name) && !a.name.startsWith('data-') && !a.name.startsWith('aria-') && this.warn('mah/row-attr', `<row> has no ${a.name} attribute.`, n));

    if (!noStack) {
      this.rule(stackAt, `.mah-s${stackAt}`, { display: 'block', width: '100%', 'max-width': '100%', 'box-sizing': 'border-box' });
    }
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
      cells.push(this.col(col, index++, { gap, noStack, stackAt, rtl, valign: valignRow }));
    }
    const table = el('table', [...tableAttrs, ...own], [el('tr', [], cells)]);
    return table;
  }

  col(c: MahElement, index: number, row: { gap: number; noStack: boolean; stackAt: number; rtl: boolean; valign: string }): MahElement {
    const width = getAttr(c, 'width');
    const valign = getAttr(c, 'valign') || row.valign;
    const attrs: MahAttr[] = [];
    const w = width && !/fr$/.test(width) && width !== 'auto' ? (px(width) !== undefined ? String(px(width)) : width) : null;
    if (w) attrs.push({ name: 'width', value: w });
    attrs.push({ name: 'valign', value: valign });
    c.attrs.forEach((a) => !['width', 'valign'].includes(a.name) && attrs.push({ ...a }));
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
        this.rule(row.stackAt, `.mah-s${row.stackAt}.${cls}`, { [`padding-${side}`]: '0', 'padding-top': `${row.gap}px` });
      }
    }
    if (!row.noStack) classes.unshift(`mah-s${row.stackAt}`);
    addClass(attrs, ...classes);
    const td = el('td', attrs, this.nodes(c.children));
    gen(td, decls.join(';'));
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
    for (const h of headEl.children) {
      if (h.type !== 'element') continue;
      if (h.name === 'title') out.title = h.children.map((c) => (c.type === 'text' ? c.value : '')).join('').trim();
      else if (h.name === 'meta' && getAttr(h, 'name') === 'preheader') out.preheader = getAttr(h, 'content') || '';
      else if (h.name === 'link' && (getAttr(h, 'rel') || '').toLowerCase() === 'stylesheet') out.styles.push({ href: getAttr(h, 'href') || '' });
      else if (h.name === 'style') out.styles.push({ css: h.children.map((c) => (c.type === 'text' ? c.value : '')).join('') });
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
