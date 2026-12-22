/** The fork's own models, lists and views (they replaced Backbone): what plugins and the editor count on. */
import { Collection, Emitter, Model, View } from '../../libs/grapesjs-core/src/state';

const names = (log: any[]) => log.map((e) => e[0]);

describe('events', () => {
  test('names with spaces, maps, `all`, `once`, and removing by context', () => {
    const e = new Emitter();
    const log: any[] = [];
    const ctx = {};
    e.on('a b', () => log.push(['ab']));
    e.on({ a: () => log.push(['map']) }, ctx);
    e.once('a', () => log.push(['once']));
    e.on('all', (name) => log.push(['all', name]));
    e.trigger('a').trigger('a');
    expect(names(log)).toEqual(['ab', 'map', 'once', 'all', 'ab', 'map', 'all']);
    log.length = 0;
    e.off(null, null, ctx).trigger('a b');
    expect(log).toEqual([['ab'], ['all', 'a'], ['ab'], ['all', 'b']]);
  });

  test('a listener added while an event runs waits for the next one', () => {
    const e = new Emitter();
    const log: string[] = [];
    e.on('a', () => {
      log.push('first');
      e.on('a', () => log.push('late'));
    });
    e.trigger('a');
    expect(log).toEqual(['first']);
  });

  test('stopListening leaves nothing behind, also on objects with their own `on`', () => {
    const [listener, target] = [new Emitter(), new Emitter()];
    const own: any = { calls: [] as any[], on: (...a: any[]) => own.calls.push(['on', a[0]]), off: (...a: any[]) => own.calls.push(['off', a[0]]) };
    const fn = () => {};
    listener.listenTo(target, 'a b', fn).listenTo(own, 'x', fn);
    listener.stopListening(target, 'a').stopListening(target, 'b').stopListening(own);
    expect(own.calls).toEqual([['on', 'x'], ['off', undefined]]);
    expect(listener._listeningTo).toBeUndefined();
    expect(target._listeners!.size).toBe(0);
  });
});

describe('models', () => {
  test('a change made by a listener is told before `change`, and `change` runs again', () => {
    const m = new Model({ a: 1, b: 1 });
    const log: any[] = [];
    m.on('change:a', () => m.set({ b: 2 }));
    m.on('all', (name) => log.push([name]));
    m.set({ a: 2 });
    expect(names(log)).toEqual(['change:b', 'change:a', 'change']);
    expect(m.changed).toEqual({ a: 2, b: 2 });
    expect([m.previous('a'), m.previousAttributes()]).toEqual([1, { a: 1, b: 1 }]);
  });

  test('equal values and `silent` tell nobody; a new model has nothing changed', () => {
    const m = new Model<any>({ a: { x: 1 } });
    const log: any[] = [];
    m.on('all', (name) => log.push(name));
    m.set({ a: { x: 1 } });
    m.set({ b: 1 }, { silent: true });
    expect(log).toEqual([]);
    expect(new Model({ a: 1 }).hasChanged()).toBe(false);
    m.unset('b');
    expect([log, 'b' in m.attributes]).toEqual([['change:b', 'change'], false]);
  });
});

describe('lists', () => {
  test('adding tells each item with the list already complete, removing tells its index', () => {
    const list = new Collection([{ id: 1 }, { id: 2 }]);
    const log: any[] = [];
    list.on('add', (m, l, o) => log.push(['add', m.id, l.length, o.index]));
    list.on('remove', (m, l, o) => log.push(['remove', m.id, l.length, o.index]));
    list.on('update', (l, o) => log.push(['update', o.changes.added.length, o.changes.removed.length]));
    list.add([{ id: 3 }, { id: 4 }], { at: 1 });
    list.remove(3 as any);
    expect(log).toEqual([['add', 3, 4, 1], ['add', 4, 4, 2], ['update', 2, 0], ['remove', 3, 3, 1], ['update', 0, 1]]);
    expect(list.map('id')).toEqual([1, 4, 2]);
  });

  test('finds by id, new id, cid and model; keeps its order with a comparator', () => {
    const list = new Collection([{ id: 'b', n: 2 }, { id: 'a', n: 1 }], { comparator: 'n' });
    const b = list.get('b');
    b.set('id', 'z');
    expect([list.get('b'), list.get('z'), list.get(b.cid), list.get(b)]).toEqual([undefined, b, b, b]);
    list.add({ id: 'c', n: 1.5 });
    expect(list.pluck('n')).toEqual([1, 1.5, 2]);
  });

  test('reset hands over the old items, and a destroyed one leaves', () => {
    const list = new Collection([{ a: 1 }]);
    const [old] = list.models;
    const log: any[] = [];
    list.on('reset', (_l, o) => log.push(o.previousModels));
    list.reset([{ a: 2 }, { a: 3 }]);
    expect(log).toEqual([[old]]);
    expect(old.collection).toBeUndefined();
    list.at(0).destroy();
    expect(list.pluck('a')).toEqual([3]);
  });
});

test('views make their element, bind their events, and let go of both', () => {
  const log: string[] = [];
  const Item = (View as any).extend({
    tagName: 'section',
    className: 'item',
    events: { 'click .go': 'go' },
    go: () => log.push('go'),
    initialize(this: any) {
      this.listenTo(this.model, 'change', () => log.push('change'));
    },
  });
  const model = new Model();
  const view = new Item({ model });
  view.$el.html('<b class="go"></b>');
  document.body.appendChild(view.el);
  view.el.querySelector('.go').click();
  model.set({ a: 1 });
  view.remove();
  model.set({ a: 2 });
  expect([view.el.outerHTML.slice(0, 22), view.el.isConnected, log]).toEqual(['<section class="item">', false, ['go', 'change']]);
});
