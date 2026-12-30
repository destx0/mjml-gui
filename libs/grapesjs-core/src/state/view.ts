/** mahMail: the base of every view (replaces Backbone.View, same API). `$el` is a cash-dom object. */
import { result, uniqueId } from '../utils/helpers';
import $ from '../utils/cash-dom';
import { Emitter } from './events';
import { extendClass } from './extend';
import type { Collection } from './collection';
import type { Model } from './model';

type OrGetter<T> = T | (() => T);

/** `'click .selector'`: a method's name, or a function. */
export interface EventsHash {
  [selector: string]: string | { (event: any): void };
}

export interface ViewOptions<TModel extends Model | undefined = Model, TElement extends Element = HTMLElement> {
  model?: TModel;
  collection?: Collection<any>;
  el?: TElement | any;
  id?: string;
  attributes?: Record<string, any>;
  className?: string;
  tagName?: string;
  events?: OrGetter<EventsHash>;
}

const OPTIONS = ['model', 'collection', 'el', 'id', 'attributes', 'className', 'tagName', 'events'];

export interface View<TModel extends Model | undefined = Model, TElement extends Element = HTMLElement> {
  model: TModel;
  collection: Collection<any>;
  el: TElement;
  $el: any;
  cid: string;
  id?: string;
  className?: string;
  tagName: string;
  attributes: Record<string, any>;
  events(): EventsHash;
}

export class View<TModel extends Model | undefined = Model, TElement extends Element = HTMLElement> extends Emitter {
  /** Do not use in TypeScript, extend the class. */
  static extend(properties?: any, classProperties?: any): any {
    return extendClass.call(this, properties, classProperties);
  }

  constructor(options?: ViewOptions<TModel, TElement> | any) {
    super();
    this.cid = uniqueId('view');
    this.preinitialize(options);
    if (options) for (const key of OPTIONS) if (key in options) (this as any)[key] = options[key];
    this._ensureElement();
    this.initialize(options);
  }

  preinitialize(options?: any): void {}

  initialize(options?: any): void {}

  $(selector: string): any {
    return this.$el.find(selector);
  }

  render(...args: any[]): any {
    return this;
  }

  remove(...args: any[]): any {
    this._removeElement();
    this.stopListening();
    return this;
  }

  setElement(element: any): this {
    this.undelegateEvents();
    this._setElement(element);
    this.delegateEvents();
    return this;
  }

  delegateEvents(events?: EventsHash): this {
    const hash: EventsHash | undefined = events || result(this, 'events');
    if (!hash) return this;
    this.undelegateEvents();
    for (const key in hash) {
      let method: any = hash[key];
      if (typeof method !== 'function') method = (this as any)[method];
      if (!method) continue;
      const [, name, selector] = key.match(/^(\S+)\s*(.*)$/)!;
      this.delegate(name, selector, method.bind(this));
    }
    return this;
  }

  delegate(eventName: string, selector: string, listener: (event: any) => void): this {
    this.$el.on(`${eventName}.delegateEvents${this.cid}`, selector, listener);
    return this;
  }

  undelegateEvents(): this {
    this.$el?.off(`.delegateEvents${this.cid}`);
    return this;
  }

  /** @private */
  _removeElement() {
    this.$el.remove();
  }

  /** @private */
  _setElement(el: any) {
    const wrapped = $(el);
    this.$el = wrapped;
    this.el = wrapped[0] as any;
  }

  /** @private */
  _createElement(tagName: string): Node {
    return document.createElement(tagName);
  }

  /** @private */
  _ensureElement() {
    if (this.el) return void this.setElement(result(this, 'el'));
    const attrs: any = { ...result(this, 'attributes') };
    if (this.id) attrs.id = result(this, 'id');
    if (this.className) attrs.class = result(this, 'className');
    this.setElement(this._createElement(result(this, 'tagName')));
    this._setAttributes(attrs);
  }

  /** @private */
  _setAttributes(attributes: Record<string, any>) {
    this.$el.attr(attributes);
  }
}

(View.prototype as any).tagName = 'div';
