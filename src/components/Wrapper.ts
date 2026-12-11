// Specs: https://documentation.mjml.io/#mjml-wrapper
import type { Editor } from 'grapesjs';
import { ComponentPluginOptions } from '.';
import { componentsToQuery, getName, isComponentType } from './utils';
import { type as typeBody } from './Body';
import { type as typeSection } from './Section';
import { layoutChildren, layoutParent } from '../templating/logic';

export const type = 'mj-wrapper';

export default (editor: Editor, { coreMjmlModel, coreMjmlView }: ComponentPluginOptions) => {
  editor.Components.addType(type, {
    isComponent: isComponentType(type),

    model: {
      ...coreMjmlModel,
      defaults: {
        name: getName(editor, 'wrapper'),
        draggable: componentsToQuery(typeBody),
        droppable: componentsToQuery(typeSection),
        'style-default': {
          'padding-left': '0px',
          'padding-right': '0px',
          'padding-top': '20px',
          'padding-bottom': '20px',
          'text-align': 'center',
        },
        stylable: [
          'text-align',
          'padding', 'padding-top', 'padding-left', 'padding-right', 'padding-bottom',
          'background-color', 'background-url', 'background-repeat', 'background-size', 'background-position',
          'border-radius',
          'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-width', 'border-style', 'border-color',
        ],
        traits:[
          'id',
          'title',
          {
            type: 'checkbox',
            label: 'Full width',
            name: 'full-width',
            valueTrue: 'full-width',
            valueFalse: '',
         }
        ],
      },

    },

    view: {
      ...coreMjmlView,
      tagName: 'div',
      attributes: {
        style: 'pointer-events: all; display: table; width: 100%',
      },

      /** Inside the email's own <mj-body>, so the wrapper is as wide as the body. */
      getMjmlTemplate() {
        const parentView = layoutParent(this.model)?.view as any;
        if (parentView?.getInnerMjmlTemplate && layoutParent(this.model)?.get('tagName') === typeBody) {
          const body = coreMjmlView.getInnerMjmlTemplate.call(parentView);
          return { start: `<mjml>${body.start}`, end: `${body.end}</mjml>` };
        }
        return {
          start: `<mjml><mj-body>`,
          end: `</mj-body></mjml>`,
        };
      },

      /** Padding, border or width changes resize the sections inside. */
      rerender() {
        coreMjmlView.rerender.call(this);
        layoutChildren(this.model).forEach((item: any) => item.get('type') === typeSection && item.view?.rerender?.());
      },

      getChildrenSelector() {
        if(this.model.getAttributes()['full-width']){
          return 'table > tbody > tr > td > div table > tbody > tr > td';
        }else
          return 'table > tbody > tr > td';
      },

      init() {
        coreMjmlView.init.call(this);
        this.listenTo(this.model.get('components'), 'add remove', () => {
          this.getChildrenContainer().innerHTML = this.model.get('content')!;
          this.renderChildren();
        });
      },
    }
  });
};
