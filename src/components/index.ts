import type { Editor, ToHTMLOptions } from 'grapesjs';
import { mjmlConvert, debounce, componentsToQuery } from './utils';
import loadTemplateMarker from '../templating/component';
import { resolveAssets } from '../library/context';
import { placeholderTemplateImages } from '../templating/templateImages';
import loadMjml from './mjml';
import loadHead from './Head';
import loadStyle from './Style';
import loadFont from './Font';
import loadBody from './Body';
import loadWrapper from './Wrapper';
import loadSection from './Section';
import loadGroup from './Group';
import loadColumn from './Column';
import loadText from './Text';
import loadButton from './Button';
import loadImage from './Image';
import loadTable from './Table';
import loadAccordion from './Accordion';
import loadAccordionElement from './AccordionElement';
import loadAccordionTitle from './AccordionTitle';
import loadAccordionText from './AccordionText';
import loadCarousel from './Carousel';
import loadCarouselImage from './CarouselImage';
import loadAttributes from './Attributes';
import loadAll from './All';
import loadMjClass from './MjClass';
import loadBreakpoint from './Breakpoint';
import loadPreview from './Preview';
import loadTitle from './Title';
import loadSocial from './Social';
import loadSocialElement from './SocialElement';
import loadDivider from './Divider';
import loadSpacer from './Spacer';
import loadNavBar from './NavBar';
import loadNavBarLink from './NavBarLink';
import loadHero from './Hero';
import loadIconCard from './IconCard';
import loadMahRow from './MahRow';
import loadDot from './Dot';
import loadBox from './Box';
import loadLinkedComponent from './LinkedComponent';
import loadRaw from './Raw';
import { RequiredPluginOptions, PluginOptions } from '..';
import { RESPONSIVE_PROP, getOverrides, getResponsive } from '../responsive';

export type ComponentPluginOptions = {
  /**
   * Core model, which can be extended
   */
  coreMjmlModel: any;
  /**
   * Core view, which can be extended
   */
  coreMjmlView: any;
  opt: Required<PluginOptions>;
  sandboxEl: HTMLDivElement;
  componentsToQuery: typeof componentsToQuery;
};

export default (editor: Editor, opt: RequiredPluginOptions) => {
  const { Components } = editor;
  // @ts-ignore
  const ComponentsView = Components.ComponentsView;
  // An inert document: markup parsed here never loads images or runs
  // handlers (`<img onerror>` in imported MJML) in the editor's window.
  const sandboxEl = document.implementation.createHTMLDocument('').createElement('div');

  const responsive = getResponsive(editor);
  const BaseModel = Components.getType('default')!.model.prototype as any;
  const BaseView = Components.getType('default')!.view.prototype as any;

  // MJML Core model.
  // Styles and MJML attributes are the same thing here: `style` mirrors
  // `attributes`, which hold the base (mobile) tier. While the Style Manager
  // edits a Tablet/Desktop tier, `getStyle`/`setStyle` read and write that
  // tier's overrides instead (see `responsive/`).
  /**
   * HTML inside MJML elements (links, spans, bold… in `mj-text`, `mj-button`,
   * `mj-table`): GrapesJS keeps their `style` as `#id` CSS rules, which MJML
   * never sees. Print it inline instead (email clients need inline styles),
   * without the generated id. Applies to nested elements too (`opts` flows down).
   */
  const isMjmlTag = (tag?: string) => /^(mj-|mah-|mjml$)/.test(String(tag || ''));
  const inlineHtmlAttributes = (model: any, attrs: Record<string, any>) => {
    const out = { ...attrs };
    const own = model.get('attributes') || {};
    const style = model.getAttributes?.().style;
    // GrapesJS gives styled elements an id (`i` + 3–8 random chars) to hang
    // their CSS rule on; with the style inline it has no purpose.
    const generated = !own.id || (!!style && /^i[a-z0-9]{3,8}$/.test(String(own.id)));
    if (generated && !model.__getSymbol?.() && !model.__getSymbols?.()) delete out.id;
    if (style) out.style = style;
    return out;
  };

  const coreMjmlModel = {
    init() {
      const own = { ...this.get('style'), ...this.get('attributes') };
      const defaults = { ...this.get('style-default') };
      // A `padding` shorthand from the source must not be shadowed by the
      // type's default longhands (MJML lets longhands win), otherwise e.g.
      // `<mj-image padding="0">` previews with the default 25px sides.
      if (own.padding !== undefined && own.padding !== '') {
        ['top', 'right', 'bottom', 'left'].forEach((side) => {
          if (!(`padding-${side}` in own)) delete defaults[`padding-${side}`];
        });
      }
      const attrs = { ...defaults, ...own };
      this.set('attributes', attrs);
      this.set('style', attrs);
      // Undo restores a snapshot with `set()`, which can't remove keys the
      // snapshot lacks: keep the key around so the first override is undoable.
      if (!(RESPONSIVE_PROP in this.attributes)) this.attributes[RESPONSIVE_PROP] = undefined;
      this.listenTo(this, 'change:style', this.handleStyleChange);
      this.listenTo(this, 'change:attributes', this.handleAttributeChange);
    },

    getStyle(...args: any[]) {
      const tier = responsive.editingTier(this);
      if (!tier) return BaseModel.getStyle.apply(this, args);
      const style = { ...getOverrides(this)[tier] };
      return typeof args[0] === 'string' && args[0] ? style[args[0]] : style;
    },

    setStyle(prop: any = {}, opts: any = {}) {
      const tier = responsive.editingTier(this);
      if (!tier) return BaseModel.setStyle.call(this, prop, opts);
      const style = typeof prop === 'string' ? this.parseStyle(prop) : { ...prop };
      responsive.setTierStyle(this, tier, style, opts);
      return style;
    },

    /**
     * `addAttributes` merges in `getAttributes()`, which carries a `style`
     * string serialized from the *previous* values. The core then parses it
     * back with `setStyle`, which (style mirrors attributes here) reverts the
     * update. MJML attributes never need an inline `style`, so drop it.
     */
    setAttributes(attrs: Record<string, any> = {}, opts: any = {}) {
      const { style, ...rest } = attrs;
      this.set('attributes', rest, opts);
      return this;
    },

    handleAttributeChange(m: any, v: any, opts: any) {
      BaseModel.setStyle.call(this, this.get('attributes'), opts);
    },

    getStylesToAttributes() {
      const { __p, ...style } = this.get('style') || {};
      return style;
    },

    handleStyleChange(m: any, v: any, opts: any) {
      this.set('attributes', this.getStylesToAttributes(), opts);
    },

    /** Add the responsive class token (if any) to MJML attributes. */
    withResponsiveClass(attr: Record<string, any>) {
      const token = responsive.classNameFor(this);
      if (token) attr['css-class'] = [attr['css-class'], token].filter(Boolean).join(' ');
      return attr;
    },

    getMjmlAttributes() {
      const { style, ...attr } = this.get('attributes') || {};
      const src = this.get('src');
      if (src) attr.src = src;
      // With a preset (mj-class), default values must not mask the preset's.
      if (attr['mj-class']) {
        const defaults = this.get('style-default') || {};
        for (const prop in attr) if (prop !== 'mj-class' && attr[prop] && attr[prop] === defaults[prop]) delete attr[prop];
      }
      return this.withResponsiveClass(attr);
    },

    /**
     * This will avoid rendering default attributes
     * @return {Object}
     */
    getAttrToHTML() {
      const { style, id, ...attr } = this.get('attributes') || {};
      const defaults = this.get('style-default') || {};

      for (const prop in attr) {
        const value = attr[prop];
        if (value && value === defaults[prop]) delete attr[prop];
      }

      return this.withResponsiveClass(attr);
    },

    /**
     * Have to change a few things for the MJML's xml (no id, style, class)
     */
    toHTML(opts: ToHTMLOptions) {
      const tag = this.get('tagName');
      const voidTag = this.get('void');
      const attr = this.getAttrToHTML();
      let strAttr = '';

      for (const prop in attr) {
        const val = attr[prop];
        strAttr += typeof val !== 'undefined' && val !== '' ? ` ${prop}="${val}"` : '';
      }

      let code = `<${tag}${strAttr}${voidTag ? '/' : ''}>` + this.get('content');
      this.components().forEach((model: any) => {
        code += isMjmlTag(model.get('tagName')) ? model.toHTML(opts) : model.toHTML({ ...opts, attributes: inlineHtmlAttributes });
      });

      return voidTag ? code : `${code}</${tag}>`;
    },

    isHidden() {
      return (this.get('style') || {}).display === 'none';
    },
  } as any;

  /**
   * MJML Core View.
   * MJML is designed to compile from a valid MJML document therefore any time we update some component
   * we have to recompile its MJML to HTML.
   *
   * To get the proper HTML of our updated component we have to build a new MJML document and here we can
   * find different helpers to accomplish that (eg. `getMjmlTemplate`, `getInnerMjmlTemplate`).
   *
   * Once the MJML is compiled (in `getTemplateFromMjml`) we have to extract its HTML from the
   * element (`getTemplateFromEl`).
   *
   * We should also instruct the editor to understand where new inner components are placed in our compiled
   * HTML once they are dropped inside, for that case you can rely on `getChildrenSelector` in your
   * component definition.
   *
   * Each MJML element differs in its output HTML structure and might also change based on inner components
   * (you might need to change `getMjmlTemplate` based on current inner Components).
   *
   * One easy way to test the HTML output is to use MJML live editor (https://mjml.io/try-it-live) with the
   * "View HTML" enabled and check there how it changes in order to override properly provided helpers.
   *
   */
  const coreMjmlView = {
    init() {
      this.stopListening(this.model, 'change:style');
      this.listenTo(this.model, 'change:attributes change:src', this.rerender);
      this.listenTo(this.model, `change:${RESPONSIVE_PROP}`, this.onResponsiveChange);
      this.debouncedRender = debounce(this.render.bind(this), 0);
    },

    /**
     * Override values are previewed through the canvas stylesheet; only
     * re-render when the class token appears or disappears.
     */
    onResponsiveChange() {
      const { model } = this;
      const had = !!Object.keys(model.previous(RESPONSIVE_PROP) || {}).length;
      const has = !!Object.keys(getOverrides(model)).length;
      had !== has && this.rerender();
    },

    rerender() {
      this.render(null, null, {}, 1);
    },

    /**
     * Get the base MJML template wrapper tags
     */
    getMjmlTemplate() {
      return {
        start: `<mjml>`,
        end: `</mjml>`,
      };
    },

    /**
     * Build the MJML of the current component
     */
    getInnerMjmlTemplate() {
      const { model } = this;
      const tagName = model.get('tagName');
      const attr = model.getMjmlAttributes();
      let strAttr = '';

      for (const prop in attr) {
        const val = attr[prop];
        // A `"` in a value would end the attribute (and inject markup).
        strAttr += typeof val !== 'undefined' && val !== '' ? ` ${prop}="${String(val).replace(/"/g, '&quot;')}"` : '';
      }

      return {
        start: `<${tagName}${strAttr}>`,
        end: `</${tagName}>`,
      };
    },

    /**
     * Get the proper HTML string from the element containing compiled MJML template.
     */
    getTemplateFromEl(sandboxEl: any) {
      return sandboxEl.firstChild.innerHTML;
    },

    /**
     * Get HTML from MJML template.
     */
    async getTemplateFromMjml() {
      const mjmlTmpl = this.getMjmlTemplate();
      const innerMjml = this.getInnerMjmlTemplate();
      const mjml = `${mjmlTmpl.start}${innerMjml.start}${innerMjml.end}${mjmlTmpl.end}`;
      const htmlOutput = await mjmlConvert(opt.mjmlParser, mjml, opt.fonts, {}, editor);
      // Project-relative images (assets/…) load from the workspace on the canvas;
      // template-code image URLs ($item.image) show a placeholder.
      let html = placeholderTemplateImages(resolveAssets(htmlOutput.html, editor), editor);
      html = html.replace(/<body(.*)>/, '<body>');
      const start = html.indexOf('<body>') + 6;
      const end = html.indexOf('</body>');
      html = html.substring(start, end).trim();
      sandboxEl.innerHTML = html;
      return this.getTemplateFromEl(sandboxEl);
    },

    /**
     * Render children components
     * @private
     */
    renderChildren(appendChildren: boolean) {
      this.updateContent();
      const container = this.getChildrenContainer();

      // This trick will help perfs by caching children
      if (!appendChildren || !this.childrenView) {
        this.childrenView =
          this.childrenView ||
          // @ts-ignore
          new ComponentsView({
            collection: this.model.get('components'),
            // @ts-ignore
            config: this.config,
            componentTypes: this.opts.componentTypes,
          });
        this.childNodes = this.childrenView.render(container).el.childNodes;
      } else {
        this.childrenView.parentEl = container;
      }

      const childNodes = Array.prototype.slice.call(this.childNodes);

      for (let i = 0, len = childNodes.length; i < len; i++) {
        container.appendChild(childNodes.shift());
      }
    },

    checkVisibility() {
      if (this.model.isHidden?.()) {
        this.el.style.display = 'none';
      }
    },

    renderStyle() {
      this.el.style.cssText = this.attributes.style;
      this.checkVisibility();
    },

    render(p: any, c: any, opts: any, appendChildren: boolean) {
      this.renderAttributes();
      const seq = (this._renderSeq = (this._renderSeq || 0) + 1);
      const finish = (html: string) => {
        if (seq !== this._renderSeq || this._removed) return;
        this.el.innerHTML = html;
        this.renderChildren(appendChildren);
        this.childNodes = this.getChildrenContainer().childNodes;
        this.renderStyle();
        this.postRender();
      };
      const result = this.getTemplateFromMjml();
      if (result && typeof result.then === 'function') {
        result.then(finish, () => {});
      } else {
        finish(result);
      }

      return this;
    },

    remove(...args: any[]) {
      this._removed = true;
      this._renderSeq = (this._renderSeq || 0) + 1;
      return BaseView.remove.apply(this, args);
    },
  } as any;

  // MJML Internal view (for elements inside mj-columns)
  const compOpts = { coreMjmlModel, coreMjmlView, opt, sandboxEl, componentsToQuery };

  // Avoid the <body> tag from the default wrapper
  editor.Components.addType('wrapper', {
    model: {
      defaults: {
        highlightable: false,
      },
      toHTML(opts: any) {
        return this.getInnerHTML(opts)!;
      },
    },
  });

  [
    loadMjml,
    loadHead,
    loadStyle,
    loadFont,
    loadBody,
    loadWrapper,
    loadSection,
    loadGroup,
    loadColumn,
    loadButton,
    loadText,
    loadImage,
    loadTable,
    loadAccordion,
    loadAccordionElement,
    loadAccordionTitle,
    loadAccordionText,
    loadCarousel,
    loadCarouselImage,
    loadAttributes,
    loadAll,
    loadMjClass,
    loadBreakpoint,
    loadPreview,
    loadTitle,
    loadSocial,
    loadSocialElement,
    loadDivider,
    loadSpacer,
    loadNavBar,
    loadNavBarLink,
    loadHero,
    loadIconCard,
    loadMahRow,
    loadDot,
    loadBox,
    loadLinkedComponent,
    loadRaw,
    // After mj-raw: template markers are mj-raw elements too.
    loadTemplateMarker,
    ...opt.customComponents,
  ].forEach((module) => module(editor, compOpts));
};
