import { spaced } from '../../src/ui/spacing/scale';
import { HEADER_CSS } from '../../src/ui/headerCss';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_LOOK,
  GLASS_SURFACE_ALPHA,
  LOOKS,
  LOOK_CSS,
  LOOK_IDS,
  LOOK_KEY,
  LOOK_STYLE_ATTR,
  type LookId,
  _resetLookState,
  applyLook,
  currentLook,
  onLookChange,
  readLook,
} from '../../src/ui/looks';
import { ICON_PACKS, ICON_PACK_KEY } from '../../src/icons/packs';
import { applyTheme, currentThemeId, listThemes } from '../../src/ui/theme';
import { contrastRatio, mixHex } from '../../src/ui/themeTokens';
import { flushSync } from 'svelte';
import { openThemePicker } from '../../src/ui/themePicker';
import '../../src/ui/themePicker/ThemePicker.svelte';
import { appPreferences } from '../../src/settings/preferences';
import { uiPrefsCss } from '../../src/ui/uiPrefs';
import { settingsSnapshot } from '../../src/settings/snapshot';
import { best } from '../../src/core/fuzzy';
import { CATALOG } from '../../src/palette/catalog';
import { DS_CSS, dsTokens } from '../../src/ui/designSystem';

describe('Eight full-look structural themes', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.innerHTML = '<meta name="theme-color" content="#141a1e">';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-mah-look');
    document.documentElement.removeAttribute('data-mjml-theme');
    document.documentElement.removeAttribute('data-mjml-palette');
    _resetLookState();
    appPreferences.reset();
  });

  test('registers all 8 looks, sets data-mah-look on <html>, persists cleanly, and restores', () => {
    expect(LOOK_IDS).toEqual(['classic', 'glass', 'tactile', 'swiss', 'terminal', 'blender', 'linear', 'paper']);
    expect(LOOK_KEY.startsWith('mahmail.')).toBe(true);
    expect(readLook()).toBe(DEFAULT_LOOK);

    const seen: LookId[] = [];
    const off = onLookChange((id) => seen.push(id));

    for (const id of LOOK_IDS) {
      expect(applyLook(id, true)).toBe(id);
      expect(currentLook()).toBe(id);
      expect(document.documentElement.getAttribute('data-mah-look')).toBe(id);
      expect(localStorage.getItem(LOOK_KEY)).toBe(id);
      expect(settingsSnapshot()[LOOK_KEY]).toBe(id);
    }

    expect(seen).toEqual(LOOK_IDS);
    expect(document.head.querySelector(`style[${LOOK_STYLE_ATTR}]`)).toBeTruthy();

    // Simulate reload: clear DOM attribute and module cache
    document.documentElement.removeAttribute('data-mah-look');
    _resetLookState();
    expect(readLook()).toBe('paper');
    expect(currentLook()).toBe('paper');

    // Unknown stored values safely fall back to classic
    localStorage.setItem(LOOK_KEY, 'not-a-real-look');
    _resetLookState();
    expect(readLook()).toBe('classic');
    off();
  });

  test('switching looks never overrides the user’s chosen color palette', () => {
    applyTheme('nord', true);
    for (const id of LOOK_IDS) {
      applyLook(id, true);
      expect(currentThemeId()).toBe('nord');
    }
  });

  test('swiss and terminal use NO colored left-edge bars and keep hit targets >= 24px', () => {
    // Extract swiss & terminal sections from LOOK_CSS
    const swissStart = LOOK_CSS.indexOf('4. Swiss Editorial');
    const swissAndTerminal = LOOK_CSS.slice(swissStart);
    expect(swissAndTerminal).not.toMatch(/border-left\s*:\s*[^;]*--mj-accent/);
    expect(swissAndTerminal).not.toMatch(/inset\s+\d+px\s+0\s+0\s+[^;]*--mj-accent/);

    // Verify all declared control/row heights are >= 24px
    for (const match of LOOK_CSS.matchAll(/--mj-(?:control-h|row-h|topbar-h)\s*:\s*(\d+)px/g)) {
      expect(Number(match[1])).toBeGreaterThanOrEqual(24);
    }
  });

  test('Studio Glass translucent surfaces pass WCAG AA (4.5:1) over BOTH pure #ffffff and pure #000000 across all 28 palettes', () => {
    const low: string[] = [];
    const alpha = GLASS_SURFACE_ALPHA;

    for (const t of listThemes()) {
      const bg = t.vars['--mj-bg'];
      const fg = t.vars['--mj-fg'];
      // Match the exact dark/light Glass CSS ink mixes from LOOK_CSS
      const glassFg2 = t.mode === 'dark' ? mixHex(bg, fg, 0.9) : mixHex('#000000', fg, 0.94);
      const glassFg3 = t.mode === 'dark' ? mixHex(bg, fg, 0.82) : mixHex(bg, fg, 0.96);

      for (const backdrop of ['#ffffff', '#000000']) {
        // Composite bg at `alpha` over `backdrop`
        const effectiveBg = mixHex(backdrop, bg, alpha);
        for (const [label, ink] of [
          ['fg', fg],
          ['glass-fg-2', glassFg2],
          ['glass-fg-3', glassFg3],
        ] as const) {
          const ratio = contrastRatio(ink, effectiveBg);
          if (!(ratio >= 4.5)) {
            low.push(`${t.id}: ${label} on glass(${backdrop}) = ${ratio.toFixed(2)}`);
          }
        }
      }
    }
    expect(low).toEqual([]);
  });

  test('respects explicit user font, high-contrast, and reduced-motion preferences', () => {
    appPreferences.set({ uiFont: 'humanist', uiContrast: true, uiMotion: false });
    const css = uiPrefsCss(appPreferences.get());
    expect(css).toContain('--mj-font-ui:');
    expect(css).toContain('--mj-font-heading:');
    expect(css).toContain('!important');
    expect(css).toContain('--mj-glass-alpha: 100% !important');
    expect(css).toContain('transition-duration: 0s !important');
  });

  test('what stands on a lit background reads at 4.5:1 in all 28 palettes: the picker’s own theme, the palette’s step chip and chosen row', () => {
    const worst: string[] = [];
    for (const t of listThemes()) {
      const v = (name: string) => t.vars[`--mj-${name}`];
      // A see-through colour as it looks on the popup.
      const onPopup = (c: string) => {
        const [, rgb, a] = c.match(/^rgba\(([^)]*), ([\d.]+)\)$/) || [];
        return rgb ? mixHex(v('bg'), `#${rgb.split(',').map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`, Number(a)) : c;
      };
      const check = (what: string, ink: string, on: string) => {
        const ratio = contrastRatio(ink, on);
        if (!(ratio >= 4.5)) worst.push(`${t.id} ${what} ${ratio.toFixed(2)}`);
      };
      check('chip', v('fg'), v('bg-3'));
      for (const ink of ['fg', 'fg-2']) check(`chosen row ${ink}`, v(ink), onPopup(v('active')));
      check('matched letters', mixHex(v('fg'), v('accent'), 0.7), onPopup(v('active')));
    }
    expect(worst).toEqual([]);
    const source = (f: string) => fs.readFileSync(path.resolve(__dirname, '../../src', f), 'utf8');
    expect(source('palette/Palette.svelte')).toMatch(/bg-raised-2[^"]*text-fg hover:bg-hover" title="Back \(Esc\)"/);
    expect(source('palette/PaletteRow.svelte')).toContain("selected ? 'text-fg-2' : 'text-fg-3'");
  });

  test('Tactile leaves the palette’s field flat; Swiss is square and Terminal mono on tabs, bars and switches too', () => {
    // The palette's field is bare: the paint of a field never reaches it, whatever the Look.
    const source = (f: string) => fs.readFileSync(path.resolve(__dirname, '../../src', f), 'utf8');
    expect(source('palette/Palette.svelte')).toMatch(/<input[^>]*data-ds="bare"/);
    expect(DS_CSS).not.toContain('.palette input');
    // Every corner of Swiss is a token, and every token is 0.
    const swiss = dsTokens('swiss');
    expect(swiss['--ds-round']).toBe('0px');
    const own = LOOK_CSS.match(/html\[data-mah-look="swiss"\], \[data-look-preview="swiss"\] \{([^}]*)\}/)![1];
    for (const size of ['xs', 'sm', 'md', 'lg']) expect(own).toMatch(new RegExp(`--mj-r-${size}: 0(?:px)?;`));
    for (const corner of ['--ds-r-ctl', '--ds-r-in', '--ds-r-pop', '--ds-r-dialog'] as const) expect(swiss[corner]).toMatch(/^var\(--mj-r-(xs|sm|md|lg)\)$/);
    expect(LOOK_CSS).toMatch(/html\[data-mjml-theme\]\[data-mah-look="terminal"\] \{[^}]*--mj-font: var\(--mj-mono\)/);
  });

  test('the header: both kinds from the same tokens, every Look says its own, and its words read at 4.5:1 in all 28 palettes', () => {
    applyLook('glass');
    expect(document.head.querySelector(`style[${LOOK_STYLE_ATTR}]`)!.textContent).toContain(spaced(HEADER_CSS));
    for (const look of LOOK_IDS.filter((l) => l !== 'classic')) expect(HEADER_CSS).toContain(`html[data-mah-look="${look}"][data-mjml-theme] {`);
    // A pseudo-element inside :is() drops the whole rule.
    expect(HEADER_CSS).not.toMatch(/:is\([^)]*::/);
    // Lines under what is open, never beside it.
    expect(HEADER_CSS).not.toMatch(/border-left|inset -?[1-9]\d*px 0 0 /);

    const low: string[] = [];
    for (const t of listThemes()) {
      const v = (name: string) => t.vars[`--mj-${name}`];
      const over = (c: string, on: string) => {
        const [, rgb, a] = c.match(/^rgba\(([^)]*), ([\d.]+)\)$/) || [];
        return rgb ? mixHex(on, `#${rgb.split(',').map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`, Number(a)) : c;
      };
      const dark = t.mode === 'dark';
      const glass = { fg: v('fg'), 'fg-2': dark ? mixHex(v('bg'), v('fg'), 0.9) : mixHex('#000000', v('fg'), 0.94) };
      const plain = { fg: v('fg'), 'fg-2': v('fg-2') };
      // [Look, ink, the ground it is on]: resting, open, search, the lightest of a sheen.
      const grounds: [string, string, string][] = [
        ['classic tool', plain['fg-2'], v('bg')],
        ['classic open', plain.fg, over(v('active'), v('bg'))],
        ['classic search', plain['fg-2'], v('bg-2')],
        ['glass tool', glass['fg-2'], mixHex(mixHex(v('bg'), '#ffffff', 0.05), v('fg'), 0.05)],
        ['glass open', glass.fg, mixHex(mixHex(v('bg'), '#ffffff', 0.05), v('fg'), 0.18)],
        ['glass search', glass['fg-2'], mixHex(mixHex(v('bg'), '#ffffff', 0.05), v('fg'), 0.06)],
        ['tactile tool', plain['fg-2'], mixHex(v('bg'), dark ? '#ffffff' : '#000000', 0.05)],
        ['tactile open', plain.fg, mixHex(v('bg-2'), dark ? '#ffffff' : '#000000', 0.07)],
        ['tactile search', plain['fg-2'], mixHex(v('bg'), '#000000', dark ? 0.07 : 0.03)],
      ];
      for (const [what, ink, ground] of grounds) {
        const ratio = contrastRatio(ink, ground);
        if (!(ratio >= 4.5)) low.push(`${t.id} ${what} ${ratio.toFixed(2)}`);
      }
    }
    expect(low).toEqual([]);
  });

  test('index.html and tools/theme-sync.js apply data-mah-look pre-paint without flash', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '../../index.html'), 'utf8');
    expect(html).toContain("localStorage.getItem('mahmail.look')");
    expect(html).toContain("setAttribute('data-mah-look'");

    const syncSrc = fs.readFileSync(path.resolve(__dirname, '../../tools/theme-sync.js'), 'utf8');
    for (const id of LOOK_IDS) {
      localStorage.setItem(LOOK_KEY, id);
      new Function(syncSrc)();
      expect(document.documentElement.getAttribute('data-mah-look')).toBe(id);
    }
  });

  test('the script of index.html knows every Look and icon pack before the app is there', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '../../index.html'), 'utf8');
    const before = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((js) => js.includes('mahmail.look'))!;
    const root = document.documentElement;
    const reload = () => {
      root.removeAttribute('data-mah-look');
      root.removeAttribute('data-mah-icons');
      new Function(before)();
      return [root.getAttribute('data-mah-look'), root.getAttribute('data-mah-icons')];
    };
    for (const id of LOOK_IDS) {
      localStorage.setItem(LOOK_KEY, id);
      expect(reload()[0]).toBe(id);
    }
    for (const { id } of ICON_PACKS) {
      localStorage.setItem(ICON_PACK_KEY, id);
      expect(reload()[1]).toBe(id);
    }
    // Nothing kept, or something else: the defaults.
    for (const bad of [null, '', 'neon', 'line solid']) {
      for (const key of [LOOK_KEY, ICON_PACK_KEY]) bad === null ? localStorage.removeItem(key) : localStorage.setItem(key, bad);
      expect(reload()).toEqual(['classic', 'cute']);
    }
  });

  test('Theme Picker exposes Look selector with suggested palette button and Command Palette registers all 8 looks', async () => {
    applyTheme('everforest', true);
    applyLook('classic', true);

    const p = openThemePicker();
    const lookCards = await vi.waitFor(() => {
      const all = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-look-id]'));
      expect(all.length).toBeGreaterThan(0);
      return all;
    });
    expect(lookCards.map((c) => c.dataset.lookId)).toEqual(LOOK_IDS);

    // Hovering previews without persisting
    const swissCard = lookCards.find((c) => c.dataset.lookId === 'swiss')!;
    swissCard.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(currentLook()).toBe('swiss');
    expect(localStorage.getItem(LOOK_KEY)).toBe('classic');

    // Clicking commits Swiss without overriding palette
    swissCard.click();
    flushSync();
    expect(currentLook()).toBe('swiss');
    expect(localStorage.getItem(LOOK_KEY)).toBe('swiss');
    expect(currentThemeId()).toBe('everforest');

    // Suggested palette button is offered and only applies when clicked
    const suggest = document.querySelector<HTMLButtonElement>('[data-suggest]')!;
    expect(suggest.textContent).toContain('Flexoki Light');
    suggest.click();
    expect(currentThemeId()).toBe('flexoki-light');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await p;

    const ids = new Set(CATALOG.map((c) => c.id));
    for (const id of ['app.look', 'app.look.classic', 'app.look.glass', 'app.look.tactile', 'app.look.swiss', 'app.look.terminal', 'app.look.blender', 'app.look.linear', 'app.look.paper']) {
      expect(ids.has(id), id).toBe(true);
    }
    expect(LOOKS).toHaveLength(8);
    // Each Look says what a picker needs, and suggests a palette that exists.
    for (const l of LOOKS) {
      expect(listThemes().find((t) => t.id === l.suggestedPalette)?.name, l.id).toBe(l.suggestedPaletteName);
      expect(l.preview.radius, l.id).toBeGreaterThanOrEqual(l.preview.inner);
    }
    const finds = (q: string) => best(CATALOG.filter((c) => c.id.startsWith('app.look')), q, (c) => c).map((c) => c.id);
    for (const [word, id] of [['blender', 'blender'], ['linear', 'linear'], ['paper', 'paper'], ['editorial', 'paper'], ['minimal', 'linear']]) {
      expect(finds(word), word).toContain(`app.look.${id}`);
    }
    expect(LOOK_CSS).toContain('--mj-dcc-gap');
    expect(LOOK_CSS).toContain('--mj-dcc-area-r');
    expect(LOOK_CSS).toContain('[data-png-workspace]');
    expect(LOOK_CSS).toContain('[data-ds-splitter="vertical"]');
  });
});
