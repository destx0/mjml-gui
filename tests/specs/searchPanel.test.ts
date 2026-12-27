import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { type SearchPanelOptions, createSearchPanel } from '../../src/codeEditor/searchPanel';
import { replaceAll } from '../../src/codeEditor/textSearch';

/** "Replace all" does what its question says, and nothing once that no longer holds. */
describe('Replace all asks about what is on screen', () => {
  let texts: Record<string, string>;
  let panel: ReturnType<typeof createSearchPanel>;
  let undo: (() => Promise<number>) | null;
  let gate: Promise<void> | null;
  const replaceIn = vi.fn<SearchPanelOptions['replaceIn']>(async (key, re, by, regex) => {
    await gate;
    const before = texts[key];
    const { text, count } = replaceAll(before, re, by, regex);
    if (!count) return null;
    texts[key] = text;
    return { count, undo: async () => texts[key] === text && ((texts[key] = before), true) };
  });
  const $ = <T extends HTMLElement>(sel: string) => panel.el.querySelector<T>(sel)!;
  const all = () => $<HTMLButtonElement>('.t-search-replall');
  const field = (i: number) => panel.el.querySelectorAll<HTMLInputElement>('input')[i];
  const type = (i: number, value: string) => {
    field(i).value = value;
    field(i).dispatchEvent(new Event('input', { bubbles: true }));
  };
  const settle = () => vi.advanceTimersByTimeAsync(200);
  const arm = async () => {
    type(0, 'cat');
    await settle();
    type(1, 'cow');
    all().click();
    expect(all().textContent).toBe('Replace 2 in 2 files?');
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    replaceIn.mockClear();
    undo = gate = null;
    texts = { 'a.mah': 'cat dog', 'b.mah': 'Dog dog cat' };
    panel = createSearchPanel({
      cls: 't',
      label: 'Search',
      files: async () => Object.entries(texts).map(([key, text]) => ({ key, name: key, dir: '', text })),
      open: () => undefined,
      replaceIn,
      replaced: (_n, _files, back) => void (undo = back),
    });
    $('.t-search-twist').click();
    await arm();
  });
  afterEach(() => vi.useRealTimers());

  test.each([
    ['another search', () => type(0, 'dog')],
    ['another replacement', () => type(1, 'hen')],
    ['Match case', () => $('[title="Match case"]').click()],
    ['Whole word', () => $('[title="Whole word"]').click()],
    ['Regular expression', () => $('[title^="Regular expression"]').click()],
    ['the files changed', () => panel.refresh()],
    ['the row was closed', () => $('.t-search-twist').click()],
  ])('%s: the question goes at once, and the next click only asks', async (_what, change) => {
    change();
    expect(all().textContent).toBe('All');
    expect(all().classList.contains('is-armed')).toBe(false);
    await settle();
    all().click();
    expect(all().textContent).toMatch(/^Replace \d+ in \d files\?$/);
    expect(replaceIn).not.toHaveBeenCalled();
  });

  test('two quick clicks before a new search is done replace nothing', async () => {
    type(0, 'dog');
    all().click();
    all().click();
    await settle();
    expect(replaceIn).not.toHaveBeenCalled();
    expect(texts['a.mah']).toBe('cat dog');
  });

  test('typing on while it works changes nothing of it; undo puts back all but what was edited since', async () => {
    let go = () => undefined as void;
    gate = new Promise((r) => (go = r));
    all().click();
    type(1, 'hen');
    go();
    await settle();
    expect(texts).toEqual({ 'a.mah': 'cow dog', 'b.mah': 'Dog dog cow' });
    texts['b.mah'] += '!';
    expect(await undo!()).toBe(1);
    expect(texts).toEqual({ 'a.mah': 'cat dog', 'b.mah': 'Dog dog cow!' });
  });
});
