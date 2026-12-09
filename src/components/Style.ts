// Specs: https://documentation.mjml.io/#mj-style
import type { Editor } from 'grapesjs';
import { ComponentPluginOptions } from '.';
import { componentsToQuery, isComponentType, mjmlConvert } from './utils';
import { type as typeHead } from './Head';

export const type = 'mj-style';

export default (editor: Editor, { opt, coreMjmlModel, coreMjmlView, sandboxEl }: ComponentPluginOptions) => {
  editor.Components.addType(type, {
    isComponent: isComponentType(type),

    model: {
      ...coreMjmlModel,
      defaults: {
        draggable: componentsToQuery(typeHead),
      },

      // CSS is raw text: `.a > b` must not export as `.a &gt; b` (a broken selector).
      toHTML(opts: any) {
        const attrs = this.getAttrToHTML();
        const strAttr = Object.keys(attrs)
          .map((k) => (attrs[k] !== undefined && attrs[k] !== '' ? ` ${k}="${attrs[k]}"` : ''))
          .join('');
        const inner = this.components()
          .map((cmp: any) => (cmp.is('textnode') ? cmp.get('content') || '' : cmp.toHTML(opts)))
          .join('');
        return `<${this.get('tagName')}${strAttr}>${this.get('content') || ''}${inner}</${this.get('tagName')}>`;
      },
    },
    view: {
      ...coreMjmlView,
      tagName: 'style',

      getMjmlTemplate() {
        return {
          start: `<mjml><mj-head>`,
          end: `</mj-head><mj-body></mj-body></mjml>`,
        };
      },

      getTemplateFromEl(sandboxEl: any) {
        return sandboxEl.querySelector('style').innerHTML;
      },

      renderStyle() {},

      async getTemplateFromMjml() {
        const mjmlTmpl = this.getMjmlTemplate();
        const innerMjml = this.getInnerMjmlTemplate();
        const htmlOutput = await mjmlConvert(opt.mjmlParser, `${mjmlTmpl.start}
          ${innerMjml.start}${innerMjml.end}${mjmlTmpl.end}`, opt.fonts, {}, editor);
        let html = htmlOutput.html;
        const start = html.indexOf('<head>') + 6;
        const end = html.indexOf('</head>');
        html = html.substring(start, end).trim();
        sandboxEl.innerHTML = html;
        return this.getTemplateFromEl(sandboxEl);
      },
    }
  });

};
