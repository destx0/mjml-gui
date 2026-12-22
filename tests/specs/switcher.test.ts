import { cancelSwitcher, isSwitcherOpen, openSwitcher, releaseSwitcher, switcherKey } from '../../src/ui/switcher';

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
});
