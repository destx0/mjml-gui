import { debounce, each, isEmpty, isEqual, result } from '../../libs/grapesjs-core/src/utils/helpers';
import { Collection } from '../../libs/grapesjs-core/src/state/collection';

describe('the core’s own helpers (they replaced underscore)', () => {
  test('isEqual looks inside, and tells classes, holes and signs apart', () => {
    expect(isEqual({ a: [1, { b: NaN }] }, { a: [1, { b: NaN }] })).toBe(true);
    expect(isEqual({ a: undefined }, { b: undefined })).toBe(false);
    expect(isEqual([], {})).toBe(false);
    expect(isEqual(0, -0)).toBe(false);
    expect(isEqual(new Date(1), new Date(1))).toBe(true);
    expect(isEqual(new Map([[1, 2]]), new Map([[1, 3]]))).toBe(false);
    class A {}
    expect(isEqual(new A(), {})).toBe(false);
    const own = () => {
      const o: any = { n: 1 };
      o.me = o;
      return o;
    };
    expect(isEqual(own(), own())).toBe(true);
  });

  test('each walks lists, the DOM’s lists and objects, and nothing', () => {
    const seen: any[] = [];
    const el = document.createElement('i');
    el.setAttribute('x', '1');
    each(el.attributes, (attr) => seen.push(attr.name));
    each({ a: 1 }, (value, key) => seen.push(key, value));
    each(null as any, () => seen.push('never'));
    expect(seen).toEqual(['x', 'a', 1]);
    expect([isEmpty(null), isEmpty(''), isEmpty({}), isEmpty([0]), isEmpty({ a: 0 })]).toEqual([true, true, true, false, false]);
    expect(result({ n: 2, twice() { return this.n * 2; } }, 'twice')).toBe(4);
  });

  test('debounce runs once, after the last call, and can be called off', () => {
    vi.useFakeTimers();
    try {
      const got: number[] = [];
      const run = debounce((n: number) => got.push(n), 50);
      run(1);
      vi.advanceTimersByTime(40);
      run(2);
      vi.advanceTimersByTime(40);
      expect(got).toEqual([]);
      vi.advanceTimersByTime(10);
      expect(got).toEqual([2]);
      run(3);
      run.cancel();
      vi.advanceTimersByTime(100);
      expect(got).toEqual([2]);
    } finally {
      vi.useRealTimers();
    }
  });

  test('a list sorts by an attribute, keeps ties in order, and puts what lacks it last', () => {
    const list = new Collection([{ id: 'a', v: 2 }, { id: 'b' }, { id: 'c', v: 1 }, { id: 'd', v: 2 }] as any);
    expect(list.sortBy('v').map((m) => m.id)).toEqual(['c', 'a', 'd', 'b']);
  });
});
