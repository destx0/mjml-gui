import { beforeEach, expect, test, vi } from 'vitest';
import { isChordText, learned, shortcutIn, teach } from '../../src/palette/teach';

beforeEach(() => document.getElementById('mj-hint')?.remove());
const shown = () => document.getElementById('mj-hint')?.textContent ?? '';

test('reads the shortcut a button already says', () => {
  expect(shortcutIn('Undo (Ctrl+Z)')).toEqual({ name: 'Undo', keys: 'Ctrl+Z' });
  expect(shortcutIn('Duplicate (⌘D)')).toEqual({ name: 'Duplicate', keys: '⌘D' });
  expect(shortcutIn('Select parent (Esc)')).toEqual({ name: 'Select parent', keys: 'Esc' });
  expect(shortcutIn('Spacing tokens (tokens.scss)')).toBeNull();
  expect(shortcutIn('Code (left)')).toBeNull();
  expect(isChordText('Double-click')).toBe(false);
  expect(isChordText('Ctrl+Shift+P')).toBe(true);
});

test('says it three times at most, not twice in a row, and not once it was used', () => {
  vi.useFakeTimers();
  try {
    let times = 0;
    for (let i = 0; i < 5; i++) {
      document.getElementById('mj-hint')?.remove();
      teach('Group', 'Ctrl+G');
      if (shown()) times++;
      document.getElementById('mj-hint')?.remove();
      teach('Group', 'Ctrl+G');
      expect(shown()).toBe('');
      vi.advanceTimersByTime(61_000);
    }
    expect(times).toBe(3);
    teach('Save', 'Ctrl+S');
    expect(shown()).toContain('Save');
    learned('Mod+S');
    document.getElementById('mj-hint')?.remove();
    vi.advanceTimersByTime(61_000);
    teach('Save', 'Ctrl+S');
    expect(shown()).toBe('');
  } finally {
    vi.useRealTimers();
  }
});
