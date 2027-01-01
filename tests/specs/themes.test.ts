import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_DARK_THEME,
  DEFAULT_LIGHT_THEME,
  OMARCHY_THEMES,
  THEME_BG_KEY,
  THEME_KEY,
  THEME_META_KEY,
  applyTheme,
  currentTheme,
  currentThemeId,
  currentThemeInfo,
  listThemes,
  onThemeChange,
  readThemeMode,
  resolveThemeId,
} from '../../src/ui/theme';
import { buildDevToolsVars, buildMonacoThemeData, contrastRatio } from '../../src/ui/themeTokens';
import { flushSync } from 'svelte';
import { openThemePicker } from '../../src/ui/themePicker';
// Loaded when it is first opened: here ahead, or the first test waits for it.
import '../../src/ui/themePicker/ThemePicker.svelte';
import { defineMahTheme, monacoThemeName } from '../../src/codeEditor/mahLanguage';
import { studioIcons } from '../../src/htmlTools/studioIcons';
import { loadIconPack } from '../../src/icons';
import { UI_CSS } from '../../src/ui/styles';
import { applyDevToolsTheme } from '../../src/htmlTools/devtools/frontend';

describe('Omarchy theme system', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.innerHTML = '<meta name="theme-color" content="#141a1e">';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-mjml-theme');
    document.documentElement.removeAttribute('data-mjml-palette');
  });

  test('bundles all 28 Omarchy system themes (22 dark, 6 light) including custom themes', () => {
    const all = listThemes();
    expect(all.length).toBe(28);
    expect(all.filter((t) => t.mode === 'dark').length).toBe(22);
    expect(all.filter((t) => t.mode === 'light').length).toBe(6);

    const ids = new Set(all.map((t) => t.id));
    for (const id of [
      'everforest',
      'everforest-light',
      'catppuccin',
      'catppuccin-latte',
      'tokyo-night',
      'gruvbox',
      'nord',
      'kanagawa',
      'flexoki-light',
      'rose-pine',
      'lumon',
      'retro-82',
      'vantablack',
      'white',
      'aether',
      'aura',
      'bauhaus',
      'temerald',
    ]) {
      expect(ids.has(id)).toBe(true);
    }
  });

  test('every text colour reads at 4.5:1 (WCAG AA) on every surface, and so does what is written on a filled one, in all 28 themes', () => {
    const low: string[] = [];
    const check = (t: ReturnType<typeof listThemes>[number], text: string, on: string, min = 4.5) => {
      const ratio = contrastRatio(t.vars[`--mj-${text}`], t.vars[`--mj-${on}`]);
      if (!(ratio >= min)) low.push(`${t.id}: ${text} on ${on} ${ratio.toFixed(2)}`);
    };
    const themes = listThemes();
    expect(themes).toHaveLength(28);
    for (const t of themes) {
      for (const text of ['fg', 'fg-2', 'fg-3', 'accent', 'accent-2', 'danger', 'warn', 'success', 'override']) {
        for (const on of ['bg', 'bg-2', 'code-bg', 'canvas']) check(t, text, on);
      }
      // Buttons, resting and hovered (accent-2), and the ones that delete or say it's sent.
      for (const on of ['accent', 'accent-2', 'danger', 'success']) check(t, 'accent-fg', on);
      for (const mark of ['pad', 'margin', 'measure']) check(t, `${mark}-fg`, mark);
      check(t, 'tip-fg', 'tip-bg');
    }
    expect(low).toEqual([]);
  });

  test('Studio’s file icons in Duotone are the theme’s colours, 4.5:1 on the files’ ground', async () => {
    await loadIconPack('duotone');
    const { files, folders } = studioIcons('duotone');
    const all = [...Object.values(files), ...Object.values(folders).flatMap((f) => [f.open, f.shut])].join('');
    expect(files.mail).toContain('fill="var(--mj-blue)"');
    expect(folders.plain.shut).toContain('fill="var(--mj-yellow)"');
    expect(all).not.toMatch(/fill="#|stroke="#/);
    for (const t of listThemes()) for (const c of ['blue', 'orange', 'green', 'yellow', 'magenta']) expect(contrastRatio(t.vars[`--mj-${c}`], t.vars['--mj-canvas'])).toBeGreaterThanOrEqual(4.5);
  });

  test('banners and measuring labels have no colours of their own', () => {
    const studio = fs.readFileSync(path.resolve(__dirname, '../../src/htmlTools/studioCss.ts'), 'utf8');
    /** Their rules, less the fallbacks inside var(). */
    const rules = (css: string, of: RegExp) => (css.match(/^\.[^{}]*\{[^}]*\}/gm) || []).filter((r) => of.test(r)).join('\n').replace(/var\([^()]*\)/g, '');
    for (const css of [rules(studio, /^\.mhw-ms-(num|tag|ref|gap)/), rules(UI_CSS, /^\.mjml-dock-banner--(error|warn)/)]) {
      expect(css).toContain('background');
      expect(css).not.toMatch(/#[0-9a-f]{3}|rgba?\(/i);
    }
  });

  test('preserves Everforest dark and Everforest Light exact tokens', () => {
    const dark = listThemes().find((t) => t.id === 'everforest')!;
    expect(dark.vars['--mj-canvas']).toBe('#181d20');
    expect(dark.vars['--mj-bg']).toBe('#21272c');
    expect(dark.vars['--mj-bg-2']).toBe('#2d353b');
    expect(dark.vars['--mj-fg']).toBe('#d3c6aa');
    expect(dark.vars['--mj-accent']).toBe('#7fbbb3');

    const light = listThemes().find((t) => t.id === 'everforest-light')!;
    expect(light.vars['--mj-canvas']).toBe('#efebd4');
    expect(light.vars['--mj-bg']).toBe('#fdf6e3');
    expect(light.vars['--mj-fg']).toBe('#4f5b62');
    expect(light.vars['--mj-accent']).toBe('#296f99');
  });

  test('applyTheme sets polarity, palette, meta theme-color, pre-boot storage, and notifies listeners', () => {
    const seen: string[] = [];
    const off = onThemeChange((t) => seen.push(t.id));

    expect(applyTheme('tokyo-night', true)).toBe('dark');
    expect(currentTheme()).toBe('dark');
    expect(currentThemeId()).toBe('tokyo-night');
    expect(currentThemeInfo().name).toBe('Tokyo Night');
    expect(document.documentElement.getAttribute('data-mjml-theme')).toBe('dark');
    expect(document.documentElement.getAttribute('data-mjml-palette')).toBe('tokyo-night');
    expect(localStorage.getItem(THEME_KEY)).toBe('tokyo-night');
    expect(localStorage.getItem(THEME_BG_KEY)).toBe('#0e0e14');
    expect(localStorage.getItem(THEME_META_KEY)).toBe('#13141c');
    expect(document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content).toBe('#13141c');
    expect(document.head.querySelector('style[data-mjml-palette-css]')?.textContent).toContain('#7aa2f7');

    expect(applyTheme('catppuccin-latte', true)).toBe('light');
    expect(currentTheme()).toBe('light');
    expect(currentThemeId()).toBe('catppuccin-latte');
    expect(seen).toEqual(['tokyo-night', 'catppuccin-latte']);
    off();
  });

  test('migrates legacy dark / light / system values seamlessly', () => {
    expect(resolveThemeId('dark')).toBe(DEFAULT_DARK_THEME);
    expect(resolveThemeId('light')).toBe(DEFAULT_LIGHT_THEME);
    expect(resolveThemeId('unknown-theme')).toBe(DEFAULT_DARK_THEME);

    localStorage.setItem(THEME_KEY, 'light');
    expect(readThemeMode('dark')).toBe('light');

    localStorage.setItem(THEME_KEY, 'gruvbox');
    expect(readThemeMode('dark')).toBe('gruvbox');

    localStorage.setItem(THEME_KEY, 'nonexistent');
    expect(readThemeMode('dark')).toBe('dark');
  });

  test('registers Monaco themes for every Omarchy palette plus mah-dark/mah-light aliases', () => {
    const defined = new Map<string, any>();
    defineMahTheme({ editor: { defineTheme: (name: string, data: any) => defined.set(name, data) } });
    for (const t of OMARCHY_THEMES) {
      expect(defined.has(`mah-${t.id}`)).toBe(true);
      expect(defined.get(`mah-${t.id}`).base).toBe(t.mode === 'dark' ? 'vs-dark' : 'vs');
    }
    expect(defined.has('mah-dark')).toBe(true);
    expect(defined.has('mah-light')).toBe(true);

    applyTheme('nord');
    expect(monacoThemeName()).toBe('mah-nord');
    expect(buildMonacoThemeData('nord').colors['editor.foreground']).toBe('#d8dee9');
  });

  test('code colors come only from the palette and are readable in every theme', () => {
    for (const t of listThemes()) {
      const data = buildMonacoThemeData(t.id);
      // Inherited VS Code rules (`attribute.value.html`…) are more specific and would win.
      expect(data.inherit).toBe(false);
      const palette = new Set(Object.values(t.vars).map((v) => v.replace(/^#/, '')));
      for (const r of data.rules) {
        const { token, foreground } = r as { token: string; foreground?: string };
        if (foreground && token !== 'comment.vm') expect(palette.has(foreground)).toBe(true);
      }
      for (const n of [1, 2, 3] as const) expect(palette.has(data.colors[`editorBracketHighlight.foreground${n}`].slice(1))).toBe(true);
      for (const c of ['red', 'yellow', 'orange', 'green', 'cyan', 'blue', 'magenta']) {
        expect(contrastRatio(t.vars[`--mj-${c}`], t.vars['--mj-code-bg'])).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test('the theme window: search, dark or light, trying one on, Esc back, a click keeps it', async () => {
    applyTheme('everforest', true);
    const cards = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-theme-id]'));
    const key = (el: Element, name: string) => (el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })), flushSync());
    const point = (el: Element) => el.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    const shown = () => vi.waitFor(() => expect(cards().length).toBe(28));

    const p1 = openThemePicker();
    await shown();
    const search = document.querySelector<HTMLInputElement>('[data-theme-picker] input')!;
    search.value = 'latte';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(cards().map((c) => c.dataset.themeId)).toEqual(['catppuccin-latte']);

    // Pointing at it shows it, and is not a choice: leaving goes back.
    point(cards()[0]);
    expect(currentThemeId()).toBe('catppuccin-latte');
    expect(localStorage.getItem(THEME_KEY)).toBe('everforest');
    document.querySelector('[data-cards="palettes"]')!.dispatchEvent(new PointerEvent('pointerleave'));
    expect(currentThemeId()).toBe('everforest');

    // ↓ from the search goes to it, and that chooses it; Esc takes it back.
    key(search, 'ArrowDown');
    expect(document.activeElement).toBe(cards()[0]);
    expect(currentThemeId()).toBe('catppuccin-latte');
    key(document.body, 'Escape');
    expect(await p1).toBeNull();
    expect(currentThemeId()).toBe('everforest');
    expect(localStorage.getItem(THEME_KEY)).toBe('everforest');
    expect(document.querySelector('[data-theme-picker]')).toBeNull();

    const p2 = openThemePicker();
    await shown();
    Array.from(document.querySelectorAll<HTMLButtonElement>('[data-theme-picker] [role="radio"]')).find((b) => b.textContent?.trim().startsWith('Light ('))!.click();
    flushSync();
    expect(cards().length).toBe(6);
    cards().find((c) => c.dataset.themeId === 'rose-pine')!.click();
    expect(await p2).toBe('rose-pine');
    expect(currentThemeId()).toBe('rose-pine');
    expect(currentTheme()).toBe('light');
    expect(localStorage.getItem(THEME_KEY)).toBe('rose-pine');
  });

  test('Enter in the theme window’s search takes the best match; opened twice, there is one', async () => {
    applyTheme('everforest', true);
    const p1 = openThemePicker();
    await vi.waitFor(() => expect(document.querySelector('[data-theme-picker]')).toBeTruthy());
    const p2 = openThemePicker();
    expect(await p1).toBeNull();
    await vi.waitFor(() => expect(document.querySelectorAll('[data-theme-picker]')).toHaveLength(1));
    const search = document.querySelector<HTMLInputElement>('[data-theme-picker] input')!;
    search.value = 'gruvbox';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(await p2).toContain('gruvbox');
    expect(currentThemeId()).toContain('gruvbox');
  });

  test('standalone theme-sync.js applies stored theme and mounts header picker', () => {
    localStorage.setItem(THEME_KEY, 'tokyo-night');
    document.body.innerHTML = '<span data-theme-picker></span>';
    const src = fs.readFileSync(path.resolve(__dirname, '../../tools/theme-sync.js'), 'utf8');
    // Execute in global window context
    new Function(src)();

    expect(document.documentElement.getAttribute('data-mjml-palette')).toBe('tokyo-night');
    expect(document.documentElement.getAttribute('data-mjml-theme')).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('--ground')).toBe('#1a1b26');
    expect(document.querySelector('[data-theme-picker] button')?.textContent).toBe('Tokyo Night');
  });

  test('maps every Omarchy theme onto Chrome DevTools (chii) CSS tokens and syncs into an iframe document', () => {
    for (const t of listThemes()) {
      const dt = buildDevToolsVars(t.id);
      expect(dt['--sys-color-cdt-base']).toBe(t.vars['--mj-code-bg']);
      expect(dt['--sys-color-on-surface']).toBe(t.vars['--mj-fg']);
      expect(dt['--sys-color-primary']).toBe(t.vars['--mj-accent']);
      expect(dt['--sys-color-token-tag']).toBe(t.vars['--mj-red']);
      expect(dt['--sys-color-token-attribute']).toBe(t.vars['--mj-yellow']);
      expect(dt['--sys-color-token-attribute-value']).toBe(t.vars['--mj-green']);
      expect(contrastRatio(dt['--sys-color-on-primary'], dt['--sys-color-primary'])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(dt['--sys-color-on-tonal-container'], dt['--sys-color-tonal-container'])).toBeGreaterThanOrEqual(4.5);
    }

    const devDoc = document.implementation.createHTMLDocument('DevTools');
    applyTheme('tokyo-night', true);
    applyDevToolsTheme(devDoc);
    expect(devDoc.documentElement.getAttribute('data-mah-palette')).toBe('tokyo-night');
    expect(devDoc.documentElement.style.getPropertyValue('--sys-color-primary')).toBe('#7aa2f7');
    expect(devDoc.documentElement.style.colorScheme).toBe('dark');
    expect(devDoc.head.querySelector('style[data-mah-devtools-theme]')).toBeTruthy();

    applyTheme('catppuccin-latte', true);
    applyDevToolsTheme(devDoc);
    expect(devDoc.documentElement.getAttribute('data-mah-palette')).toBe('catppuccin-latte');
    expect(devDoc.documentElement.style.getPropertyValue('--sys-color-primary')).toBe(listThemes().find((t) => t.id === 'catppuccin-latte')!.vars['--mj-accent']);
    expect(devDoc.documentElement.style.colorScheme).toBe('light');
  });
});
