// `<mah-row>` in the editor: a non-stacking multi-column horizontal row that
// works inside `<mj-section>`, `<mj-column>`, `<mj-hero>`, and nested inside
// another `<mah-row>`.
//
// Canvas renders a synchronous flex track (`display: flex; gap: ...`) so
// columns are direct DOM siblings (zero flicker, smooth live divider dragging,
// native Sorter support). Export compiles via `libs/mjml/mah-row` to
// bulletproof HTML tables (`<table><tr><td>...</td></tr></table>`).
import type { Component, Editor } from 'grapesjs';
import { ComponentPluginOptions } from '.';
import { componentsToQuery, getName, isComponentType } from './utils';
import { type as typeSection } from './Section';
import { type as typeColumn } from './Column';
import { type as typeHero } from './Hero';
import {
  MAH_ROW_DEFAULTS,
  MAH_ROW_TAG,
  MAHR,
  RowSettings,
  rowCanvasCss,
  rowSettings,
  slotFlexStyle,
  slotSizingOf,
} from './mahRowMjml';
import { RESPONSIVE_PROP, evResponsiveUpdate, getResponsive } from '../responsive';

export const type = MAH_ROW_TAG;
export { MAHR, rowSettings, slotSizingOf } from './mahRowMjml';

/** Direct children allowed inside `<mah-row>` (columns + bare content elements). */
export const ROW_CHILD_TYPES = [
  'mj-column',
  'mah-row',
  'mj-text',
  'mj-image',
  'mj-button',
  'mj-divider',
  'mj-spacer',
  'mj-table',
  'mj-social',
  'mj-icon-card',
  'mah-dot',
  'mah-box',
  'mj-navbar',
  'mj-accordion',
  'mj-carousel',
  'mj-raw',
  'mj-tpl',
];

/** Template markers (`#if` / `#end`) sit between a row's slots without taking a column. */
const isSlot = (cmp: Component) => cmp.get('type') !== 'mj-tpl';

const esc = (v: string) => String(v).replace(/"/g, '&quot;').replace(/[<>]/g, '');

const justifyOf = (align?: string) => (align === 'center' ? 'center' : align === 'right' ? 'flex-end' : 'flex-start');

const alignItemsOf = (valign: string) =>
  valign === 'middle' ? 'center' : valign === 'bottom' ? 'flex-end' : 'flex-start';

export const isMahRow = (cmp?: Component | null): boolean => cmp?.get?.('type') === type;

export const isInMahRow = (cmp?: Component | null): boolean => isMahRow(cmp?.parent());

/** Nearest `<mah-row>` ancestor (or `cmp` itself). */
export function closestMahRow(cmp?: Component | null): Component | undefined {
  for (let node = cmp; node; node = node.parent()) {
    if (isMahRow(node)) return node;
  }
  return undefined;
}

export const getRowSettings = (row: Component): RowSettings => rowSettings(row.getAttributes());

export function setRowAttrs(row: Component, attrs: Record<string, string | number | boolean | undefined>) {
  const add: Record<string, string> = {};
  const remove: string[] = [];
  Object.keys(attrs).forEach((key) => {
    const value = attrs[key];
    if (value === undefined || value === '' || value === false) remove.push(key);
    else add[key] = value === true ? 'true' : String(value);
  });
  if (Object.keys(add).length) row.addAttributes(add);
  if (remove.length) row.removeAttributes(remove);
}

/** Sync flex/width styles on every child element inside a `<mah-row>`'s track. */
export function syncRowSlotStyles(row: Component) {
  const s = getRowSettings(row);
  const children = (row.components().models as Component[]).filter(isSlot);
  const count = Math.max(1, children.length);
  children.forEach((child) => {
    const el = child.getEl?.() as HTMLElement | undefined;
    if (!el) return;
    const attrs = child.getAttributes?.() || {};
    const mode = slotSizingOf(attrs);
    const flex = slotFlexStyle(attrs, count, s.gap);
    el.setAttribute('data-mahr-slot', mode);
    el.style.flex = flex.flex;
    el.style.width = flex.width;
    el.style.minWidth = flex.minWidth;
    const colValign = attrs['vertical-align'] || s.valign;
    el.style.justifyContent = alignItemsOf(colValign);
    if (attrs['background-color']) el.style.backgroundColor = attrs['background-color'];
    else if (child.get('type') === typeColumn) el.style.backgroundColor = '';
    if (attrs.border) el.style.border = attrs.border;
    else if (child.get('type') === typeColumn) el.style.border = '';
    if (attrs['border-radius']) el.style.borderRadius = attrs['border-radius'];
    else if (child.get('type') === typeColumn) el.style.borderRadius = '';
    if (child.get('type') === typeColumn) el.style.overflow = attrs['border-radius'] ? 'hidden' : '';
    if (attrs.padding) el.style.padding = attrs.padding;
    else if (child.get('type') === typeColumn) el.style.padding = '';
  });
}

export default (editor: Editor, { coreMjmlModel, coreMjmlView }: ComponentPluginOptions) => {
  const { Components } = editor;

  Components.addType(type, {
    isComponent: isComponentType(type),

    model: {
      ...coreMjmlModel,
      defaults: {
        name: getName(editor, 'row') || 'Row',
        tagName: type,
        draggable: componentsToQuery([typeSection, typeColumn, typeHero, type]),
        droppable: componentsToQuery(ROW_CHILD_TYPES),
        highlightable: true,
        stylable: [
          'gap',
          'vertical-align',
          'mobile-layout',
          'layout',
          'align',
          'padding',
          'padding-top',
          'padding-right',
          'padding-bottom',
          'padding-left',
          'inner-padding',
          'background-color',
          'container-background-color',
          'border',
          'border-radius',
        ],
        'style-default': {
          gap: MAH_ROW_DEFAULTS.gap,
          'vertical-align': MAH_ROW_DEFAULTS['vertical-align'],
          'mobile-layout': MAH_ROW_DEFAULTS['mobile-layout'],
          layout: MAH_ROW_DEFAULTS.layout,
          align: MAH_ROW_DEFAULTS.align,
          padding: MAH_ROW_DEFAULTS.padding,
        },
        traits: [],
      },
    },

    view: {
      ...coreMjmlView,
      tagName: 'div',
      attributes: {
        style: 'pointer-events: all; display: block; width: 100%; box-sizing: border-box;',
      },

      init() {
        coreMjmlView.init.call(this);
        this.listenTo(this.model.components(), 'add remove reset', () => {
          queueMicrotask(() => {
            if (!this.el?.isConnected) return;
            syncRowSlotStyles(this.model);
          });
        });
        const paint = () => this.paintLayout();
        this.listenTo(this.model, `change:${RESPONSIVE_PROP}`, paint);
        this.listenTo(editor.getModel(), evResponsiveUpdate, paint);
      },

      /** Layout (row/stack) and justification on the tier being edited. */
      paintLayout() {
        const root = this.el?.querySelector?.(`.${MAHR.root}`) as HTMLElement | null;
        if (!root) return;
        const ctrl = getResponsive(editor);
        const style = ctrl.styleAt(this.model, ctrl.getTier());
        const stacked = style.layout === 'stack' && (this.model.components().models as Component[]).filter(isSlot).length > 1;
        root.classList.toggle(MAHR.tierStack, stacked);
        const track = root.querySelector(`.${MAHR.track}`) as HTMLElement | null;
        if (track) track.style.justifyContent = justifyOf(style.align);
      },

      /** Synchronous canvas template — mirrors the compiled HTML geometry without async MJML lag. */
      getTemplateFromMjml() {
        const attrs = (this.model as any).getMjmlAttributes();
        const s = rowSettings(attrs);
        const padCss = `${s.padding.top}px ${s.padding.right}px ${s.padding.bottom}px ${s.padding.left}px`;
        const innerPadCss = `${s.innerPadding.top}px ${s.innerPadding.right}px ${s.innerPadding.bottom}px ${s.innerPadding.left}px`;
        const outerStyle = [
          `padding:${padCss}`,
          attrs['container-background-color'] && `background:${esc(attrs['container-background-color'])}`,
        ]
          .filter(Boolean)
          .join(';');
        const boxStyle = [
          `padding:${innerPadCss}`,
          attrs['background-color'] && `background-color:${esc(attrs['background-color'])}`,
          attrs.border && `border:${esc(attrs.border)}`,
          attrs['border-radius'] && `border-radius:${esc(attrs['border-radius'])}`,
          attrs['border-radius'] && 'overflow:hidden',
          `--mahr-gap:${s.gap}px`,
        ]
          .filter(Boolean)
          .join(';');
        const cls = [
          MAHR.root,
          s.mobileLayout === 'stack' ? MAHR.stack : '',
          s.mobileLayout === 'grid-2' ? MAHR.grid2 : '',
        ]
          .filter(Boolean)
          .join(' ');
        const trackStyle = `gap:${s.gap}px;`;
        return `<div class="mahr-outer" style="${outerStyle};"><div class="${cls}" style="${boxStyle};"><div class="${MAHR.track}" style="${trackStyle}"></div></div></div>`;
      },

      getChildrenSelector() {
        return `.${MAHR.track}`;
      },

      render(...args: any[]) {
        coreMjmlView.render.apply(this, args);
        syncRowSlotStyles(this.model);
        this.paintLayout();
        return this;
      },
    },
  });

  // Allow content components + mj-column to be dropped inside `<mah-row>`.
  ROW_CHILD_TYPES.forEach((childType) => {
    if (childType === type) return;
    const def = Components.getType(childType) as any;
    const current = def?.model?.prototype?.defaults?.draggable;
    if (typeof current !== 'string' || current.includes(`"${type}"`)) return;
    Components.addType(childType, {
      model: { defaults: { draggable: `${current}, ${componentsToQuery(type)}` } },
    } as any);
  });

  // Inject canvas CSS into the iframe with live responsive breakpoint updates.
  const STYLE_ID = 'mahr-canvas-css';
  const syncCanvas = () => {
    const doc = editor.Canvas?.getDocument?.();
    if (!doc?.head) return;
    let style = doc.getElementById(STYLE_ID);
    if (!style) {
      style = doc.createElement('style');
      style.id = STYLE_ID;
      doc.head.appendChild(style);
    }
    const css = rowCanvasCss(getResponsive(editor).getBreakpoints().tablet);
    if (style.textContent !== css) style.textContent = css;
  };
  editor.on(`canvas:frame:load load ${evResponsiveUpdate}`, () => setTimeout(syncCanvas));
};
