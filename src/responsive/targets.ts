/**
 * Where responsive overrides land in MJML's compiled HTML.
 *
 * MJML puts `css-class` on a component's outer wrapper (the `<td>` around a
 * column child, the outer `<div>` of a section/column), while the inline
 * styles to beat sit on inner elements. For every supported attribute we
 * list the selectors (relative to that wrapper, `&`) and the CSS property
 * to override there. Attributes missing from a map can't be overridden per
 * breakpoint and are hidden from the Style Manager in Tablet/Desktop mode.
 */
export interface CssTarget {
  /** Selectors relative to the wrapper; `&` is the wrapper itself. */
  selectors: string[];
  /** CSS property to set. Defaults to the MJML attribute name. */
  property?: string;
  /** Fixed value to set instead of the attribute's (e.g. `width: 100%` on a button's link). */
  value?: string;
  /** Value per attribute value (e.g. an image's `align` → its margins); others are skipped. */
  map?: Record<string, string>;
}

export type AttributeTargets = Record<string, CssTarget[]>;

const on = (selectors: string | string[], property?: string, value?: string | Record<string, string>): CssTarget => ({
  selectors: Array.isArray(selectors) ? selectors : [selectors],
  property,
  ...(typeof value === 'string' ? { value } : value ? { map: value } : {}),
});

const each = (attrs: string[], target: (attr: string) => CssTarget[]): AttributeTargets =>
  Object.fromEntries(attrs.map((attr) => [attr, target(attr)]));

const PADDINGS = ['padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left'];
const FONT = ['font-size', 'font-family', 'font-weight', 'font-style', 'color', 'line-height', 'letter-spacing'];
const TEXT_DECOR = ['text-decoration', 'text-transform'];

/** Every column child (text, button, image…) shares the wrapping `<td>`. */
const columnChild: AttributeTargets = {
  ...each(PADDINGS, () => [on('&')]),
  'container-background-color': [on('&', 'background-color')],
};

const BUTTON_LINK = ['& td > a', '& td > p'];
/**
 * A section column (`div&`): its own table (the gutter table when it has
 * padding) and the padded gutter cell. A column inside a row is that row's
 * cell (`td&`), which holds padding and fill itself.
 */
const COLUMN_TABLE = ['div& > table', 'td&'];
const COLUMN_GUTTER = ['div& > table > tbody > tr > td', 'td&'];
/** The inner table inside the gutter (directly, or in the rounded clipping div). */
const COLUMN_INNER = ['div& > table > tbody > tr > td > table', 'div& > table > tbody > tr > td > div > table'];
const BUTTON_CELL = '& td[bgcolor]';
const SECTION_CELL = '& > table > tbody > tr > td';
/** Icon card and row: the box table inside the column cell, and its padded cell. */
const BOX = '& > table';
const BOX_CELL = '& > table > tbody > tr > td';
/** A social element's icon box: the table and cell sized to the icon. */
const SOCIAL_BOX = '& > table > tbody > tr > td > table';
const SOCIAL_CELL = '& > table > tbody > tr > td > table > tbody > tr > td';

export const RESPONSIVE_TARGETS: Record<string, AttributeTargets> = {
  'mj-text': {
    ...columnChild,
    ...each([...FONT, ...TEXT_DECOR], () => [on('& > div')]),
    align: [on('& > div', 'text-align')],
    // e.g. a taller hero text on Tablet.
    height: [on('& > div')],
  },
  'mj-button': {
    ...columnChild,
    ...each([...FONT, ...TEXT_DECOR], () => [on(BUTTON_LINK)]),
    'background-color': [on([BUTTON_CELL, ...BUTTON_LINK])],
    'border-radius': [on([BUTTON_CELL, ...BUTTON_LINK])],
    border: [on(BUTTON_CELL)],
    // The button table sits in the cell's `align`: margins move it.
    align: [
      on('& > table', 'margin-left', { left: '0', center: 'auto', right: 'auto' }),
      on('& > table', 'margin-right', { left: 'auto', center: 'auto', right: '0' }),
    ],
    'inner-padding': [on(BUTTON_LINK, 'padding')],
    // MJML also fixes the link's width (width minus padding): let it fill the button.
    width: [on('& > table'), on(BUTTON_LINK, 'width', '100%'), on(BUTTON_LINK, 'box-sizing', 'border-box')],
    height: [on(BUTTON_CELL)],
  },
  'mj-image': {
    ...columnChild,
    width: [on('& > table'), on('& > table > tbody > tr > td')],
    // Caps a fluid (`100%`) width on a tier.
    'max-width': [on('& > table'), on('& > table > tbody > tr > td')],
    align: [
      on('& > table', 'margin-left', { left: '0', center: 'auto', right: 'auto' }),
      on('& > table', 'margin-right', { left: 'auto', center: 'auto', right: '0' }),
    ],
    height: [on('& img')],
    'border-radius': [on('& img')],
  },
  'mj-divider': {
    ...columnChild,
    width: [on('& > p')],
    'border-width': [on('& > p', 'border-top-width')],
    'border-style': [on('& > p', 'border-top-style')],
    'border-color': [on('& > p', 'border-top-color')],
  },
  'mj-spacer': {
    'container-background-color': columnChild['container-background-color'],
    height: [on('& > div'), on('& > div', 'line-height')],
  },
  'mj-table': {
    ...columnChild,
    ...each(['font-size', 'font-family', 'font-weight', 'font-style', 'color', 'line-height', 'letter-spacing'], () => [
      on('& > table'),
    ]),
  },
  'mj-body': {
    // The article div (Gmail drops <body> and its class).
    padding: [on('div&')],
  },
  'mj-section': {
    'max-width': [on('&')],
    ...each(PADDINGS, () => [on(SECTION_CELL)]),
    'text-align': [on(SECTION_CELL)],
    'background-color': [on(['&', '& > table'])],
    'border-radius': [on(['&', '& > table'])],
  },
  'mj-wrapper': {
    ...each(PADDINGS, () => [on(SECTION_CELL)]),
    'text-align': [on(SECTION_CELL)],
    'background-color': [on(['&', '& > table'])],
    'border-radius': [on(['&', SECTION_CELL])],
  },
  'mj-column': {
    'vertical-align': [on('&')],
    // A column's width per tier (e.g. full width on Mobile): beats MJML's `mj-column-per-*` rule.
    width: [on('&', 'width'), on('&', 'max-width')],
    // Padding lives on the gutter cell (rendered whenever the column has padding on some tier).
    ...each(PADDINGS, () => [on(COLUMN_GUTTER)]),
    'background-color': [on(COLUMN_TABLE)],
    'border-radius': [on(COLUMN_TABLE)],
    'inner-background-color': [on(COLUMN_INNER, 'background-color')],
    'inner-border-radius': [on([...COLUMN_INNER, 'div& > table > tbody > tr > td > div'], 'border-radius')],
  },
  'mah-dot': {
    ...columnChild,
    width: [on('& .mah-dot', 'width'), on('& .mah-dot', 'height'), on('& td:not(.mah-badge)', 'width'), on('& td:not(.mah-badge)', 'height'), on('& td.mah-badge', 'min-width'), on('& td.mah-badge', 'height')],
  },
  'mj-icon-card': {
    ...columnChild,
    'background-color': [on(BOX)],
    'border-radius': [on(BOX)],
    'inner-padding': [on(BOX_CELL, 'padding')],
    // The card writes its own position and gap CSS (it knows its cells).
    'icon-position': [],
    gap: [],
  },
  'mah-box': {
    ...columnChild,
    'background-color': [on(BOX)],
    border: [on(BOX)],
    'border-radius': [on([BOX, BOX_CELL])],
    width: [on(BOX)],
    'inner-padding': [on(BOX_CELL, 'padding')],
    ...each(['top', 'right', 'bottom', 'left'].map((s) => `inner-padding-${s}`), (attr) => [on(BOX_CELL, attr.replace('inner-', ''))]),
  },
  'mah-row': {
    ...columnChild,
    'background-color': [on(BOX)],
    'border-radius': [on(BOX)],
    'inner-padding': [on(BOX_CELL, 'padding')],
    // The row writes its own layout and gap CSS (it knows its column widths).
    layout: [],
    gap: [],
  },
  'mj-social': {
    ...columnChild,
    'icon-size': [on('& img', 'width'), on('& img', 'height'), on(SOCIAL_BOX, 'width'), on(SOCIAL_CELL, 'width'), on(SOCIAL_CELL, 'height')],
  },
};

export const supportsResponsive = (type: string) => type in RESPONSIVE_TARGETS;

export const supportsResponsiveProperty = (type: string, attr: string) => !!RESPONSIVE_TARGETS[type]?.[attr];
