/** The tabs of a panel: their order, which show, and the bar that draws them. */
import { arrangeTabs, hideTab, openTabsMenu, tabsDots } from '../../src/ui/tabs';
import { inOrder, moveTab, showTab, tabStore } from '../../src/ui/tabs/tabOrder';

const ids = ['a', 'b', 'c', 'd'];
const none = { order: [], hidden: [] };

test('moved ones keep their place; a new one comes where it would have been', () => {
  expect(inOrder(none, ids)).toEqual(ids);
  const moved = moveTab(none, ids, 'd', 0);
  expect(inOrder(moved, ids)).toEqual(['d', 'a', 'b', 'c']);
  expect(inOrder(moved, ['a', 'b', 'x', 'c', 'd'])).toEqual(['d', 'a', 'b', 'x', 'c']);
  // One that isn't here now comes back where it was.
  expect(inOrder(moveTab(moved, ['a', 'b', 'c'], 'a', 2), ['a', 'b', 'c'])).toEqual(['b', 'c', 'a']);
  expect(showTab(showTab(none, 'a', false), 'a', true).hidden).toEqual([]);
});

describe('the bar', () => {
  let host: HTMLElement;
  let active = 'a';
  let bar: ReturnType<typeof arrangeTabs>;
  const seen = () => Array.from(host.children).filter((b) => !b.hasAttribute('data-off')).map((b) => (b as HTMLElement).dataset.st);
  beforeEach(() => {
    tabStore('right').set(none);
    document.body.innerHTML = `<div id="h">${ids.map((i) => `<button data-st="${i}">${i}</button>`).join('')}</div>`;
    host = document.getElementById('h')!;
    active = 'a';
    bar = arrangeTabs('right', host, { tabs: () => ids.map((id) => ({ id, label: id.toUpperCase() })), active: () => active, go: (id) => void (active = id) });
  });
  afterEach(() => bar.destroy());

  test('follows the saved order; the open one shows though hidden', () => {
    tabStore('right').set(moveTab(none, ids, 'c', 0));
    expect(seen()).toEqual(['c', 'a', 'b', 'd']);
    hideTab('right', 'b');
    hideTab('right', 'a');
    expect(seen()).toEqual(['c', 'a', 'd']);
    active = 'd';
    bar.paint();
    expect(seen()).toEqual(['c', 'd']);
  });

  test('its menu: tick, open, reset', async () => {
    const dots = document.body.appendChild(tabsDots('right'));
    openTabsMenu('right', dots);
    const menu = () => document.querySelector('[data-tabs-menu]');
    const names = () => Array.from(menu()!.querySelectorAll('[role="menuitemcheckbox"]')).map((b) => b.textContent);
    expect(names()).toEqual(['A', 'B', 'C', 'D']);
    menu()!.querySelector<HTMLElement>('[aria-label="Hide B"]')!.click();
    expect(seen()).toEqual(['a', 'c', 'd']);
    await Promise.resolve();
    menu()!.querySelector<HTMLElement>('[data-reset]')!.click();
    expect(seen()).toEqual(ids);
    menu()!.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')[2].click();
    expect(active).toBe('c');
    expect(menu()).toBeNull();
    dots.remove();
  });
});
