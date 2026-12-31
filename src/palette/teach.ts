/**
 * Teaches shortcuts where they'd have helped: a button, a menu item or a row of
 * the palette that has one was clicked, so its keys are shown for a moment.
 * Three times at most for each, never twice within a minute, and no more once
 * the keys themselves were used (Settings → Search and commands turns it off).
 *
 * What is clicked says its own shortcut already: "Undo (Ctrl+Z)" in a button's
 * tooltip, the keys at the right of a menu item. So nothing has to register.
 */
import { createPrefStore } from '../core/storage';
import { pref } from '../settings/preferences';
import { showHint } from '../ui/hint';
import { chordKeys, chordText } from './keys';

export const TEACH_KEY = 'mahmail.teach';
const TIMES = 3;
const AGAIN_MS = 60_000;

/** Keys as shown ("Ctrl+D") → how often they were told; TIMES: known. */
const store = createPrefStore<{ told: Record<string, number> }>(TEACH_KEY, () => ({ told: {} }), (raw) => ({
  told: Object.fromEntries(Object.entries(raw.told && typeof raw.told === 'object' ? raw.told : {}).filter(([, n]) => typeof n === 'number')) as Record<string, number>,
}));
const lately = new Map<string, number>();

/** "Undo (Ctrl+Z)" → what and its keys; null when it has none. */
const CHORD = /^(?:(?:Ctrl|Alt|Shift|Space)\+|[⌘⌃⌥⇧]+)+[^\s()]{1,9}$|^(?:F\d{1,2}|Esc|Del|Delete|Enter)$/;
export function shortcutIn(title: string): { name: string; keys: string } | null {
  const m = /^(.*?)\s*\(([^()]+)\)\s*$/s.exec(title);
  if (!m || !m[1].trim()) return null;
  const keys = m[2].split(/,|\bor\b/)[0].trim();
  return CHORD.test(keys) ? { name: m[1].trim(), keys } : null;
}
export const isChordText = (text: string) => CHORD.test(text.trim());

const split = (keys: string) => (keys.includes('+') ? keys.split(/\+(?=.)/) : Array.from(keys.matchAll(/[⌘⌃⌥⇧]|[^⌘⌃⌥⇧]+/g), (m) => m[0]));

export function teach(name: string, keys: string): void {
  const n = store.get().told[keys] || 0;
  if (!pref('shortcutTips') || n >= TIMES || Date.now() - (lately.get(keys) ?? -Infinity) < AGAIN_MS) return;
  lately.set(keys, Date.now());
  store.set({ told: { ...store.get().told, [keys]: n + 1 } });
  showHint(`${name.replace(/[…:]$/, '')}, next time:`, { keys: split(keys), ms: 2600 });
}
export const teachChord = (name: string, chord: string) => teach(name, chordText(chord));

/** The keys were used: they needn't be told again. */
export function learned(chord: string): void {
  if (chordKeys(chord).length < 2 && !/^F\d/.test(chord)) return;
  const keys = chordText(chord);
  if ((store.get().told[keys] || 0) < TIMES && store.get().told[keys]) store.set({ told: { ...store.get().told, [keys]: TIMES } });
}

/** Watches what is clicked. */
export function mountTeacher(): () => void {
  let down: { x: number; y: number; name: string; keys: string } | null = null;
  const read = (e: PointerEvent) => {
    down = null;
    if (e.button !== 0 || !e.isTrusted) return;
    const el = (e.target as Element | null)?.closest?.('button, [role="button"], a') as HTMLElement | null;
    if (!el || el.matches(':disabled, [aria-disabled="true"]')) return;
    const hint = el.querySelector('.mjws-menu-hint')?.textContent?.trim();
    const found = hint && isChordText(hint) ? { name: el.querySelector('.mjws-menu-label')?.textContent?.trim() || '', keys: hint } : shortcutIn(el.getAttribute('title') || el.getAttribute('data-mj-tip') || '');
    // An explanation is no name.
    if (found && found.name.length > 40) found.name = el.getAttribute('aria-label') || found.name.split(/[.:;,] /)[0];
    if (found?.name) down = { x: e.clientX, y: e.clientY, ...found };
  };
  // Let go where it was pressed: a click, also when the button is gone by then.
  const act = (e: PointerEvent) => {
    const d = down;
    down = null;
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) setTimeout(() => teach(d.name, d.keys));
  };
  window.addEventListener('pointerdown', read, true);
  window.addEventListener('pointerup', act, true);
  return () => {
    window.removeEventListener('pointerdown', read, true);
    window.removeEventListener('pointerup', act, true);
  };
}
