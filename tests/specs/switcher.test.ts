import { cancelSwitcher, isSwitcherOpen, layoutsToShow, openSwitcher, releaseSwitcher, switcherKey } from '../../src/ui/switcher';

const ITEMS = [
  { id: 'canvas', label: 'Canvas', icon: 'mail' as const },
  { id: 'code', label: 'Code', icon: 'code' as const },
];
const root = () => document.querySelector<HTMLElement>('.mah-switcher');
const picked = () => root()?.querySelector('[aria-selected="true"]')?.textContent;
const key = (k: string) => switcherKey(new KeyboardEvent('keydown', { key: k }));

describe('the Space+Tab switcher', () => {
  afterEach(cancelSwitcher);

  test('starts on the other one; letting go of Space switches; the focus stays put', () => {
    const pick = vi.fn();
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    openSwitcher(ITEMS, pick);
    expect(picked()).toBe('Code');
    expect(document.activeElement).toBe(field);
    releaseSwitcher();
    expect(root()).toBeNull();
    expect(pick).toHaveBeenCalledWith('code');
    field.remove();
  });

  test('Tab again moves on: back on the first, nothing changes', () => {
    const pick = vi.fn();
    openSwitcher(ITEMS, pick);
    key('Tab');
    expect(picked()).toBe('Canvas');
    releaseSwitcher();
    expect(pick).not.toHaveBeenCalled();
  });

  test('Esc cancels', () => {
    const pick = vi.fn();
    openSwitcher(ITEMS, pick);
    key('Escape');
    expect(isSwitcherOpen()).toBe(false);
    releaseSwitcher();
    expect(pick).not.toHaveBeenCalled();
  });

  test('a click picks a tile; Space again switches when its release was missed', () => {
    const pick = vi.fn();
    openSwitcher(ITEMS, pick);
    root()!.querySelectorAll<HTMLElement>('[role="option"]')[1].click();
    openSwitcher(ITEMS, pick);
    key(' ');
    expect(pick.mock.calls).toEqual([['code'], ['code']]);
  });

  test('names of tabs and workspaces are text, never markup; filter stays hidden until typed', () => {
    const evil = '<img src=x onerror="window.__pwned = 1"><b>B</b>';
    openSwitcher(ITEMS, vi.fn(), {
      immediate: true,
      views: [{ id: 'v', label: evil, detail: evil, icon: 'mail', workspace: evil, dirty: true }],
      onPickView: vi.fn(),
    });
    expect(root()!.querySelector('img, b')).toBeNull();
    expect(root()!.querySelector('.mah-switcher-row[data-view-id="v"] .mah-switcher-row-title')?.textContent).toBe(evil);
    expect(root()!.querySelector('.mah-switcher-row[data-view-id="v"] .mah-switcher-row-sub')?.textContent).toBe(evil);
    expect(root()!.querySelector('.mah-switcher-row-dirty')).toBeTruthy();
    expect(root()!.querySelector<HTMLElement>('.mah-switcher-filter')?.hidden).toBe(true);
    expect(root()!.querySelector('.mah-switcher-foot')).toBeNull();
  });

  test('saved layouts come first, and none is cut off', () => {
    const own = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `own${i}`, name: `Mine ${i}` }));
    const ours = Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, name: `Built ${i}`, builtIn: true }));
    expect(layoutsToShow([...ours, ...own(2)]).map((l) => l.id)).toEqual(['own0', 'own1', 'b0', 'b1', 'b2']);
    expect(layoutsToShow([...ours, ...own(7)]).map((l) => l.id)).toEqual(own(7).map((l) => l.id));
    expect(layoutsToShow(ours)).toHaveLength(5);
  });
});
