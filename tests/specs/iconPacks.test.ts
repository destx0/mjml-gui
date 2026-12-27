import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_ICON_PACK,
  ICON_PACKS,
  ICON_PACK_KEY,
  UI_ICON_NAMES,
  type IconPackId,
  applyIconPack,
  currentIconPack,
  iconBody,
  onIconPackChange,
  packSvgAttrs,
  readIconPack,
  uiIcon,
} from '../../src/icons';
import { _resetIconPackState } from '../../src/icons/packs';
import { compileMahSource } from '../../src/mah/compile';
import { settingsSnapshot } from '../../src/settings/snapshot';
import { openThemePicker } from '../../src/ui/themePicker';
import { CATALOG } from '../../src/palette/catalog';

const PACK_IDS: IconPackId[] = ['duotone', 'line', 'solid', 'sharp'];

describe('Whole-app switchable icon packs', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-mah-icons');
    _resetIconPackState();
  });

  test('registers 4 distinct packs covering 100% of icon names (including base) with valid SVG markup', () => {
    expect(ICON_PACKS.map((p) => p.id)).toEqual(PACK_IDS);
    expect(UI_ICON_NAMES).toContain('base');
    expect(UI_ICON_NAMES.length).toBeGreaterThan(130);

    for (const name of UI_ICON_NAMES) {
      const rendered = new Set<string>();
      for (const pack of PACK_IDS) {
        const body = iconBody(name, pack);
        expect(body.trim().length, `${pack}:${name} body`).toBeGreaterThan(0);
        expect(body, `${pack}:${name} valid SVG tags`).toMatch(/<(path|rect|circle|ellipse|g|polygon|polyline|line)\b/);
        expect(body, `${pack}:${name} no remote URLs`).not.toMatch(/https?:\/\//i);
        expect(body, `${pack}:${name} no CSS filter hack`).not.toMatch(/filter=/i);

        const svg = uiIcon(name, '', pack);
        expect(svg).toContain(`data-i="${name}"`);
        expect(svg).toContain(`data-pack="${pack}"`);
        expect(svg).toContain('viewBox="0 0 24 24"');
        rendered.add(svg);
      }
      // Every icon must have 4 distinct SVG renderings across the 4 packs.
      expect(rendered.size, `distinct SVG across packs for "${name}"`).toBe(4);
    }

    // Verify genuine stylistic traits of each pack
    expect(packSvgAttrs('duotone').strokeWidth).toBe('1.8');
    expect(iconBody('folder', 'duotone')).toContain('class="mj-tone"');
    expect(packSvgAttrs('line').strokeWidth).toBe('1.5');
    expect(iconBody('folder', 'line')).not.toContain('mj-tone');
    expect(packSvgAttrs('solid').fill).toBe('currentColor');
    expect(packSvgAttrs('solid').stroke).toBe('none');
    expect(iconBody('alert', 'solid')).toContain('fill-rule="evenodd"');
    expect(packSvgAttrs('sharp').strokeLinecap).toBe('square');
    expect(packSvgAttrs('sharp').strokeLinejoin).toBe('miter');
    expect(iconBody('mobile', 'sharp')).not.toContain('rx=');
  });

  test('persists under mahmail.* prefix so Settings snapshot includes it and restore works', () => {
    expect(ICON_PACK_KEY.startsWith('mahmail.')).toBe(true);
    expect(readIconPack()).toBe(DEFAULT_ICON_PACK);

    applyIconPack('sharp', true);
    expect(currentIconPack()).toBe('sharp');
    expect(document.documentElement.getAttribute('data-mah-icons')).toBe('sharp');
    expect(localStorage.getItem(ICON_PACK_KEY)).toBe('sharp');
    expect(settingsSnapshot()[ICON_PACK_KEY]).toBe('sharp');

    // Simulate reload: reset in-memory cache and read back from localStorage
    document.documentElement.removeAttribute('data-mah-icons');
    _resetIconPackState();
    expect(readIconPack()).toBe('sharp');
    expect(currentIconPack()).toBe('sharp');
  });

  test('live switching updates non-Svelte svg[data-i] in place while preserving classes, .mj-m motion, and skipping Svelte-owned & preview icons', () => {
    applyIconPack('duotone', true);
    document.body.innerHTML = `
      <button id="b-export">${uiIcon('export', 'custom-cls')}</button>
      <button id="b-svelte"><svg data-i="folder" data-svelte-icon="" class="keep"><path d="M0 0"/></svg></button>
      <button id="b-preview">${uiIcon('star', '', 'line').replace('<svg ', '<svg data-pack-preview="" ')}</button>
    `;

    const seen: IconPackId[] = [];
    const off = onIconPackChange((p) => seen.push(p));

    applyIconPack('solid', false);
    const exportSvg = document.querySelector<SVGSVGElement>('#b-export svg')!;
    expect(exportSvg.getAttribute('data-pack')).toBe('solid');
    expect(exportSvg.getAttribute('fill')).toBe('currentColor');
    expect(exportSvg.getAttribute('class')).toBe('custom-cls');
    expect(exportSvg.querySelector('.mj-m')).toBeTruthy();

    // Svelte-owned SVG must be untouched by direct DOM mutation
    const svelteSvg = document.querySelector<SVGSVGElement>('#b-svelte svg')!;
    expect(svelteSvg.innerHTML).toBe('<path d="M0 0"></path>');

    // Fixed preview sample SVG must remain in its preview pack ('line')
    const previewSvg = document.querySelector<SVGSVGElement>('#b-preview svg')!;
    expect(previewSvg.getAttribute('data-pack')).toBe('line');

    // Subscribers were notified
    expect(seen).toEqual(['solid']);
    off();
  });

  test('exported email HTML is byte-identical across all 4 icon packs', () => {
    const sample = `
      <head><style>.lead { color: #222222; font-size: 16px; }</style></head>
      <body width="600">
        <box style="padding:24px;background-color:#ffffff;">
          <h2>Welcome to mahMail</h2>
          <p class="lead">Hello world</p>
          <btn href="https://example.com">Get started</btn>
          <social size="24" gap="8px">
            <a href="https://example.com" icon="cid:facebook" title="Facebook"></a>
          </social>
        </box>
      </body>
    `;
    const outputs = PACK_IDS.map((pack) => {
      applyIconPack(pack, false);
      return compileMahSource(sample, { path: 'emails/Welcome.mah', host: { readFile: () => undefined } as any }).html;
    });
    expect(outputs[0].length).toBeGreaterThan(100);
    for (let i = 1; i < outputs.length; i++) {
      expect(outputs[i]).toBe(outputs[0]);
    }
  });

  test('no @lucide/svelte imports remain in select components and command palette exposes all 4 icon packs', () => {
    const selectDir = path.resolve(__dirname, '../../src/lib/components/ui/select');
    for (const file of fs.readdirSync(selectDir)) {
      if (!file.endsWith('.svelte')) continue;
      const src = fs.readFileSync(path.join(selectDir, file), 'utf8');
      expect(src, file).not.toContain('@lucide/svelte');
    }

    const ids = new Set(CATALOG.map((c) => c.id));
    for (const id of ['app.iconPack', 'app.iconPack.duotone', 'app.iconPack.line', 'app.iconPack.solid', 'app.iconPack.sharp']) {
      expect(ids.has(id), id).toBe(true);
    }
  });

  test('Theme Picker exposes interactive Icon pack preview cards with live preview and click commit', async () => {
    applyIconPack('duotone', true);
    const p = openThemePicker();
    const cards = Array.from(document.querySelectorAll<HTMLButtonElement>('.mjtp-icon-card'));
    expect(cards.map((c) => c.dataset.packId)).toEqual(PACK_IDS);

    // Hovering previews without persisting
    const lineCard = cards.find((c) => c.dataset.packId === 'line')!;
    lineCard.dispatchEvent(new Event('pointerenter'));
    expect(currentIconPack()).toBe('line');
    expect(localStorage.getItem(ICON_PACK_KEY)).toBe('duotone');

    // Clicking commits and persists
    const sharpCard = cards.find((c) => c.dataset.packId === 'sharp')!;
    sharpCard.click();
    expect(currentIconPack()).toBe('sharp');
    expect(localStorage.getItem(ICON_PACK_KEY)).toBe('sharp');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await p;
    expect(currentIconPack()).toBe('sharp');
  });
});
