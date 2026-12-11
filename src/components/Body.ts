// Specs: https://documentation.mjml.io/#mj-body
import type { Editor } from 'grapesjs';
import { ComponentPluginOptions } from '.';
import { type as typeHero } from './Hero';
import { type as typeRaw } from './Raw';
import { type as typeSection } from './Section';
import { type as typeWrapper } from './Wrapper';
import { componentsToQuery, getName, isComponentType } from './utils';
import { RESPONSIVE_PROP, evResponsiveUpdate, getResponsive } from '../responsive';
import { layoutChildren } from '../templating/logic';

export const type = 'mj-body';

export default (editor: Editor, { coreMjmlModel, coreMjmlView }: ComponentPluginOptions) => {
  editor.Components.addType(type, {
    isComponent: isComponentType(type),
    model: {
      ...coreMjmlModel,
      defaults: {
        name: getName(editor, 'body'),
        droppable: componentsToQuery([typeSection, typeWrapper, typeHero, typeRaw]),
        draggable: false,
        copyable: false,
        removable: false,
        highlightable: false,
        'style-default': { 'width': '600px' },
        stylable: [ 'width', 'background-color', 'padding' ],
        traits: ['id'],
      },
    },

    view: {
      ...coreMjmlView,
      tagName: 'div',
      attributes: {
        style: 'width: 100%; min-height: 100vh',
      },

      getChildrenSelector() {
        return 'div';
      },

      getInnerMjmlTemplate() {
        const orig = coreMjmlView.getInnerMjmlTemplate.call(this);
        return {
          start: `${orig.start}<mj-section></mj-section>`,
          end: orig.end,
        };
      },

      init() {
        coreMjmlView.init.call(this);
        const paint = () => this.paintGutter();
        this.listenTo(this.model, `change:${RESPONSIVE_PROP}`, paint);
        this.listenTo(editor.getModel(), evResponsiveUpdate, paint);
      },

      /** The body's padding (side gutter) on the tier being edited. */
      paintGutter() {
        const container = this.getChildrenContainer?.() as HTMLElement | undefined;
        if (!container) return;
        const ctrl = getResponsive(editor);
        container.style.padding = ctrl.styleAt(this.model, ctrl.getTier()).padding || '';
        container.style.boxSizing = 'border-box';
      },

      renderStyle() {
        this.getChildrenContainer().style.maxWidth = 'none';
        this.getChildrenContainer().style.width = '100%';
        this.paintGutter();
        this.el.setAttribute('style', [this.el.getAttribute('style'), this.attributes.style].filter(Boolean).join(';'));
      },

      rerender() {
        coreMjmlView.rerender.call(this);
        layoutChildren(this.model).forEach((item: any) => {
          if ([typeSection, typeWrapper, typeRaw].indexOf(item.attributes.type) < 0) {
            return;
          }
          item.view.rerender();
        });
      },
    },
  });

};
