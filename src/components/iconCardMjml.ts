/**
 * `<mj-icon-card>`: a custom MJML component compiled to plain email HTML.
 *
 * ```xml
 * <mj-icon-card icon-position="left" gap="16px" vertical-align="middle">
 *   <mj-image src="icon.png" width="48px" padding="0" />   <!-- the icon -->
 *   <mj-text>Title</mj-text>                              <!-- the content -->
 *   <mj-text>Description</mj-text>
 * </mj-icon-card>
 * ```
 *
 * The first child, when it's an `mj-image`, is the icon; everything else is
 * the content. It lives in an `mj-column` (or `mj-hero`) like `mj-text`.
 *
 * mjml-browser can't register components, so cards are expanded right
 * before compiling: their children are compiled by MJML itself (one extra
 * pass for all cards), then wrapped in a two-cell table — the icon cell
 * shrinks to the icon, the content cell takes the rest. That's a fixed-size
 * icon with fluid text in every client, Outlook included, with no CSS calc.
 * The editor canvas renders the same table (`cardCellHtml` +
 * `cardLayoutHtml`) with the live child elements in its two cells.
 *
 * The expansion keeps the line count, so MJML error line numbers stay right.
 */
import { MjmlNode, findMjml, scanMjml } from '../mjmlScan';

export const ICON_CARD_TAG = 'mj-icon-card';

/** Class names in the generated HTML (and the canvas preview). */
export const MJIC = {
  root: 'mjic',
  layout: 'mjic-layout',
  icon: 'mjic-icon',
  body: 'mjic-body',
  stack: 'mjic-stack',
};

export type IconPosition = 'left' | 'right' | 'top';
export type CardVAlign = 'top' | 'middle' | 'bottom';

export const ICON_CARD_DEFAULTS = {
  'icon-position': 'left' as IconPosition,
  gap: '16px',
  'vertical-align': 'middle' as CardVAlign,
  'stack-on-mobile': 'false',
  padding: '10px 25px',
  'inner-padding': '0px',
};

/** Icon width used when the icon image has no explicit width. */
export const DEFAULT_ICON_WIDTH = 48;
const DEFAULT_BODY_WIDTH = 600;
const DEFAULT_MOBILE_BREAKPOINT = 480;
/** mj-image's own default padding (MJML). */
const IMAGE_DEFAULT_PADDING = '10px 25px';

type Box = { top: number; right: number; bottom: number; left: number };

export const toPx = (value: unknown, fallback = 0): number => {
  const num = parseFloat(String(value ?? ''));
  return isFinite(num) ? num : fallback;
};

/** CSS shorthand → box (px). */
export function parseBox(value: unknown): Box {
  const parts = String(value ?? '').trim().split(/\s+/).filter(Boolean).map((p) => toPx(p));
  const [top = 0, right = top, bottom = top, left = right] = parts;
  return { top, right, bottom, left };
}

/** Padding box from a shorthand plus `prefix-top/right/…` longhands (longhands win, like MJML). */
export function paddingBox(attrs: Record<string, string>, fallback: string, prefix = 'padding'): Box {
  const box = parseBox(attrs[prefix] ?? fallback);
  (['top', 'right', 'bottom', 'left'] as const).forEach((side) => {
    const longhand = attrs[`${prefix}-${side}`];
    if (longhand !== undefined && longhand !== '') box[side] = toPx(longhand);
  });
  return box;
}

const boxCss = (box: Box) => `${box.top}px ${box.right}px ${box.bottom}px ${box.left}px`;

const esc = (value: string) => String(value).replace(/"/g, '&quot;').replace(/[<>]/g, '');

export const isIconPosition = (value: unknown): value is IconPosition => ['left', 'right', 'top'].includes(value as string);
export const isCardVAlign = (value: unknown): value is CardVAlign => ['top', 'middle', 'bottom'].includes(value as string);

export interface CardSettings {
  position: IconPosition;
  gap: number;
  valign: CardVAlign;
  stack: boolean;
  padding: Box;
  innerPadding: Box;
}

/** Card settings from its MJML attributes (defaults applied). */
export function cardSettings(attrs: Record<string, string>): CardSettings {
  const a = { ...ICON_CARD_DEFAULTS, ...attrs } as Record<string, string>;
  return {
    position: isIconPosition(a['icon-position']) ? a['icon-position'] : 'left',
    gap: Math.max(0, Math.round(toPx(a.gap, 16))),
    valign: isCardVAlign(a['vertical-align']) ? a['vertical-align'] : 'middle',
    stack: a['stack-on-mobile'] === 'true',
    padding: paddingBox(attrs, ICON_CARD_DEFAULTS.padding),
    innerPadding: paddingBox(attrs, ICON_CARD_DEFAULTS['inner-padding'], 'inner-padding'),
  };
}

/** Horizontal room an icon image takes: its width plus its own side paddings. */
export function iconBoxWidth(iconAttrs: Record<string, string>): number {
  const pad = paddingBox(iconAttrs, IMAGE_DEFAULT_PADDING);
  return Math.round(toPx(iconAttrs.width, DEFAULT_ICON_WIDTH) + pad.left + pad.right);
}

/** Best-effort width (px) available to the children of `node`'s parent column. */
function containerWidth(node: MjmlNode, bodyWidth: number): number {
  const column = node.parent;
  if (!column) return bodyWidth;
  if (column.tag === 'mj-hero') return bodyWidth;
  let width = bodyWidth;
  const section = column.parent;
  if (section) {
    const siblings = section.children.filter((c) => c.tag === 'mj-column');
    const sectionParent = section.tag === 'mj-group' ? section.parent : section;
    const sectionPad = sectionParent ? paddingBox(sectionParent.attrs, '20px 0') : parseBox(0);
    const inner = bodyWidth - sectionPad.left - sectionPad.right;
    const own = column.attrs.width;
    if (own && /px$/.test(own.trim())) width = toPx(own);
    else if (own && /%$/.test(own.trim())) width = (inner * toPx(own)) / 100;
    else width = inner / Math.max(siblings.length, 1);
  }
  const colPad = paddingBox(column.attrs, '0');
  return Math.max(Math.round(width - colPad.left - colPad.right), 40);
}

/** Tablet breakpoint (mobile max = this − 1) from the editor meta or `<mj-breakpoint>`. */
function mobileBreakpoint(src: string, roots: MjmlNode[]): number {
  const meta = /grapesjs-mjml:responsive\s+(\{[\s\S]*?\})\s*\*\//.exec(src);
  if (meta) {
    try {
      const tablet = toPx(JSON.parse(meta[1])?.breakpoints?.tablet);
      if (tablet > 0) return tablet;
    } catch {
      // malformed meta — fall through
    }
  }
  const bp = findMjml(roots, (n) => n.tag === 'mj-breakpoint')[0];
  const width = bp ? toPx(bp.attrs.width) : 0;
  return width > 0 ? width : DEFAULT_MOBILE_BREAKPOINT;
}

const table = (extra = '', inner = '') =>
  `<table role="presentation" border="0" cellpadding="0" cellspacing="0"${extra}><tbody>${inner}</tbody></table>`;

/**
 * The icon cell + content cell table (`iconRows: null` = no icon cell).
 * Each cell holds a table whose `<tbody>` gets the compiled rows; on the
 * canvas, the icon's and the content's own elements.
 */
export function cardLayoutHtml(s: CardSettings, iconRows: string | null, bodyRows: string, iconWidth = 0): string {
  const { position, gap, valign } = s;
  const iconTable = iconRows !== null ? table(position === 'top' ? ' width="100%"' : '', iconRows) : '';
  const bodyTable = table(' width="100%"', bodyRows);

  let rows: string;
  // Icon on the right: the icon cell still comes first, in a right-to-left
  // table (cells back to left-to-right), so stacked on mobile the icon is
  // on top like the other layouts.
  const rtl = position === 'right' && iconRows !== null;
  const dir = rtl ? ' dir="ltr"' : '';
  if (position === 'top') {
    const iconRow = iconRows !== null ? `<tr><td class="${MJIC.icon}" style="padding-bottom:${gap}px;">${iconTable}</td></tr>` : '';
    rows = `${iconRow}<tr><td class="${MJIC.body}">${bodyTable}</td></tr>`;
  } else {
    const side = position === 'left' ? 'right' : 'left';
    const iconTd =
      iconRows !== null
        ? // `width` is for Outlook (no media queries); everywhere else the cell is
          // `auto` (see CARD_CSS) and shrinks to the icon, so per-breakpoint icon
          // sizes (media queries on the image) resize it too.
          `<td class="${MJIC.icon}"${dir} valign="${valign}"${iconWidth ? ` width="${iconWidth}"` : ''} style="vertical-align:${valign};padding-${side}:${gap}px;">${iconTable}</td>`
        : '';
    const bodyTd = `<td class="${MJIC.body}"${dir} valign="${valign}" width="100%" style="vertical-align:${valign};width:100%;">${bodyTable}</td>`;
    rows = `<tr>${iconTd}${bodyTd}</tr>`;
  }
  return `<table class="${MJIC.layout}"${rtl ? ' dir="rtl"' : ''} role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tbody>${rows}</tbody></table>`;
}

/** Card wrapper HTML around already-compiled icon / content rows. */
export function cardHtml(attrs: Record<string, string>, iconRows: string | null, bodyRows: string, iconWidth = 0): string {
  return `<tr>${cardCellHtml(attrs, cardLayoutHtml(cardSettings(attrs), iconRows, bodyRows, iconWidth))}</tr>`;
}

/** The card's cell in its column (padding, box, inner padding) around `layout`. */
export function cardCellHtml(attrs: Record<string, string>, layout: string): string {
  const s = cardSettings(attrs);
  const { position, gap } = s;
  const boxStyle = [
    'border-collapse:separate',
    attrs['background-color'] && `background-color:${esc(attrs['background-color'])}`,
    attrs.border && `border:${esc(attrs.border)}`,
    attrs['border-radius'] && `border-radius:${esc(attrs['border-radius'])}`,
  ]
    .filter(Boolean)
    .join(';');
  const rootClass = [MJIC.root, `${MJIC.root}--${position}`, s.stack && position !== 'top' ? `${MJIC.stack} ${MJIC.root}-g${gap}` : '']
    .filter(Boolean)
    .join(' ');
  const wrapperStyle = [
    'font-size:0px',
    `padding:${boxCss(s.padding)}`,
    'word-break:break-word',
    attrs['container-background-color'] && `background:${esc(attrs['container-background-color'])}`,
  ]
    .filter(Boolean)
    .join(';');
  const cssClass = attrs['css-class'] ? ` class="${esc(attrs['css-class'])}"` : '';

  return (
    `<td align="left"${cssClass} style="${wrapperStyle};">` +
    `<table class="${rootClass}" role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="${boxStyle};"><tbody><tr>` +
    `<td style="padding:${boxCss(s.innerPadding)};">${layout}</td></tr></tbody></table></td>`
  );
}

/** Clients with media query support size the icon cell from the icon itself. */
const CARD_CSS = `@media screen { .${MJIC.root} .${MJIC.icon} { width: auto !important; } }`;

/**
 * MJML sizes an image as `width:100%` inside a `width:Npx` cell. Such an
 * image has no minimum width, so next to the `width:100%` content cell the
 * icon cell collapsed to nothing (no icon in Chrome / Apple Mail). As a
 * block, the image's cell keeps its width, including per-breakpoint widths.
 * Inline in the export (works without `<style>`), a rule on the canvas.
 */
const fitIconRows = (rows: string) => rows.replace(/(<td\b[^>]*\bstyle=")(width:[\d.]+px;)/, '$1$2display:block;');
const FIT_ICON_CSS = `.${MJIC.icon} td td { display: block; }`;

const STACK_CELLS = `.${MJIC.stack} .${MJIC.layout} > tbody > tr > td { display: block !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; }`;
const stackQuery = (breakpoint: number, rules: string[]) => `@media only screen and (max-width:${breakpoint - 1}px) { ${rules.join(' ')} }`;

/** Media query stacking side-by-side cards below the tablet breakpoint. */
function stackCss(gaps: number[], breakpoint: number): string {
  if (!gaps.length) return '';
  return stackQuery(breakpoint, [
    STACK_CELLS,
    ...Array.from(new Set(gaps)).map((gap) => `.${MJIC.stack}.${MJIC.root}-g${gap} .${MJIC.icon} { padding-bottom: ${gap}px !important; }`),
  ]);
}

/**
 * The export's card CSS for the editor canvas. The canvas frame is as wide
 * as the previewed device, so the media query stacks cards live while the
 * canvas width is dragged. Gaps come from `--mjic-gap` on each card.
 */
export function cardCanvasCss(breakpoint: number): string {
  return `${CARD_CSS} ${FIT_ICON_CSS} ${stackQuery(breakpoint, [STACK_CELLS, `.${MJIC.stack} .${MJIC.icon} { padding-bottom: var(--mjic-gap, 0px) !important; }`])}`;
}

type Compile = (mjml: string) => { html: string };

const marker = (i: number, name: string) => `mjic:${i}:${name}`;
const rawMarker = (i: number, name: string) => `<mj-raw><!--${marker(i, name)}--></mj-raw>`;

function between(html: string, i: number, from: string, to: string): string {
  const a = `<!--${marker(i, from)}-->`;
  const b = `<!--${marker(i, to)}-->`;
  const start = html.indexOf(a);
  const end = html.indexOf(b);
  return start >= 0 && end > start ? html.slice(start + a.length, end) : '';
}

/** Keep the replaced source's line count (MJML reports errors by line). */
function keepLines(original: string, replacement: string): string {
  const lines = (original.match(/\n/g) || []).length;
  return replacement.replace(/\n/g, ' ') + '\n'.repeat(lines);
}

/**
 * Replace every `<mj-icon-card>` in `src` with standard MJML (`<mj-raw>`
 * holding the compiled card). Sources without cards are returned as is.
 */
export function expandIconCards(src: string, compile: Compile): string {
  if (typeof src !== 'string' || src.indexOf(`<${ICON_CARD_TAG}`) < 0) return src;
  const roots = scanMjml(src);
  // Outermost cards only (cards can't nest; inner ones are left alone).
  const cards = findMjml(roots, (n) => n.tag === ICON_CARD_TAG && !hasCardAncestor(n));
  if (!cards.length) return src;

  const body = findMjml(roots, (n) => n.tag === 'mj-body')[0];
  const bodyWidth = toPx(body?.attrs.width, DEFAULT_BODY_WIDTH) || DEFAULT_BODY_WIDTH;
  const head = findMjml(roots, (n) => n.tag === 'mj-head')[0];
  const headSrc = head ? src.slice(head.start, head.end) : '';

  // Split each card into icon + content sources.
  const parts = cards.map((card) => {
    const [first, ...rest] = card.children;
    const icon = first && first.tag === 'mj-image' ? first : null;
    const content = icon ? rest : card.children;
    const s = cardSettings(card.attrs);
    const iconAttrs = icon ? icon.attrs : {};
    const iconBox = icon ? iconBoxWidth(iconAttrs) : 0;
    const outer = containerWidth(card, bodyWidth);
    const side = s.position === 'top' ? 0 : iconBox + (icon ? s.gap : 0);
    const contentWidth = Math.max(
      Math.round(outer - s.padding.left - s.padding.right - s.innerPadding.left - s.innerPadding.right - side),
      40,
    );
    return {
      card,
      iconSrc: icon ? src.slice(icon.start, icon.end) : '',
      iconWidth: Math.max(iconBox, 1),
      contentSrc: content.map((n) => src.slice(n.start, n.end)).join(''),
      contentWidth,
      hasIcon: !!icon,
      hasContent: content.length > 0,
    };
  });

  // One MJML pass compiles every card's children at their real widths.
  let compiled = '';
  if (parts.some((p) => p.hasIcon || p.hasContent)) {
    const maxWidth = Math.max(bodyWidth, ...parts.map((p) => Math.max(p.iconWidth, p.contentWidth)));
    const sections = parts
      .map(
        (p, i) =>
          `<mj-section padding="0"><mj-column width="${p.iconWidth}px">${rawMarker(i, 'is')}${p.iconSrc}${rawMarker(i, 'ie')}</mj-column></mj-section>` +
          `<mj-section padding="0"><mj-column width="${p.contentWidth}px">${rawMarker(i, 'bs')}${p.contentSrc}${rawMarker(i, 'be')}</mj-column></mj-section>`,
      )
      .join('');
    try {
      compiled = compile(`<mjml>${headSrc}<mj-body width="${maxWidth}px">${sections}</mj-body></mjml>`).html || '';
    } catch {
      compiled = '';
    }
  }

  let out = src;
  const stackGaps: number[] = [];
  // Replace from the end so earlier offsets stay valid.
  parts
    .map((p, i) => ({ ...p, i }))
    .reverse()
    .forEach(({ card, i, hasIcon, iconWidth }) => {
      const s = cardSettings(card.attrs);
      if (s.stack && s.position !== 'top') stackGaps.push(s.gap);
      const iconRows = hasIcon ? fitIconRows(between(compiled, i, 'is', 'ie')) : null;
      const bodyRows = between(compiled, i, 'bs', 'be');
      const html = cardHtml(card.attrs, iconRows, bodyRows, hasIcon ? iconWidth : 0);
      const original = src.slice(card.start, card.end);
      out = out.slice(0, card.start) + keepLines(original, `<mj-raw>${html}</mj-raw>`) + out.slice(card.end);
    });

  const css = [CARD_CSS, stackCss(stackGaps, mobileBreakpoint(src, roots))].filter(Boolean).join(' ');
  out = injectHeadStyle(out, css);
  return out;
}

function hasCardAncestor(node: MjmlNode): boolean {
  for (let p = node.parent; p; p = p.parent) if (p.tag === ICON_CARD_TAG) return true;
  return false;
}

/** Add `<mj-style>` to the document head (creating the head if needed), on the same line. */
function injectHeadStyle(src: string, css: string): string {
  const style = `<mj-style>${css}</mj-style>`;
  const headClose = src.search(/<\/mj-head\s*>/i);
  if (headClose >= 0) return src.slice(0, headClose) + style + src.slice(headClose);
  const open = /<mjml\b[^>]*>/i.exec(src);
  if (!open) return src;
  const at = open.index + open[0].length;
  return `${src.slice(0, at)}<mj-head>${style}</mj-head>${src.slice(at)}`;
}
