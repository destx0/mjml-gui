/**
 * mahMail: events for models, lists and views. Same API and order as the
 * Backbone.Events they replace: space-separated names, `{ name: callback }`
 * maps, `all`, and `listenTo` / `stopListening`.
 */
export interface EventHandler {
  (...args: any[]): void;
}
export interface EventMap {
  [event: string]: EventHandler;
}

interface Handler {
  callback: EventHandler & { original?: EventHandler };
  context: any;
  ctx: any;
  /** Set when it was added through `listenTo`. */
  listening?: Listening;
}

/** What one object listens to on another one. */
interface Listening {
  listener: any;
  obj: any;
  count: number;
  /** `obj` has an `on` of its own: count the calls ourselves. */
  foreign?: [string, EventHandler][];
}

type Handlers = Record<string, Handler[]>;

/** `"a b", fn` and `{ a: fn }` as single name and callback pairs. */
function eachEvent(name: any, callback: any, fn: (name: any, callback: any) => void) {
  if (name && typeof name === 'object') Object.keys(name).forEach((key) => eachEvent(key, name[key], fn));
  else if (typeof name === 'string' && /\s/.test(name)) name.split(/\s+/).forEach((n) => fn(n, callback));
  else fn(name, callback);
}

function run(handlers: Handler[], count: number, args: any[]) {
  for (let i = 0; i < count; i++) {
    const { callback, ctx } = handlers[i];
    callback.apply(ctx, args);
  }
}

function fire(events: Handlers, name: string, args: any[]) {
  const own = events[name];
  const { all } = events;
  // Handlers added while these run wait for the next event (removing one makes a new array).
  const allCount = all ? all.length : 0;
  if (own) run(own, own.length, args);
  if (allCount) run(all, allCount, [name, ...args]);
}

function release(listening?: Listening) {
  if (!listening || --listening.count > 0) return;
  forget(listening);
}

function forget({ listener, obj }: Listening) {
  const to: Map<any, Listening> | undefined = listener._listeningTo;
  const listening = to?.get(obj);
  to?.delete(obj);
  if (to && !to.size) listener._listeningTo = undefined;
  listening && obj._listeners?.delete?.(listening);
}

function add(obj: any, name: string, callback: any, context: any, listening?: Listening) {
  if (!callback) return;
  const events: Handlers = obj._events || (obj._events = {});
  (events[name] || (events[name] = [])).push({ callback, context, ctx: context || obj, listening });
  if (listening) listening.count++;
}

function onceOnly(callback: EventHandler, drop: (wrapped: EventHandler) => void) {
  let done = false;
  const wrapped: any = function (this: any, ...args: any[]) {
    if (done) return;
    done = true;
    drop(wrapped);
    callback.apply(this, args);
  };
  wrapped.original = callback;
  return wrapped as EventHandler;
}

export class Emitter {
  /** @private */
  declare _events?: Handlers;
  /** @private */
  declare _listeners?: Set<Listening>;
  /** @private */
  declare _listeningTo?: Map<any, Listening>;

  on(eventName: string, callback: EventHandler, context?: any): this;
  on(eventMap: EventMap, context?: any): this;
  on(name: any, callback?: any, context?: any): this {
    const ctx = name && typeof name === 'object' && callback !== undefined ? callback : context;
    eachEvent(name, callback, (n, fn) => add(this, n, fn, ctx));
    return this;
  }

  off(eventName?: string | EventMap | null, callback?: EventHandler | null, context?: any): this {
    if (!this._events) return this;
    if (!eventName && !callback && !context) {
      this._events = undefined;
      Array.from(this._listeners || []).forEach(forget);
      return this;
    }
    eachEvent(eventName, callback, (name, fn) => {
      const events = this._events!;
      (name ? [name] : Object.keys(events)).forEach((key) => {
        const handlers = events[key];
        if (!handlers) return;
        const left = handlers.filter((h) => {
          if ((fn && fn !== h.callback && fn !== h.callback.original) || (context && context !== h.context)) return true;
          release(h.listening);
          return false;
        });
        if (left.length) events[key] = left;
        else delete events[key];
      });
    });
    return this;
  }

  trigger(eventName: string, ...args: any[]): this {
    const events = this._events;
    if (!events) return this;
    if (typeof eventName === 'string' && eventName.indexOf(' ') < 0) fire(events, eventName, args);
    else eachEvent(eventName, undefined, (name) => this._events && fire(this._events, name, args));
    return this;
  }

  once(events: string, callback: EventHandler, context?: any): this;
  once(eventMap: EventMap, context?: any): this;
  once(name: any, callback?: any, context?: any): this {
    const ctx = name && typeof name === 'object' && callback !== undefined ? callback : context;
    eachEvent(name, callback, (n, fn) => fn && this.on(n, onceOnly(fn, (wrapped) => this.off(n, wrapped)), ctx));
    return this;
  }

  listenTo(object: any, events: string, callback: EventHandler): this;
  listenTo(object: any, eventMap: EventMap): this;
  listenTo(obj: any, name: any, callback?: any): this {
    if (!obj) return this;
    const to = this._listeningTo || (this._listeningTo = new Map());
    let listening = to.get(obj);
    if (!listening) {
      listening = { listener: this, obj, count: 0 };
      to.set(obj, listening);
    }
    const own = listening;
    eachEvent(name, callback, (n, fn) => {
      if (!fn) return;
      if (obj.on === Emitter.prototype.on) {
        (obj._listeners || (obj._listeners = new Set())).add(own);
        add(obj, n, fn, this, own);
      } else {
        obj.on(n, fn, this);
        own.count++;
        (own.foreign ||= []).push([n, fn]);
      }
    });
    if (!own.count) forget(own);
    return this;
  }

  listenToOnce(object: any, events: string, callback: EventHandler): this;
  listenToOnce(object: any, eventMap: EventMap): this;
  listenToOnce(obj: any, name: any, callback?: any): this {
    eachEvent(name, callback, (n, fn) => fn && this.listenTo(obj, n, onceOnly(fn, (wrapped) => this.stopListening(obj, n, wrapped))));
    return this;
  }

  stopListening(object?: any, events?: string | EventMap, callback?: EventHandler): this {
    const to = this._listeningTo;
    if (!to) return this;
    const list = object ? [to.get(object)] : Array.from(to.values());
    list.forEach((listening) => {
      if (!listening) return;
      const { obj, foreign } = listening;
      obj.off(events, callback, this);
      if (!foreign) return;
      eachEvent(events, callback, (n, fn) => {
        listening.foreign = listening.foreign!.filter(([name, f]) => (n && n !== name) || (fn && fn !== f && fn !== (f as any).original));
      });
      listening.count -= foreign.length - listening.foreign!.length;
      if (listening.count <= 0) forget(listening);
    });
    return this;
  }

  bind(eventName: any, callback?: any, context?: any): this {
    return this.on(eventName, callback, context);
  }

  unbind(eventName?: any, callback?: any, context?: any): this {
    return this.off(eventName, callback, context);
  }
}

/** The events API for an object that already extends something else. */
export function mixinEvents(target: any) {
  Object.getOwnPropertyNames(Emitter.prototype).forEach((key) => {
    if (key !== 'constructor') target[key] = (Emitter.prototype as any)[key];
  });
}
