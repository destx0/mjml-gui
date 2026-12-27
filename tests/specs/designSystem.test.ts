/**
 * The tokens every control is painted from (src/ui/designSystem.ts): each Look
 * has all of them, their words read in every palette, no file paints a control
 * by itself, and nothing they need comes from the network.
 */
import fs from 'fs';
import path from 'path';
import { DS_CSS, DS_TOKENS, dsTokens } from '../../src/ui/designSystem';
import { HEADER_CSS } from '../../src/ui/headerCss';
import { LOOK_CSS, LOOK_IDS, type LookId } from '../../src/ui/looks';
import { THEME_CSS, listThemes } from '../../src/ui/theme';
import type { ResolvedThemeTokens } from '../../src/ui/themeTokens';

const ROOT = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/* ---------- a small CSS colour reader: var(), color-mix(), hex, rgb() ---------- */

type Rgba = [number, number, number, number];
type Vars = Record<string, string>;

/** Split at the top level: `a(b, c), d` is two. */
function parts(value: string, at: ',' | ' ' = ','): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i <= value.length; i++) {
    const c = value[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if ((c === undefined || c === at) && !depth) {
      const part = value.slice(from, i).trim();
      if (part) out.push(part);
      from = i + 1;
    }
  }
  return out;
}

/** Every `var()` in a value put in: what the browser computes. */
function resolve(value: string, vars: Vars, deep = 0): string {
  if (deep > 24) throw new Error(`a circle in ${value}`);
  const at = value.indexOf('var(');
  if (at < 0) return value.trim();
  let end = at + 4;
  for (let depth = 1; depth; end++) depth += value[end] === '(' ? 1 : value[end] === ')' ? -1 : 0;
  const [name, ...rest] = parts(value.slice(at + 4, end - 1));
  const found = vars[name] ?? (rest.length ? rest.join(', ') : undefined);
  if (found === undefined) throw new Error(`${name} is not defined`);
  return resolve(value.slice(0, at) + resolve(found, vars, deep + 1) + value.slice(end), vars, deep);
}

function color(value: string): Rgba {
  const v = value.trim();
  if (v === 'transparent') return [0, 0, 0, 0];
  if (v[0] === '#') {
    const hex = v.length < 6 ? v.slice(1).replace(/./g, '$&$&') : v.slice(1);
    const [r, g, b, a = 255] = hex.match(/../g)!.map((h) => parseInt(h, 16));
    return [r, g, b, a / 255];
  }
  const rgb = /^rgba?\((.*)\)$/.exec(v);
  if (rgb) {
    const [r, g, b, a = 1] = rgb[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [r, g, b, a];
  }
  const mix = /^color-mix\((.*)\)$/.exec(v);
  if (!mix) throw new Error(`not a colour: ${v}`);
  const [space, a, b] = parts(mix[1]);
  if (space !== 'in srgb') throw new Error(`mixes ${space}`);
  const side = (s: string) => {
    const percent = /\s([\d.]+)%$/.exec(s);
    return { c: color(percent ? s.slice(0, percent.index) : s), p: percent ? Number(percent[1]) / 100 : undefined };
  };
  const [one, two] = [side(a), side(b)];
  const p = one.p ?? (two.p === undefined ? 0.5 : 1 - two.p);
  const alpha = one.c[3] * p + two.c[3] * (1 - p);
  const part = (i: 0 | 1 | 2) => (alpha ? (one.c[i] * one.c[3] * p + two.c[i] * two.c[3] * (1 - p)) / alpha : 0);
  return [part(0), part(1), part(2), alpha];
}

const over = ([r, g, b, a]: Rgba, on: Rgba): Rgba => [r * a + on[0] * (1 - a), g * a + on[1] * (1 - a), b * a + on[2] * (1 - a), 1];
const light = (c: Rgba) => {
  const [r, g, b] = c.slice(0, 3).map((n) => (n / 255 <= 0.03928 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgba, b: Rgba) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The variables `<html>` has in a Look and a theme, in the order the cascade gives them. */
function varsOf(look: LookId, theme: ResolvedThemeTokens): Vars {
  const css = LOOK_CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: { weight: number; body: string }[] = [];
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const s of parts(selectors.replace(/\s+/g, ' '))) {
      if (!/^html(\[[^\]]*\])+$/.test(s)) continue;
      const attrs = [...s.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)];
      const is: Record<string, string> = { 'data-mah-look': look, 'data-mjml-theme': theme.mode };
      if (attrs.every(([, name, value]) => name in is && (value === undefined || is[name] === value))) rules.push({ weight: attrs.length, body });
    }
  }
  const own: Vars = {};
  for (const { body } of rules.sort((a, b) => a.weight - b.weight)) for (const [, k, v] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) own[k] = v;
  return { '--mj-font': 'sans-serif', '--mj-mono': 'monospace', ...theme.vars, ...own, ...dsTokens(look, theme.mode) };
}

/** Every ground a paint can give: its colour, and that with each end of the sheen over it. */
function grounds(vars: Vars, paint: string, on: Rgba): Rgba[] {
  const flat = over(color(resolve(`var(${paint})`, vars)), on);
  const sheen = resolve('var(--ds-sheen)', vars);
  if (sheen === 'none') return [flat];
  const stops = parts(sheen.slice(sheen.indexOf('(') + 1, -1)).slice(1).map((s) => color(s));
  return stops.map((s) => over(s, flat));
}

/* ---------- what is in a Look ---------- */

const FROZEN = [
  '--ds-ctl', '--ds-ctl-sm', '--ds-ctl-lg', '--ds-field-h', '--ds-row',
  '--ds-r-ctl', '--ds-r-in', '--ds-r-pop', '--ds-r-dialog', '--ds-round',
  '--ds-btn', '--ds-btn-hover', '--ds-btn-shadow', '--ds-btn-press',
  '--ds-main', '--ds-main-hover', '--ds-main-shadow',
  '--ds-field', '--ds-field-hover', '--ds-field-shadow',
  '--ds-seg', '--ds-seg-shadow', '--ds-seg-on', '--ds-seg-on-ink', '--ds-seg-on-shadow',
  '--ds-row-hover', '--ds-row-on', '--ds-row-on-ink', '--ds-rail-on', '--ds-rail-on-shadow',
  '--ds-pop', '--ds-pop-shadow', '--ds-pop-filter', '--ds-tip', '--ds-tip-shadow',
  '--ds-sw', '--ds-sw-on', '--ds-sw-shadow', '--ds-sw-thumb', '--ds-sw-thumb-on',
  '--ds-h-font', '--ds-h-weight', '--ds-h-track',
  '--ds-label-size', '--ds-label-case', '--ds-label-track', '--ds-label-weight',
  '--ds-focus', '--ds-focus-off', '--ds-fast', '--ds-mid', '--ds-slow',
];

/** The files that were painted from the tokens, and stay so. */
function painted(): string[] {
  const out: string[] = [];
  const walk = (at: string) => {
    const full = path.join(ROOT, at);
    if (fs.statSync(full).isFile()) return void (/\.(ts|svelte)$/.test(at) && out.push(at));
    for (const f of fs.readdirSync(full)) walk(`${at}/${f}`);
  };
  [
    'src/ui', 'src/inspector', 'src/palette', 'src/htmlTools', 'src/clientPreview', 'src/templating', 'src/testData', 'src/codeEditor', 'src/mah/editor', 'src/workspace/ui',
    'src/commands/exportMenu.ts', 'src/deviceBar.ts', 'src/richText.ts', 'src/panels.ts', 'src/compat/ui.ts',
  ].forEach(walk);
  // The Looks and tokens themselves; Svelte pages with a design of their own; emails, which aren't the app.
  const not = /^src\/ui\/(kit\/|designSystem|looks|headerCss|themesData|themeTokens)|^src\/workspace\/ui\/home\/|^src\/htmlTools\/example|^src\/mah\/editor\/(canvas|demoFiles|starter|welcomeFiles|templates)|examples\.ts$|combine\.ts$/;
  return out.filter((f) => !not.test(f));
}

/** Lines of `files` that match, without fallbacks of a `var()`: those are for the email's frame, which has no tokens. */
function lines(files: string[], bad: RegExp, ok?: RegExp): string[] {
  const found: string[] = [];
  for (const f of files) {
    read(f).split('\n').forEach((text, i) => {
      let plain = text;
      for (let was = ''; was !== plain; ) {
        was = plain;
        plain = plain.replace(/var\((--[\w-]+)\s*,(?:[^()]|\([^()]*\))*\)/g, 'var($1)');
      }
      for (const [hit] of plain.matchAll(bad)) if (!ok?.test(hit)) found.push(`${f}:${i + 1} ${hit.trim()}`);
    });
  }
  return found;
}

describe('The design system', () => {
  test('every Look has every token, and every token leads to a value', () => {
    expect(LOOK_IDS).toHaveLength(8);
    for (const name of FROZEN) expect(DS_TOKENS, name).toHaveProperty([name]);
    const theme = listThemes()[0];
    for (const look of LOOK_IDS) {
      const vars = varsOf(look, theme);
      for (const [name, value] of Object.entries(dsTokens(look))) {
        expect(value, `${look} ${name}`).toBeTruthy();
        expect(resolve(value, vars), `${look} ${name}`).not.toMatch(/var\(|undefined/);
        // `none` in a list of shadows drops all of them.
        if (/shadow|press/.test(name) && value !== 'none') expect(parts(resolve(value, vars)), `${look} ${name}`).not.toContain('none');
      }
      expect(DS_CSS).toContain(look === 'classic' ? 'html[data-mjml-theme], [data-look-preview] {' : `html[data-mjml-theme][data-mah-look="${look}"], [data-look-preview="${look}"] {`);
    }
  });

  test('controls keep a size to hit, and fields, buttons and strips of a Look the same one', () => {
    for (const look of LOOK_IDS) {
      const vars = varsOf(look, listThemes()[0]);
      const px = (name: string) => parseFloat(resolve(`var(${name})`, vars));
      for (const size of ['--ds-ctl', '--ds-ctl-sm', '--ds-ctl-lg', '--ds-field-h', '--ds-row']) expect(px(size), `${look} ${size}`).toBeGreaterThanOrEqual(24);
      expect(px('--ds-ctl-sm')).toBeLessThanOrEqual(px('--ds-ctl'));
      expect(px('--ds-ctl')).toBeLessThanOrEqual(px('--ds-ctl-lg'));
      // What is inside is never rounder than what it is in.
      expect(px('--ds-r-in'), look).toBeLessThanOrEqual(px('--ds-r-ctl'));
      expect(px('--ds-r-ctl'), look).toBeLessThanOrEqual(px('--ds-r-pop'));
    }
    const size = (look: LookId, name: string) => resolve(`var(${name})`, varsOf(look, listThemes()[0]));
    expect([size('blender', '--ds-ctl'), size('blender', '--ds-r-ctl'), size('blender', '--ds-row')]).toEqual(['24px', '4px', '26px']);
    expect([size('linear', '--ds-r-ctl'), size('linear', '--mj-tracking')]).toEqual(['6px', '-0.015em']);
    expect([size('paper', '--ds-ctl'), size('paper', '--ds-r-ctl'), size('paper', '--ds-r-pop')]).toEqual(['30px', '8px', '10px']);
  });

  test('words read at 4.5:1 and marks at 3:1 on every control, in all 8 Looks × 28 palettes', () => {
    const low: string[] = [];
    let checked = 0;
    for (const theme of listThemes()) {
      for (const look of LOOK_IDS) {
        const vars = varsOf(look, theme);
        const one = (name: string) => color(resolve(`var(${name})`, vars));
        const check = (what: string, ink: string, on: Rgba[], least = 4.5) => {
          for (const ground of on) {
            checked++;
            const ratio = contrast(over(one(ink), ground), ground);
            if (!(ratio >= least)) low.push(`${look} ${theme.id} ${what}: ${ratio.toFixed(2)}`);
          }
        };
        const panel = one('--mj-bg');
        const pops = [[0, 0, 0, 1], [255, 255, 255, 1]].map((page) => over(one('--ds-pop'), page as Rgba));
        for (const place of [panel, ...pops]) {
          const at = place === panel ? 'panel' : 'popover';
          for (const paint of ['--ds-btn', '--ds-btn-hover']) check(`button on a ${at} (${paint})`, '--mj-fg', grounds(vars, paint, place));
          for (const paint of ['--ds-field', '--ds-field-hover']) {
            check(`field on a ${at} (${paint})`, '--mj-fg', [over(one(paint), place)]);
            check(`hint in a field on a ${at} (${paint})`, '--ds-hint', [over(one(paint), place)]);
          }
          const strip = over(one('--ds-seg'), place);
          check(`choice on a ${at}`, '--mj-fg-2', [strip]);
          check(`chosen on a ${at}`, '--ds-seg-on-ink', grounds(vars, '--ds-seg-on', strip));
          for (const ink of ['--mj-fg', '--mj-fg-2']) check(`row under the pointer on a ${at} ${ink}`, ink, [over(one('--ds-row-hover'), place)]);
          for (const ink of ['--ds-row-on-ink', '--mj-fg-2']) check(`chosen row on a ${at} ${ink}`, ink, [over(one('--ds-row-on'), place)]);
          check(`switch off on a ${at}`, '--ds-sw-thumb', [over(one('--ds-sw'), place)], 3);
          check(`words on a ${at}`, '--mj-fg', [place]);
          check(`quiet words on a ${at}`, '--mj-fg-2', [place]);
        }
        for (const paint of ['--ds-main', '--ds-main-hover']) check(`main button (${paint})`, '--mj-accent-fg', grounds(vars, paint, panel));
        check('switch on', '--ds-sw-thumb-on', [over(one('--ds-sw-on'), panel)], 3);
        check('rail', '--ds-rail-on-ink', grounds(vars, '--ds-rail-on', one('--mj-canvas')), 3);
        check('tooltip', '--mj-tip-fg', [over(one('--ds-tip'), panel)]);
        check('key', '--mj-fg-2', [one('--mj-bg-2')]);
        check('focus outline', '--mj-accent', [panel], 3);
      }
    }
    expect(checked).toBeGreaterThan(8 * 28 * 40);
    expect(low).toEqual([]);
  });

  test('the bar that names what was just done (“Added”) reads at 4.5:1 in all 8 Looks × 28 palettes', () => {
    const css = fs.readFileSync('src/mah/editor/drag/stage.ts', 'utf8');
    const rule = (selector: string) => css.split('\n' + selector + ' {')[1].split('}')[0];
    const label = rule('.mah-drag-label');
    const ground = /background: var\((--[\w-]+)/.exec(label)![1];
    // The title has the label's own ink unless it is given another.
    const inks = [label, rule('.mah-adjust > span'), rule('.mah-adjust > label > span')].flatMap((r) => /(?:^|[\s;])color: var\((--[\w-]+)/.exec(r)?.[1] ?? []);
    expect(inks.length).toBeGreaterThan(1);
    const low: string[] = [];
    for (const theme of listThemes()) for (const look of LOOK_IDS) {
      const vars = varsOf(look, theme);
      const one = (name: string) => color(resolve(`var(${name})`, vars));
      const on = over(one(ground), one('--mj-bg'));
      for (const ink of inks) {
        const ratio = contrast(over(one(ink), on), on);
        if (!(ratio >= 4.5)) low.push(`${look} ${theme.id} ${ink}: ${ratio.toFixed(2)}`);
      }
    }
    expect(low).toEqual([]);
  });

  test('quiet and coloured words read at 4.5:1 on a chosen row of Blender in every light palette', () => {
    const low: string[] = [];
    const light = listThemes().filter((t) => t.mode === 'light');
    expect(light.length).toBeGreaterThan(3);
    for (const theme of light) {
      const vars = varsOf('blender', theme);
      const one = (name: string) => color(resolve(`var(${name})`, vars));
      const row = over(one('--ds-row-on'), one('--mj-bg'));
      for (const ink of ['--mj-fg-3', '--mj-fg-2', '--mj-accent', '--mj-warn', '--mj-danger', '--mj-success', '--mj-override']) {
        const ratio = contrast(over(one(ink), row), row);
        if (!(ratio >= 4.5)) low.push(`${theme.id} ${ink}: ${ratio.toFixed(2)}`);
      }
    }
    expect(low).toEqual([]);
  });

  test('focus is an outline and nothing else; nothing chosen has a coloured edge on one side', () => {
    expect(DS_CSS).toContain('outline: var(--ds-focus) !important');
    for (const look of LOOK_IDS) expect(dsTokens(look)['--ds-focus']).toBe('2px solid var(--mj-accent)');
    // `!important` is for the outline alone.
    for (const [rule] of DS_CSS.matchAll(/[\w-]+:[^;{}]*!important/g)) expect(rule).toMatch(/^outline/);
    for (const [, rule] of DS_CSS.matchAll(/:focus(?:-visible|-within)?[^{}]*\{([^}]*)\}/g)) expect(rule.replace(/[^{};]*outline[^;]*;/g, '').trim(), rule).toMatch(/^(background: var\(--ds-field[\w-]*\);)?$/);
    for (const css of [DS_CSS, LOOK_CSS, HEADER_CSS]) expect(css).not.toMatch(/border-(?:left|right)[^;]*accent|inset -?[1-9][\d.]*px 0 0 (?:0 )?[^;,]*accent/);
    // A pseudo-element inside :is() or :where() drops the whole rule.
    expect(DS_CSS).not.toMatch(/:(?:is|where)\([^)]*::/);
  });

  test('no file paints a control for one Look: corners, shadows, fonts and focus come from the tokens', () => {
    const files = painted();
    expect(files.length).toBeGreaterThan(150);
    const svelte = files.filter((f) => f.endsWith('.svelte'));
    expect(lines(files, /border-radius:\s*[^;"'`]+/g, /:\s*(?:0|50%|999px|inherit|min\(|\.0\d+em|var\(|\$\{|calc\()/)).toEqual([]);
    expect(lines(files, /box-shadow:[^;]*\brgba?\([^;]*/g, /\$\{/)).toEqual([]);
    expect(lines(files, /--mj-(?:bg-1|chrome)\b/g)).toEqual([]);
    expect(lines(files, /\bfont(?:-family)?:[^;]*var\(--mj-font\)/g)).toEqual([]);
    expect(lines(files.filter((f) => f !== 'src/ui/theme.ts'), /ui-sans-serif/g)).toEqual([]);
    expect(lines(svelte, /\b(?:rounded|shadow)-\[[^\]]*\]|\btext-\[[\d.]+px\]|focus(?:-visible)?:ring\S*/g)).toEqual([]);
    // Which Look is worn is for the Looks to know (Studio's own section lists what its regions do in each).
    expect(lines(files.filter((f) => !/studioCss|dockCss|viewsCss|feel\.ts/.test(f)), /data-mah-look="\w+"/g)).toEqual([]);
  });

  test('every token in use exists', () => {
    const used = new Set<string>();
    const all = [...painted(), 'src/ui/designSystem.ts', 'src/ui/headerCss.ts', 'src/ui/looks.ts', ...fs.readdirSync(path.join(ROOT, 'src/ui/kit')).filter((f) => /\.(css|svelte)$/.test(f)).map((f) => `src/ui/kit/${f}`)];
    for (const f of all) for (const [, name] of read(f).matchAll(/var\((--ds-[\w-]+)/g)) used.add(name);
    expect(used.size).toBeGreaterThan(40);
    expect([...used].filter((name) => !(name in DS_TOKENS))).toEqual([]);
  });

  test('every font of a Look is a file of the app: nothing is loaded from the network', () => {
    const html = read('index.html');
    const faces = [...html.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) => ({
      family: /font-family:\s*['"]?([^'";]+)/.exec(body)![1],
      src: /url\(['"]?([^'")]+)/.exec(body)![1],
      body,
    }));
    for (const family of ['Inter', 'Space Grotesk Full', 'IBM Plex Mono', 'Literata']) expect(faces.map((f) => f.family), family).toContain(family);
    for (const { src, body, family } of faces) {
      expect(src, family).not.toMatch(/^(?:https?:)?\/\//);
      expect(body, family).toContain('font-display: swap');
      const file = path.join(ROOT, 'fonts', path.basename(src));
      expect(fs.existsSync(file), src).toBe(true);
      expect(fs.readFileSync(file).subarray(0, 4).toString('latin1'), src).toBe('wOF2');
    }
    for (const licence of ['OFL-Inter.txt', 'OFL-IBMPlexMono.txt', 'OFL-Literata.txt']) expect(read(`fonts/${licence}`)).toMatch(/SIL Open Font License/i);
    for (const css of [DS_CSS, LOOK_CSS, HEADER_CSS, THEME_CSS]) expect(css).not.toMatch(/@import|https?:\/\//);
    for (const look of LOOK_IDS) {
      const heading = resolve('var(--ds-h-font)', varsOf(look, listThemes()[0]));
      if (look === 'swiss') expect(heading).toContain('Space Grotesk Full');
      if (look === 'paper') expect(heading).toContain('Literata');
    }
    expect(LOOK_CSS).toMatch(/data-mah-look="terminal"\] \{[^}]*--mj-font: var\(--mj-mono\)/);
    expect(THEME_CSS).toMatch(/--mj-mono:\s*'IBM Plex Mono'/);
  });
});
