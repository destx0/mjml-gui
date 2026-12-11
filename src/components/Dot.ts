// `<mah-dot>`: a filled circle (legend key, status) or, with text, a round
// badge. Compiled by `libs/mjml/mah-dot`; Outlook gets a VML oval.
import type { Component, Editor } from 'grapesjs';
import { ComponentPluginOptions } from '.';
import { componentsToQuery, getName, isComponentType } from './utils';
import { type as typeColumn } from './Column';
import { type as typeHero } from './Hero';

export const type = 'mah-dot';

export default (editor: Editor, { coreMjmlModel, coreMjmlView }: ComponentPluginOptions) => {
  editor.Components.addType(type, {
    isComponent: isComponentType(type),

    model: {
      ...coreMjmlModel,
      defaults: {
        name: getName(editor, 'dot') || 'Dot',
        tagName: type,
        draggable: componentsToQuery([typeColumn, typeHero, 'mah-row', 'mj-icon-card']),
        droppable: false,
        stylable: [
          'width',
          'background-color',
          'color',
          'font-family',
          'font-size',
          'font-weight',
          'align',
          'padding',
          'padding-top',
          'padding-right',
          'padding-bottom',
          'padding-left',
          'container-background-color',
        ],
        'style-default': {
          width: '18px',
          'background-color': '#295a76',
          color: '#ffffff',
          'font-size': '12px',
          'font-weight': 'bold',
          align: 'left',
        },
        traits: [],
      },
    },

    view: {
      ...coreMjmlView,
      tagName: 'tr',
      attributes: {
        style: 'display: table; width: 100%; user-select: none;',
      },

      getMjmlTemplate() {
        return {
          start: `<mjml><mj-body><mj-column>`,
          end: `</mj-column></mj-body></mjml>`,
        };
      },

      getTemplateFromEl(sandboxEl: any) {
        return sandboxEl.querySelector('tr').innerHTML;
      },

      getChildrenSelector() {
        return 'td';
      },
    },
  });
};

/** A dot's badge text ('' for a plain dot). */
export function dotLabel(dot: Component): string {
  return dot
    .components()
    .map((c: Component) => (c.get('type') === 'textnode' ? String(c.get('content') || '') : c.toHTML()))
    .join('')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

/** Set a dot's badge text (a number, a short label); '' makes it a plain dot. */
export function setDotLabel(dot: Component, text: string) {
  const value = text.trim();
  if (value === dotLabel(dot)) return;
  dot.components().reset(value ? ([{ type: 'textnode', content: value }] as any) : []);
  (dot.view as any)?.rerender?.();
}
