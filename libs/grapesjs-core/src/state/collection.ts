/**
 * mahMail: the base of every list of models (replaces Backbone.Collection,
 * same API). A list that belongs to the email (`_store` is set) hands each
 * change to the Keystone document first, then tells its listeners.
 */
import * as _ from 'underscore';
import { Emitter } from './events';
import { extendClass } from './extend';
import { Model, ObjectHash, Silenceable, Store } from './model';

export interface AddOptions extends Silenceable {
  at?: number;
  merge?: boolean;
  sort?: boolean;
}

export interface CollectionSetOptions extends AddOptions {
  add?: boolean;
  remove?: boolean;
  parse?: boolean;
}

type Iteratee<M, R> = ((item: M, index: number, list: M[]) => R) | string | ObjectHash;
type Matches<M> = Iteratee<M, unknown>;

export interface Collection<TModel extends Model = Model> {
  model: new (...args: any[]) => TModel;
  models: TModel[];
  length: number;
  /** Attribute name, or a function: with one argument a sort key, with two a comparison. */
  comparator:
    | string
    | { bivarianceHack(element: TModel): number | string }['bivarianceHack']
    | { bivarianceHack(compare: TModel, to?: TModel): number }['bivarianceHack'];
  // Underscore's other names (set below).
  collect: Collection<TModel>['map'];
  detect: Collection<TModel>['find'];
  select: Collection<TModel>['filter'];
  any: Collection<TModel>['some'];
  all: Collection<TModel>['every'];
  include: Collection<TModel>['includes'];
  contains: Collection<TModel>['includes'];
  head: Collection<TModel>['first'];
  take: Collection<TModel>['first'];
  tail: Collection<TModel>['rest'];
  drop: Collection<TModel>['rest'];
}

export class Collection<TModel extends Model = Model> extends Emitter {
  /** Do not use in TypeScript, extend the class. */
  static extend(properties?: any, classProperties?: any): any {
    return extendClass.call(this, properties, classProperties);
  }

  /** @private */
  declare _store?: Store;
  /** @private By `cid` and by id. */
  declare _byId: Map<string, TModel>;

  constructor(models?: TModel[] | Array<Record<string, any>>, options?: any) {
    super();
    const opts = options || {};
    this.preinitialize(models, options);
    if (opts.model) this.model = opts.model;
    if (opts.comparator !== undefined) this.comparator = opts.comparator;
    this._reset();
    this.initialize(models, options);
    if (models) this.reset(models, { silent: true, ...opts });
  }

  preinitialize(models?: TModel[] | Array<Record<string, any>>, options?: any): void {}

  initialize(models?: TModel[] | Array<Record<string, any>>, options?: any): void {}

  parse(response: any, options?: any): any {
    return response;
  }

  toJSON(options?: any): any {
    return this.models.map((model) => model.toJSON(options));
  }

  /* ---------- changing it ---------- */

  add(model: {} | TModel, options?: AddOptions): TModel;
  add(models: Array<{} | TModel>, options?: AddOptions): TModel[];
  add(models: any, options?: AddOptions): any {
    return this.set(models, { merge: false, ...options, add: true, remove: false });
  }

  remove(model: {} | TModel, options?: Silenceable): TModel;
  remove(models: Array<{} | TModel>, options?: Silenceable): TModel[];
  remove(models: any, options?: Silenceable): any {
    const opts: any = { ...options };
    const single = !Array.isArray(models);
    const removed = this._removeModels(single ? [models] : models.slice(), opts);
    if (!opts.silent && removed.length) {
      opts.changes = { added: [], merged: [], removed };
      this.trigger('update', this, opts);
    }
    return single ? removed[0] : removed;
  }

  /** Make the list hold `models`: adds, merges and removes what's needed, each optional. */
  set(models?: any, options?: CollectionSetOptions): any {
    if (models == null) return;
    const opts: any = { add: true, remove: true, merge: true, ...options };
    if (opts.parse && !this._isModel(models)) models = this.parse(models, opts) || [];
    const single = !Array.isArray(models);
    const given: any[] = single ? [models] : models.slice();

    let { at } = opts;
    if (at != null) at = +at;
    if (at > this.length) at = this.length;
    if (at < 0) at += this.length + 1;

    const { add, merge, remove } = opts;
    const { comparator } = this;
    const sortable = comparator && at == null && opts.sort !== false;
    const sortAttr: any = typeof comparator === 'string' ? comparator : null;
    const result: TModel[] = [];
    const added: TModel[] = [];
    const merged: TModel[] = [];
    const removed: TModel[] = [];
    const kept = new Set<TModel>();
    let sort = false;

    for (let i = 0; i < given.length; i++) {
      const item = given[i];
      const existing = this.get(item);
      if (existing) {
        if (merge && item !== existing) {
          const attrs = this._isModel(item) ? item.attributes : item;
          existing.set(opts.parse ? existing.parse(attrs, opts) : attrs, opts);
          merged.push(existing);
          if (sortable && !sort) sort = existing.hasChanged(sortAttr);
        }
        if (!kept.has(existing)) {
          kept.add(existing);
          result.push(existing);
        }
        given[i] = existing;
      } else if (add) {
        const model = (given[i] = this._prepareModel(item, opts));
        if (!model) continue;
        added.push(model);
        this._addReference(model);
        kept.add(model);
        result.push(model);
      }
    }

    if (remove) {
      for (const model of this.models) if (!kept.has(model)) removed.push(model);
      if (removed.length) this._removeModels(removed, opts);
    }

    let orderChanged = false;
    if (result.length && !sortable && add && remove) {
      orderChanged = this.length !== result.length || this.models.some((m, i) => m !== result[i]);
      this.models.length = 0;
      for (const model of result) this.models.push(model);
    } else if (added.length) {
      if (sortable) sort = true;
      if (at == null || at >= this.models.length) for (const model of added) this.models.push(model);
      else this.models.splice(at, 0, ...added);
    }
    this.length = this.models.length;
    if (sort) this.sort({ silent: true });
    if (this._store && (added.length || sort || orderChanged)) {
      this._store.onList(this, added.length ? 'add' : 'sort', opts, added[0]);
    }

    if (!opts.silent) {
      for (let i = 0; i < added.length; i++) {
        if (at != null) opts.index = at + i;
        added[i].trigger('add', added[i], this, opts);
      }
      if (sort || orderChanged) this.trigger('sort', this, opts);
      if (added.length || removed.length || merged.length) {
        opts.changes = { added, removed, merged };
        this.trigger('update', this, opts);
      }
    }
    return single ? given[0] : given;
  }

  reset(models?: Array<{} | TModel>, options?: Silenceable): TModel[] {
    const opts: any = { ...options };
    const store = this._store;
    for (const model of this.models) this._removeReference(model);
    opts.previousModels = this.models;
    this._reset();
    // One change for the document, not an add of its own.
    this._store = undefined;
    let added: any;
    try {
      added = this.add(models as any, { silent: true, ...opts });
    } finally {
      this._store = store;
    }
    store?.onList(this, 'reset', opts);
    if (!opts.silent) this.trigger('reset', this, opts);
    return added;
  }

  push(model: TModel, options?: AddOptions): TModel {
    return this.add(model, { at: this.length, ...options });
  }

  pop(options?: Silenceable): TModel {
    return this.remove(this.at(this.length - 1), options);
  }

  unshift(model: TModel, options?: AddOptions): TModel {
    return this.add(model, { at: 0, ...options });
  }

  shift(options?: Silenceable): TModel {
    return this.remove(this.at(0), options);
  }

  sort(options: Silenceable = {}): this {
    let comparator: any = this.comparator;
    if (!comparator) throw new Error('Cannot sort a set without a comparator');
    const { length } = comparator;
    if (typeof comparator === 'function') comparator = comparator.bind(this);
    if (length === 1 || typeof comparator === 'string') this.models = this.sortBy(comparator);
    else this.models.sort(comparator);
    if (!options.silent) {
      this._store?.onList(this, 'sort', options);
      this.trigger('sort', this, options);
    }
    return this;
  }

  /* ---------- reading it ---------- */

  /** By id, `cid`, a model, or an object with an id. */
  get(id: number | string | Model | ObjectHash): TModel {
    if (id == null) return undefined as any;
    const byId = this._byId;
    if (typeof id !== 'object') return byId.get(String(id)) as TModel;
    const obj = id as any;
    return (byId.get(String(this.modelId(this._isModel(obj) ? obj.attributes : obj, obj.idAttribute))) || (obj.cid && byId.get(obj.cid))) as TModel;
  }

  has(id: number | string | Model): boolean {
    return this.get(id) != null;
  }

  at(index: number): TModel {
    return this.models[index < 0 ? index + this.length : index];
  }

  slice(min?: number, max?: number): TModel[] {
    return this.models.slice(min, max);
  }

  clone(): this {
    return new (this.constructor as any)(this.models, { model: this.model, comparator: this.comparator });
  }

  /** `model` can be a method or arrow (picks the class per item): those have no `prototype`. */
  modelId(attrs: any, idAttribute?: string): any {
    return attrs[idAttribute || (this.model as any)?.prototype?.idAttribute || 'id'];
  }

  pluck(attribute: string): any[] {
    return this.models.map((model) => model.get(attribute));
  }

  where(properties: ObjectHash): TModel[] {
    return this.filter(properties);
  }

  findWhere(properties: ObjectHash): TModel {
    return this.find(properties);
  }

  values(): IterableIterator<TModel> {
    return this.models.values();
  }

  *keys(): IterableIterator<any> {
    for (const model of this.models) yield this.modelId(model.attributes, model.idAttribute);
  }

  *entries(): IterableIterator<[any, TModel]> {
    for (const model of this.models) yield [this.modelId(model.attributes, model.idAttribute), model];
  }

  [Symbol.iterator](): IterableIterator<TModel> {
    return this.models.values();
  }

  /** A function as it is; a string reads that attribute; an object matches attributes. */
  private iteratee(fn: any, context?: any): any {
    if (typeof fn === 'function') return context === undefined ? fn : fn.bind(context);
    if (typeof fn === 'string') return (model: TModel) => model.get(fn);
    if (fn && typeof fn === 'object' && !this._isModel(fn)) {
      const matcher = _.matcher(fn);
      return (model: TModel) => matcher(model.attributes);
    }
    return fn == null ? _.identity : _.iteratee(fn);
  }

  each(fn: (item: TModel, index: number, list: TModel[]) => void, context?: any): TModel[] {
    this.models.forEach(fn, context);
    return this.models;
  }

  forEach(fn: (item: TModel, index: number, list: TModel[]) => void, context?: any): TModel[] {
    return this.each(fn, context);
  }

  map<R>(fn: (item: TModel, index: number, list: TModel[]) => R, context?: any): R[];
  map(attribute: string): any[];
  map(fn: any, context?: any): any[] {
    return this.models.map(this.iteratee(fn, context));
  }

  filter(fn: Matches<TModel>, context?: any): TModel[] {
    return this.models.filter(this.iteratee(fn, context));
  }

  reject(fn: Matches<TModel>, context?: any): TModel[] {
    const test = this.iteratee(fn, context);
    return this.models.filter((m, i, list) => !test(m, i, list));
  }

  find(fn: Matches<TModel>, context?: any): TModel {
    return this.models.find(this.iteratee(fn, context)) as TModel;
  }

  findIndex(fn: Matches<TModel>, context?: any): number {
    return this.models.findIndex(this.iteratee(fn, context));
  }

  findLastIndex(fn: Matches<TModel>, context?: any): number {
    return _.findLastIndex(this.models, this.iteratee(fn, context));
  }

  some(fn?: Matches<TModel>, context?: any): boolean {
    return this.models.some(this.iteratee(fn, context));
  }

  every(fn: Matches<TModel>, context?: any): boolean {
    return this.models.every(this.iteratee(fn, context));
  }

  reduce<R>(fn: (memo: R, item: TModel, index: number, list: TModel[]) => R, ...memo: [memo?: R, context?: any]): R {
    return (_.reduce as any)(this.models, fn, ...memo);
  }

  reduceRight<R>(fn: (memo: R, item: TModel, index: number, list: TModel[]) => R, ...memo: [memo?: R, context?: any]): R {
    return (_.reduceRight as any)(this.models, fn, ...memo);
  }

  includes(value: TModel): boolean {
    return this.models.includes(value);
  }

  indexOf(value: TModel): number {
    return this.models.indexOf(value);
  }

  lastIndexOf(value: TModel, from?: number): number {
    return from === undefined ? this.models.lastIndexOf(value) : this.models.lastIndexOf(value, from);
  }

  first(): TModel;
  first(n: number): TModel[];
  first(n?: number): any {
    return n == null ? this.models[0] : this.models.slice(0, Math.max(0, n));
  }

  last(): TModel;
  last(n: number): TModel[];
  last(n?: number): any {
    return n == null ? this.models[this.length - 1] : this.models.slice(Math.max(0, this.length - n));
  }

  initial(n = 1): TModel[] {
    return _.initial(this.models, n);
  }

  rest(n = 1): TModel[] {
    return this.models.slice(n);
  }

  without(...values: TModel[]): TModel[] {
    return this.models.filter((m) => !values.includes(m));
  }

  difference(others: TModel[]): TModel[] {
    return this.without(...others);
  }

  max(fn?: any, context?: any): TModel {
    return _.max(this.models as any, this.iteratee(fn, context)) as any;
  }

  min(fn?: any, context?: any): TModel {
    return _.min(this.models as any, this.iteratee(fn, context)) as any;
  }

  sortBy(fn?: any, context?: any): TModel[] {
    return _.sortBy(this.models, this.iteratee(fn, context));
  }

  groupBy(fn: any, context?: any): Record<string, TModel[]> {
    return _.groupBy(this.models, this.iteratee(fn, context)) as any;
  }

  indexBy(fn: any, context?: any): Record<string, TModel> {
    return _.indexBy(this.models, this.iteratee(fn, context)) as any;
  }

  countBy(fn?: any, context?: any): Record<string, number> {
    return _.countBy(this.models, this.iteratee(fn, context)) as any;
  }

  partition(fn: any): TModel[][] {
    return _.partition(this.models, this.iteratee(fn));
  }

  invoke(methodName: string, ...args: any[]): any {
    return this.models.map((model) => (model as any)[methodName]?.(...args));
  }

  chain(): any {
    return _.chain(this.models);
  }

  shuffle(): TModel[] {
    return _.shuffle(this.models);
  }

  toArray(): TModel[] {
    return this.models.slice();
  }

  size(): number {
    return this.length;
  }

  isEmpty(): boolean {
    return !this.length;
  }

  /* ---------- inside ---------- */

  /** @private */
  _reset() {
    this.length = 0;
    this.models = [];
    this._byId = new Map();
  }

  /** @private */
  _isModel(obj: any): obj is TModel {
    return obj instanceof Model;
  }

  /** @private */
  _prepareModel(attrs: any, options: any): any {
    if (this._isModel(attrs)) {
      if (!attrs.collection) attrs.collection = this as any;
      return attrs;
    }
    const opts = { ...options, collection: this };
    const make: any = this.model;
    const model = make.prototype ? new make(attrs, opts) : make.call(this, attrs, opts);
    if (!model.validationError) return model;
    this.trigger('invalid', this, model.validationError, opts);
    return false;
  }

  /** @private */
  _removeModels(models: any[], options: any): TModel[] {
    const removed: TModel[] = [];
    for (const item of models) {
      const model = this.get(item);
      if (!model) continue;
      const index = this.models.indexOf(model);
      this.models.splice(index, 1);
      this.length = this.models.length;
      this._byId.delete(model.cid);
      const id = this.modelId(model.attributes, model.idAttribute);
      if (id != null) this._byId.delete(String(id));
      this._store?.onList(this, 'remove', options, model);
      if (!options.silent) {
        options.index = index;
        model.trigger('remove', model, this, options);
      }
      removed.push(model);
      this._removeReference(model);
    }
    return removed;
  }

  /** @private */
  _addReference(model: TModel) {
    this._byId.set(model.cid, model);
    const id = this.modelId(model.attributes, model.idAttribute);
    if (id != null) this._byId.set(String(id), model);
    model.on('all', this._onModelEvent, this);
  }

  /** @private */
  _removeReference(model: TModel) {
    this._byId.delete(model.cid);
    const id = this.modelId(model.attributes, model.idAttribute);
    if (id != null) this._byId.delete(String(id));
    if ((model.collection as any) === this) delete (model as any).collection;
    model.off('all', this._onModelEvent, this);
  }

  /** @private What happens to a model is also told by its list. */
  _onModelEvent(event: string, model: any, collection: any, options: any) {
    if (model) {
      if ((event === 'add' || event === 'remove') && collection !== this) return;
      if (event === 'destroy') this.remove(model, options);
      if (event === 'changeId') {
        const prevId = this.modelId(model.previousAttributes(), model.idAttribute);
        const id = this.modelId(model.attributes, model.idAttribute);
        if (prevId != null) this._byId.delete(String(prevId));
        if (id != null) this._byId.set(String(id), model);
      }
    }
    // eslint-disable-next-line prefer-rest-params
    (this.trigger as any).apply(this, arguments);
  }
}

const { prototype } = Collection as any;
Object.assign(prototype, {
  model: Model,
  collect: prototype.map,
  detect: prototype.find,
  select: prototype.filter,
  any: prototype.some,
  all: prototype.every,
  include: prototype.includes,
  contains: prototype.includes,
  foldl: prototype.reduce,
  inject: prototype.reduce,
  foldr: prototype.reduceRight,
  head: prototype.first,
  take: prototype.first,
  tail: prototype.rest,
  drop: prototype.rest,
});
