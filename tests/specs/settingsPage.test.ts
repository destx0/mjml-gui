import { beforeEach, describe, expect, test, vi } from 'vitest';
import { appPreferences, monacoPrefsOptions } from '../../src/settings/preferences';
import { openSettings } from '../../src/settings/page';
import { SETTINGS_SECTIONS } from '../../src/settings/sections';
import { compatSettings, resetCompatSettings } from '../../src/compat/settings';
import { outputMode, setOutputMode } from '../../src/production';
import { cidMode, setCidMode } from '../../src/exportImages';
import { fontMode, setFontMode } from '../../src/webFonts';
import { recentRecipients, saveRecentRecipients } from '../../src/sendTest';

function mockEditor() {
  const commands = new Map<string, any>();
  const active = new Set<string>();
  return {
    Commands: {
      add: (id: string, def: any) => commands.set(id, def),
      isActive: (id: string) => active.has(id),
    },
    runCommand: vi.fn(),
    stopCommand: vi.fn(),
    trigger: vi.fn(),
    workspace: {
      state: { workspace: null, project: null, file: null },
      getAuthor: () => ({ name: 'Ada', email: 'ada@example.com' }),
      setAuthor: vi.fn(async () => undefined),
    },
  } as any;
}

describe('settings page (/settings)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    appPreferences.reset();
    resetCompatSettings();
    setOutputMode('minified');
    setCidMode('clean');
    setFontMode('link');
    saveRecentRecipients([]);
  });

  test('renders all 8 categories, switches sections, and supports cross-section search', () => {
    const editor = mockEditor();
    const sectionChanges: string[] = [];
    const handle = openSettings(editor, { section: 'general' }, () => undefined, (s) => sectionChanges.push(s));

    const navBtns = Array.from(handle.el.querySelectorAll<HTMLButtonElement>('.mst-nav-btn'));
    expect(navBtns).toHaveLength(SETTINGS_SECTIONS.length);
    expect(handle.el.querySelector('.mst-sec-title')?.textContent).toBe('General');

    // Switch to Code Editor section
    handle.el.querySelector<HTMLButtonElement>('[data-section="editor"]')?.click();
    expect(sectionChanges).toEqual(['editor']);
    expect(handle.el.querySelector('.mst-sec-title')?.textContent).toBe('Code Editor');

    // Cross-section search finds Minimap + Resend
    const search = handle.el.querySelector<HTMLInputElement>('.mst-search')!;
    search.value = 'minimap';
    search.dispatchEvent(new Event('input'));
    expect(handle.el.textContent).toContain('Minimap');

    search.value = 'xyznonexistentterm';
    search.dispatchEvent(new Event('input'));
    expect(handle.el.querySelector('.mst-empty')).toBeTruthy();

    handle.close();
    expect(document.body.querySelector('.mst')).toBeNull();
  });

  test('editor preferences persist and update monacoPrefsOptions live', () => {
    const editor = mockEditor();
    const handle = openSettings(editor, { section: 'editor' });

    const fontInput = handle.el.querySelector<HTMLInputElement>('input[aria-label="Editor font size"]')!;
    fontInput.value = '15';
    fontInput.dispatchEvent(new Event('change'));

    const minimapSwitch = handle.el.querySelector<HTMLButtonElement>('button[aria-label="Minimap"]')!;
    minimapSwitch.click();

    expect(appPreferences.get().editorFontSize).toBe(15);
    expect(appPreferences.get().editorMinimap).toBe(true);
    expect(monacoPrefsOptions()).toMatchObject({ fontSize: 15, minimap: { enabled: true } });

    handle.close();
  });

  test('compatibility, export, and recipient controls persist real app settings', () => {
    const editor = mockEditor();
    const handle = openSettings(editor, { section: 'compatibility' });

    // Switch diagnostic level to Errors only
    const errBtn = Array.from(handle.el.querySelectorAll<HTMLButtonElement>('.mst-seg button')).find((b) => b.textContent === 'Errors only')!;
    errBtn.click();
    expect(compatSettings().level).toBe('errors');

    // Switch to Export & EML
    handle.select('export');
    const readableBtn = Array.from(handle.el.querySelectorAll<HTMLButtonElement>('.mst-seg button')).find((b) => b.textContent === 'Readable')!;
    readableBtn.click();
    expect(outputMode()).toBe('readable');

    const rfcBtn = Array.from(handle.el.querySelectorAll<HTMLButtonElement>('.mst-seg button')).find((b) => b.textContent === 'cid:file@mahmail')!;
    rfcBtn.click();
    expect(cidMode()).toBe('rfc');

    const inlineFontBtn = Array.from(handle.el.querySelectorAll<HTMLButtonElement>('.mst-seg button')).find((b) => b.textContent === 'Inline base64')!;
    inlineFontBtn.click();
    expect(fontMode()).toBe('inline');

    // Switch to Sending & Recipients
    handle.select('sending');
    const recInput = handle.el.querySelector<HTMLInputElement>('input[aria-label="Add test recipient"]')!;
    recInput.value = 'qa@example.com';
    const addBtn = Array.from(handle.el.querySelectorAll<HTMLButtonElement>('.mst-btn')).find((b) => b.textContent === 'Add')!;
    addBtn.click();
    expect(recentRecipients()).toContain('qa@example.com');

    handle.close();
  });

  test('Escape closes the settings page and restores cleanly', () => {
    const editor = mockEditor();
    const onClose = vi.fn();
    openSettings(editor, {}, onClose);
    expect(document.body.querySelector('.mst')).toBeTruthy();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector('.mst')).toBeNull();
  });
});
