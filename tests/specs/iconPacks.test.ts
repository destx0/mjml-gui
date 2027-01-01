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
  loadIconPack,
  onIconPackChange,
  packSvgAttrs,
  readIconPack,
  uiIcon,
} from '../../src/icons';
import { ICON_COLOURS, ICON_COLOUR_CSS, ICON_HUES, PACK_TONES, TONED_PACKS, type TonedPack, withLiteralColours } from '../../src/icons/colors';
import { cuteIcon } from '../../src/icons/cute';
import { faceless } from '../../src/icons/cute/pen';
import { TILES } from '../../src/icons/squircle';
import { _resetIconPackState } from '../../src/icons/packs';
import { compileMahSource } from '../../src/mah/compile';
import { settingsSnapshot } from '../../src/settings/snapshot';
import { openThemePicker } from '../../src/ui/themePicker';
import '../../src/ui/themePicker/ThemePicker.svelte';
import { CATALOG } from '../../src/palette/catalog';
import { listThemes } from '../../src/ui/theme';
import { contrastRatio } from '../../src/ui/themeTokens';

// A pack is fetched when it is first used: here they are all there.
beforeAll(() => Promise.all(ICON_PACKS.map((p) => loadIconPack(p.id))));

const PACK_IDS: IconPackId[] = ['duotone', 'line', 'solid', 'sharp', 'colorful', 'pastel', 'warm', 'squircle', 'jewel', 'cute'];

test('an unknown icon name never gets into the page: a known icon is drawn', () => {
  const box = document.createElement('div');
  for (const name of ['"><img src=x onerror=alert(1)>', 'constructor', 'nope']) {
    for (const pack of ICON_PACKS.map((p) => p.id)) {
      box.innerHTML = uiIcon(name as any, '"><b>', pack);
      expect(box.children).toHaveLength(1);
      expect(box.querySelector('img, b')).toBeNull();
      expect(box.firstElementChild!.getAttribute('data-i')).toBe('info');
      expect(box.innerHTML).not.toContain('undefined');
    }
  }
});

describe('Whole-app switchable icon packs', () => {
  beforeEach(() => {
    localStorage.clear();
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    document.documentElement.removeAttribute('data-mah-icons');
    _resetIconPackState();
  });

  test('registers 10 distinct packs covering 100% of icon names (including base) with valid SVG markup', () => {
    expect(ICON_PACKS.map((p) => p.id)).toEqual(PACK_IDS);
    expect(UI_ICON_NAMES).toContain('base');
    expect(UI_ICON_NAMES.length).toBe(173);
    expect(new Set(ICON_PACKS.map((p) => p.name)).size).toBe(10);

    for (const name of UI_ICON_NAMES) {
      const rendered = new Set<string>();
      const bodies = new Set<string>();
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
        bodies.add(body);
        // A path that starts in the wrong place, or a sum gone wrong.
        expect(body, `${pack}:${name}`).not.toMatch(/NaN|undefined|Infinity|z\s*m(?=[\d.-])/);
      }
      // Every icon must have 10 distinct SVG renderings across the 10 packs.
      expect(rendered.size, `distinct SVG across packs for "${name}"`).toBe(10);
      // Duotone, Line and Sharp share a few lines and differ in weight; the coloured packs share none.
      expect(bodies.size, `drawings of "${name}"`).toBeGreaterThanOrEqual(6);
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

  const huesOf = (body: string) => new Set(Array.from(body.matchAll(/var\(--mj-ic-([\w-]+),/g), (m) => m[1]));

  test('Colorful draws every icon in its own colours, most of them in several, and all from the one palette', () => {
    const known = new Set(Object.keys(ICON_COLOURS.dark));
    const used = new Set<string>();
    let several = 0;
    for (const name of UI_ICON_NAMES) {
      const body = iconBody(name, 'colorful');
      const hues = huesOf(body);
      expect(hues.size, name).toBeGreaterThan(0);
      for (const h of hues) expect(known.has(h), `${name}: ${h}`).toBe(true);
      if (hues.size > 1) several++;
      hues.forEach((h) => used.add(h));
      // The parts that move on hover are the ones that move in every pack.
      expect(body.includes('mj-m'), `${name} motion`).toBe(iconBody(name, 'duotone').includes('mj-m'));
      expect(new DOMParser().parseFromString(uiIcon(name, '', 'colorful').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml').querySelector('parsererror'), name).toBeNull();
      const literal = withLiteralColours(body, 'light');
      expect(literal, name).not.toContain('var(');
    }
    expect(several / UI_ICON_NAMES.length).toBeGreaterThan(0.7);
    for (const h of ICON_HUES) expect(used.has(h), h).toBe(true);
    // The tick is drawn by a stroke of length 1 (ui/feel.ts).
    expect(iconBody('check', 'colorful')).toContain('pathLength="1"');
    // Chevrons and grips stay quiet.
    for (const name of ['chevron', 'grip', 'dots', 'moreVertical'] as const) expect([...huesOf(iconBody(name, 'colorful'))]).toEqual(['slate']);
  });

  test('Colorful’s hues stand out from every theme’s panels', () => {
    for (const t of listThemes()) {
      for (const h of ICON_HUES) {
        // Amber only ever fills whole shapes.
        const least = t.mode === 'dark' ? 3 : h === 'amber' ? 1.7 : 2.5;
        for (const ground of ['--mj-bg', '--mj-canvas']) expect(contrastRatio(ICON_COLOURS[t.mode][h], t.vars[ground]), `${t.id} ${h} on ${ground}`).toBeGreaterThanOrEqual(least);
      }
    }
  });

  test('Colorful: the colours come with the page once, and give way to a button’s ink', () => {
    applyIconPack('colorful');
    applyIconPack('line');
    applyIconPack('colorful');
    const sheets = document.head.querySelectorAll('style[data-mah-icon-colours]');
    expect(sheets).toHaveLength(1);
    expect(sheets[0].textContent).toBe(ICON_COLOUR_CSS);
    for (const h of ICON_HUES) {
      expect(ICON_COLOUR_CSS).toContain(`--mj-ic-${h}: ${ICON_COLOURS.dark[h]};`);
      expect(ICON_COLOUR_CSS).toContain(`--mj-ic-${h}: ${ICON_COLOURS.light[h]};`);
    }
    const primary = ICON_COLOUR_CSS.split('\n').find((l) => l.includes('.bg-primary'))!;
    expect(primary).toContain('--mj-ic-blue: currentColor;');
    expect(primary).toContain('--mj-ic-paper: var(--mj-accent);');
    expect(ICON_COLOUR_CSS).toMatch(/:disabled[^{]*svg\[data-pack="colorful"\] \{ --mj-ic-blue: currentColor;/);
  });

  test('switching to Colorful and back is live, kept over a reload, and forgets nothing of the icon', () => {
    document.body.innerHTML = `<button>${uiIcon('layers', 'mine', 'duotone')}</button>`;
    applyIconPack('colorful', true);
    const svg = document.querySelector('svg')!;
    expect(svg.getAttribute('data-pack')).toBe('colorful');
    expect(svg.getAttribute('class')).toBe('mine');
    expect(huesOf(svg.innerHTML).size).toBe(3);
    expect(settingsSnapshot()[ICON_PACK_KEY]).toBe('colorful');
    document.documentElement.removeAttribute('data-mah-icons');
    _resetIconPackState();
    expect(currentIconPack()).toBe('colorful');
    applyIconPack('duotone', true);
    expect(huesOf(svg.innerHTML).size).toBe(0);
    expect(svg.style.fill).toBe('none');
  });

  const parses = (svg: string) => new DOMParser().parseFromString(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml').querySelector('parsererror') === null;

  test.each(TONED_PACKS)('%s: every icon in its own tones, all of them known, moving where the others move', (pack) => {
    const used = new Set<string>();
    for (const name of UI_ICON_NAMES) {
      const body = iconBody(name, pack);
      const tones = [...huesOf(body)];
      expect(tones.length, name).toBeGreaterThan(0);
      for (const t of tones) {
        expect(t.startsWith(`${pack}-`), `${name}: ${t}`).toBe(true);
        const tone = t.slice(pack.length + 1);
        expect(PACK_TONES[pack][tone], `${name}: ${t}`).toHaveLength(2);
        used.add(tone);
      }
      expect(body.includes('mj-m'), `${name} motion`).toBe(iconBody(name, 'duotone').includes('mj-m'));
      expect(body, `${name}: an id would clash with its copies`).not.toMatch(/\bid=|url\(#/);
      expect(parses(uiIcon(name, '', pack)), name).toBe(true);
      const [dark, light] = (['dark', 'light'] as const).map((mode) => withLiteralColours(body, mode));
      expect(dark + light, name).not.toMatch(/var\(|undefined/);
      // Tiles are white on much the same colour in both; everything else is tuned for each.
      expect(dark, name).not.toBe(light);
    }
    // No tone is left over.
    expect(Object.keys(PACK_TONES[pack]).filter((t) => !used.has(t))).toEqual([]);
    expect(iconBody('check', pack)).toContain('pathLength="1"');
    for (const name of ['chevron', 'chevronUp', 'chevronRight', 'close', 'grip', 'dots', 'moreVertical'] as const) expect(huesOf(iconBody(name, pack)).size, name).toBe(1);
  });

  test('each of the four draws in its own way', () => {
    expect(iconBody('folder', 'pastel')).toContain('fill-opacity=".42"');
    expect(iconBody('folder', 'warm')).toContain('translate(1.3 1.3)');
    expect(iconBody('folder', 'jewel')).toContain('clip-path: polygon(');
    expect(packSvgAttrs('jewel').strokeLinecap).toBe('butt');
    expect(iconBody('folder', 'squircle')).toContain('rx="4.8"');
  });

  test('Cute: every icon plays a scene of its own, and its keyframes come with it, once', () => {
    const rules = (name: string) => {
      const sheet = document.querySelector<HTMLStyleElement>('style[data-mah-cute]')!.sheet!;
      return Array.from(sheet.cssRules).filter((r) => (r as CSSKeyframesRule).name?.startsWith(`ck-${name}-`));
    };
    for (const name of UI_ICON_NAMES) {
      const body = iconBody(name, 'cute');
      const { css } = cuteIcon(name);
      // The spinner turns by itself (ui/feel.ts).
      if (name === 'spinner') expect(css).toEqual([]);
      else expect(css.length, name).toBeGreaterThan(0);
      const played = new Set(Array.from(body.matchAll(/--ck:(ck-[\w-]+) /g), (m) => m[1]));
      expect([...played].sort(), name).toEqual(css.map((c) => /^@keyframes (\S+)\{0%\{.*\}100%\{.*\}\}$/.exec(c)![1]).sort());
      expect(css.join(''), name).not.toMatch(/NaN|undefined/);
      iconBody(name, 'cute');
      expect(rules(name).length, name).toBeGreaterThanOrEqual(css.length);
      expect(new Set(rules(name)).size).toBe(rules(name).length);
    }
    expect(document.querySelectorAll('style[data-mah-cute]')).toHaveLength(1);
    // Nobody who asked for less motion sees it.
    expect(document.querySelector('style[data-mah-cute]')!.textContent).toContain('prefers-reduced-motion: no-preference');
  });

  test('Cute: a faceless folder keeps everything but its face', () => {
    const folder = iconBody('folder', 'cute');
    expect(folder).toContain('ck-face');
    expect(faceless(folder)).not.toMatch(/ck-face|--mj-ic-cute-ink/);
    expect(parses(`<svg xmlns:x="x">${faceless(folder)}</svg>`)).toBe(true);
  });

  test('Solid’s layers are three, inside the frame', () => {
    // A joined path that went on from where the one before it began put the lowest one below the icon.
    expect(iconBody('layers', 'solid')).toContain('M4.7 15.9l7.3 4');
    expect(iconBody('layers', 'solid')).not.toMatch(/zm/);
  });

  test('Squircle puts tools and places on tiles, and nothing that only steers', () => {
    for (const name of UI_ICON_NAMES) expect(iconBody(name, 'squircle').includes('mj-tile'), name).toBe(name in TILES);
    for (const name of ['folder', 'mail', 'layers', 'settings', 'search', 'trash', 'code', 'palette', 'tImage', 'tButton', 'history', 'data'] as const) expect(name in TILES, name).toBe(true);
    const steers = UI_ICON_NAMES.filter((n) => /^(chevron|arrow|grip|close|dots?$|more|check|plus|minus|undo|redo|move|spinner|align|text|pad|radius|v(Top|Middle|Bottom))/.test(n));
    expect(steers.length).toBeGreaterThan(35);
    expect(steers.filter((n) => n in TILES)).toEqual([]);
    for (const [i, mode] of (['dark', 'light'] as const).entries()) {
      for (const [name, hue] of Object.entries(TILES)) {
        const ink = iconBody(name as 'folder', 'squircle').includes('--mj-ic-squircle-ink') ? 'ink' : 'paper';
        expect(contrastRatio(PACK_TONES.squircle[hue][i], PACK_TONES.squircle[ink][i]), `${name} ${mode}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  /** What lines and bare shapes are drawn in; washes, plates and shaded sides lie under or beside them. */
  const CARRIES: Record<TonedPack, (tone: string) => boolean> = {
    pastel: (t) => !t.endsWith('-wash'),
    warm: (t) => t === 'ink' || t.endsWith('-brush'),
    squircle: (t) => ['quiet', 'tint', 'go', 'hot', 'warm', 'bloom'].includes(t),
    jewel: (t) => t !== 'glint' && !t.endsWith('-deep'),
    // The pale one lies behind, on a frame or a track.
    cute: (t) => !['paper', 'ink', 'mist'].includes(t) && !t.endsWith('-deep'),
  };
  test.each(TONED_PACKS)('%s stands out from every theme’s panels', (pack) => {
    for (const t of listThemes()) {
      for (const [tone, colours] of Object.entries(PACK_TONES[pack]).filter(([tone]) => CARRIES[pack](tone))) {
        // Jewel's and Cute's amber only ever fill whole shapes, with their shaded side.
        const least = t.mode === 'dark' ? 3 : (pack === 'jewel' || pack === 'cute') && tone === 'amber' ? 1.6 : 2.4;
        for (const ground of ['--mj-bg', '--mj-canvas']) expect(contrastRatio(colours[t.mode === 'dark' ? 0 : 1], t.vars[ground]), `${t.id} ${tone} on ${ground}`).toBeGreaterThanOrEqual(least);
      }
    }
  });

  test('the five packs’ colours: a set for dark and one for light, one ink on a button, red for an error', () => {
    const [dark, light] = ['html {\n', 'html[data-mjml-theme="light"] {\n'].map((head) => ICON_COLOUR_CSS.slice(ICON_COLOUR_CSS.lastIndexOf(head)).split('\n}')[0]);
    const line = (pack: string, has: string) => ICON_COLOUR_CSS.split('\n').find((l) => l.includes(`svg[data-pack="${pack}"]`) && l.includes(has))!;
    for (const pack of TONED_PACKS) {
      for (const [tone, [d, l]] of Object.entries(PACK_TONES[pack])) {
        expect(dark).toContain(`--mj-ic-${pack}-${tone}: ${d};`);
        expect(light).toContain(`--mj-ic-${pack}-${tone}: ${l};`);
      }
      for (const state of ['.bg-primary', ':disabled']) {
        const own = line(pack, state);
        expect(own).toContain('currentColor');
        expect(own, `${pack} ${state}`).not.toMatch(/#[0-9a-f]{3}/i);
        for (const tone of Object.keys(PACK_TONES[pack])) expect(own).toContain(`--mj-ic-${pack}-${tone}: `);
      }
      expect(line(pack, 'data-level="error"')).toContain(`--mj-ic-${pack}-orange: var(--mj-ic-${pack}-red);`);
      expect(iconBody('alert', pack)).toContain(`--mj-ic-${pack}-orange`);
      expect(ICON_COLOUR_CSS).toContain(`html[data-mah-icons="${pack}"] file-tree-container`);
    }
  });

  test('all ten packs switch live, one after another, and each is kept over a reload', () => {
    document.body.innerHTML = `<button>${uiIcon('trash', 'mine', 'duotone')}</button>`;
    const svg = document.querySelector('svg')!;
    for (const pack of PACK_IDS) {
      applyIconPack(pack, true);
      expect(document.querySelector('svg')).toBe(svg);
      expect([svg.getAttribute('data-pack'), svg.getAttribute('class'), svg.getAttribute('stroke-linecap')]).toEqual([pack, 'mine', packSvgAttrs(pack).strokeLinecap]);
      const fresh = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      fresh.innerHTML = iconBody('trash', pack);
      expect(svg.innerHTML).toBe(fresh.innerHTML);
      expect(svg.querySelector('.mj-m')).toBeTruthy();
      document.documentElement.removeAttribute('data-mah-icons');
      _resetIconPackState();
      expect(currentIconPack()).toBe(pack);
      expect(settingsSnapshot()[ICON_PACK_KEY]).toBe(pack);
    }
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

  test('exported email HTML is byte-identical across all 10 icon packs', () => {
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
    expect(PACK_IDS).toHaveLength(10);
    const outputs = PACK_IDS.map((pack) => {
      applyIconPack(pack, false);
      return compileMahSource(sample, { path: 'emails/Welcome.mah', host: { readFile: () => undefined } as any }).html;
    });
    expect(outputs[0].length).toBeGreaterThan(100);
    for (let i = 1; i < outputs.length; i++) {
      expect(outputs[i]).toBe(outputs[0]);
    }
  });

  test('no @lucide/svelte imports remain in select components and command palette exposes the first 5 icon packs', () => {
    const selectDir = path.resolve(__dirname, '../../src/lib/components/ui/select');
    for (const file of fs.readdirSync(selectDir)) {
      if (!file.endsWith('.svelte')) continue;
      const src = fs.readFileSync(path.join(selectDir, file), 'utf8');
      expect(src, file).not.toContain('@lucide/svelte');
    }

    const ids = new Set(CATALOG.map((c) => c.id));
    for (const id of ['app.iconPack', 'app.iconPack.duotone', 'app.iconPack.line', 'app.iconPack.solid', 'app.iconPack.sharp', 'app.iconPack.colorful', 'app.iconPack.pastel', 'app.iconPack.warm', 'app.iconPack.squircle', 'app.iconPack.jewel', 'app.iconPack.cute']) {
      expect(ids.has(id), id).toBe(true);
    }
  });

  test('Theme Picker exposes interactive Icon pack preview cards with live preview and click commit', async () => {
    applyIconPack('duotone', true);
    const p = openThemePicker();
    const cards = await vi.waitFor(() => {
      const all = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-pack-id]'));
      expect(all.length).toBeGreaterThan(0);
      return all;
    });
    expect(cards.map((c) => c.dataset.packId)).toEqual(PACK_IDS);

    // Hovering previews without persisting
    const lineCard = cards.find((c) => c.dataset.packId === 'line')!;
    lineCard.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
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
