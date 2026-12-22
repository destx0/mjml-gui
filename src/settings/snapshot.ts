/**
 * Every mahMail preference in localStorage: backup, import, reset, and what
 * is stored under which name (Settings → Storage and the command palette).
 */
import { downloadFile } from '../exportFiles';
import { confirm, toast } from '../workspace/ui/kit';
import { clearFiles } from '../htmlTools/store';
import { APP_PREFS_KEY, appPreferences } from './preferences';
import { touchSettings } from './schema/events';

export const SETTINGS_KEY_PREFIXES = ['mahmail', 'mah-', 'mjml-'];

const isOurs = (k: string) => SETTINGS_KEY_PREFIXES.some((p) => k.startsWith(p));

export function settingsSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !isOurs(k)) continue;
      const v = localStorage.getItem(k);
      if (v !== null) out[k] = v;
    }
  } catch {
    // storage unavailable
  }
  return out;
}

const forget = (keys: string[]) =>
  keys.forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      // storage unavailable
    }
  });

export function exportSettings() {
  const payload = JSON.stringify({ app: 'mahmail', exportedAt: new Date().toISOString(), storage: settingsSnapshot() }, null, 2);
  downloadFile(payload, 'mahmail-settings.json', 'application/json');
}

/** Reads a settings file into this browser; how many it held. */
export async function importSettings(file: File): Promise<number> {
  const map = JSON.parse(await file.text())?.storage;
  if (!map || typeof map !== 'object') throw new Error('not a mahMail settings file');
  let count = 0;
  Object.keys(map).forEach((k) => {
    if (typeof map[k] !== 'string' || !isOurs(k)) return;
    localStorage.setItem(k, map[k]);
    count++;
  });
  appPreferences.replace(JSON.parse(localStorage.getItem(APP_PREFS_KEY) || '{}'));
  touchSettings();
  return count;
}

/** Asks for a settings file and imports it. */
export function pickSettingsFile(done: () => void = () => undefined) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const n = await importSettings(file);
      done();
      toast(`Imported ${n} settings. Reload to apply them everywhere.`, { action: 'Reload', onAction: () => location.reload(), ms: 8000 });
    } catch (err: any) {
      toast(`Couldn’t import: ${err?.message || err}`, { kind: 'error' });
    }
  });
  input.click();
}

export function resetAppPreferences() {
  appPreferences.reset();
  touchSettings();
  toast('Editor and app preferences reset.');
}

export async function resetEverything(): Promise<boolean> {
  const ok = await confirm(
    'Reset every preference?',
    'Themes, editor options, shortcuts, compatibility, Studio layout and remembered recipients. Emails and projects stay.',
    'Reset preferences',
    true,
  );
  if (!ok) return false;
  forget(Object.keys(settingsSnapshot()).filter((k) => !CONTENT.includes(k)));
  appPreferences.reset();
  touchSettings();
  toast('Every preference is back to its default.', { action: 'Reload', onAction: () => location.reload(), ms: 8000 });
  return true;
}

/** Work kept in localStorage, not a preference: only its own Clear takes it. */
const CONTENT = ['mahmail.studio.data', 'mahmail.studio.pins', 'mahmail.imageLibrary.cidMap', 'mjml-template-data'];

export interface Stored {
  id: string;
  label: string;
  hint: string;
  keys: string[];
  /** Asked before clearing (it's work, not a preference). */
  ask?: string;
  /** Kept somewhere else than localStorage. */
  clear?: () => Promise<void>;
}

export const STORED: Stored[] = [
  { id: 'studio-layout', label: 'Studio layout', hint: 'Pane widths, zoom and drawers.', keys: ['mahmail.studio'] },
  { id: 'studio-status', label: 'Studio status bar', hint: 'What it shows, and where.', keys: ['mahmail.studio.status'] },
  { id: 'emulators', label: 'Emulators', hint: 'Their order, and the hidden ones.', keys: ['mahmail.emulators'] },
  { id: 'png', label: 'PNG fixer canvas', hint: 'Size, fit and file name.', keys: ['mah-png-fixer'] },
  { id: 'shortcuts', label: 'Keyboard shortcuts', hint: 'The ones you changed.', keys: ['mahmail.keys'] },
  { id: 'palette', label: 'Recent commands and files', hint: 'What the palette puts first.', keys: ['mahmail.palette'] },
  { id: 'recipients', label: 'Test recipients', hint: 'Addresses and names.', keys: ['mahmail.sendRecent', 'mahmail.sendLast', 'mahmail.sendNames'] },
  { id: 'styles', label: 'Compiled styles', hint: 'A cache: emails open a little slower once.', keys: ['mahmail-sass-cache'] },
  { id: 'studio-pins', label: 'Studio pins', hint: 'On files added here, not in a folder.', keys: ['mahmail.studio.pins'], ask: 'Every pin on files added to Studio is removed. Pins of an opened folder stay in it.' },
  { id: 'studio-data', label: 'Studio test data', hint: 'For files added here, not in a folder.', keys: ['mahmail.studio.data'], ask: 'The test data pasted for files added to Studio is removed. Data in an opened folder stays in it.' },
  { id: 'studio-files', label: 'Studio files', hint: 'Emails added to Studio in this browser.', keys: [], ask: 'Every email added to Studio in this browser is deleted. A folder on disk is not touched.', clear: clearFiles },
];

/** The keys of `s` that hold something now. */
export const storedKeys = (s: Stored, snap = settingsSnapshot()): string[] => s.keys.filter((k) => k in snap);

export async function clearStored(s: Stored): Promise<boolean> {
  if (s.ask && !(await confirm(`Clear ${s.label}?`, s.ask, 'Clear', true))) return false;
  forget(storedKeys(s));
  await s.clear?.();
  touchSettings();
  toast(`${s.label}: cleared. Reload if it’s open.`);
  return true;
}
