#!/usr/bin/env node
'use strict';

/**
 * Syncs installed Omarchy system themes into `src/ui/themesData.ts` so mahMail
 * carries every theme offline (hosted server + portable Windows build).
 *
 * Reads all themes returned by `omarchy-theme-list --folders` (checking
 * `~/.config/omarchy/themes` then `~/.local/share/omarchy/themes`), plus keeps
 * mahMail's `everforest-light` counterpart.
 *
 * Run: `node tools/sync-omarchy-themes.js`
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'src', 'ui', 'themesData.ts');
const SYNC_OUT = path.join(ROOT, 'tools', 'theme-sync.js');
const USER_THEMES = path.join(os.homedir(), '.config', 'omarchy', 'themes');
const SHARE_THEMES = path.join(os.homedir(), '.local', 'share', 'omarchy', 'themes');
const SYS_THEMES = '/usr/share/omarchy/themes';

function titleCase(slug) {
  return slug
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function normHex(val) {
  if (!val || typeof val !== 'string') return '';
  const m = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/.exec(val.trim());
  if (!m) return '';
  let h = m[1].toLowerCase();
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return `#${h}`;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixHex(a, b, t) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const ch = (x, y) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${ch(r1, r2)}${ch(g1, g2)}${ch(b1, b2)}`;
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function parseFlatToml(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('[')) continue;
    const m = /^([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s#]+))/.exec(line);
    if (m) out[m[1]] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return out;
}

function parseAlacrittyToml(text) {
  const sections = {};
  let sec = '';
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const sm = /^\[([^\]]+)\]/.exec(line);
    if (sm) {
      sec = sm[1].trim();
      sections[sec] = sections[sec] || {};
      continue;
    }
    const m = /^([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s#]+))/.exec(line);
    if (m && sec) sections[sec][m[1]] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return sections;
}

function parseWaybarCss(text) {
  const out = {};
  for (const m of text.matchAll(/@define-color\s+([a-zA-Z0-9_-]+)\s+([^;]+);/g)) {
    const hex = normHex(m[2]);
    if (hex) out[m[1]] = hex;
  }
  return out;
}

function readThemeDir(slug, dir) {
  const colorsToml = path.join(dir, 'colors.toml');
  if (fs.existsSync(colorsToml)) {
    const d = parseFlatToml(fs.readFileSync(colorsToml, 'utf8'));
    const mode = d.mode === 'light' ? 'light' : 'dark';
    const bg = normHex(d.background) || (mode === 'light' ? '#ffffff' : '#1e1e1e');
    const fg = normHex(d.foreground) || (mode === 'light' ? '#1e1e1e' : '#e0e0e0');
    const red = normHex(d.red) || '#e67e80';
    const yellow = normHex(d.yellow) || '#dbbc7f';
    const orange = normHex(d.orange) || mixHex(red, yellow, 0.5);
    const green = normHex(d.green) || '#a7c080';
    const cyan = normHex(d.cyan) || green;
    const blue = normHex(d.blue) || normHex(d.accent) || '#7fbbb3';
    const magenta = normHex(d.magenta) || '#d699b6';
    return {
      id: slug,
      name: titleCase(slug),
      mode,
      background: bg,
      darkBackground: normHex(d.dark_background) || mixHex(bg, '#000000', 0.2),
      darkerBackground: normHex(d.darker_background) || mixHex(bg, '#000000', 0.38),
      lighterBackground: normHex(d.lighter_background) || mixHex(bg, fg, 0.1),
      selection: normHex(d.selection) || mixHex(bg, fg, 0.16),
      muted: normHex(d.muted) || mixHex(bg, fg, 0.25),
      foreground: fg,
      lightForeground: normHex(d.light_foreground) || mixHex(fg, bg, 0.24),
      darkForeground: normHex(d.dark_foreground) || mixHex(fg, bg, 0.48),
      brightForeground: normHex(d.bright_foreground) || fg,
      accent: normHex(d.accent) || blue,
      red,
      yellow,
      orange,
      green,
      cyan,
      blue,
      magenta,
    };
  }

  // Legacy / custom Omarchy themes without colors.toml (e.g. aura, bauhaus, temerald)
  const alacrittyPath = path.join(dir, 'alacritty.toml');
  const waybarPath = path.join(dir, 'waybar.css');
  const walkerPath = path.join(dir, 'walker.css');
  const al = fs.existsSync(alacrittyPath) ? parseAlacrittyToml(fs.readFileSync(alacrittyPath, 'utf8')) : {};
  const wb = fs.existsSync(waybarPath) ? parseWaybarCss(fs.readFileSync(waybarPath, 'utf8')) : {};
  const wk = fs.existsSync(walkerPath) ? parseWaybarCss(fs.readFileSync(walkerPath, 'utf8')) : {};

  const primary = al['colors.primary'] || {};
  const normal = al['colors.normal'] || {};
  const bright = al['colors.bright'] || {};
  const sel = al['colors.selection'] || {};

  const bg = normHex(primary.background) || wb.background || wk.background || '#1e1e1e';
  const fg = normHex(primary.foreground) || wb.foreground || wk.foreground || '#e0e0e0';
  const mode = luminance(bg) > 0.4 ? 'light' : 'dark';
  const red = normHex(normal.red) || '#e67e80';
  const yellow = normHex(normal.yellow) || '#dbbc7f';
  const green = normHex(normal.green) || '#a7c080';
  const cyan = normHex(normal.cyan) || green;
  const blue = normHex(normal.blue) || cyan;
  const magenta = normHex(normal.magenta) || '#d699b6';
  const orange = normHex(bright.yellow) || mixHex(red, yellow, 0.5);
  const accent = wb.accent || wk['selected-text'] || blue;
  const selection = normHex(sel.background) || wb['background-alt'] || normHex(bright.black) || mixHex(bg, fg, 0.14);
  const lighterBg = wb['background-alt'] || mixHex(bg, fg, mode === 'dark' ? 0.09 : 0.06);
  const darkBg = mode === 'dark' ? mixHex(bg, '#000000', 0.24) : mixHex(bg, '#000000', 0.06);
  const darkerBg = mode === 'dark' ? mixHex(bg, '#000000', 0.42) : mixHex(bg, '#000000', 0.12);
  const muted = normHex(bright.black) || mixHex(bg, fg, 0.22);

  return {
    id: slug,
    name: titleCase(slug),
    mode,
    background: bg,
    darkBackground: darkBg,
    darkerBackground: darkerBg,
    lighterBackground: lighterBg,
    selection,
    muted,
    foreground: fg,
    lightForeground: wb.muted || normHex(primary.dim_foreground) || mixHex(fg, bg, 0.25),
    darkForeground: normHex(bright.black) || mixHex(fg, bg, 0.48),
    brightForeground: normHex(bright.white) || fg,
    accent,
    red,
    yellow,
    orange,
    green,
    cyan,
    blue,
    magenta,
  };
}

function listOmarchySlugs() {
  try {
    return execFileSync('omarchy-theme-list', ['--folders'], { encoding: 'utf8' })
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);
  } catch {
    const slugs = new Set();
    for (const base of [USER_THEMES, SHARE_THEMES, SYS_THEMES]) {
      if (!fs.existsSync(base)) continue;
      for (const name of fs.readdirSync(base)) {
        const p = path.join(base, name);
        if (fs.statSync(p).isDirectory() && !fs.existsSync(path.join(p, 'hardware'))) slugs.add(name);
      }
    }
    return Array.from(slugs).sort();
  }
}

function findThemeDir(slug) {
  for (const base of [USER_THEMES, SHARE_THEMES, SYS_THEMES]) {
    const p = path.join(base, slug);
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) return p;
  }
  return null;
}

const EVERFOREST_LIGHT = {
  id: 'everforest-light',
  name: 'Everforest Light',
  mode: 'light',
  background: '#fdf6e3',
  darkBackground: '#f4f0d9',
  darkerBackground: '#e9e5cf',
  lighterBackground: '#efebd4',
  selection: '#d8dec6',
  muted: '#b9bfa9',
  foreground: '#4f5b62',
  lightForeground: '#66736b',
  darkForeground: '#7d8a7f',
  brightForeground: '#3c474d',
  accent: '#2f7fae',
  red: '#c9393c',
  yellow: '#a36200',
  orange: '#c85f1a',
  green: '#6f8a00',
  cyan: '#237a5a',
  blue: '#2f7fae',
  magenta: '#b8478f',
};

const slugs = listOmarchySlugs();
const themes = [];
for (const slug of slugs) {
  const dir = findThemeDir(slug);
  if (!dir) continue;
  themes.push(readThemeDir(slug, dir));
  if (slug === 'everforest') themes.push(EVERFOREST_LIGHT);
}
if (!themes.some((t) => t.id === 'everforest-light')) themes.push(EVERFOREST_LIGHT);

// Keep Everforest first (default), then Everforest Light, then the rest alphabetically.
themes.sort((a, b) => {
  const rank = (id) => (id === 'everforest' ? 0 : id === 'everforest-light' ? 1 : 2);
  return rank(a.id) - rank(b.id) || a.name.localeCompare(b.name);
});

const out = `/**
 * Bundled Omarchy system themes (generated by \`node tools/sync-omarchy-themes.js\`).
 * Offline-ready: no files or network URLs are fetched at runtime.
 */
export interface OmarchyThemePalette {
  readonly id: string;
  readonly name: string;
  readonly mode: 'dark' | 'light';
  readonly background: string;
  readonly darkBackground: string;
  readonly darkerBackground: string;
  readonly lighterBackground: string;
  readonly selection: string;
  readonly muted: string;
  readonly foreground: string;
  readonly lightForeground: string;
  readonly darkForeground: string;
  readonly brightForeground: string;
  readonly accent: string;
  readonly red: string;
  readonly yellow: string;
  readonly orange: string;
  readonly green: string;
  readonly cyan: string;
  readonly blue: string;
  readonly magenta: string;
}

export const OMARCHY_THEMES: readonly OmarchyThemePalette[] = ${JSON.stringify(themes, null, 2)} as const;
`;

fs.writeFileSync(OUT, out);
console.log(`Wrote ${themes.length} themes (${themes.filter((t) => t.mode === 'dark').length} dark, ${themes.filter((t) => t.mode === 'light').length} light) to ${path.relative(ROOT, OUT)}`);

function contrastRatio(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function ensureContrast(fg, bg, minRatio) {
  if (contrastRatio(fg, bg) >= minRatio) return fg;
  const target = luminance(bg) < 0.35 ? '#ffffff' : '#000000';
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(mixHex(fg, target, mid), bg) >= minRatio) hi = mid;
    else lo = mid;
  }
  return mixHex(fg, target, hi);
}

function bestTextOn(bg, darkPref, lightPref) {
  const cDark = contrastRatio(darkPref, bg);
  const cLight = contrastRatio(lightPref, bg);
  if (cDark >= cLight) return cDark >= 4.5 ? darkPref : '#000000';
  return cLight >= 4.5 ? lightPref : '#ffffff';
}

function buildStaticEntry(p) {
  const dark = p.mode === 'dark';
  let canvasBg;
  let themeColor;
  let ground;
  let raised;
  let sunk;
  let ink;
  let muted;
  let accent;

  if (p.id === 'everforest') {
    canvasBg = '#181d20';
    themeColor = '#21272c';
    ground = '#2d353b';
    raised = '#343f44';
    sunk = '#232a2e';
    ink = '#d3c6aa';
    muted = '#9da9a0';
    accent = '#7fbbb3';
  } else if (p.id === 'everforest-light') {
    canvasBg = '#efebd4';
    themeColor = '#fdf6e3';
    ground = '#fdf6e3';
    raised = '#f4f0d9';
    sunk = '#e9e5cf';
    ink = '#4f5b62';
    muted = '#66736b';
    accent = '#2f7fae';
  } else if (dark) {
    const inv = luminance(p.background) < luminance(p.darkBackground);
    canvasBg = inv ? p.background : p.darkerBackground;
    themeColor = inv ? mixHex(p.background, p.foreground, 0.04) : p.darkBackground;
    if (themeColor.toLowerCase() === canvasBg.toLowerCase()) themeColor = mixHex(canvasBg, p.foreground, 0.04);
    ground = inv ? mixHex(p.background, p.foreground, 0.08) : p.background;
    if (ground.toLowerCase() === themeColor.toLowerCase()) ground = mixHex(themeColor, p.foreground, 0.05);
    raised = p.lighterBackground;
    if (raised.toLowerCase() === ground.toLowerCase() || luminance(raised) <= luminance(ground)) {
      raised = mixHex(ground, p.foreground, 0.07);
    }
    sunk = themeColor;
    ink = p.foreground;
    muted = ensureContrast(
      p.lightForeground.toLowerCase() === ink.toLowerCase() ? mixHex(ink, ground, 0.25) : p.lightForeground,
      ground,
      4.5,
    );
    accent = ensureContrast(p.accent, ground, 3.2);
  } else {
    ground = p.background;
    themeColor = p.background;
    raised = p.darkBackground.toLowerCase() === ground.toLowerCase() ? mixHex(ground, p.foreground, 0.05) : p.darkBackground;
    sunk = p.darkerBackground.toLowerCase() === raised.toLowerCase() ? mixHex(ground, p.foreground, 0.11) : p.darkerBackground;
    canvasBg = p.lighterBackground.toLowerCase() !== ground.toLowerCase() && luminance(p.lighterBackground) > 0.7 ? p.lighterBackground : raised;
    ink = p.foreground;
    muted = ensureContrast(
      p.lightForeground.toLowerCase() === ink.toLowerCase() ? mixHex(ink, ground, 0.22) : p.lightForeground,
      ground,
      4.8,
    );
    accent = ensureContrast(p.accent, ground, 3.6);
  }

  const line = dark ? mixHex(ground, ink, 0.22) : mixHex(ground, ink, 0.2);
  const lineSoft = dark ? mixHex(ground, ink, 0.13) : mixHex(ground, ink, 0.11);
  const inkHi = ensureContrast(
    dark ? mixHex(p.brightForeground || ink, '#ffffff', 0.25) : mixHex(p.brightForeground || ink, '#000000', 0.25),
    ground,
    6,
  );
  const red = ensureContrast(p.red, ground, 3.5);
  const yellow = ensureContrast(p.yellow, ground, 3.5);
  const green = ensureContrast(p.green, ground, 3.5);
  const aqua = ensureContrast(p.cyan, ground, 3.5);
  const blue = ensureContrast(p.blue, ground, 3.5);
  const purple = ensureContrast(p.magenta, ground, 3.5);
  const accentFg = bestTextOn(accent, sunk, '#ffffff');
  const greenFg = bestTextOn(green, sunk, '#ffffff');

  return {
    id: p.id,
    name: p.name,
    mode: p.mode,
    canvasBg,
    themeColor,
    vars: {
      '--ground': ground,
      '--raised': raised,
      '--sunk': sunk,
      '--line': line,
      '--line-soft': lineSoft,
      '--ink': ink,
      '--ink-hi': inkHi,
      '--muted': muted,
      '--red': red,
      '--yellow': yellow,
      '--green': green,
      '--aqua': aqua,
      '--blue': blue,
      '--purple': purple,
      '--accent': accent,
      '--accent-fg': accentFg,
      '--green-fg': greenFg,
    },
  };
}

const staticThemes = themes.map(buildStaticEntry);
const syncScript = `/* Generated by tools/sync-omarchy-themes.js — offline theme runtime for standalone pages (/install, /why). */
(function () {
  var THEME_KEY = 'mjml-theme';
  var BG_KEY = 'mjml-theme-bg';
  var META_KEY = 'mjml-theme-meta';
  var LOOK_KEY = 'mahmail.look';
  var LOOKS = { classic: 1, glass: 1, tactile: 1, swiss: 1, terminal: 1, blender: 1, linear: 1, paper: 1 };
  var THEMES = ${JSON.stringify(staticThemes)};
  var BY_ID = {};
  for (var i = 0; i < THEMES.length; i++) BY_ID[THEMES[i].id] = THEMES[i];

  function resolveId(raw) {
    if (raw === 'light') return 'everforest-light';
    if (raw === 'dark' || !raw) return 'everforest';
    if (raw === 'system') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'everforest-light' : 'everforest';
    }
    return BY_ID[raw] ? raw : 'everforest';
  }

  function readId() {
    try { return resolveId(localStorage.getItem(THEME_KEY)); } catch (e) { return 'everforest'; }
  }

  function apply(id, persist) {
    var t = BY_ID[resolveId(id)] || THEMES[0];
    var root = document.documentElement;
    root.setAttribute('data-mjml-theme', t.mode);
    root.setAttribute('data-mjml-palette', t.id);
    root.style.colorScheme = t.mode;
    for (var k in t.vars) root.style.setProperty(k, t.vars[k]);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t.themeColor);
    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, t.id);
        localStorage.setItem(BG_KEY, t.canvasBg);
        localStorage.setItem(META_KEY, t.themeColor);
      } catch (e) {}
    }
    var labels = document.querySelectorAll('[data-theme-current]');
    for (var j = 0; j < labels.length; j++) labels[j].textContent = t.name;
    var dots = document.querySelectorAll('[data-theme-dot]');
    for (var d = 0; d < dots.length; d++) dots[d].style.background = t.vars['--accent'];
    return t;
  }

  function readLook() {
    try {
      var raw = localStorage.getItem(LOOK_KEY);
      return raw && LOOKS[raw] ? raw : 'classic';
    } catch (e) {
      return 'classic';
    }
  }

  function applyLook(id) {
    var resolved = id && LOOKS[id] ? id : 'classic';
    document.documentElement.setAttribute('data-mah-look', resolved);
    return resolved;
  }

  var active = apply(readId(), false);
  applyLook(readLook());

  window.addEventListener('storage', function (e) {
    if (e.key === THEME_KEY) active = apply(e.newValue, false);
    if (e.key === LOOK_KEY) applyLook(e.newValue);
  });

  function mountPicker(slot) {
    if (slot.dataset.mounted) return;
    slot.dataset.mounted = '1';
    if (!document.getElementById('mah-static-theme-css')) {
      var st = document.createElement('style');
      st.id = 'mah-static-theme-css';
      st.textContent =
        '.mah-tp-btn{display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 11px;border-radius:999px;border:1px solid var(--line);background:var(--raised);color:var(--ink);font:500 13px/1 var(--sans,system-ui,sans-serif);cursor:pointer;white-space:nowrap}' +
        '.mah-tp-btn:hover{border-color:var(--accent);color:var(--ink-hi)}' +
        '.mah-tp-dot{width:8px;height:8px;border-radius:50%;flex:none;background:var(--accent)}' +
        '.mah-tp-back{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.55)}' +
        '.mah-tp-box{width:min(560px,100%);max-height:min(580px,calc(100vh - 40px));display:flex;flex-direction:column;border-radius:12px;overflow:hidden;background:var(--ground);color:var(--ink);border:1px solid var(--line);box-shadow:0 20px 50px rgba(0,0,0,.45);font:13px/1.4 var(--sans,system-ui,sans-serif)}' +
        '.mah-tp-head{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid var(--line-soft)}' +
        '.mah-tp-head b{font-size:14px;color:var(--ink-hi)}' +
        '.mah-tp-head input{flex:1;min-width:120px;height:30px;padding:0 10px;border-radius:7px;border:1px solid var(--line);background:var(--sunk);color:var(--ink-hi);font:inherit;outline:none}' +
        '.mah-tp-head input:focus{border-color:var(--accent)}' +
        '.mah-tp-head button{border:0;background:none;color:var(--muted);font-size:18px;line-height:1;padding:4px 8px;border-radius:6px;cursor:pointer}' +
        '.mah-tp-head button:hover{color:var(--ink-hi);background:var(--raised)}' +
        '.mah-tp-grid{flex:1;overflow:auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:12px 16px 16px;align-content:start}' +
        '.mah-tp-card{display:flex;flex-direction:column;gap:7px;padding:9px 10px;border-radius:8px;border:1.5px solid var(--line-soft);background:var(--raised);color:var(--ink);text-align:left;cursor:pointer;font:inherit}' +
        '.mah-tp-card:hover,.mah-tp-card[data-sel="1"]{border-color:var(--accent)}' +
        '.mah-tp-sw{display:flex;height:20px;border-radius:4px;overflow:hidden;border:1px solid rgba(128,128,128,.22)}' +
        '.mah-tp-sw i{flex:1;display:block}' +
        '.mah-tp-meta{display:flex;align-items:center;justify-content:space-between;gap:6px}' +
        '.mah-tp-meta strong{color:var(--ink-hi);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '.mah-tp-meta span{color:var(--muted);font-size:11px}' +
        '@media(max-width:520px){.mah-tp-grid{grid-template-columns:1fr}}';
      document.head.appendChild(st);
    }
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mah-tp-btn';
    btn.setAttribute('aria-label', 'Change theme');
    var dot = document.createElement('span');
    dot.className = 'mah-tp-dot';
    dot.setAttribute('data-theme-dot', '');
    dot.style.background = active.vars['--accent'];
    var lbl = document.createElement('span');
    lbl.setAttribute('data-theme-current', '');
    lbl.textContent = active.name;
    btn.appendChild(dot);
    btn.appendChild(lbl);
    btn.addEventListener('click', openModal);
    slot.appendChild(btn);
  }

  function openModal() {
    var initial = readId();
    var committed = false;
    var back = document.createElement('div');
    back.className = 'mah-tp-back';
    var box = document.createElement('div');
    box.className = 'mah-tp-box';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Choose theme');

    var head = document.createElement('div');
    head.className = 'mah-tp-head';
    var b = document.createElement('b');
    b.textContent = 'Theme';
    var inp = document.createElement('input');
    inp.type = 'search';
    inp.placeholder = 'Search ' + THEMES.length + ' themes…';
    inp.setAttribute('aria-label', 'Search themes');
    var x = document.createElement('button');
    x.type = 'button';
    x.textContent = '×';
    x.setAttribute('aria-label', 'Close');
    head.appendChild(b);
    head.appendChild(inp);
    head.appendChild(x);

    var grid = document.createElement('div');
    grid.className = 'mah-tp-grid';

    function close() {
      document.removeEventListener('keydown', onKey, true);
      back.remove();
      if (!committed) active = apply(initial, false);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    }

    function render(q) {
      grid.innerHTML = '';
      var needle = (q || '').trim().toLowerCase();
      for (var i = 0; i < THEMES.length; i++) {
        (function (t) {
          if (needle && t.name.toLowerCase().indexOf(needle) === -1 && t.id.indexOf(needle) === -1 && t.mode.indexOf(needle) === -1) return;
          var card = document.createElement('button');
          card.type = 'button';
          card.className = 'mah-tp-card';
          if (t.id === initial) card.setAttribute('data-sel', '1');
          var sw = document.createElement('span');
          sw.className = 'mah-tp-sw';
          [t.vars['--sunk'], t.vars['--ground'], t.vars['--raised'], t.vars['--accent'], t.vars['--green']].forEach(function (c) {
            var seg = document.createElement('i');
            seg.style.background = c;
            sw.appendChild(seg);
          });
          var meta = document.createElement('span');
          meta.className = 'mah-tp-meta';
          var nm = document.createElement('strong');
          nm.textContent = t.name;
          var md = document.createElement('span');
          md.textContent = t.mode === 'dark' ? 'Dark' : 'Light';
          meta.appendChild(nm);
          meta.appendChild(md);
          card.appendChild(sw);
          card.appendChild(meta);
          card.addEventListener('pointerenter', function () { apply(t.id, false); });
          card.addEventListener('focus', function () { apply(t.id, false); });
          card.addEventListener('click', function () {
            committed = true;
            active = apply(t.id, true);
            close();
          });
          grid.appendChild(card);
        })(THEMES[i]);
      }
    }

    inp.addEventListener('input', function () { render(inp.value); });
    x.addEventListener('click', close);
    back.addEventListener('mousedown', function (e) { if (e.target === back) close(); });
    document.addEventListener('keydown', onKey, true);

    box.appendChild(head);
    box.appendChild(grid);
    back.appendChild(box);
    render('');
    document.body.appendChild(back);
    setTimeout(function () { inp.focus(); });
  }

  function initPickers() {
    var slots = document.querySelectorAll('[data-theme-picker]');
    for (var i = 0; i < slots.length; i++) mountPicker(slots[i]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPickers);
  else initPickers();

  window.mahThemeSync = { themes: THEMES, apply: apply, open: openModal };
})();
`;

fs.writeFileSync(SYNC_OUT, syncScript);
console.log(`Wrote standalone theme sync (${(Buffer.byteLength(syncScript) / 1024).toFixed(1)} KB) to ${path.relative(ROOT, SYNC_OUT)}`);
