import { isArray, isObject, isString, keys } from '../../utils/helpers';
import { Model, ObjectAny, ObjectHash, SetOptions } from '../../common';
import ParserCss from '../../parser/model/ParserCss';
import Selectors from '../../selector_manager/model/Selectors';
import { shallowDiff } from '../../utils/mixins';
import EditorModel from '../../editor/model/Editor';
import CssRuleView from '../../css_composer/view/CssRuleView';
import ComponentView from '../../dom_components/view/ComponentView';
import Frame from '../../canvas/model/Frame';
import { ToCssOptions } from '../../css_composer/model/CssRule';

export type StyleProps = Record<string, string | string[] | ObjectAny>;

export interface UpdateStyleOptions extends SetOptions {
  partial?: boolean;
  addStyle?: StyleProps;
  inline?: boolean;
  noEvent?: boolean;
}

export type StyleableView = ComponentView | CssRuleView;

const parserCss = new ParserCss();

export const getLastStyleValue = (value: string | string[]) => {
  return isArray(value) ? value[value.length - 1] : value;
};

export interface StyleableModelProperties extends ObjectHash {
  selectors?: any;
  style?: StyleProps | string;
}

export interface GetStyleOpts {
  withNested?: boolean;
}

/** The model's own values, with what is changed in place copied. */
export function copyProps<T extends ObjectAny>(props: T): T {
  const copy: ObjectAny = { ...props };
  if (copy.attributes) copy.attributes = { ...copy.attributes };
  if (isObject(copy.style)) copy.style = { ...copy.style };
  return copy as T;
}

export default class StyleableModel<T extends StyleableModelProperties = any> extends Model<T, UpdateStyleOptions> {
  em?: EditorModel;
  views: StyleableView[] = [];
  view?: StyleableView;
  opt: { em?: EditorModel };

  constructor(attributes: T, options: { em?: EditorModel } = {}) {
    super(attributes, { ...options });
    this.em = options.em;
    this.opt = options;
  }

  /**
   * Parse style string to an object
   * @param  {string} str
   * @returns
   */
  parseStyle(str: string) {
    return this.em?.Parser?.parseStyle(str) ?? parserCss.parseStyle(str);
  }

  /**
   * Trigger style change event with a new object instance
   * @param {Object} prop
   * @return {Object}
   */
  extendStyle(prop: ObjectAny): ObjectAny {
    return { ...this.__getStyleForExtend(), ...prop };
  }

  protected __getStyleForExtend() {
    return this.getStyle('', {});
  }

  protected __getStyleForUpdate(opts: UpdateStyleOptions = {}) {
    return this.getStyle('', {});
  }

  protected __normalizeStyle(style: ObjectAny, opts: UpdateStyleOptions = {}) {
    return style;
  }

  protected __onStyleUpdate(propOrig: StyleProps, opts: UpdateStyleOptions = {}) {}

  protected __getStyleResult(
    style: StyleProps,
    prop: keyof StyleProps | '' | undefined,
    opts: GetStyleOpts = {},
  ): StyleProps | StyleProps[keyof StyleProps] | undefined {
    const shouldReturnFull = !prop || prop === '';
    return shouldReturnFull ? style : style[prop];
  }

  /**
   * Get style object
   * @return {Object}
   */
  getStyle(opts?: GetStyleOpts): StyleProps;
  getStyle(prop: '' | undefined, opts?: GetStyleOpts): StyleProps;
  getStyle<K extends keyof StyleProps>(prop: K, opts?: GetStyleOpts): StyleProps[K] | undefined;
  getStyle(
    prop?: keyof StyleProps | '' | ObjectAny,
    opts: GetStyleOpts = {},
  ): StyleProps | StyleProps[keyof StyleProps] | undefined {
    const isPropObject = isObject(prop);
    const resolvedProp = isPropObject ? '' : prop;
    const resolvedOpts = isPropObject ? (prop as GetStyleOpts) : opts;
    const rawStyle = this.get('style');
    const parsedStyle: StyleProps = isString(rawStyle)
      ? this.parseStyle(rawStyle)
      : isObject(rawStyle)
        ? { ...rawStyle }
        : {};

    delete parsedStyle.__p;

    return this.__getStyleResult(parsedStyle, resolvedProp, resolvedOpts);
  }

  /**
   * Set new style object
   * @param {Object|string} prop
   * @param {Object} opts
   * @return {Object} Applied properties
   */
  setStyle(prop: string | ObjectAny = {}, opts: UpdateStyleOptions = {}) {
    if (isString(prop)) {
      prop = this.parseStyle(prop);
    }

    prop = this.__normalizeStyle(prop, opts);

    const propOrig = this.__getStyleForUpdate(opts);

    if (opts.partial || opts.avoidStore) {
      opts.avoidStore = true;
      prop.__p = true;
    } else {
      delete prop.__p;
    }

    const propNew = { ...prop };
    let newStyle = { ...propNew };

    keys(newStyle).forEach((key) => {
      // Remove empty style properties
      if (newStyle[key] === '') {
        delete newStyle[key];
        return;
      }
    });

    this.set({ style: newStyle } as Partial<T>, opts);
    newStyle = this.attributes['style'] as StyleProps;

    const changedKeys = Object.keys(shallowDiff(propOrig, propNew));
    const diff: ObjectAny = changedKeys.reduce((acc, key) => {
      return {
        ...acc,
        [key]: newStyle[key],
      };
    }, {});
    // Delete the property used for partial updates
    delete diff.__p;

    keys(diff).forEach((pr) => {
      const { em } = this;
      if (opts.noEvent) {
        return;
      }

      this.trigger(`change:style:${pr}`);
      if (em) {
        em.trigger('styleable:change', this, pr, opts);
        em.trigger(`styleable:change:${pr}`, this, pr, opts);
      }
    });

    this.__onStyleUpdate(propOrig, opts);

    return newStyle;
  }

  getView(frame?: Frame) {
    let { em, view } = this;
    const views = this.views || [];
    const frm = frame || em?.getCurrentFrameModel();
    return frm ? views.find((v) => v.frameView === frm.view) : views[0] || view;
  }

  setView(view: StyleableView) {
    let { views } = this;
    !views.includes(view) && views.push(view);
  }

  removeView(view: StyleableView) {
    const { views } = this;
    views.splice(views.indexOf(view), 1);
  }

  updateView() {
    this.views.forEach((view) => view.updateStyles());
  }

  /**
   * Add style property
   * @param {Object|string} prop
   * @param {string} value
   * @example
   * this.addStyle({color: 'red'});
   * this.addStyle('color', 'blue');
   */
  addStyle(prop: string | ObjectAny, value: any = '', opts: UpdateStyleOptions = {}) {
    if (typeof prop == 'string') {
      prop = {
        [prop]: value,
      };
    } else {
      opts = value || {};
    }

    opts.addStyle = prop;
    prop = this.extendStyle(prop);
    this.setStyle(prop, opts);
  }

  /**
   * Remove style property
   * @param {string} prop
   */
  removeStyle(prop: string) {
    let style = this.getStyle();
    delete style[prop];
    this.setStyle(style);
  }

  /**
   * Returns string of style properties
   * @param {Object} [opts={}] Options
   * @return {String}
   */
  styleToString(opts: ToCssOptions = {}) {
    const style = opts.style || (this.getStyle('', opts as any) as StyleProps);
    return this.__styleToString(style, opts);
  }

  protected __styleToString(style: StyleProps, opts: ToCssOptions = {}) {
    const result: string[] = [];

    for (let prop in style) {
      const firstChars = prop.substring(0, 2);
      const isPrivate = firstChars === '__';

      if (isPrivate) continue;

      const value = this.__stylePropToString(prop, style[prop], opts);
      value && result.push(value);
    }

    return result.join('');
  }

  protected __stylePropToString(prop: string, value: StyleProps[keyof StyleProps], opts: ToCssOptions = {}) {
    const result: string[] = [];
    const imp = opts.important;
    const important = isArray(imp) ? imp.indexOf(prop) >= 0 : imp;
    const values = isArray(value) ? (value as string[]) : [value];

    (values as string[]).forEach((val: string) => {
      const value = `${val}${important ? ' !important' : ''}`;
      value && result.push(`${prop}:${value};`);
    });

    return result.join('');
  }

  getSelectors() {
    return (this.get('selectors') || this.get('classes')) as Selectors;
  }

  getSelectorsString(opts?: ObjectAny) {
    // @ts-ignore
    return this.selectorsToString ? this.selectorsToString(opts) : this.getSelectors().getFullString();
  }

  clone(attributes?: Partial<T>, opts?: any): typeof this {
    const props = copyProps(this.attributes);
    const mergedProps = { ...props, ...attributes };
    const mergedOpts = { ...this.opt, ...opts };

    const ClassConstructor = this.constructor as new (attributes: any, opts?: any) => typeof this;

    return new ClassConstructor(mergedProps, mergedOpts);
  }

  toJSON(opts?: ObjectAny, attributes?: Partial<T>) {
    if (opts?.fromUndo) return { ...super.toJSON(opts) };
    return copyProps({ ...this.attributes, ...attributes });
  }
}
