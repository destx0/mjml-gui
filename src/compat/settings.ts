/**
 * Which inboxes the compatibility checks care about, and how loud they are.
 * Kept per browser (localStorage); every view listens for changes.
 */
import { KEY_FAMILIES } from './data';

export type CompatLevel = 'all' | 'errors' | 'off';

export interface CompatSettings {
  /** Client families to check ("breaks in Outlook / Gmail…"). Empty = none chosen → key clients. */
  families: string[];
  /** all: errors + warnings; errors: errors only; off: hide every marker. */
  level: CompatLevel;
}

const KEY = 'mahmail-compat-settings';
const DEFAULTS: CompatSettings = { families: KEY_FAMILIES.slice(), level: 'all' };
const listeners = new Set<(s: CompatSettings) => void>();
let current: CompatSettings | null = null;

export function compatSettings(): CompatSettings {
  if (current) return current;
  let stored: Partial<CompatSettings> = {};
  try {
    stored = JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}') || {};
  } catch {
    // storage unavailable or corrupt: defaults
  }
  const families = Array.isArray(stored.families) ? stored.families.filter((f) => typeof f === 'string') : DEFAULTS.families;
  const level = (['all', 'errors', 'off'] as CompatLevel[]).includes(stored.level as CompatLevel) ? (stored.level as CompatLevel) : DEFAULTS.level;
  current = { families: families.length ? families : DEFAULTS.families.slice(), level };
  return current;
}

export function setCompatSettings(patch: Partial<CompatSettings>) {
  const next = { ...compatSettings(), ...patch };
  if (!next.families.length) next.families = DEFAULTS.families.slice();
  current = next;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(next));
  } catch {
    // in memory only
  }
  listeners.forEach((fn) => fn(next));
}

/** Toggle one client family on or off (at least one stays on). */
export function toggleCompatFamily(family: string) {
  const { families } = compatSettings();
  const on = families.includes(family);
  if (on && families.length === 1) return;
  setCompatSettings({ families: on ? families.filter((f) => f !== family) : [...families, family] });
}

export function onCompatSettings(fn: (s: CompatSettings) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Test seam. */
export function resetCompatSettings() {
  current = null;
  try {
    globalThis.localStorage?.removeItem(KEY);
  } catch {
    // ignore
  }
}
