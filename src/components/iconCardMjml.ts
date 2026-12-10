/**
 * `<mj-icon-card>`: shared layout settings, CSS class names, and canvas
 * markup helpers.
 *
 * Compilation is handled natively by `libs/mjml/mjml-icon-card` as a real
 * MJML `BodyComponent`; this module keeps the constants and canvas preview
 * markup used by `IconCard.ts` and `cardSection.ts`.
 */
export const ICON_CARD_TAG = 'mj-icon-card';

/** Class names in the generated HTML (and the canvas preview). */
export const MJIC = {
  root: 'mjic',
  layout: 'mjic-layout',
  icon: 'mjic-icon',
  body: 'mjic-body',
  stack: 'mjic-stack',
  iconRow: 'mjic-ri',
  bodyRow: 'mjic-rb',
};

export type IconPosition = 'left' | 'right' | 'top' | 'bottom';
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

export const isIconPosition = (value: unknown): value is IconPosition => ['left', 'right', 'top', 'bottom'].includes(value as string);
/** Icon above or below the content (rows, not cells). */
export const isStackedPosition = (position: IconPosition) => position === 'top' || position === 'bottom';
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

const table = (extra = '', inner = '') =>
  `<table role="presentation" border="0" cellpadding="0" cellspacing="0"${extra}><tbody>${inner}</tbody></table>`;

/**
 * The icon cell + content cell table (`iconRows: null` = no icon cell).
 * Each cell holds a table whose `<tbody>` gets the compiled rows; on the
 * canvas, the icon's and the content's own elements.
 */
export function cardLayoutHtml(s: CardSettings, iconRows: string | null, bodyRows: string, iconWidth = 0): string {
  const { position, gap, valign } = s;
  const stacked = isStackedPosition(position);
  const iconTable = iconRows !== null ? table(stacked ? ' width="100%"' : '', iconRows) : '';
  const bodyTable = table(' width="100%"', bodyRows);

  let rows: string;
  const rtl = position === 'right' && iconRows !== null;
  const dir = rtl ? ' dir="ltr"' : '';
  if (stacked) {
    const top = position === 'top';
    const iconRow =
      iconRows !== null ? `<tr class="${MJIC.iconRow}"><td class="${MJIC.icon}" style="padding-${top ? 'bottom' : 'top'}:${gap}px;">${iconTable}</td></tr>` : '';
    const bodyRow = `<tr class="${MJIC.bodyRow}"><td class="${MJIC.body}">${bodyTable}</td></tr>`;
    rows = top ? iconRow + bodyRow : bodyRow + iconRow;
  } else {
    const side = position === 'left' ? 'right' : 'left';
    const iconTd =
      iconRows !== null
        ? `<td class="${MJIC.icon}"${dir} valign="${valign}"${iconWidth ? ` width="${iconWidth}"` : ''} style="vertical-align:${valign};padding-${side}:${gap}px;">${iconTable}</td>`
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
    attrs['border-radius'] && 'overflow:hidden',
  ]
    .filter(Boolean)
    .join(';');
  const rootClass = [MJIC.root, `${MJIC.root}--${position}`, s.stack && !isStackedPosition(position) ? `${MJIC.stack} ${MJIC.root}-g${gap}` : '']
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
const FIT_ICON_CSS = `.${MJIC.icon} td td { display: block; }`;
const STACK_CELLS = `.${MJIC.stack} .${MJIC.layout} > tbody > tr > td { display: block !important; width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; }`;
const stackQuery = (breakpoint: number, rules: string[]) => `@media only screen and (max-width:${breakpoint - 1}px) { ${rules.join(' ')} }`;

/**
 * The export's card CSS for the editor canvas. The canvas frame is as wide
 * as the previewed device, so the media query stacks cards live while the
 * canvas width is dragged. Gaps come from `--mjic-gap` on each card.
 */
export function cardCanvasCss(breakpoint: number): string {
  return `${CARD_CSS} ${FIT_ICON_CSS} ${stackQuery(breakpoint, [STACK_CELLS, `.${MJIC.stack} .${MJIC.icon} { padding-bottom: var(--mjic-gap, 0px) !important; }`])}`;
}
