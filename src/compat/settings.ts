/**
 * Which inboxes the compatibility checks care about, and how loud they are.
 * Kept per browser (localStorage); every view listens for changes.
 */
import { createPrefStore } from '../core/storage';
import { KEY_FAMILIES } from './data';

export type CompatLevel = 'all' | 'errors' | 'off';

export interface CompatSettings {
  /** Client families to check ("breaks in Outlook / Gmail…"). Empty = none chosen → key clients. */
  families: string[];
  /** all: errors + warnings; errors: errors only; off: hide every marker. */
  level: CompatLevel;
}

const KEY = 'mahmail-compat-settings';
/** What the code marks, from everything to nothing. */
export const LEVELS: [CompatLevel, string, string][] = [
  ['all', 'All', 'Errors and warnings'],
  ['errors', 'Errors', 'Only what fails in most of your inboxes'],
  ['off', 'Off', 'Hide every marker'],
];

const store = createPrefStore<CompatSettings>(
  KEY,
  () => ({ families: KEY_FAMILIES.slice(), level: 'all' }),
  (raw, base) => {
    const families = Array.isArray(raw.families) ? raw.families.filter((f) => typeof f === 'string') : base.families;
    const level = LEVELS.some(([id]) => id === raw.level) ? (raw.level as CompatLevel) : base.level;
    return { families: families.length ? families : KEY_FAMILIES.slice(), level };
  },
);

export const compatSettings = (): CompatSettings => store.get();

export function setCompatSettings(patch: Partial<CompatSettings>) {
  store.set(patch);
}

/** Toggle one client family on or off (at least one stays on). */
export function toggleCompatFamily(family: string) {
  const { families } = compatSettings();
  const on = families.includes(family);
  if (on && families.length === 1) return;
  setCompatSettings({ families: on ? families.filter((f) => f !== family) : [...families, family] });
}

export const onCompatSettings = (fn: (s: CompatSettings) => void) => store.subscribe(fn);

/** Test seam. */
export function resetCompatSettings() {
  store.reset();
}
