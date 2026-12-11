// `<mah-box>` in the editor: a card / panel inside a column (fill, border,
// rounded corners, inner padding) holding stacked content. The canvas draws
// it synchronously as nested divs; export compiles via `libs/mjml/mah-box`.
import type { Component, Editor } from 'grapesjs';
import { ComponentPluginOptions } from '.';
import { componentsToQuery, getName, isComponentType } from './utils';
import { type as typeColumn } from './Column';
import { type as typeHero } from './Hero';

export const type = 'mah-box';

/** What a box holds (the same content a column takes, plus rows and boxes). */
export const BOX_CHILD_TYPES = [
  'mah-box',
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
  'mj-navbar',
  'mj-raw',
  'mj-tpl',
];

export const BOX_DEFAULTS = { 'inner-padding': '16px', padding: '0px', align: 'center' };

const esc = (v: unknown) => String(v ?? '').replace(/"/g, '&quot;').replace(/[<>]/g, '');
const SIDES = ['top', 'right', 'bottom', 'left'];

/** Canvas markup of a box (the children go in `.mahbox-track`). */
export function boxCanvasHtml(attrs: Record<string, string>): string {
  const a: Record<string, string> = { ...BOX_DEFAULTS, ...attrs };
  const pad = (base: string) =>
    [
      a[base] && `padding:${esc(a[base])}`,
      ...SIDES.map((s) => a[`${base}-${s}`] && `padding-${s}:${esc(a[`${base}-${s}`])}`),
    ].filter(Boolean);
  const outer = [...pad('padding'), a['container-background-color'] && `background:${esc(a['container-background-color'])}`, 'box-sizing:border-box'].filter(Boolean).join(';');
  const width = a.width ? `width:${esc(a.width)};max-width:100%` : 'width:100%';
  const margin = a.align === 'left' ? 'margin-right:auto' : a.align === 'right' ? 'margin-left:auto' : 'margin-left:auto;margin-right:auto';
  const box = [
    width,
    margin,
    'box-sizing:border-box',
    a['background-color'] && `background-color:${esc(a['background-color'])}`,
    a.border && `border:${esc(a.border)}`,
    ...SIDES.map((s) => a[`border-${s}`] && `border-${s}:${esc(a[`border-${s}`])}`),
    a['border-radius'] && `border-radius:${esc(a['border-radius'])}`,
    a['border-radius'] && 'overflow:hidden',
    ...pad('inner-padding'),
  ]
    .filter(Boolean)
    .join(';');
  return `<div class="mahbox-outer" style="${outer}"><div class="mahbox" style="${box}"><div class="mahbox-track" style="display:flex;flex-direction:column;min-height:24px;"></div></div></div>`;
}

export default (editor: Editor, { coreMjmlModel, coreMjmlView }: ComponentPluginOptions) => {
  const { Components } = editor;

  Components.addType(type, {
    isComponent: isComponentType(type),

    model: {
      ...coreMjmlModel,
      defaults: {
        name: getName(editor, 'box') || 'Box',
        tagName: type,
        draggable: componentsToQuery([typeColumn, typeHero, 'mah-row', type]),
        droppable: componentsToQuery(BOX_CHILD_TYPES),
        highlightable: true,
        stylable: [
          'width',
          'align',
          'background-color',
          'border',
          'border-top',
          'border-right',
          'border-bottom',
          'border-left',
          'border-radius',
          'inner-padding',
          'inner-padding-top',
          'inner-padding-right',
          'inner-padding-bottom',
          'inner-padding-left',
          'padding',
          'padding-top',
          'padding-right',
          'padding-bottom',
          'padding-left',
          'container-background-color',
        ],
        'style-default': { ...BOX_DEFAULTS },
        traits: [],
      },
    },

    view: {
      ...coreMjmlView,
      tagName: 'div',
      attributes: {
        style: 'pointer-events: all; display: block; width: 100%; box-sizing: border-box;',
      },

      /** Synchronous canvas template: the box geometry without an MJML round trip. */
      getTemplateFromMjml() {
        return boxCanvasHtml((this.model as any).getMjmlAttributes?.() || this.model.getAttributes());
      },

      getChildrenSelector() {
        return '.mahbox-track';
      },
    },
  });

  // Content can be dropped inside a box.
  BOX_CHILD_TYPES.forEach((childType) => {
    if (childType === type) return;
    const def = Components.getType(childType) as any;
    const current = def?.model?.prototype?.defaults?.draggable;
    if (typeof current !== 'string' || current.includes(`"${type}"`)) return;
    Components.addType(childType, {
      model: { defaults: { draggable: `${current}, ${componentsToQuery(type)}` } },
    } as any);
  });
};

/** Is this a box? */
export const isBox = (cmp?: Component | null) => cmp?.get?.('type') === type;
