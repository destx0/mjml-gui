import { describe, expect, test, vi } from 'vitest';
import { el, esc, kb, plural } from '../../src/core/dom';
import { createPrefStore } from '../../src/core/storage';

describe('core/dom', () => {
  test('el creates elements with attributes, html, and children', () => {
    const node = el(
      'div',
      { class: 'box', 'data-id': '42', hidden: false, disabled: true },
      el('span', {}, 'hello'),
      null,
      false,
      ' world',
    );
    expect(node.tagName).toBe('DIV');
    expect(node.className).toBe('box');
    expect(node.getAttribute('data-id')).toBe('42');
    expect(node.hasAttribute('hidden')).toBe(false);
    expect(node.hasAttribute('disabled')).toBe(true);
    expect(node.textContent).toBe('hello world');
  });

  test('esc, plural, kb format predictably', () => {
    expect(esc(`<a href="x">&</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
    expect(plural(1, 'file')).toBe('1 file');
    expect(plural(0, 'file')).toBe('0 files');
    expect(plural(2, 'box', 'boxes')).toBe('2 boxes');
    expect(kb(1500)).toBe('1.5 KB');
    expect(kb(12400)).toBe('12 KB');
  });
});

describe('core/storage', () => {
  test('createPrefStore reads defaults, persists updates, notifies subscribers, and resets', () => {
    const key = 'mahmail.test.prefStore';
    localStorage.removeItem(key);
    const store = createPrefStore(
      key,
      () => ({ count: 1, label: 'init' }),
      (raw, base) => ({
        count: typeof raw.count === 'number' && raw.count >= 0 ? raw.count : base.count,
        label: typeof raw.label === 'string' ? raw.label : base.label,
      }),
    );

    expect(store.get()).toEqual({ count: 1, label: 'init' });

    const seen: any[] = [];
    const unsub = store.subscribe((v) => seen.push(v));

    store.set({ count: 5 });
    expect(store.get()).toEqual({ count: 5, label: 'init' });
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ count: 5, label: 'init' });
    expect(seen).toHaveLength(1);

    // Normalizer clamps invalid values back to default
    store.set({ count: -10 });
    expect(store.get().count).toBe(1);

    unsub();
    const fn = vi.fn();
    store.subscribe(fn);
    store.reset();
    expect(localStorage.getItem(key)).toBeNull();
    expect(store.get()).toEqual({ count: 1, label: 'init' });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
