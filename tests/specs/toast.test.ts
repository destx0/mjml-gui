/** Messages: on top of each other, spread out while pointed at, dismissed one by one or all at once. */
import { APP_PREFS_KEY, appPreferences } from '../../src/settings/preferences';
import { openToast, toast, undoToast } from '../../src/workspace/ui/toast';

const all = () => [...document.querySelectorAll<HTMLElement>('.mjws-toast:not([data-leaving])')];
const host = () => document.querySelector<HTMLElement>('.mjws-toasts')!;
const clear = () => document.querySelector<HTMLButtonElement>('.mjws-toasts-clear')!;
const x = (t: HTMLElement) => t.querySelector<HTMLButtonElement>('.mjws-toast-x')!;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

test('in the bottom right corner, also where the middle was kept before', () => {
  localStorage.setItem(APP_PREFS_KEY, JSON.stringify({ toastPlace: 'bottom' }));
  appPreferences.reload();
  toast('Saved');
  expect(host().dataset.place).toBe('right');
  localStorage.removeItem(APP_PREFS_KEY);
  appPreferences.reload();
});

test('the newest is in front; pointing at them spreads them out and stops their time', () => {
  ['one', 'two', 'three'].forEach((m) => toast(m));
  expect(all().map((t) => t.hasAttribute('data-behind'))).toEqual([true, true, false]);
  expect(clear().hidden).toBe(true);
  host().dispatchEvent(new PointerEvent('pointerenter'));
  expect(all().some((t) => t.hasAttribute('data-behind') || t.inert)).toBe(false);
  expect(clear().hidden).toBe(false);
  vi.advanceTimersByTime(60_000);
  expect(all()).toHaveLength(3);
  host().dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
  vi.advanceTimersByTime(60_000);
  expect(all()).toHaveLength(0);
});

test('✕ takes one away, Clear all the rest: what could be undone then no longer can', () => {
  const gone = vi.fn();
  const undo = vi.fn();
  undoToast('Deleted a', undo, gone);
  undoToast('Deleted b', undo, gone);
  toast('Saved');
  x(all()[2]).click();
  expect(all()).toHaveLength(2);
  expect(gone).not.toHaveBeenCalled();
  host().dispatchEvent(new PointerEvent('pointerenter'));
  clear().click();
  expect(all()).toHaveLength(0);
  expect(gone).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(60_000);
  expect(gone).toHaveBeenCalledTimes(2);
  expect(undo).not.toHaveBeenCalled();
});

test('eight at most, and one can be taken away by who opened it', () => {
  const busy = openToast('Working…', { ms: 60_000, kind: 'busy' });
  for (let i = 0; i < 7; i++) toast(`m${i}`);
  expect(all()).toHaveLength(8);
  busy();
  expect(all().map((t) => t.textContent)).not.toContain('Working…');
  for (let i = 0; i < 5; i++) toast(`n${i}`);
  expect(all()).toHaveLength(8);
});
