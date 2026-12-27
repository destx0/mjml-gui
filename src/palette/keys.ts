/**
 * Shortcuts as text ("Mod+Shift+P"; Mod is ⌘ on a Mac, Ctrl elsewhere), and
 * the ones people changed (Settings → Keyboard shortcuts).
 */
import { isMac } from '../core/dom';
import { createPrefStore } from '../core/storage';

const ORDER = ['Mod', 'Ctrl', 'Alt', 'Shift'];
const NAMED: Record<string, string> = {
  ' ': 'Space',
  Escape: 'Esc',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Del: 'Delete',
};
/** By place on the keyboard: Shift, Alt and other layouts change `key`, not these. */
const CODES: Record<string, string> = {
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Comma: ',',
  Period: '.',
  Slash: '/',
};

/** The key pressed, without its modifiers; '' for a modifier alone. */
function keyOf(e: KeyboardEvent): string {
  if (/^(Control|Shift|Alt|Meta|AltGraph|CapsLock|Dead|Process|Unidentified)$/.test(e.key)) return '';
  if (NAMED[e.key]) return NAMED[e.key];
  if (e.key.length > 1) return e.key;
  const code = e.code || '';
  // Letters go by the layout (AZERTY's A is A), unless Alt or a non-Latin layout changed them.
  if (/^[a-z]$/i.test(e.key)) return e.key.toUpperCase();
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  return CODES[code] || e.key.toUpperCase();
}

/** Space and Tab together: the one chord with a key that types as its modifier. */
export const SPACE_TAB = 'Space+Tab';
/** Pressed as one, Tab may land a moment before Space. */
export const TOGETHER_MS = 120;
let space = false;
let tabAt = -Infinity;
/**
 * An input method (fcitx on Wayland) sends a held key as release and press,
 * over and over, never as a repeat: a press this soon after its release is one.
 */
const REPEAT_GAP_MS = 5;
const upAt = { space: -Infinity, tab: -Infinity };
const heldOn = new WeakSet<KeyboardEvent>();
/** When it was pressed, on one clock: each frame counts from its own start. */
const timeOf = (e: KeyboardEvent) => (e.view?.performance?.timeOrigin ?? performance.timeOrigin) + e.timeStamp;
/** The key is only being held, not pressed again. */
export const isRepeat = (e: KeyboardEvent) => e.repeat || heldOn.has(e);
/** Space is held down (alone: Ctrl+Space and the like are chords of their own). */
export const spaceHeld = () => space;
/** Told of every key press and release, by the palette's listeners. */
export function trackSpace(e: KeyboardEvent) {
  const which = isSpace(e) ? 'space' : e.key === 'Tab' ? 'tab' : null;
  if (which) {
    if (e.type === 'keyup') upAt[which] = timeOf(e);
    else if (timeOf(e) - upAt[which] < REPEAT_GAP_MS) heldOn.add(e);
  }
  const down = e.type === 'keydown' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
  if (which === 'space') space = down;
  else if (which === 'tab') !isRepeat(e) && (tabAt = down ? timeOf(e) : -Infinity);
}
/** The Space bar, also while an input method has the keys. */
export const isSpace = (e: KeyboardEvent) => e.key === ' ' || (e.code === 'Space' && e.key === 'Process');
export function releaseSpace() {
  space = false;
  tabAt = upAt.space = upAt.tab = -Infinity;
}

/** The chord of a key press ("Mod+Alt+K"), or '' for a modifier alone. */
export function chordOf(e: KeyboardEvent): string {
  const key = keyOf(e);
  if (!key) return '';
  const mac = isMac;
  const mods: Record<string, boolean> = {
    Mod: mac ? e.metaKey : e.ctrlKey,
    Ctrl: mac && e.ctrlKey,
    Alt: e.altKey,
    Shift: e.shiftKey,
  };
  if (e.getModifierState?.('AltGraph')) return ''; // AltGr writes a character
  if (!mac && e.metaKey) return ''; // the Windows / Super key belongs to the system
  const chord = ORDER.filter((m) => mods[m])
    .concat(key)
    .join('+');
  if (chord === 'Tab' && space) return SPACE_TAB;
  return chord === 'Space' && !isRepeat(e) && timeOf(e) - tabAt < TOGETHER_MS ? SPACE_TAB : chord;
}

/** A chord written by hand, in the one order. */
export function normalChord(chord: string): string {
  if (chord === SPACE_TAB) return chord;
  const parts = chord.split('+').map((p) => p.trim());
  // "Mod++": the plus key itself.
  const key = chord.slice(-1) === '+' ? '+' : parts[parts.length - 1];
  const mods = ORDER.filter((m) => parts.indexOf(m) >= 0 || (m === 'Mod' && !isMac && parts.indexOf('Ctrl') >= 0));
  return (isMac ? mods : mods.filter((m) => m !== 'Ctrl')).concat(key.length === 1 ? key.toUpperCase() : key).join('+');
}

const MAC: Record<string, string> = { Mod: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Enter: '↵', Backspace: '⌫', Delete: '⌦' };
const ARROWS: Record<string, string> = { Up: '↑', Down: '↓', Left: '←', Right: '→' };

/** A chord as its keys, to show: ["Ctrl", "Shift", "P"]. */
export const chordKeys = (chord: string): string[] => {
  const key = chord.slice(-1) === '+' ? '+' : chord.split('+').pop()!;
  if (chord === SPACE_TAB) return ['Space', 'Tab'];
  const mods = ORDER.filter((m) => chord.split('+').slice(0, -1).indexOf(m) >= 0);
  return mods.concat(key).map((k) => (isMac ? MAC[k] : k === 'Mod' ? 'Ctrl' : undefined) || ARROWS[k] || k);
};
export const chordText = (chord: string) => chordKeys(chord).join(isMac && chord !== SPACE_TAB ? '' : '+');

/** Chords the browser keeps for itself (a page never sees them). */
const RESERVED = ['Mod+N', 'Mod+T', 'Mod+W', 'Mod+Shift+N', 'Mod+Shift+T', 'Mod+Shift+W', 'Mod+Tab', 'Mod+Shift+Tab', 'Alt+F4', 'F11'];
export const isReserved = (chord: string) => RESERVED.indexOf(chord) >= 0 || (isMac && ['Mod+Q', 'Mod+H', 'Mod+M'].indexOf(chord) >= 0);

/** Chords every text field answers to: a command that took one would leave no way to copy, paste or undo there. */
const TEXT_EDIT = ['Mod+A', 'Mod+C', 'Mod+V', 'Mod+X', 'Mod+Z', 'Mod+Shift+Z', 'Mod+Y'];
export const isTextEdit = (chord: string) => TEXT_EDIT.includes(chord);

/** Typing it would write something: letters and signs with no Ctrl, ⌘ or Alt. */
export const isTyping = (chord: string) => chord !== SPACE_TAB && !/^(Mod|Ctrl|Alt)\+/.test(chord) && !/^(Shift\+)?(F\d+|Esc|Delete|Insert|Home|End|PageUp|PageDown)$/.test(chord);

/* ---------------- changed ones ---------------- */

export interface OwnKeys {
  keys: string[];
  /** Kept for commands that come and go (an element, an editor's own), to list them. */
  title?: string;
}
export type KeyOverrides = Record<string, OwnKeys>;

export const KEYS_STORE = 'mahmail.keys';
const store = createPrefStore<{ own: KeyOverrides }>(
  KEYS_STORE,
  () => ({ own: {} }),
  (raw) => {
    const own: KeyOverrides = {};
    const stored = raw.own && typeof raw.own === 'object' ? raw.own : {};
    Object.keys(stored).forEach((id) => {
      const o = stored[id];
      if (o && Array.isArray(o.keys)) own[id] = { keys: o.keys.filter((k) => typeof k === 'string' && !!k).slice(0, 4), title: typeof o.title === 'string' ? o.title : undefined };
    });
    return { own };
  },
);

export const keyOverrides = (): KeyOverrides => store.get().own;
export const onKeys = (fn: () => void) => store.subscribe(fn);

/** A command's shortcuts now. */
export const keysFor = (id: string, defaults: string[] = []): string[] => keyOverrides()[id]?.keys ?? defaults.map(normalChord);

const same = (a: string[], b: string[]) => a.length === b.length && a.every((k, i) => k === b[i]);

/** Gives a command these shortcuts (none: it has no shortcut). Its defaults again: nothing is kept. */
export function setKeys(id: string, keys: string[], defaults: string[] = [], title?: string) {
  const own = { ...keyOverrides() };
  if (same(keys, defaults.map(normalChord))) delete own[id];
  else own[id] = { keys, title };
  store.replace({ own });
}

/** Forgets what was changed, for one command or all. What people click is `resetKeys` (clash.ts): it also settles who has the shortcut then. */
export function forgetKeys(id?: string) {
  if (!id) return void store.replace({ own: {} });
  const own = { ...keyOverrides() };
  delete own[id];
  store.replace({ own });
}
