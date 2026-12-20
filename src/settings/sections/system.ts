/**
 * System settings section: Storage overview, JSON Backup/Restore, and Reset controls.
 */
import { el, kb } from '../../core/dom';
import { downloadFile } from '../../exportFiles';
import { recentRecipients } from '../../sendTest';
import { confirm as confirmDialog, toast } from '../../workspace/ui/kit';
import { APP_PREFS_KEY, appPreferences } from '../preferences';
import { CLS } from '../styles';
import { card, row } from '../ui';

const SETTINGS_KEYS_PREFIXES = ['mahmail', 'mah-', 'mjml-'];

function collectSettingsSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (SETTINGS_KEYS_PREFIXES.some((p) => k.startsWith(p))) {
        const v = localStorage.getItem(k);
        if (v !== null) out[k] = v;
      }
    }
  } catch {
    // storage unavailable
  }
  return out;
}

export function storageSection(): HTMLElement {
  const wrap = el('div');

  const statsWrap = el('div', { class: `${CLS}-stats` });
  const paintStats = () => {
    statsWrap.innerHTML = '';
    const snap = collectSettingsSnapshot();
    const keys = Object.keys(snap);
    const bytes = keys.reduce((n, k) => n + (k.length + snap[k].length) * 2, 0);
    statsWrap.append(
      el('div', { class: `${CLS}-stat` }, el('div', { class: `${CLS}-stat-num` }, String(keys.length)), el('div', { class: `${CLS}-stat-lab` }, 'Preference keys')),
      el('div', { class: `${CLS}-stat` }, el('div', { class: `${CLS}-stat-num` }, kb(bytes)), el('div', { class: `${CLS}-stat-lab` }, 'LocalStorage size')),
      el('div', { class: `${CLS}-stat` }, el('div', { class: `${CLS}-stat-num` }, String(recentRecipients().length)), el('div', { class: `${CLS}-stat-lab` }, 'Saved recipients')),
    );
  };
  paintStats();

  const statsCard = card('Browser Storage Overview', 'All mahMail preferences stored locally for this origin.');
  statsCard.append(statsWrap);
  wrap.append(statsCard);

  const exportBtn = el('button', { type: 'button', class: `${CLS}-btn` }, 'Export settings JSON');
  exportBtn.addEventListener('click', () => {
    const payload = JSON.stringify({ app: 'mahmail', exportedAt: new Date().toISOString(), storage: collectSettingsSnapshot() }, null, 2);
    downloadFile('mahmail-settings.json', payload, 'application/json');
    toast('Exported mahmail-settings.json');
  });

  const importInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true }) as HTMLInputElement;
  const importBtn = el('button', { type: 'button', class: `${CLS}-btn` }, 'Import settings JSON');
  importBtn.addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const map = parsed?.storage;
      if (!map || typeof map !== 'object') throw new Error('Invalid settings backup file.');
      let count = 0;
      for (const [k, v] of Object.entries(map)) {
        if (typeof v === 'string' && SETTINGS_KEYS_PREFIXES.some((p) => k.startsWith(p))) {
          localStorage.setItem(k, v);
          count++;
        }
      }
      appPreferences.replace(JSON.parse(localStorage.getItem(APP_PREFS_KEY) || '{}'));
      paintStats();
      toast(`Imported ${count} preference entries. Reload to apply layout changes everywhere.`);
    } catch (err: any) {
      toast(`Couldn’t import settings: ${err?.message || err}`, { kind: 'error' });
    }
  });

  wrap.append(
    card(
      'Backup & Restore',
      'Move your theme, editor, compatibility, and Studio preferences between browsers or PCs (never includes Resend keys).',
      row('Settings snapshot', 'Download or restore a JSON backup of browser preferences.', el('div', { class: `${CLS}-row-ctrl` }, exportBtn, importBtn, importInput), {
        keywords: 'export import backup restore json migrate',
      }),
    ),
  );

  const resetEditorBtn = el('button', { type: 'button', class: `${CLS}-btn` }, 'Reset code & Studio prefs');
  resetEditorBtn.addEventListener('click', () => {
    appPreferences.reset();
    paintStats();
    toast('App and editor preferences reset to defaults.');
  });

  const resetLayoutBtn = el('button', { type: 'button', class: `${CLS}-btn` }, 'Reset Studio layout');
  resetLayoutBtn.addEventListener('click', () => {
    try {
      localStorage.removeItem('mahmail.studio');
    } catch {
      // ignore
    }
    paintStats();
    toast('Studio pane sizes and visibility reset to defaults.');
  });

  const resetAllBtn = el('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-danger` }, 'Reset all preferences');
  resetAllBtn.addEventListener('click', async () => {
    const ok = await confirmDialog(
      'Reset all browser preferences?',
      'This clears themes, editor options, compatibility filters, Studio layout, and remembered recipients. Your emails and projects are never deleted.',
      'Reset preferences',
      true,
    );
    if (!ok) return;
    for (const k of Object.keys(collectSettingsSnapshot())) {
      try {
        localStorage.removeItem(k);
      } catch {
        // ignore
      }
    }
    appPreferences.reset();
    paintStats();
    toast('All browser preferences cleared.');
  });

  wrap.append(
    card(
      'Reset',
      'Recover default layouts or clear browser preferences without touching your project files.',
      row('Editor & app defaults', 'Restore Monaco font size, wrap, tab size, and startup defaults.', resetEditorBtn, { keywords: 'reset editor defaults' }),
      row('Studio layout', 'Restore default pane widths, zoom, and drawer state.', resetLayoutBtn, { keywords: 'reset studio layout panes' }),
      row('Factory reset preferences', 'Clear all mahMail browser preferences (keeps files, projects, and .env).', resetAllBtn, { keywords: 'reset factory clear wipe storage' }),
    ),
  );

  return wrap;
}
