/** Studio's file icons in every icon pack, and its stylesheet in every Look. */
import { ensureStudioCss } from '../../src/htmlTools/studioCss';
import { folderIconVars, treeSprite } from '../../src/htmlTools/studioIcons';
import { openStudio } from '../../src/htmlTools/studio';
import { DEFAULT_ICON_PACK, ICON_PACKS, _resetIconPackState, applyIconPack } from '../../src/icons/packs';
import { LOOK_CSS, LOOK_IDS } from '../../src/ui/looks';
import { applyTheme, listThemes } from '../../src/ui/theme';
import { contrastRatio } from '../../src/ui/themeTokens';

const PACKS = ICON_PACKS.map((p) => p.id);
const doc = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
const picture = (url: string) => decodeURIComponent(url.slice('url("data:image/svg+xml,'.length, -2));

describe('Studio’s file icons', () => {
  test.each(PACKS)('%s: the same symbols, in the theme’s live colours', (pack) => {
    const sprite = treeSprite(pack);
    const ids = Array.from(doc(sprite).querySelectorAll('symbol'), (s) => s.getAttribute('id'));
    expect(ids).toEqual(['mhw-ico-mail', 'mhw-ico-image', 'mhw-ico-map', 'mhw-ico-xml', 'mhw-ico-derived', 'mhw-ico-eye']);
    for (const c of ['blue', 'orange', 'green', 'yellow', 'magenta']) expect(sprite).toContain(`var(--mj-${c})`);
    expect(sprite).not.toMatch(/(fill|stroke|color)="#/);
  });

  test('every pack draws its own, and every theme colours its folders', () => {
    expect(new Set(PACKS.map((p) => treeSprite(p))).size).toBe(4);
    for (const t of listThemes()) {
      const plain = PACKS.map((p) => picture(folderIconVars(t, p)['--mhw-folder-plain']));
      expect(new Set(plain).size).toBe(4);
      for (const svg of plain) {
        expect(svg).toContain(`="${t.vars['--mj-yellow']}"`);
        // A picture in CSS can't read the theme.
        expect(svg).not.toContain('var(');
        expect(doc(svg).querySelector('parsererror')).toBeNull();
      }
    }
  });

  test('switching packs redraws the open tree, files and folders, and switching themes keeps the pack', async () => {
    localStorage.clear();
    (global as any).fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
    const page = openStudio({ on: vi.fn(), off: vi.fn(), trigger: vi.fn(), runCommand: vi.fn(), stopCommand: vi.fn() } as any);
    try {
      await wait();
      await page.addFiles([new File(['<p>1</p>'], 'a.html', { type: 'text/html' })]);
      await wait();
      const tree = document.querySelector<HTMLElement>('.mhw-tree')!;
      const symbol = () => tree.querySelector('file-tree-container')!.shadowRoot!.querySelector('#mhw-ico-mail')!.innerHTML;
      const folder = () => picture(tree.style.getPropertyValue('--mhw-folder-plain'));
      const seen = new Set<string>();
      for (const pack of PACKS) {
        applyIconPack(pack);
        seen.add(symbol()).add(folder());
      }
      expect(seen.size).toBe(8);
      applyTheme('nord');
      const nord = listThemes().find((t) => t.id === 'nord')!;
      expect(folder()).toBe(picture(folderIconVars(nord, PACKS.at(-1))['--mhw-folder-plain']));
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
    expect(shared).toContain('--mj-topbar-h');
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
