import { flushSync, tick } from 'svelte';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { loadCompat, type CompatData } from '../../src/compat/data';
import CompatPage from '../../src/compat/view/CompatPage.svelte';
import type { GuideOpen, GuideState } from '../../src/compat/view/order';
import { mountComponent, type Mounted } from '../../src/ui/kit/mount';

/** A row's height without layout (happy-dom): what the page starts from. */
const ROW = 51;

describe('Compatibility page: only the rows on screen are drawn', () => {
  let data: CompatData;
  let page: Mounted<{ go: (opts: GuideOpen) => void }> | undefined;
  beforeAll(async () => {
    data = await loadCompat();
  });
  afterEach(() => {
    page?.destroy();
    page = undefined;
    vi.useRealTimers();
  });

  async function open(start: Partial<GuideState & { slug: string }> = {}) {
    const onPlace = vi.fn();
    const onRemember = vi.fn();
    const onClose = vi.fn();
    page = mountComponent(CompatPage as any, {
      start: { query: '', category: 'all', tier: '', breaks: '', tab: 'features', slug: '', ...start },
      issues: () => [],
      onPlace,
      onRemember,
      onClose,
    }) as any;
    await tick();
    const root = document.querySelector<HTMLElement>('[data-page="compat"]')!;
    const list = root.querySelector<HTMLElement>('[role="listbox"]')!;
    const rows = () => Array.from(list.querySelectorAll<HTMLElement>('[role="option"]'));
    return {
      root,
      list,
      rows,
      onPlace,
      onRemember,
      onClose,
      slugs: () => rows().map((r) => r.dataset.slug),
      chosen: () => list.querySelector<HTMLElement>('[aria-selected="true"]'),
      scroll: (top: number) => {
        list.scrollTop = top;
        list.dispatchEvent(new Event('scroll'));
        flushSync();
      },
      search: async (text: string) => {
        vi.useFakeTimers();
        const input = root.querySelector<HTMLInputElement>('input[aria-label="Search features"]')!;
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        flushSync();
        vi.advanceTimersByTime(130);
        flushSync();
        vi.useRealTimers();
      },
    };
  }

  /** The feature at the end of the list: never drawn on opening. */
  const last = async () => {
    const p = await open();
    p.scroll(data.features.length * ROW);
    const slug = p.rows().at(-1)!.dataset.slug!;
    page!.destroy();
    page = undefined;
    return slug;
  };

  test('opens with a screenful, in a list as tall as all of them', async () => {
    const { root, list, rows } = await open();
    const all = data.features.length;
    expect(all).toBeGreaterThan(250);
    expect(root.textContent).toContain(`${all} features`);
    expect(rows().length).toBeGreaterThan(10);
    expect(rows().length).toBeLessThan(40);
    expect((list.firstElementChild as HTMLElement).style.height).toBe(`${all * ROW}px`);
    expect(rows()[0].getAttribute('aria-setsize')).toBe(String(all));
    // 23,000 nodes when every row was drawn.
    expect(root.querySelectorAll('*').length).toBeLessThan(2500);
  });

  test('scrolling draws what comes on screen, each in its place, and keeps the chosen row', async () => {
    const { rows, chosen, scroll } = await open();
    const first = chosen()!;
    scroll(100 * ROW);
    const at = rows().map((r) => Number(r.getAttribute('aria-posinset')) - 1);
    expect(at[0]).toBe(0);
    expect(at).toContain(100);
    expect(at).not.toContain(50);
    expect(rows().length).toBeLessThan(40);
    rows().forEach((r, i) => expect(r.style.top).toBe(`${at[i] * ROW}px`));
    expect(chosen()).toBe(first);
    expect(first.isConnected).toBe(true);
  });

  test('Esc empties the search first, then closes', async () => {
    const { root, search, onClose, slugs } = await open();
    const all = slugs();
    await search('border-radius');
    expect(slugs()).not.toEqual(all);
    const input = root.querySelector<HTMLInputElement>('input[aria-label="Search features"]')!;
    const esc = () => (input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })), flushSync());
    esc();
    expect(input.value).toBe('');
    expect(onClose).not.toHaveBeenCalled();
    esc();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('search finds features that were not drawn, also with a slip', async () => {
    const slug = await last();
    const feature = data.features.find((f) => f.slug === slug)!;
    const { slugs, search, root, scroll } = await open();
    expect(slugs()).not.toContain(slug);
    scroll(60 * ROW);
    await search(feature.title);
    expect(slugs()).toContain(slug);
    await search('border-raduis');
    expect(slugs()[0]).toBe('css-border-radius');
    await search('no such thing at all');
    expect(slugs()).toEqual([]);
    expect(root.textContent).toContain('Nothing matches');
    await search('');
    expect(slugs().length).toBeGreaterThan(10);
  });

  test('a link to a feature draws it at once, chosen, and names it in the address', async () => {
    const slug = await last();
    const { chosen, onPlace, root } = await open({ slug });
    expect(chosen()!.dataset.slug).toBe(slug);
    expect(root.querySelector('[data-detail] h1')!.textContent).toBe(data.features.find((f) => f.slug === slug)!.title);
    expect(onPlace.mock.calls.every(([place]) => place.slug === slug)).toBe(true);
    // Back / forward within the page.
    page!.exports.go({ slug: 'css-gap' });
    await tick();
    expect(chosen()!.dataset.slug).toBe('css-gap');
  });

  test('a link shows its feature whatever was filtered or searched before', async () => {
    const html = data.features.find((f) => f.category === 'html')!.slug;
    const { chosen, onRemember } = await open({ slug: html, category: 'css', query: 'border', tier: 'safe', breaks: 'outlook' });
    expect(chosen()!.dataset.slug).toBe(html);
    expect(onRemember.mock.lastCall![0]).toMatchObject({ query: '', category: 'all', tier: '', breaks: '' });
  });

  test('a link keeps the filters its feature passes, and an unknown one touches nothing', async () => {
    const p = await open({ slug: 'css-gap', category: 'css' });
    expect(p.chosen()!.dataset.slug).toBe('css-gap');
    expect(p.onRemember.mock.lastCall![0].category).toBe('css');
    page!.destroy();
    const q = await open({ slug: 'no-such-feature', category: 'css' });
    expect(q.onRemember.mock.lastCall![0].category).toBe('css');
    expect(q.chosen()).toBeTruthy();
  });

  test('End and Home go to rows that were not drawn, with the focus', async () => {
    const slug = await last();
    const { chosen } = await open();
    const press = async (key: string) => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await tick();
      await tick();
    };
    const first = chosen()!.dataset.slug;
    chosen()!.focus();
    await press('End');
    expect(chosen()!.dataset.slug).toBe(slug);
    expect(document.activeElement).toBe(chosen());
    await press('ArrowUp');
    expect(chosen()!.getAttribute('aria-posinset')).toBe(String(data.features.length - 1));
    await press('Home');
    expect(chosen()!.dataset.slug).toBe(first);
    expect(document.activeElement).toBe(chosen());
  });
});
