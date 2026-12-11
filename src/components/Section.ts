// Specs: https://documentation.mjml.io/#mj-section
import type { Editor } from 'grapesjs';
import { ComponentPluginOptions } from '.';
import { componentsToQuery, getName, isComponentType } from './utils';
import { type as typeBody } from './Body';
import { type as typeWrapper } from './Wrapper';
import { type as typeColumn } from './Column';
import { type as typeGroup } from './Group';
import { layoutChildren, layoutParent } from '../templating/logic';

export const type = 'mj-section';

export default (editor: Editor, { coreMjmlModel, coreMjmlView }: ComponentPluginOptions) => {
  editor.Components.addType(type, {
    isComponent: isComponentType(type),

    model: {
      ...coreMjmlModel,
      defaults: {
        name: getName(editor, 'section'),
        draggable: componentsToQuery([typeBody, typeWrapper]),
        droppable: componentsToQuery([typeColumn, typeGroup, 'mah-row']),
        'style-default': {
          'padding-left': '0px',
          'padding-right': '0px',
          'padding-top': '20px',
          'padding-bottom': '20px',
          'text-align': 'center',
        },
        stylable: [
          'text-align',
          'gutter',
          'max-width',
          'padding', 'padding-top', 'padding-left', 'padding-right', 'padding-bottom',
          'background-color', 'background-url', 'background-repeat', 'background-size', 'background-position',
          'border-radius', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
          'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-width', 'border-style', 'border-color'
        ],
        traits:[
          'id',
          'title',
          {
            type: 'text',
            label: 'Gutter',
            name: 'gutter',
            placeholder: 'eg. 16px',
          },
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
        style: 'pointer-events: all;',
      },

      getMjmlTemplate() {
        const parent = layoutParent(this.model);
        const parentView = parent?.view as any;
        const parentTag = parent?.attributes.tagName;
        // @ts-ignore
        const getInnerMjmlTemplate = parentView?.getInnerMjmlTemplate;

        if (getInnerMjmlTemplate && parentTag === typeWrapper) {
          // Rendered inside its wrapper (and the wrapper inside the body):
          // MJML sizes the section to the wrapper's inner width.
          const wrapperTmpl = parentView.getMjmlTemplate();
          const wrapper = coreMjmlView.getInnerMjmlTemplate.call(parentView);
          return {
            start: `${wrapperTmpl.start}${wrapper.start}`,
            end: `${wrapper.end}${wrapperTmpl.end}`,
          };
        }
        if (getInnerMjmlTemplate && parentTag === typeBody) {
          const mjmlBody = coreMjmlView.getInnerMjmlTemplate.call(parentView);
          return {
            // mjmlBody is already the <mj-body …> with the body's attributes.
            start: `<mjml>${mjmlBody.start}`,
            end: `${mjmlBody.end}</mjml>`,
          };
        } else {
          return {
            start: `<mjml><mj-body>`,
            end: `</mj-body></mjml>`,
          };
        }
      },

      getTemplateFromEl(sandboxEl: any) {
        const parentView = layoutParent(this.model)?.view as any;
        if (layoutParent(this.model)?.get('tagName') === typeWrapper && parentView?.getChildrenSelector) {
          // The section is the wrapper's content: take it from the wrapper's cell.
          const cell = sandboxEl.firstChild?.querySelector?.(parentView.getChildrenSelector());
          if (cell) return cell.innerHTML;
        }
        return coreMjmlView.getTemplateFromEl.call(this, sandboxEl);
      },

      getChildrenSelector() {
        if(this.model.getAttributes()['full-width']){
          return 'table > tbody > tr > td > div table > tbody > tr > td';
        }
        else
          return 'table > tbody > tr > td';
      },

      rerender() {
        coreMjmlView.rerender.call(this);
        const rerenderCols = (parent: any) => {
          layoutChildren(parent).forEach((item: any) => {
            const t = item.attributes.type;
            if (t === typeColumn) item.view?.rerender?.();
            else if (t === typeGroup) rerenderCols(item);
          });
        };
        rerenderCols(this.model);
      },

      init() {
        coreMjmlView.init.call(this);
        this.listenTo(this.model.get('components'), 'add remove', this.render);
      },
    },
  });
};
