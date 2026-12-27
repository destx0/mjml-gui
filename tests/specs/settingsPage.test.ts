import { beforeEach, describe, expect, test, vi } from 'vitest';
import { flushSync } from 'svelte';
import { appPreferences, monacoPrefsOptions } from '../../src/settings/preferences';
import { openSettings } from '../../src/settings/page';
import { SETTINGS_SECTIONS } from '../../src/settings/sections';
import { compatSettings, resetCompatSettings } from '../../src/compat/settings';
import { outputMode, setOutputMode } from '../../src/outputMode';
import { cidMode, setCidMode } from '../../src/exportImages';
import { fontMode, setFontMode } from '../../src/webFonts';
import { forgetAllRecipients, recentRecipients } from '../../src/sendTest';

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
    // No mahMail server in the tests: the Sending section's status checks get a 404.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    document.body.innerHTML = '';
    appPreferences.reset();
    resetCompatSettings();
    setOutputMode('minified');
    setCidMode('clean');
    setFontMode('link');
    forgetAllRecipients();
  });

  test('renders every category, switches sections, and supports cross-section search', () => {
    const editor = mockEditor();
    const sectionChanges: string[] = [];
    const handle = openSettings(editor, { section: 'general' }, () => undefined, (s) => sectionChanges.push(s));

    const navBtns = Array.from(handle.el.querySelectorAll<HTMLButtonElement>('nav [data-section]'));
    expect(navBtns).toHaveLength(new Set(SETTINGS_SECTIONS.map((s) => s.group)).size);
    expect(handle.el.querySelector('[data-section-title]')?.textContent).toBe('General');
    // The shared header: wordmark, "/ Settings", close.
    expect(handle.el.querySelector('header h1')?.textContent).toBe('Settings');

    // A page holds the sections that belong together
    handle.el.querySelector<HTMLButtonElement>('[data-section="canvas"]')?.click();
    flushSync();
    expect(sectionChanges).toEqual(['canvas']);
    expect(Array.from(handle.el.querySelectorAll('[data-section-title]')).map((h) => h.textContent)).toEqual(['Email editor', 'Code editor']);

    // Cross-section search finds Minimap, from any section
    const search = handle.el.querySelector<HTMLInputElement>('input[aria-label="Search settings"]')!;
    search.value = 'minimap';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    const visible = Array.from(handle.el.querySelectorAll<HTMLElement>('[data-setting]')).filter((r) => !r.hidden && !r.closest('[hidden]'));
    expect(visible.map((r) => r.dataset.setting)).toEqual(['Minimap']);

    search.value = 'xyznonexistentterm';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(handle.el.querySelector('[data-empty]')).toBeTruthy();

    handle.close();
    flushSync();
    expect(document.body.querySelector('[data-page="settings"]')).toBeNull();
    // Loads every settings section: slow while all the other specs run.
  }, 20_000);

  test('editor preferences persist and update monacoPrefsOptions live', () => {
    const editor = mockEditor();
    const handle = openSettings(editor, { section: 'editor' });

    const fontInput = handle.el.querySelector<HTMLInputElement>('input[aria-label="Editor font size"]')!;
    fontInput.value = '15';
    fontInput.dispatchEvent(new Event('input', { bubbles: true }));
    fontInput.dispatchEvent(new Event('change', { bubbles: true }));

    const minimapSwitch = handle.el.querySelector<HTMLButtonElement>('button[aria-label="Minimap"]')!;
    minimapSwitch.click();
    flushSync();
    expect(minimapSwitch.getAttribute('aria-checked')).toBe('true');

    expect(appPreferences.get().editorFontSize).toBe(15);
    expect(appPreferences.get().editorMinimap).toBe(true);
    expect(monacoPrefsOptions()).toMatchObject({ fontSize: 15, minimap: { enabled: true } });

    handle.close();
  });

  test('an emptied number keeps what was set, not the least it takes', () => {
    const handle = openSettings(mockEditor(), { section: 'canvas' });
    const width = handle.el.querySelector<HTMLInputElement>('[data-setting] input[type="number"][min="320"]')!;
    const put = (value: string) => {
      width.value = value;
      width.dispatchEvent(new Event('input', { bubbles: true }));
      width.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    };
    put('640');
    expect(appPreferences.get().newEmailWidth).toBe(640);
    put('');
    expect(appPreferences.get().newEmailWidth).toBe(640);
    expect(width.value).toBe('640');
    put('100');
    expect(appPreferences.get().newEmailWidth).toBe(320);
    handle.close();
  });

  test('compatibility, export, and recipient controls persist real app settings', () => {
    const editor = mockEditor();
    const handle = openSettings(editor, { section: 'compatibility' });

    // Switch diagnostic level to Errors only
    const radio = (label: string) => Array.from(handle.el.querySelectorAll<HTMLButtonElement>('[role="radio"]')).find((b) => b.textContent === label)!;
    radio('Errors only').click();
    expect(compatSettings().level).toBe('errors');

    // Inboxes: switching one off updates the compatibility targets; the last one stays on.
    const gmail = handle.el.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="Gmail"]')!;
    gmail.click();
    flushSync();
    expect(compatSettings().families).not.toContain('gmail');
    expect(gmail.getAttribute('aria-checked')).toBe('false');

    // Switch to Export
    handle.select('export');
    flushSync();
    radio('Readable').click();
    expect(outputMode()).toBe('readable');
    radio('cid:file@mahmail').click();
    expect(cidMode()).toBe('rfc');
    radio('Embed').click();
    expect(fontMode()).toBe('inline');

    // Switch to Sending: add a test recipient, then forget it
    handle.select('sending');
    flushSync();
    const recInput = handle.el.querySelector<HTMLInputElement>('input[aria-label="Add test recipient"]')!;
    recInput.value = 'qa@example.com';
    recInput.dispatchEvent(new Event('input', { bubbles: true }));
    const addBtn = Array.from(handle.el.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Add')!;
    addBtn.click();
    flushSync();
    expect(recentRecipients()).toContain('qa@example.com');
    handle.el.querySelector<HTMLButtonElement>('button[aria-label="Forget qa@example.com"]')!.click();
    expect(recentRecipients()).not.toContain('qa@example.com');

    handle.close();
  });

  test('Escape closes the settings page and restores cleanly', () => {
    const editor = mockEditor();
    const onClose = vi.fn();
    openSettings(editor, {}, onClose);
    expect(document.body.querySelector('[data-page="settings"]')).toBeTruthy();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector('[data-page="settings"]')).toBeNull();
  });
});
