// `<mj-icon-card>` in the editor: a column child (like mj-text) holding an
// icon (its first child, an ordinary mj-image) and content (ordinary
// mj-text / mj-button / … components). Everything inside is selected and
// edited like anywhere else; the card adds layout settings (icon position,
// gap, vertical alignment, stack on mobile, box styles).
//
// Export: see `iconCardMjml.ts` — the tag is expanded to an email-safe
// table right before compiling. Canvas: the card compiles its own box and
// lays its children out with a CSS grid (icon column + content column),
// so children stay real, droppable components.
//
// Icon size per breakpoint = the icon image's width (base attribute +
// Tablet/Desktop overrides), so the card controls, the canvas resize
// handles and the image's own settings always agree.
import type { Component, Editor } from 'grapesjs';
import { ComponentPluginOptions } from '.';
import { componentsToQuery, getName, isComponentType } from './utils';
import { type as typeColumn } from './Column';
import { type as typeHero } from './Hero';
import { type as typeSection } from './Section';
import { type as typeGroup } from './Group';
import {
  CardSettings,
  DEFAULT_ICON_WIDTH,
  ICON_CARD_DEFAULTS,
  ICON_CARD_TAG,
  IconPosition,
  MJIC,
  cardSettings,
  toPx,
} from './iconCardMjml';
import { OVERRIDE_TIERS, OverrideTier, Tier, getOverrides, getResponsive, isOverrideTier } from '../responsive';

export const type = ICON_CARD_TAG;
export { MJIC } from './iconCardMjml';

/** Components that may sit inside a card. */
export const CARD_CHILD_TYPES = ['mj-image', 'mj-text', 'mj-button', 'mj-divider', 'mj-spacer', 'mj-table', 'mj-social'];

const typeOf = (cmp?: Component | null) => cmp?.get?.('type');

/** The card's icon: its first child when that's an image. */
export const getCardIcon = (card: Component): Component | undefined => {
  const first = card.components().at(0);
  return typeOf(first) === 'mj-image' ? first : undefined;
};

/** `cmp` itself when it's a card, else its parent card (if any). */
export function closestCard(cmp?: Component | null): Component | undefined {
  for (let node = cmp; node; node = node.parent()) {
    if (typeOf(node) === type) return node;
    if (typeOf(node) === typeColumn || typeOf(node) === typeSection) return undefined;
  }
  return undefined;
}

export const isCardIcon = (cmp?: Component | null) => {
  const parent = cmp?.parent();
  return !!parent && typeOf(parent) === type && getCardIcon(parent) === cmp;
};

export const getCardSettings = (card: Component): CardSettings => cardSettings(card.getAttributes());

/** Icon width per breakpoint (Tablet/Desktop `undefined` = inherit). */
export type IconSizes = { mobile: number } & Partial<Record<OverrideTier, number>>;

export function readIconSizes(icon?: Component): IconSizes {
  if (!icon) return { mobile: DEFAULT_ICON_WIDTH };
  const overrides = getOverrides(icon);
  const sizes: IconSizes = { mobile: Math.round(toPx(icon.getAttributes().width, DEFAULT_ICON_WIDTH)) || DEFAULT_ICON_WIDTH };
  OVERRIDE_TIERS.forEach((tier) => {
    const value = Math.round(toPx(overrides[tier]?.width));
    if (value > 0) sizes[tier] = value;
  });
  return sizes;
}

/** Effective size on a tier (inheritance resolved). */
export function effectiveIconSize(sizes: IconSizes, tier: Tier): number {
  if (tier === 'mobile') return sizes.mobile;
  const tablet = sizes.tablet || sizes.mobile;
  return tier === 'tablet' ? tablet : sizes.desktop || tablet;
}

/**
 * Set an image's width on one tier. Mobile = the base attribute; Tablet /
 * Desktop = responsive overrides (`null` clears the override → inherit).
 */
export function setImageWidth(editor: Editor, image: Component, tier: Tier, width: number | null, opts: { transient?: boolean } = {}) {
  const ctrl = getResponsive(editor);
  const setOpts = opts.transient ? { avoidStore: true } : {};
  if (!isOverrideTier(tier)) {
    if (width && width > 0) image.addAttributes({ width: `${Math.round(width)}px` }, setOpts);
    return;
  }
  const { width: _old, ...rest } = getOverrides(image)[tier] || {};
  ctrl.setTierStyle(image, tier, width && width > 0 ? { ...rest, width: `${Math.round(width)}px` } : rest, setOpts);
}

/**
 * Live width changes (drag, slider) end here: one undoable change from
 * `before` (the tier's own value when the gesture started, `null` = inherit).
 */
export function commitImageWidth(editor: Editor, image: Component, tier: Tier, width: number | null, before: number | null) {
  setImageWidth(editor, image, tier, before, { transient: true });
  setImageWidth(editor, image, tier, width);
}

/** The tier's own icon width (`null` = inherits on Tablet/Desktop). */
export function ownImageWidth(image: Component, tier: Tier): number | null {
  const sizes = readIconSizes(image);
  return (tier === 'mobile' ? sizes.mobile : sizes[tier]) ?? null;
}

/** Update card attributes; `''`/`undefined` removes one (back to its default). */
export function setCardAttrs(card: Component, attrs: Record<string, string | number | boolean | undefined>) {
  const add: Record<string, string> = {};
  const remove: string[] = [];
  Object.keys(attrs).forEach((key) => {
    const value = attrs[key];
    if (value === undefined || value === '' || value === false) remove.push(key);
    else add[key] = value === true ? 'true' : String(value);
  });
  if (Object.keys(add).length) card.addAttributes(add);
  remove.length && card.removeAttributes(remove);
}

/** Canvas preview rules (grid layout of the card's children). */
export const CARD_CANVAS_CSS = `
.${MJIC.grid} { display: grid; align-items: start; grid-template-columns: minmax(0, 1fr); }
.${MJIC.grid}::before, .${MJIC.grid}::after { content: ''; display: none; }
.${MJIC.grid}[data-pos="left"][data-icon] { grid-template-columns: auto minmax(0, 1fr); column-gap: var(--mjic-gap); }
.${MJIC.grid}[data-pos="right"][data-icon] { grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--mjic-gap); }
.${MJIC.grid}[data-pos="left"][data-icon]::before, .${MJIC.grid}[data-pos="left"][data-icon]::after,
.${MJIC.grid}[data-pos="right"][data-icon]::before, .${MJIC.grid}[data-pos="right"][data-icon]::after { display: block; }
.${MJIC.grid}[data-pos="left"][data-icon] > * { grid-column: 2; }
.${MJIC.grid}[data-pos="left"][data-icon]::before { grid-column: 2; grid-row: 1; }
.${MJIC.grid}[data-pos="left"][data-icon]::after { grid-column: 2; grid-row: -2 / -1; }
.${MJIC.grid}[data-pos="left"][data-icon] > :first-child { grid-column: 1; grid-row: 1 / -1; }
.${MJIC.grid}[data-pos="right"][data-icon] > * { grid-column: 1; }
.${MJIC.grid}[data-pos="right"][data-icon]::before { grid-column: 1; grid-row: 1; }
.${MJIC.grid}[data-pos="right"][data-icon]::after { grid-column: 1; grid-row: -2 / -1; }
.${MJIC.grid}[data-pos="right"][data-icon] > :first-child { grid-column: 2; grid-row: 1 / -1; }
.${MJIC.grid}[data-pos="top"][data-icon] > :first-child { margin-bottom: var(--mjic-gap); }
.${MJIC.grid}:empty { min-height: 40px; outline: 1px dashed color-mix(in srgb, var(--mj-sel, #0d99ff) 50%, transparent); outline-offset: -1px; }
/* Stack on mobile: same as the exported max-width media query. */
.mjml-tier-mobile .${MJIC.grid}[data-stack][data-icon] { grid-template-columns: minmax(0, 1fr) !important; grid-template-rows: none !important; column-gap: 0; }
.mjml-tier-mobile .${MJIC.grid}[data-stack][data-icon]::before, .mjml-tier-mobile .${MJIC.grid}[data-stack][data-icon]::after { display: none; }
.mjml-tier-mobile .${MJIC.grid}[data-stack][data-icon] > * { grid-column: 1 !important; grid-row: auto !important; }
.mjml-tier-mobile .${MJIC.grid}[data-stack][data-icon] > :first-child { margin-bottom: var(--mjic-gap); }
`;

// ---------------------------------------------------------------------------
// Legacy cards: `<mj-section css-class="icon-card">` with an icon column and a
// content column (previous versions). Converted on load into
// section > column > mj-icon-card, keeping every part (and its overrides).
// ---------------------------------------------------------------------------
const LEGACY_CLASS = 'icon-card';
const classTokens = (value: unknown) => String(value || '').split(/\s+/).filter(Boolean);

function paddingSide(cmp: Component, side: 'top' | 'right' | 'bottom' | 'left'): number {
  const attrs = cmp.getAttributes();
  const longhand = attrs[`padding-${side}`];
  const isDefault = longhand !== undefined && longhand === (cmp.get('style-default') || {})[`padding-${side}`];
  if (longhand !== undefined && longhand !== '' && !(isDefault && attrs.padding)) return toPx(longhand);
  const parts = String(attrs.padding || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 0;
  const [top, right = top, bottom = top, left = right] = parts;
  return toPx({ top, right, bottom, left }[side]);
}

export function migrateLegacyCard(section: Component): Component | undefined {
  const tokens = classTokens(section.getAttributes()['css-class']);
  if (typeOf(section) !== typeSection || !tokens.includes(LEGACY_CLASS)) return undefined;

  const direct = section.components().models.slice() as Component[];
  const hasGroup = direct.some((c) => typeOf(c) === typeGroup);
  const columns = direct.flatMap((c) =>
    typeOf(c) === typeColumn ? [c] : typeOf(c) === typeGroup ? (c.components().filter((x: Component) => typeOf(x) === typeColumn) as Component[]) : [],
  );
  if (!columns.length) return undefined;

  let icon: Component | undefined;
  let content: Component[] = [];
  let position: IconPosition = 'left';
  let gap = 16;
  let valign = 'middle';

  if (columns.length < 2) {
    const kids = columns[0].components().models.slice() as Component[];
    icon = typeOf(kids[0]) === 'mj-image' ? kids[0] : undefined;
    content = kids.filter((k) => k !== icon);
    position = 'top';
    gap = icon ? paddingSide(icon, 'bottom') : 16;
  } else {
    const marked = columns.findIndex((col) => classTokens(col.getAttributes()['css-class']).includes('icon-card-icon'));
    const widths = columns.map((col) => toPx(col.getAttributes().width) || Infinity);
    const iconIdx = marked >= 0 ? marked : widths.indexOf(Math.min(...widths));
    position = iconIdx === 0 ? 'left' : 'right';
    const iconCol = columns[iconIdx];
    const contentCol = columns[iconIdx === 0 ? 1 : 0];
    const iconKids = iconCol.components().models.slice() as Component[];
    icon = iconKids.find((c) => typeOf(c) === 'mj-image');
    content = [...iconKids.filter((c) => c !== icon), ...(contentCol.components().models.slice() as Component[])];
    gap = paddingSide(iconCol, position === 'left' ? 'right' : 'left');
    valign = contentCol.getAttributes()['vertical-align'] || 'top';
  }

  const parts = [icon, ...content].filter(Boolean) as Component[];
  parts.forEach((part) => part.remove({ temporary: true } as any));
  section.components().reset();

  const rest = tokens.filter((t) => t !== LEGACY_CLASS && !t.startsWith('icon-card--')).join(' ');
  rest ? section.addAttributes({ 'css-class': rest }) : section.removeAttributes(['css-class']);

  if (icon) {
    // The gap now lives on the card; padding 0 keeps the icon box = its width.
    const { 'padding-top': _t, 'padding-right': _r, 'padding-bottom': _b, 'padding-left': _l, ...attrs } = icon.getAttributes();
    icon.setAttributes({ ...attrs, padding: '0px' });
  }

  const column = section.components().add({ type: typeColumn, tagName: typeColumn }) as unknown as Component;
  const card = column.components().add({
    type,
    tagName: type,
    attributes: {
      'icon-position': position,
      gap: `${Math.round(gap)}px`,
      'vertical-align': ['top', 'middle', 'bottom'].includes(valign) ? valign : 'middle',
      ...(position !== 'top' && !hasGroup ? { 'stack-on-mobile': 'true' } : {}),
      padding: '0px',
    },
  }) as unknown as Component;
  card.components().add(parts);
  return card;
}

export function migrateLegacyCards(editor: Editor, root?: Component) {
  const sections = (root || editor.getWrapper())?.findType(typeSection) || [];
  const legacy = sections.filter((s: Component) => classTokens(s.getAttributes()['css-class']).includes(LEGACY_CLASS));
  if (!legacy.length) return;
  const run = () => legacy.forEach((section: Component) => migrateLegacyCard(section));
  const um: any = editor.UndoManager;
  um?.skip ? um.skip(run) : run();
}

export default (editor: Editor, { coreMjmlModel, coreMjmlView }: ComponentPluginOptions) => {
  const { Components } = editor;

  Components.addType(type, {
    isComponent: isComponentType(type),
    model: {
      ...coreMjmlModel,
      defaults: {
        name: getName(editor, 'iconCard'),
        tagName: type,
        draggable: componentsToQuery([typeColumn, typeHero]),
        droppable: componentsToQuery(CARD_CHILD_TYPES),
        highlightable: true,
        stylable: [
          'padding',
          'padding-top',
          'padding-right',
          'padding-bottom',
          'padding-left',
          'background-color',
          'border-radius',
          'border',
          'container-background-color',
        ],
        'style-default': {
          'padding-top': '10px',
          'padding-bottom': '10px',
          'padding-right': '25px',
          'padding-left': '25px',
          'icon-position': ICON_CARD_DEFAULTS['icon-position'],
          gap: ICON_CARD_DEFAULTS.gap,
          'vertical-align': ICON_CARD_DEFAULTS['vertical-align'],
        },
        traits: [],
      },
    },

    view: {
      ...coreMjmlView,
      tagName: 'tr',
      attributes: {
        style: 'pointer-events: all; display: table; width: 100%',
      },

      init() {
        coreMjmlView.init.call(this);
        // The grid rows depend on how many children there are.
        this.listenTo(this.model.components(), 'add remove reset', () => this.updateGrid());
      },

      getMjmlTemplate() {
        return { start: '<mjml><mj-body><mj-column>', end: '</mj-column></mj-body></mjml>' };
      },

      /** Compiled card box, with the layout table swapped for the grid container. */
      getTemplateFromEl(sandboxEl: HTMLElement) {
        const row = sandboxEl.querySelector('tr');
        if (!row) return `<td><div class="${MJIC.grid}"></div></td>`;
        const layout = row.querySelector(`.${MJIC.layout}`);
        if (layout?.parentNode) {
          const grid = sandboxEl.ownerDocument.createElement('div');
          grid.className = MJIC.grid;
          layout.parentNode.replaceChild(grid, layout);
        }
        return row.innerHTML;
      },

      getChildrenSelector() {
        return `.${MJIC.grid}`;
      },

      render(...args: any[]) {
        coreMjmlView.render.apply(this, args);
        this.updateGrid();
        return this;
      },

      updateGrid() {
        const grid: HTMLElement | null = this.el?.querySelector?.(`.${MJIC.grid}`);
        if (!grid) return;
        const s = getCardSettings(this.model);
        const hasIcon = !!getCardIcon(this.model);
        const rows = Math.max(this.model.components().length - (hasIcon ? 1 : 0), 1);
        const [top, bottom] = { top: ['0px', '1fr'], middle: ['1fr', '1fr'], bottom: ['1fr', '0px'] }[s.valign];
        grid.setAttribute('data-pos', s.position);
        hasIcon ? grid.setAttribute('data-icon', '') : grid.removeAttribute('data-icon');
        s.stack ? grid.setAttribute('data-stack', '') : grid.removeAttribute('data-stack');
        grid.style.setProperty('--mjic-gap', `${s.gap}px`);
        grid.style.gridTemplateRows = s.position === 'top' || !hasIcon ? '' : `${top} repeat(${rows}, auto) ${bottom}`;
      },
    },
  });

  // Simple column children may also be dropped inside a card.
  CARD_CHILD_TYPES.forEach((childType) => {
    const def = Components.getType(childType) as any;
    const current = def?.model?.prototype?.defaults?.draggable;
    if (typeof current !== 'string' || current.includes(`"${type}"`)) return;
    Components.addType(childType, { model: { defaults: { draggable: `${current}, ${componentsToQuery(type)}` } } } as any);
  });

  // Canvas: grid rules + which tier is previewed (for "stack on mobile").
  const STYLE_ID = 'mjic-canvas-css';
  const syncCanvas = () => {
    const doc = editor.Canvas?.getDocument?.();
    if (!doc?.head) return;
    if (!doc.getElementById(STYLE_ID)) {
      const style = doc.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CARD_CANVAS_CSS;
      doc.head.appendChild(style);
    }
    doc.body?.classList.toggle('mjml-tier-mobile', getResponsive(editor).getTier() === 'mobile');
  };
  editor.on('canvas:frame:load device:select load', () => setTimeout(syncCanvas));

  // Older templates: icon-card sections → mj-icon-card.
  editor.onReady(() => migrateLegacyCards(editor));
  editor.on('component:add', (cmp: Component) => {
    if (typeOf(cmp) === 'mjml' || typeOf(cmp) === typeSection) setTimeout(() => cmp.parent() && migrateLegacyCards(editor, cmp.parent()!));
  });
};
