/**
 * mahMail: the base of every model (replaces Backbone.Model, same API).
 *
 * A model that belongs to the email (`_store` is set) hands each write to the
 * Keystone document first, then tells its listeners.
 */
import * as _ from 'underscore';
import { Emitter } from './events';
import { extendClass } from './extend';
import type { Collection } from './collection';

export type ObjectHash = Record<string, any>;
export type StringKey<T> = keyof T & string;

export interface Silenceable {
  silent?: boolean;
}

export interface ModelSetOptions extends Silenceable {
  validate?: boolean;
}

export interface ModelConstructorOptions<TModel extends Model = Model> extends ModelSetOptions {
  collection?: Collection<TModel>;
  parse?: boolean;
}

export interface ModelDestroyOptions {
  success?: (model: any, response: any, options: any) => void;
  [key: string]: any;
}

/** Where a tracked model or list writes what changed (the undo history over the document). */
export interface Store {
  /** `keys` of `model` got new values. `model._changing`: part of a longer change. */
  onSet(model: any, keys: string[], options: any): void;
  onList(list: any, type: 'add' | 'remove' | 'reset' | 'sort', options: any, model?: any): void;
}

/** Same value? Models are only equal to themselves. */
export function isSame(a: any, b: any): boolean {
  if (a === b) return a !== 0 || 1 / a === 1 / b;
  if (a == null || b == null) return false;
  if (typeof a !== 'object' && typeof b !== 'object') return a !== a && b !== b;
  if (a instanceof Emitter || b instanceof Emitter) return false;
  return _.isEqual(a, b);
}

/** Just made: nothing in it had a value before. */
const NEW: ObjectHash = Object.freeze({});

export interface Model<T extends ObjectHash = any, S = ModelSetOptions, E = any> {
  attributes: Partial<T>;
  changed: Partial<T>;
  cid: string;
  cidPrefix: string;
  collection: Collection<this>;
  id: string | number;
  idAttribute: string;
  validationError: any;
  /** Default attributes: an object, or a method returning one. */
  defaults(): Partial<T>;
  validate(attributes: Partial<T>, options?: any): any;
}

export class Model<T extends ObjectHash = any, S = ModelSetOptions, E = any> extends Emitter {
  /** Do not use in TypeScript, extend the class. */
  static extend(properties?: any, classProperties?: any): any {
    return extendClass.call(this, properties, classProperties);
  }

  /** @private */
  declare _store?: Store;
  /** @private In a `set` whose `change` hasn't fired yet. */
  declare _changing?: boolean;
  /** @private Fire `change` (once more), with these options. */
  declare _pending?: any;
  /** @private What the keys changed by the last `set` held before it. */
  declare _before?: ObjectHash;

  constructor(attributes?: T, options?: ModelConstructorOptions<any> & E) {
    super();
    const opts: any = options || {};
    this.preinitialize(attributes, options as any);
    this.cid = _.uniqueId(this.cidPrefix);
    this.attributes = {};
    if (opts.collection) this.collection = opts.collection;
    const given: any = (opts.parse ? this.parse(attributes || {}, opts) : attributes) || {};
    const defaults: any = _.result(this, 'defaults' as any);
    const attrs: any = {};
    for (const key in defaults) attrs[key] = defaults[key];
    for (const key in given) if (given[key] !== undefined || !(key in attrs)) attrs[key] = given[key];
    this.set(attrs, opts);
    this.changed = {};
    this._before = NEW;
    this.initialize(attributes, options as any);
  }

  preinitialize(attributes?: T, options?: ModelConstructorOptions<this> & E): void {}

  initialize(attributes?: T, options?: ModelConstructorOptions<this> & E): void {}

  parse(response: any, options?: any): any {
    return response;
  }

  toJSON(options?: any): any {
    return { ...this.attributes };
  }

  get<A extends StringKey<T>>(attributeName: A): T[A] | undefined {
    return this.attributes[attributeName];
  }

  has(attribute: StringKey<T>): boolean {
    return this.get(attribute) != null;
  }

  escape(attribute: StringKey<T>): string {
    return _.escape(this.get(attribute) as any);
  }

  matches(attrs: any): boolean {
    return !!_.iteratee(attrs, this)(this.attributes);
  }

  set<A extends StringKey<T>>(attributeName: A, value?: T[A], options?: S): this;
  set(attributeName: Partial<T>, options?: S): this;
  set<A extends StringKey<T>>(attributeName: A | Partial<T>, value?: T[A] | S, options?: S): this;
  set(key: any, val?: any, options?: any): this {
    if (key == null) return this;
    let attrs: any;
    if (typeof key === 'object') {
      attrs = key;
      options = val;
    } else {
      attrs = { [key]: val };
    }
    options ||= {};
    if (!this._validate(attrs, options)) return false as any;

    const { unset, silent } = options;
    const nested = this._changing;
    this._changing = true;
    if (!nested) {
      this._before = {};
      this.changed = {};
    }
    const current: any = this.attributes;
    const changed: any = this.changed;
    const before = this._before!;
    const changes: string[] = [];
    let written: string[] | undefined;

    for (const attr in attrs) {
      const value = attrs[attr];
      const old = current[attr];
      const same = isSame(old, value);
      if (!same) changes.push(attr);
      const first = !(attr in before);
      if (first ? !same : !isSame(before[attr], value)) changed[attr] = value;
      else delete changed[attr];
      if (first) before[attr] = old;
      if (unset ? attr in current : old !== value || !(attr in current)) (written ||= []).push(attr);
      if (unset) delete current[attr];
      else current[attr] = value;
    }

    if (this.idAttribute in attrs) {
      const prevId = this.id;
      this.id = this.get(this.idAttribute as any) as any;
      this.trigger('changeId', this, prevId, options);
    }

    if (written && this._store) this._store.onSet(this, written, options);

    if (!silent && changes.length) {
      this._pending = options;
      if (this._events) {
        for (const attr of changes) this.trigger(`change:${attr}`, this, current[attr], options);
      }
    }
    if (nested) return this;
    if (!silent) {
      while (this._pending) {
        const opts = this._pending;
        this._pending = false;
        this.trigger('change', this, opts);
      }
    }
    this._pending = false;
    this._changing = false;
    return this;
  }

  unset(attribute: StringKey<T>, options?: Silenceable): this {
    return this.set(attribute, undefined, { ...options, unset: true } as any);
  }

  clear(options?: Silenceable): this {
    const attrs: any = {};
    for (const key in this.attributes) attrs[key] = undefined;
    return this.set(attrs, { ...options, unset: true } as any);
  }

  hasChanged(attribute?: StringKey<T>): boolean {
    return attribute == null ? !_.isEmpty(this.changed) : _.has(this.changed, attribute);
  }

  /** What the last change set, or what `diff` would. False when nothing. */
  changedAttributes(diff?: Partial<T>): Partial<T> | false {
    if (!diff) return this.hasChanged() ? { ...this.changed } : false;
    const out: any = {};
    for (const key in diff) {
      const old = this._changing ? this.previous(key as any) : this.attributes[key];
      if (!isSame(old, diff[key])) out[key] = diff[key];
    }
    return _.isEmpty(out) ? false : out;
  }

  previous<A extends StringKey<T>>(attribute: A): T[A] | null | undefined {
    const before = this._before;
    if (attribute == null || !before) return null;
    return before === NEW ? undefined : attribute in before ? before[attribute] : this.attributes[attribute];
  }

  previousAttributes(): Partial<T> {
    return this._before === NEW ? {} : { ...this.attributes, ...this._before };
  }

  /** Out of its collection, and it stops listening. */
  destroy(options?: ModelDestroyOptions): any {
    const opts = { ...options };
    this.stopListening();
    this.trigger('destroy', this, this.collection, opts);
    if (opts.success) setTimeout(() => opts.success!(this, undefined, opts), 1);
    return false;
  }

  clone(): Model {
    return new (this.constructor as any)(this.attributes);
  }

  isNew(): boolean {
    return !this.has(this.idAttribute as any);
  }

  isValid(options?: any): boolean {
    return this._validate({}, { ...options, validate: true });
  }

  /** @private */
  _validate(attrs: any, options: any): boolean {
    if (!options.validate || !this.validate) return true;
    const error = (this.validationError = this.validate({ ...this.attributes, ...attrs }, options) || null);
    if (!error) return true;
    this.trigger('invalid', this, error, Object.assign(options, { validationError: error }));
    return false;
  }

  keys(): string[] {
    return _.keys(this.attributes);
  }

  values(): any[] {
    return _.values(this.attributes);
  }

  pairs(): any[] {
    return _.pairs(this.attributes);
  }

  pick(...keys: any[]): any {
    return (_.pick as any)(this.attributes, ...keys);
  }

  omit(...keys: any[]): any {
    return (_.omit as any)(this.attributes, ...keys);
  }

  isEmpty(): boolean {
    return _.isEmpty(this.attributes);
  }
}

Object.assign(Model.prototype, { changed: null, validationError: null, idAttribute: 'id', cidPrefix: 'c' });
