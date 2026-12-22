/** Backbone-style `.extend()` and dynamic `model` functions on the fork's native classes. */
import { Collection, Model, View } from '../../libs/grapesjs-core/src/common';

describe('GrapesJS native classes', () => {
  test('extend() makes a class that can be constructed, extended again, and calls the parent', () => {
    class Base extends Model {
      static kind = 'base';
      hello() {
        return 'base';
      }
    }
    const Child = (Base as any).extend(
      {
        defaults: { a: 1 },
        hello() {
          return `child of ${Base.prototype.hello.call(this)}`;
        },
      },
      { isType: () => true },
    );
    const Grand = Child.extend({ initialize() { this.ready = this.get('a'); } });
    const item = new Grand({ b: 2 });
    expect(item).toBeInstanceOf(Child);
    expect(item).toBeInstanceOf(Base);
    expect(item.attributes).toEqual({ a: 1, b: 2 });
    expect(item.hello()).toBe('child of base');
    expect(item.ready).toBe(1);
    expect([Grand.kind, Grand.isType()]).toEqual(['base', true]);
    expect(Child.__super__).toBe(Base.prototype);
  });

  test('extend() overrides a getter of the parent', () => {
    class Base extends View {
      get label() {
        return 'getter';
      }
    }
    const Child = (Base as any).extend({ label: 'value' });
    expect(new Child().label).toBe('value');
  });

  test('extend() keeps a definition with its own constructor', () => {
    const Child = (Model as any).extend({ constructor: function (this: any) { this.own = true; } });
    expect(new Child().own).toBe(true);
  });

  test('a collection whose `model` is a method finds, merges and removes its items', () => {
    class Items extends Collection {
      // @ts-ignore a method picks the class per item
      model(attrs: any, opts: any) {
        return new Model(attrs, opts);
      }
    }
    const items = new Items([{ id: 'x', n: 1 }] as any);
    items.add({ id: 'x', n: 2 } as any, { merge: true } as any);
    expect(items.length).toBe(1);
    expect(items.get('x')!.get('n')).toBe(2);
    items.remove('x' as any);
    expect(items.length).toBe(0);
  });
});
