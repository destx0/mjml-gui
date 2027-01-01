import fs from 'node:fs';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { cidMode, setCidMode } from '../../src/exportImages';
import { ICON_PACKS, applyIconPack, currentIconPack, loadIconPack } from '../../src/icons';
import { resetKeys } from '../../src/palette/clash';
import { keysFor, onKeys, setKeys } from '../../src/palette/keys';
import { appPreferences } from '../../src/settings/preferences';
import { clearStored, exportedSettings, importSettings, resetEverything, settingsSnapshot, STORED } from '../../src/settings/snapshot';
import { layoutKey } from '../../src/ui/dock/store';
import { LOOK_IDS, applyLook, currentLook } from '../../src/ui/looks';
import { applyTheme, currentThemeId } from '../../src/ui/theme';
import { applyUiPrefs } from '../../src/ui/uiPrefs';
import { fontMode, setFontMode } from '../../src/webFonts';
import { createViewsStore } from '../../src/workspace/views/store';
import { createInitialState } from '../../src/workspace/views/model';

// A pack is fetched when it is first used: here they are all there.
beforeAll(() => Promise.all(ICON_PACKS.map((p) => loadIconPack(p.id))));

vi.mock('../../src/workspace/ui/kit', async (load) => ({ ...(await load<object>()), confirm: async () => true }));

const file = (storage: unknown, more: object = { app: 'mahmail' }) => ({ text: async () => JSON.stringify({ ...more, storage }) }) as File;
const uiCss = () => document.querySelector('style[data-mah-ui-prefs]')!.textContent!;

describe('settings file and reset', () => {
  beforeEach(async () => {
    localStorage.clear();
    await importSettings(file({}));
    applyUiPrefs();
  });

  /** What someone changed. */
  const change = () => {
    applyTheme('tokyo-night', true);
    applyLook('terminal', true);
    applyIconPack('jewel', true);
    setKeys('go.studio', ['Mod+Alt+9']);
    appPreferences.set({ uiFont: 'mono', editorFontSize: 18 });
    setCidMode('rfc');
    setFontMode('inline');
  };
  const expectDefaults = () => {
    expect([currentThemeId(), currentLook(), currentIconPack()]).toEqual(['everforest', 'classic', 'cute']);
    expect(document.documentElement.getAttribute('data-mah-look')).toBe('classic');
    expect(keysFor('go.studio')).toEqual([]);
    expect(appPreferences.get()).toMatchObject({ uiFont: 'theme', editorFontSize: 12 });
    expect(uiCss()).not.toContain('--mj-font');
    expect([cidMode(), fontMode()]).toEqual(['clean', 'link']);
  };

  test.each([
    ['mahmail.app.prefs', '{"uiFont":'],
    ['mahmail.app.prefs', '[]'],
    ['mahmail.look', 'brutalist'],
    ['mahmail.iconPack', 'emoji'],
    ['mjml-theme', 'nope'],
    ['mahmail.keys', '{"own":[]}'],
    ['mahmail.layouts', '{"v":1}'],
    ['mahmail.views', '{"v":1,"sets":[]}'],
    [layoutKey('editor'), '{"left":{}}'],
    ['mahmail.tabs.right', 'null'],
    ['mahmail.sendRecent', '["a@b.c"'],
    ['mahmail.outputMode', 7],
  ])('%s as %s: nothing at all changes', async (key, value) => {
    change();
    const was = settingsSnapshot();
    // The broken one last: the good ones before it are not let in either.
    await expect(importSettings(file({ 'mahmail.outputMode': 'readable', 'mjml-theme': 'nord', [key]: value }))).rejects.toThrow(key);
    expect(settingsSnapshot()).toEqual(was);
    expect([currentThemeId(), currentLook(), currentIconPack()]).toEqual(['tokyo-night', 'terminal', 'jewel']);
    expect(keysFor('go.studio')).toEqual(['Mod+Alt+9']);
  });

  test('another program’s file, or no JSON, is turned down', async () => {
    change();
    const was = settingsSnapshot();
    await expect(importSettings(file({ a: '1' }, {}))).rejects.toThrow('not a mahMail settings file');
    await expect(importSettings(file({ 'mahmail.look': 'glass' }, { app: 'other' }))).rejects.toThrow('not a mahMail settings file');
    await expect(importSettings({ text: async () => '{"storage"' } as File)).rejects.toThrow('damaged');
    expect(settingsSnapshot()).toEqual(was);
  });

  test('no room for it half way: what was there is put back', async () => {
    change();
    const was = settingsSnapshot();
    const set = localStorage.setItem;
    localStorage.setItem = (k: string, v: string) => {
      if (k === 'mahmail.iconPack' && v === 'warm') throw new Error('QuotaExceededError');
      set(k, v);
    };
    try {
      await expect(importSettings(file({ 'mahmail.look': 'paper', 'mahmail.outputMode': 'readable', 'mahmail.iconPack': 'warm' }))).rejects.toThrow('Quota');
    } finally {
      localStorage.setItem = set;
    }
    expect(settingsSnapshot()).toEqual(was);
  });

  test('a backup from before the changes takes them all back, at once', async () => {
    const backup = exportedSettings();
    change();
    localStorage.setItem('mahmail.studio.unsaved.f1', '{"base":"","html":"mine"}');
    localStorage.setItem('mahmail.studio.pins', '{"f1":[{"line":2}]}');
    const heard = vi.fn();
    const off = onKeys(heard);
    await importSettings(file(backup));
    off();
    expectDefaults();
    expect(heard).toHaveBeenCalled();
    // Work is no preference: not in the file, so left alone.
    expect(localStorage.getItem('mahmail.studio.unsaved.f1')).toContain('mine');
    expect(localStorage.getItem('mahmail.studio.pins')).toContain('f1');
    expect(exportedSettings()).not.toHaveProperty(['mahmail.studio.unsaved.f1']);
  });

  test('what it has shows at once, and the next change doesn’t bring the old back', async () => {
    change();
    const backup = exportedSettings();
    await importSettings(file({}));
    expectDefaults();
    setKeys('go.png', ['Mod+Alt+8']);
    await importSettings(file(backup));
    expect([currentThemeId(), currentLook(), currentIconPack()]).toEqual(['tokyo-night', 'terminal', 'jewel']);
    expect(uiCss()).toContain('--mj-font');
    expect([cidMode(), fontMode()]).toEqual(['rfc', 'inline']);
    expect(keysFor('go.png')).toEqual([]);
    setKeys('go.send', ['Mod+Alt+7']);
    expect(Object.keys(JSON.parse(localStorage.getItem('mahmail.keys')!).own).sort()).toEqual(['go.send', 'go.studio']);
  });

  test('Reset all shows at once; a shortcut set after it doesn’t bring the old ones back', async () => {
    change();
    localStorage.setItem('mahmail.studio.unsaved.f1', '{"base":"","html":"mine"}');
    expect(await resetEverything()).toBe(true);
    expectDefaults();
    expect(localStorage.getItem('mahmail.look')).toBeNull();
    expect(localStorage.getItem('mahmail.studio.unsaved.f1')).toContain('mine');
    setKeys('go.send', ['Mod+Alt+7']);
    expect(Object.keys(JSON.parse(localStorage.getItem('mahmail.keys')!).own)).toEqual(['go.send']);
  });

  test('clearing only the shortcuts is live too', async () => {
    change();
    await clearStored(STORED.find((s) => s.id === 'shortcuts')!);
    expect(keysFor('go.studio')).toEqual([]);
    expect(currentLook()).toBe('terminal');
    resetKeys();
  });

  test('open tabs follow, around the one on screen', async () => {
    const png = { kind: 'png' } as const;
    const store = createViewsStore({ initial: createInitialState(png) });
    const open = store.get().sets[0].views[0];
    const theirs = createInitialState({ kind: 'compat' });
    theirs.sets[0].name = 'Client A';
    await importSettings(file({ 'mahmail.views': JSON.stringify(theirs) }));
    expect(store.get().sets[0].name).toBe('Client A');
    expect(store.get().sets[0].views.map((v) => v.target.kind)).toEqual(['compat', 'png']);
    expect(store.get().sets[0].active).toBe(open.id);
    await resetEverything();
    expect(store.get().sets).toHaveLength(1);
    expect(store.get().sets[0].views).toEqual([open]);
    store.destroy();
  });
});

describe('/install wears what the app wears', () => {
  const html = fs.readFileSync('install/index.html', 'utf8');
  const early = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('mahmail.look'))!;
  const paint = () => {
    document.documentElement.removeAttribute('data-mah-look');
    new Function(early)();
    return document.documentElement.getAttribute('data-mah-look');
  };

  test('its Look before anything loads, every one of them', () => {
    for (const id of LOOK_IDS) {
      localStorage.setItem('mahmail.look', id);
      expect(paint()).toBe(id);
    }
    localStorage.setItem('mahmail.look', 'gone');
    expect(paint()).toBe('classic');
  });

  test('then the Look and the interface preferences for real', async () => {
    localStorage.setItem('mahmail.look', 'swiss');
    applyLook('classic');
    appPreferences.set({ uiFont: 'humanist' });
    document.head.querySelector('style[data-mah-ui-prefs]')?.remove();
    document.body.innerHTML = '<div id="app"></div>';
    await import('../../install/main');
    expect(currentLook()).toBe('swiss');
    expect(uiCss()).toContain('Seravek');
    expect(document.querySelector('h1')).toBeTruthy();
  });

  test('needs nothing from elsewhere', () => {
    expect(html).not.toMatch(/(?:src|href)="https?:|url\(["']?https?:/);
    for (const [, font] of html.matchAll(/url\(\/fonts\/([^)]+)\)/g)) expect(fs.existsSync(`fonts/${font}`)).toBe(true);
  });
});
