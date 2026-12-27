/**
 * Every mahMail preference in localStorage: backup, import, reset, and what
 * is stored under which name (Settings → Storage and the command palette).
 */
import { pickFiles } from '../core/pickFiles';
import { downloadFile } from '../exportFiles';
import { confirm, toast } from '../workspace/ui/kit';
import { clearFiles } from '../htmlTools/store';
import { reloadLayoutsStore } from '../layouts/store';
import { APP_PREFS_KEY, appPreferences } from './preferences';
import { LAYOUT_PREFIX, clearLayout, parseLayout, saveLayout, type DockSurface } from '../ui/dock/store';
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

/** Work in progress, and a broken copy put aside: never in a settings file, in or out. */
const PRIVATE = ['mahmail.code.drafts', 'mahmail.views.broken'];
const isPrivate = (k: string) => PRIVATE.includes(k);

/** What a settings file holds. */
export const exportedSettings = (): Record<string, string> => Object.fromEntries(Object.entries(settingsSnapshot()).filter(([k]) => !isPrivate(k)));

/** The open docks take on what is in storage now: they would write their own over it. */
function relayLayouts(keys: string[]) {
  keys.filter((k) => k.startsWith(`${LAYOUT_PREFIX}.`)).forEach((k) => {
    const [surface, ...workspace] = k.slice(LAYOUT_PREFIX.length + 1).split('.');
    let state = null;
    try {
      state = parseLayout(JSON.parse(localStorage.getItem(k) || 'null'));
    } catch {
      // broken: as it starts
    }
    if (state) saveLayout(surface as DockSurface, workspace.join('.'), state);
    else clearLayout(surface as DockSurface, workspace.join('.'));
  });
}

const forget = (keys: string[]) => {
  keys.forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      // storage unavailable
    }
  });
  relayLayouts(keys);
};

export function exportSettings() {
  const payload = JSON.stringify({ app: 'mahmail', exportedAt: new Date().toISOString(), storage: exportedSettings() }, null, 2);
  downloadFile(payload, 'mahmail-settings.json', 'application/json');
}

/** Reads a settings file into this browser; how many it held. */
export async function importSettings(file: File): Promise<number> {
  const map = JSON.parse(await file.text())?.storage;
  if (!map || typeof map !== 'object') throw new Error('not a mahMail settings file');
  let count = 0;
  Object.keys(map).forEach((k) => {
    if (typeof map[k] !== 'string' || !isOurs(k) || isPrivate(k)) return;
    localStorage.setItem(k, map[k]);
    count++;
  });
  relayLayouts(Object.keys(map));
  reloadLayoutsStore();
  appPreferences.replace(JSON.parse(localStorage.getItem(APP_PREFS_KEY) || '{}'));
  touchSettings();
  return count;
}

/** Asks for a settings file and imports it. */
export function pickSettingsFile(done: () => void = () => undefined) {
  pickFiles({ accept: '.json,application/json' }, async ([file]) => {
    try {
      const n = await importSettings(file);
      done();
      toast(`Imported ${n} settings. Reload to apply them everywhere.`, { action: 'Reload', onAction: () => location.reload(), ms: 8000 });
    } catch (err: any) {
      toast(`Couldn’t import: ${err?.message || err}`, { kind: 'error' });
    }
  });
}

export function resetAppPreferences() {
  appPreferences.reset();
  touchSettings();
  toast('Editor and app preferences reset.', { kind: 'done' });
}

export async function resetEverything(): Promise<boolean> {
  const ok = await confirm(
    'Reset every preference?',
    'Themes, editor options, panel layouts, open tabs, shortcuts, compatibility, Studio layout and remembered recipients. Emails and projects stay.',
    'Reset preferences',
    true,
  );
  if (!ok) return false;
  forget(Object.keys(settingsSnapshot()).filter((k) => !CONTENT.includes(k)));
  reloadLayoutsStore();
  appPreferences.reset();
  touchSettings();
  toast('Every preference is back to its default.', { action: 'Reload', onAction: () => location.reload(), ms: 8000 });
  return true;
}

/** Work kept in localStorage, not a preference: only its own Clear takes it. */
const CONTENT = [...PRIVATE, 'mahmail.code.pins', 'mahmail.studio.data', 'mahmail.studio.pins', 'mahmail.imageLibrary.cidMap', 'mjml-template-data'];

export interface Stored {
  id: string;
  label: string;
  hint: string;
  keys: string[];
  /** And every key that starts with this. */
  prefix?: string;
  /** Asked before clearing (it's work, not a preference). */
  ask?: string;
  /** Kept somewhere else than localStorage. */
  clear?: () => Promise<void>;
}

export const STORED: Stored[] = [
  { id: 'panel-layout', label: 'Panel layout', hint: 'Where each panel is in the editor, per workspace.', keys: [], prefix: `${LAYOUT_PREFIX}.` },
  { id: 'layouts', label: 'Saved layouts', hint: 'The ones you named.', keys: ['mahmail.layouts'], ask: 'Every layout you saved is removed. The built-in ones stay.' },
  { id: 'views', label: 'Open tabs and workspaces', hint: 'Emails stay where they are.', keys: ['mahmail.views', 'mahmail.views.prefs'] },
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
export const storedKeys = (s: Stored, snap = settingsSnapshot()): string[] => [...s.keys.filter((k) => k in snap), ...(s.prefix ? Object.keys(snap).filter((k) => k.startsWith(s.prefix!)) : [])];

export async function clearStored(s: Stored): Promise<boolean> {
  if (s.ask && !(await confirm(`Clear ${s.label}?`, s.ask, 'Clear', true))) return false;
  forget(storedKeys(s));
  await s.clear?.();
  if (s.id === 'layouts') reloadLayoutsStore();
  touchSettings();
  toast(`${s.label}: cleared. Reload if it’s open.`, { kind: 'done' });
  return true;
}
