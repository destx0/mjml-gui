/** Studio's file icons in every icon pack, and its stylesheet in every Look. */
import { HEADER_CSS } from '../../src/ui/headerCss';
import { flushSync } from 'svelte';
import { ensureStudioCss } from '../../src/htmlTools/studioCss';
import { type FolderKind, studioIcons } from '../../src/htmlTools/studioIcons';
import { openStudio } from '../../src/htmlTools/studio';
import { TONED_PACKS, type TonedPack } from '../../src/icons/colors';
import { DEFAULT_ICON_PACK, ICON_PACKS, _resetIconPackState, applyIconPack, loadIconPack, type IconPackId } from '../../src/icons/packs';
import { LOOK_CSS, LOOK_IDS } from '../../src/ui/looks';
import { applyTheme, listThemes } from '../../src/ui/theme';
import { contrastRatio } from '../../src/ui/themeTokens';

// A pack is fetched when it is first used: here they are all there.
beforeAll(() => Promise.all(ICON_PACKS.map((p) => loadIconPack(p.id))));

const PACKS = ICON_PACKS.map((p) => p.id);
const isToned = (pack: IconPackId): pack is TonedPack => (TONED_PACKS as string[]).includes(pack);
const doc = (body: string) => new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${body}</svg>`, 'image/svg+xml');

describe('Studio’s file icons', () => {
  test('nine packs, eight Looks', () => {
    expect(PACKS).toEqual(['duotone', 'line', 'solid', 'sharp', 'colorful', 'pastel', 'warm', 'squircle', 'jewel', 'cute']);
    expect(LOOK_IDS).toEqual(['classic', 'glass', 'tactile', 'swiss', 'terminal', 'blender', 'linear', 'paper']);
  });

  test.each(PACKS)('%s: every kind told apart, in the theme’s live colours', (pack) => {
    const { files, folders } = studioIcons(pack);
    expect(Object.keys(files)).toEqual(['mail', 'image', 'map', 'xml', 'derived', 'eye']);
    const all = [...Object.values(files), ...Object.values(folders).flatMap((f) => [f.open, f.shut])].join('');
    const colours = isToned(pack) ? [`ic-${pack}-blue`, `ic-${pack}-`] : pack === 'colorful' ? ['ic-blue', 'ic-orange', 'ic-pink', 'ic-amber', 'ic-purple'] : ['blue', 'orange', 'green', 'yellow', 'magenta'];
    for (const c of colours) expect(all).toMatch(new RegExp(`var\\(--mj-${c}${c.endsWith('-') ? '' : '[-,)]'}`));
    expect(all).not.toMatch(/(fill|stroke|color)="#|undefined/);
    expect(doc(all).querySelector('parsererror')).toBeNull();
    // Without colours of its own, a pack's folders differ by their mark, and the image library by its colour.
    const kinds: FolderKind[] = ['plain', 'vm', 'html', 'mail', 'cases', 'series', 'images'];
    expect(new Set(kinds.map((k) => folders[k].shut)).size).toBe(7);
    // The previewed case is said in the row's colour.
    expect(files.eye).not.toContain('--mj-ic-');
  });

  test('every pack draws its own', () => {
    expect(new Set(PACKS.map((p) => studioIcons(p).files.mail)).size).toBe(PACKS.length);
    expect(new Set(PACKS.map((p) => studioIcons(p).folders.plain.shut)).size).toBe(PACKS.length);
  });

  test('switching packs redraws the open tree, files and folders, each at once', async () => {
    localStorage.clear();
    (global as any).fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
    const page = openStudio({ on: vi.fn(), off: vi.fn(), trigger: vi.fn(), runCommand: vi.fn(), stopCommand: vi.fn() } as any);
    try {
      await wait();
      await page.addFiles(['a.html', 'promo-1.html', 'promo-2.html'].map((name) => new File(['<p>1</p>'], name, { type: 'text/html' })));
      await wait();
      const icon = (path: string) => (flushSync(), document.querySelector(`.mhw-tree [data-item-path="${path}"] svg[viewBox="0 0 16 16"]`)!.innerHTML);
      const seen = new Set<string>();
      for (const pack of PACKS) {
        applyIconPack(pack);
        seen.add(icon('a.html')).add(icon('promo/'));
      }
      expect(seen.size).toBe(PACKS.length * 2);
    } finally {
      page.close();
      (global as any).fetch = undefined;
      applyIconPack(DEFAULT_ICON_PACK);
      _resetIconPackState();
    }
  });
});

describe('Studio’s stylesheet in every Look', () => {
  const css = () => {
    ensureStudioCss();
    return document.head.querySelector('style[data-mhw-studio]')!.textContent!;
  };
  /** A token as Classic has it. */
  const px = (name: string) => Number(new RegExp(`${name}: (\\d+)px`).exec(LOOK_CSS)![1]);

  test('corners, fonts and the header’s height come from the Look, and are what they were in Classic', () => {
    const [shared, own] = css().split('/* ---------- Looks');
    // The header is as tall as it says itself (ui/headerCss.ts): on a phone two rows.
    expect(shared).toContain('grid-template-rows: auto');
    expect(HEADER_CSS).toContain('height: var(--mj-topbar-h, 44px)');
    expect(shared).toContain('--mj-font-ui');
    // Circles and the grips' pills aside.
    expect(shared.match(/border-radius: (?!50%|999px|var\(|min\(|0)[^;]+;/g)).toBeNull();
    expect((px('--mj-r-xs') * 4) / 3).toBe(4);
    expect([px('--mj-r-xs'), px('--mj-r-sm'), px('--mj-r-md'), px('--mj-topbar-h')]).toEqual([3, 5, 8, 44]);
    expect(own).not.toContain('classic');
    for (const look of LOOK_IDS.filter((id) => id !== 'classic')) expect(own).toContain(`[data-mah-look="${look}"]`);
  });

  test('no coloured bars on a side, no colours of its own', () => {
    const own = css().split('/* ---------- Looks')[1];
    expect(own).not.toMatch(/border-(left|right)[^;]*--mj-accent/);
    expect(own).not.toMatch(/inset -?[1-9]\d*px 0 0/);
    expect(own.replace(/#fff\b/g, '')).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  test('the rail’s icons stand out from their ground in every theme', () => {
    for (const t of listThemes()) {
      const c = (a: string, b: string) => contrastRatio(t.vars[a], t.vars[b]);
      expect(c('--mj-accent', '--mj-canvas'), t.id).toBeGreaterThanOrEqual(3);
      expect(c('--mj-fg', '--mj-canvas'), t.id).toBeGreaterThanOrEqual(4.5);
      expect(c('--mj-fg-2', '--mj-bg-2'), t.id).toBeGreaterThanOrEqual(4.5);
    }
  });
});
