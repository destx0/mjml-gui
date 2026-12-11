// `<mj-icon-card>` in the editor: a column child (like mj-text) holding an
// icon (its first child, an ordinary mj-image) and content (ordinary
// mj-text / mj-button / … components). Everything inside is selected and
// edited like anywhere else; the card adds layout settings (icon position,
// gap, vertical alignment, stack on mobile, box styles).
//
// Export: see `iconCardMjml.ts` — the tag is expanded to an email-safe
// table right before compiling.
//
// Canvas = email: the card renders that same table and puts the icon's
// element in the icon cell, the content's elements in the content cell.
// So drops only see the content (nothing can land before the icon), the
// card takes drops only over its content cell (over the icon or the card's
// padding they go before/after the card), and "stack on mobile" is the
// export's media query, live while the canvas width is dragged.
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
import {
  CardSettings,
  DEFAULT_ICON_WIDTH,
  ICON_CARD_DEFAULTS,
  ICON_CARD_TAG,
  IconPosition,
  MJIC,
  cardCanvasCss,
  cardCellHtml,
  cardLayoutHtml,
  cardSettings,
  isIconPosition,
  isStackedPosition,
  toPx,
} from './iconCardMjml';
import { RESPONSIVE_PROP, TIERS, Tier, evResponsiveUpdate, getOverrides, getResponsive } from '../responsive';

export const type = ICON_CARD_TAG;
export { MJIC } from './iconCardMjml';

/** Components that may sit inside a card. */
export const CARD_CHILD_TYPES = ['mj-image', 'mah-dot', 'mj-text', 'mj-button', 'mj-divider', 'mj-spacer', 'mj-table', 'mj-social', 'mj-tpl'];

/**
 * Image used by "Add icon" until one is picked: a `cid:` reference (the
 * canvas draws a labelled placeholder until `assets/icon.png` exists).
 */
export const PLACEHOLDER_ICON = 'cid:icon';
/** Source of a newly dropped image (same idea: `assets/image.png`). */
export const PLACEHOLDER_IMAGE = 'cid:image';

const typeOf = (cmp?: Component | null) => cmp?.get?.('type');

/** The card's icon: its first child when that's an image. */
export const getCardIcon = (card: Component): Component | undefined => {
  const first = card.components().at(0);
  // An image, or a dot (legend key, step badge).
  return typeOf(first) === 'mj-image' || typeOf(first) === 'mah-dot' ? first : undefined;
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

/** The card's icon position on the tier being edited. */
export function cardPositionAt(editor: Editor, card: Component, tier?: Tier): IconPosition {
  const ctrl = getResponsive(editor);
  const value = ctrl.styleAt(card, tier || ctrl.getTier())['icon-position'];
  return isIconPosition(value) ? value : getCardSettings(card).position;
}

/** Icon width: the base attribute, plus per-tier overrides (`undefined` = inherit). */
export type IconSizes = { base: number } & Partial<Record<Tier, number>>;

export function readIconSizes(icon?: Component): IconSizes {
  if (!icon) return { base: DEFAULT_ICON_WIDTH };
  const overrides = getOverrides(icon);
  const sizes: IconSizes = { base: Math.round(toPx(icon.getAttributes().width, DEFAULT_ICON_WIDTH)) || DEFAULT_ICON_WIDTH };
  TIERS.forEach((tier) => {
    const value = Math.round(toPx(overrides[tier]?.width));
    if (value > 0) sizes[tier] = value;
  });
  return sizes;
}

/**
 * Set an image's width on one tier. The base tier = the attribute; the
 * others = responsive overrides (`null` clears the override → inherit).
 */
export function setImageWidth(editor: Editor, image: Component, tier: Tier, width: number | null, opts: { transient?: boolean } = {}) {
  const ctrl = getResponsive(editor);
  const setOpts = opts.transient ? { avoidStore: true } : {};
  if (!ctrl.isOverrideTier(tier)) {
    if (width && width > 0) image.addAttributes({ width: `${Math.round(width)}px` }, setOpts);
    return;
  }
  const { width: _old, ...rest } = getOverrides(image)[tier] || {};
  ctrl.setTierStyle(image, tier, width && width > 0 ? { ...rest, width: `${Math.round(width)}px` } : rest, setOpts);
}

type ImageSize = { width?: number | null; height?: number | null };
const px = (n: number) => `${Math.round(n)}px`;

/** Set width and/or height on `tier` in one change (`null` drops that tier's own value). */
export function setImageSize(editor: Editor, image: Component, tier: Tier, size: ImageSize, opts: { transient?: boolean } = {}) {
  const ctrl = getResponsive(editor);
  const setOpts = opts.transient ? { avoidStore: true } : {};
  const dims = (['width', 'height'] as const).filter((d) => size[d] !== undefined);
  if (!ctrl.isOverrideTier(tier)) {
    const add: Record<string, string> = {};
    const remove: string[] = [];
    dims.forEach((d) => {
      const v = size[d];
      if (v && v > 0) add[d] = px(v);
      else if (d === 'height') remove.push(d);
    });
    if (Object.keys(add).length) image.addAttributes(add, setOpts);
    if (remove.length) image.removeAttributes(remove, setOpts);
    return;
  }
  const next: Record<string, string> = { ...(getOverrides(image)[tier] || {}) };
  dims.forEach((d) => {
    const v = size[d];
    if (v && v > 0) next[d] = px(v);
    else delete next[d];
  });
  ctrl.setTierStyle(image, tier, next, setOpts);
}

/** The image's own numeric px height on `tier` (null: auto / inherited / not px). */
export function ownImageHeight(editor: Editor, image: Component, tier: Tier): number | null {
  const raw = getResponsive(editor).isOverrideTier(tier) ? getOverrides(image)[tier]?.height : image.getAttributes().height;
  const s = String(raw ?? '').trim();
  if (!/^\d+(\.\d+)?(px)?$/.test(s)) return null;
  const n = parseFloat(s);
  return n > 0 ? n : null;
}

/** One undoable size change from `before` (each dim's own value when the gesture started). */
export function commitImageSize(editor: Editor, image: Component, tier: Tier, size: ImageSize, before: ImageSize) {
  setImageSize(editor, image, tier, before, { transient: true });
  setImageSize(editor, image, tier, size);
}

/**
 * Live width changes (drag, slider) end here: one undoable change from
 * `before` (the tier's own value when the gesture started, `null` = inherit).
 */
export function commitImageWidth(editor: Editor, image: Component, tier: Tier, width: number | null, before: number | null) {
  setImageWidth(editor, image, tier, before, { transient: true });
  setImageWidth(editor, image, tier, width);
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

/** Give an icon-less card an icon (a placeholder image, first child). */
export function addCardIcon(card: Component): Component | undefined {
  const current = getCardIcon(card);
  if (current) return current;
  const align = isStackedPosition(getCardSettings(card).position) ? ' align="center"' : '';
  const added = card
    .components()
    .add(`<mj-image src="${PLACEHOLDER_ICON}" width="${DEFAULT_ICON_WIDTH}px" padding="0" border-radius="50%" alt=""${align}></mj-image>`, { at: 0 });
  return (Array.isArray(added) ? added[0] : added) as Component | undefined;
}

/**
 * Nothing is inserted before a card's icon: a drop into an empty content
 * cell, a layer dragged above the icon or a paste at the top lands right
 * after it. Undo/redo put components back exactly where they were.
 */
function keepIconFirst(card: Component) {
  const comps = card.components() as any;
  const add = comps.add;
  comps.add = function (models: unknown, opts: Record<string, any> = {}) {
    if (opts?.at === 0 && !opts.fromUndo && getCardIcon(card)) opts = { ...opts, at: 1 };
    return add.call(this, models, opts);
  };
}

/** A cell (`mjic-icon` / `mjic-body`) of a rendered card's layout table. */
function layoutCell(el: HTMLElement, cls: string): HTMLTableCellElement | null {
  const layout = el.querySelector(`.${MJIC.layout}`) as HTMLTableElement | null;
  for (const row of Array.from(layout?.rows || [])) {
    for (const cell of Array.from(row.cells)) if (cell.classList.contains(cls)) return cell;
  }
  return null;
}

/** The `<tbody>` holding a cell's child elements. */
const cellBody = (el: HTMLElement, cls: string): HTMLTableSectionElement | null =>
  (layoutCell(el, cls)?.firstElementChild as HTMLTableElement | null)?.tBodies?.[0] || null;

/** Canvas-only extras: an empty content cell still shows where content goes. */
const CANVAS_EXTRA_CSS = `.${MJIC.body} > table:has(> tbody:empty) { height: 40px; outline: 1px dashed color-mix(in srgb, var(--mj-sel, #0d99ff) 50%, transparent); outline-offset: -1px; }`;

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

      init() {
        coreMjmlModel.init.call(this);
        keepIconFirst(this);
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
        // Children added, moved or removed: once the children view has put
        // the new elements in, sort them into their cells, or rebuild when
        // the icon cell appears / goes.
        // The icon's position on the tier being edited.
        const repaint = () => this.el?.isConnected && cardPositionAt(editor, this.model) !== this.position && this.rerender();
        this.listenTo(this.model, `change:${RESPONSIVE_PROP}`, repaint);
        this.listenTo(editor.getModel(), evResponsiveUpdate, repaint);
        this.listenTo(this.model.components(), 'add remove reset', () => {
          if (this.placing) return;
          this.placing = true;
          queueMicrotask(() => {
            this.placing = false;
            if (!this.el?.isConnected) return;
            !!getCardIcon(this.model) !== this.hasIconCell ? this.rerender() : this.placeChildren();
          });
        });
      },

      /** The card's cell from the export's own markup (no MJML pass), cells empty. */
      getTemplateFromMjml() {
        this.position = cardPositionAt(editor, this.model);
        const attrs = { ...(this.model as any).getMjmlAttributes(), 'icon-position': this.position };
        this.hasIconCell = !!getCardIcon(this.model);
        return cardCellHtml(attrs, cardLayoutHtml(cardSettings(attrs), this.hasIconCell ? '' : null, ''));
      },

      getChildrenContainer() {
        return cellBody(this.el, MJIC.body) || this.el;
      },

      /** Drops go into the card only over its content cell (see the Sorter). */
      getDropArea() {
        return layoutCell(this.el, MJIC.body);
      },

      render(...args: any[]) {
        coreMjmlView.render.apply(this, args);
        // Gap of the canvas "stack on mobile" rule (see `cardCanvasCss`).
        const root = this.el.querySelector(`.${MJIC.root}`) as HTMLElement | null;
        root?.style.setProperty('--mjic-gap', `${getCardSettings(this.model).gap}px`);
        this.placeChildren();
        return this;
      },

      /** The icon's element into the icon cell, the rest into the content cell, in order. */
      placeChildren() {
        const body = cellBody(this.el, MJIC.body);
        if (!body) return;
        const iconBody = cellBody(this.el, MJIC.icon);
        const icon = iconBody ? getCardIcon(this.model) : undefined;
        const frame = this._getFrame?.();
        const elOf = (child: Component): HTMLElement | undefined => {
          const views: any[] = (child as any).views || [];
          return (views.find((view) => view._getFrame?.() === frame) || child.view)?.el;
        };
        // The icon first, so it can't be the insertion reference below.
        const iconEl = icon && elOf(icon);
        iconEl && iconEl.parentNode !== iconBody && iconBody!.appendChild(iconEl);
        let ref: ChildNode | null = body.firstChild;
        this.model.components().forEach((child: Component) => {
          if (child === icon) return;
          const el = elOf(child);
          if (!el) return;
          if (el === ref) ref = ref.nextSibling;
          else body.insertBefore(el, ref);
        });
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

  // Canvas: the export's card CSS, with the current mobile breakpoint.
  const STYLE_ID = 'mjic-canvas-css';
  const syncCanvas = () => {
    const doc = editor.Canvas?.getDocument?.();
    if (!doc?.head) return;
    let style = doc.getElementById(STYLE_ID);
    if (!style) {
      style = doc.createElement('style');
      style.id = STYLE_ID;
      doc.head.appendChild(style);
    }
    const css = `${cardCanvasCss(getResponsive(editor).getBreakpoints().tablet)}\n${CANVAS_EXTRA_CSS}`;
    if (style.textContent !== css) style.textContent = css;
  };
  editor.on(`canvas:frame:load load ${evResponsiveUpdate}`, () => setTimeout(syncCanvas));
};
