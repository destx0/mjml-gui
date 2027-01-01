/**
 * Every mahMail preference in localStorage: backup, import, reset, and what
 * is stored under which name (Settings → Storage and the command palette).
 */
import { pickFiles } from '../core/pickFiles';
import { downloadFile } from '../exportFiles';
import { confirm, toast } from '../workspace/ui/kit';
import { clearFiles } from '../htmlTools/store';
import { LAYOUT_PREFIX, clearLayout, parseLayout, saveLayout, type DockSurface } from '../ui/dock/store';
import { appPreferences } from './preferences';
import { reloadSettings } from './reload';
import { touchSettings } from './schema/events';
import { isOurs, isPreference, isPrivate, parseSettingsFile } from './settingsFile';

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
  reloadSettings();
};

export function exportSettings() {
  const payload = JSON.stringify({ app: 'mahmail', exportedAt: new Date().toISOString(), storage: exportedSettings() }, null, 2);
  downloadFile(payload, 'mahmail-settings.json', 'application/json');
}

/**
 * Reads a settings file into this browser; how many it held. The preferences
 * are then the file's: one it doesn't have is at its default again. A file
 * with anything broken in it, or no room for it, changes nothing.
 */
export async function importSettings(file: File): Promise<number> {
  const next = parseSettingsFile(await file.text());
  const was = settingsSnapshot();
  const gone = Object.keys(was).filter((k) => isPreference(k) && !(k in next));
  try {
    gone.forEach((k) => localStorage.removeItem(k));
    // The docks let go of theirs before the rest comes: it may bring what they start from.
    relayLayouts(gone);
    Object.entries(next).forEach(([k, v]) => localStorage.setItem(k, v));
  } catch (err) {
    Object.keys(next).forEach((k) => k in was || localStorage.removeItem(k));
    Object.entries(was).forEach(([k, v]) => localStorage.setItem(k, v));
    relayLayouts(Object.keys(was));
    throw err;
  }
  relayLayouts(Object.keys(next));
  reloadSettings();
  return Object.keys(next).length;
}

/** Asks for a settings file and imports it. */
export function pickSettingsFile(done: () => void = () => undefined) {
  pickFiles({ accept: '.json,application/json' }, async ([file]) => {
    try {
      const n = await importSettings(file);
      done();
      toast(`Imported ${n} settings. An open Studio takes its own after a reload.`, { action: 'Reload', onAction: () => location.reload(), ms: 8000 });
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
  forget(Object.keys(settingsSnapshot()).filter(isPreference));
  toast('Every preference is back to its default.', { action: 'Reload', onAction: () => location.reload(), ms: 8000 });
  return true;
}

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
  { id: 'png', label: 'PNG fixer canvas', hint: 'Size, fit, side panels and file name.', keys: ['mah-png-fixer', 'mah-png-fixer-rails'] },
  { id: 'shortcuts', label: 'Keyboard shortcuts', hint: 'The ones you changed.', keys: ['mahmail.keys'] },
  { id: 'palette', label: 'Recent commands and files', hint: 'What the palette puts first.', keys: ['mahmail.palette'] },
  { id: 'recipients', label: 'Test recipients', hint: 'Addresses and names.', keys: ['mahmail.sendRecent', 'mahmail.sendLast', 'mahmail.sendNames'] },
  { id: 'styles', label: 'Compiled styles', hint: 'A cache: emails open a little slower once.', keys: ['mahmail-sass-cache'], clear: () => import('../mah/styleStore').then((m) => m.clearKeptStyles()) },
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
  touchSettings();
  toast(`${s.label}: cleared. Reload if it’s open.`, { kind: 'done' });
  return true;
}
