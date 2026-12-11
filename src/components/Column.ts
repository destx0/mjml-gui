// Specs: https://documentation.mjml.io/#mj-column
import type { Editor } from 'grapesjs';
import { ComponentPluginOptions } from '.';
import { addFrameCss, componentsToQuery, getName, isComponentType, mjmlConvert } from './utils';
import { type as typeSection } from './Section';
import { syncRowSlotStyles } from './MahRow';

export const type = 'mj-column';

export default (editor: Editor, { opt, coreMjmlModel, coreMjmlView, sandboxEl }: ComponentPluginOptions) => {
  const clmPadd = opt.columnsPadding;

  editor.Components.addType(type, {
    isComponent: isComponentType(type),
    model: {
      ...coreMjmlModel,
      defaults: {
        name: getName(editor, 'column'),
        draggable: componentsToQuery([typeSection, 'mj-group', 'mah-row']),
        stylable: [
          'background-color',
          'vertical-align',
          'sizing',
          'width',
          'border-radius',
          'border-top-left-radius',
          'border-top-right-radius',
          'border-bottom-left-radius',
          'border-bottom-right-radius',
          'border', 'border-top', 'border-right', 'border-bottom', 'border-left',
          'border-width',
          'border-style',
          'border-color',
          'padding',
          'padding-top',
          'padding-left',
          'padding-right',
          'padding-bottom',
        ],
        'style-default': {
          'vertical-align': 'top',
        },
      },
    },

    view: {
      ...coreMjmlView,
      tagName: 'div',
      attributes: {
        style: clmPadd ? `padding: ${clmPadd};` : '',
      },

      async getTemplateFromMjml() {
        const mjmlTmpl = this.getMjmlTemplate();
        const innerMjml = this.getInnerMjmlTemplate();
        const htmlOutput = await mjmlConvert(
          opt.mjmlParser,
          `${mjmlTmpl.start}
          ${innerMjml.start}${innerMjml.end}${mjmlTmpl.end}`,
          opt.fonts,
          { canvas: true } as any,
          editor,
        );
        const html = htmlOutput.html;

        // I need styles for responsive columns
        const styles: string[] = [];
        sandboxEl.innerHTML = html;
        const styleArr: HTMLStyleElement[] = Array.from(sandboxEl.querySelectorAll('style'));
        styleArr.forEach((item) => {
          styles.push(item.innerHTML);
        });

        const content = html.replace(/<body(.*)>/, '<body>');
        const start = content.indexOf('<body>') + 6;
        const end = content.indexOf('</body>');
        sandboxEl.innerHTML = content.substring(start, end).trim();
        const componentEl = this.getTemplateFromEl(sandboxEl);

        // Copy all rendered attributes (TODO need for all)
        const attributes: Record<string, any> = {};
        const elAttrs = componentEl.attributes;

        for (let elAttr, i = 0, len = elAttrs.length; i < len; i++) {
          elAttr = elAttrs[i];
          attributes[elAttr.name] = elAttr.value;
        }

        return {
          attributes,
          content: componentEl.innerHTML,
          style: styles.join(' '),
        };
      },

      isInMahRow() {
        return this.model.parent?.()?.get?.('type') === 'mah-row';
      },

      render() {
        this.renderAttributes();
        if (this.isInMahRow()) {
          // Synchronous canvas rendering inside <mah-row> (flex slot, zero flicker).
          this.el.innerHTML =
            '<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;"><tbody></tbody></table>';
          this.getChildrenContainer().innerHTML = this.model.get('content')!;
          this.renderChildren();
          const parent = this.model.parent?.();
          if (parent) syncRowSlotStyles(parent);
          this.checkVisibility();
          this.updateStatus();
          this.postRender();
          return this;
        }
        const seq = (this._renderSeq = (this._renderSeq || 0) + 1);
        Promise.resolve(this.getTemplateFromMjml()).then(
          (mjmlResult: { attributes: Record<string, any>; content: string; style: string }) => {
            if (seq !== this._renderSeq || this._removed) return;
            this.el.innerHTML = mjmlResult.content;
            this.$el.attr(mjmlResult.attributes);
            addFrameCss(editor, mjmlResult.style);
            this.getChildrenContainer().innerHTML = this.model.get('content')!;
            this.renderChildren();
            this.renderStyle();

            // In case mjmlResult.attributes removes necessary stuff
            this.updateStatus();
            this.postRender();
          },
          () => {},
        );

        return this;
      },

      renderStyle() {
        if (this.isInMahRow()) {
          const parent = this.model.parent?.();
          if (parent) syncRowSlotStyles(parent);
          this.checkVisibility();
          return;
        }
        const { model, attributes, el } = this;
        const modelStyle = model.get('style') || {};
        const stylable = model.get('stylable') as string[];
        const styles = Object.keys(modelStyle)
          .filter((prop) => stylable.indexOf(prop) > -1)
          .map((prop) => `${prop}:${modelStyle[prop]};`);
        const styleResult = [attributes.style, styles.join(' '), el.getAttribute('style')].filter(Boolean).join(';');
        el.setAttribute('style', styleResult);
        // #290 Fix double borders
        el.firstElementChild?.setAttribute('style', '');
        this.checkVisibility();
      },

      getMjmlTemplate() {
        // Need it for responsive columns and MJML 5 section gutters
        const total = Math.max(this.model.collection.length || 1, 1);
        const rawIdx = typeof this.model.collection.indexOf === 'function' ? this.model.collection.indexOf(this.model) : 0;
        const idx = rawIdx >= 0 ? rawIdx : 0;
        const before = Array(idx).fill('<mj-column></mj-column>').join('');
        const after = Array(Math.max(total - 1 - idx, 0)).fill('<mj-column></mj-column>').join('');
        // Columns inside an mj-group must be previewed inside one as well.
        const inGroup = this.isInGroupPreview();
        const section = inGroup ? this.model.parent?.()?.parent?.() : this.model.parent?.();
        const sectionAttrs = section?.get?.('type') === 'mj-section' ? section.getAttributes?.() || {} : {};
        const secAttrStr = ['gutter', 'direction']
          .map((k) => (sectionAttrs[k] ? ` ${k}="${String(sectionAttrs[k]).replace(/"/g, '&quot;')}"` : ''))
          .join('');

        return {
          start: `<mjml><mj-body><mj-section${secAttrStr}>${inGroup ? '<mj-group>' : ''}${before}`,
          end: `${after}${inGroup ? '</mj-group>' : ''}</mj-section></mj-body></mjml>`,
        };
      },

      isInGroupPreview() {
        // `mj-group` type, see ./Group.ts (string literal to avoid a
        // circular import, as Group.ts already imports from this file).
        return this.model.parent?.()?.get?.('type') === 'mj-group';
      },

      getTemplateFromEl(sandboxEl: any) {
        const rawIdx = typeof this.model?.collection?.indexOf === 'function' ? this.model.collection.indexOf(this.model) : 0;
        const idx = rawIdx >= 0 ? rawIdx : 0;
        if (this.isInGroupPreview()) {
          const groupEl = sandboxEl.firstChild.querySelector('div > table > tbody > tr > td > div');
          const cols = groupEl?.querySelectorAll('div[class*="mj-column-"]');
          return cols?.[idx] || cols?.[0] || groupEl;
        }
        const cols = sandboxEl.firstChild.querySelectorAll('div > table > tbody > tr > td > div[class*="mj-column-"]');
        return cols[idx] || cols[0] || sandboxEl.firstChild.querySelector('div > table > tbody > tr > td > div');
      },

      getChildrenSelector() {
        return 'table';
      },
    },
  });
};
