import { switchHeld } from '../../src/ui/switcher';

const ITEMS = [
  { id: 'canvas', label: 'Canvas', icon: 'mail' as const },
  { id: 'code', label: 'Code', icon: 'code' as const },
];
const root = () => document.querySelector<HTMLElement>('.mah-switcher');
const picked = () => root()?.querySelector('[aria-selected="true"]')?.textContent;
const key = (type: 'keydown' | 'keyup', k: string) => root()!.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));

describe('the Space+Tab switcher', () => {
  test('starts on the other one; letting go of Space switches', () => {
    const pick = vi.fn();
    switchHeld(ITEMS, pick);
    expect(picked()).toBe('Code');
    key('keyup', ' ');
    expect(root()).toBeNull();
    expect(pick).toHaveBeenCalledWith('code');
  });

  test('Tab again moves on: back on the first, nothing changes', () => {
    const pick = vi.fn();
    switchHeld(ITEMS, pick);
    switchHeld(ITEMS, pick);
    expect(document.querySelectorAll('.mah-switcher')).toHaveLength(1);
    expect(picked()).toBe('Canvas');
    key('keyup', ' ');
    expect(pick).not.toHaveBeenCalled();
  });

  test('Esc cancels and gives the focus back', () => {
    const pick = vi.fn();
    const btn = document.body.appendChild(document.createElement('button'));
    btn.focus();
    switchHeld(ITEMS, pick);
    expect(document.activeElement).toBe(root());
    key('keydown', 'Escape');
    expect(root()).toBeNull();
    expect(document.activeElement).toBe(btn);
    expect(pick).not.toHaveBeenCalled();
    btn.remove();
  });

  test('a click picks a tile', () => {
    const pick = vi.fn();
    switchHeld(ITEMS, pick);
    root()!.querySelectorAll<HTMLElement>('[role="option"]')[1].click();
    expect(pick).toHaveBeenCalledWith('code');
  });
});
