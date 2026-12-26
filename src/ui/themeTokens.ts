/**
 * Pure color derivation from an Omarchy palette to mahMail's CSS tokens,
 * Monaco theme, and standalone static page
 * tokens (`/why`, `/install`).
 *
 * Everforest (dark) and Everforest Light keep their exact hand-tuned tokens;
 * every other Omarchy theme derives contrast-checked tokens automatically.
 */
import { OMARCHY_THEMES, OmarchyThemePalette } from './themesData';

export { OMARCHY_THEMES };
export type { OmarchyThemePalette };

export interface ResolvedThemeTokens {
  readonly id: string;
  readonly name: string;
  readonly mode: 'dark' | 'light';
  /** Main app `--mj-*` CSS variables. */
  readonly vars: Record<string, string>;
  /** Standalone static page (`/why`, `/install`) CSS variables. */
  readonly pageVars: Record<string, string>;
  /** Key preview swatches for the Theme Picker UI: [canvas, bg, surface, fg, accent, danger, warn, success]. */
  readonly swatches: readonly [string, string, string, string, string, string, string, string];
  /** Pre-boot canvas background and `<meta name="theme-color">`. */
  readonly canvasBg: string;
  readonly themeColor: string;
}

/* ---------------- color math ---------------- */

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace(/^#/, '').trim();
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mixHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.round(alpha * 1000) / 1000;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function hexAlpha(hex: string, alpha: number): string {
  const clean = hex.replace(/^#/, '').slice(0, 6);
  const aa = Math.max(0, Math.min(255, Math.round(alpha * 255))).toString(16).padStart(2, '0');
  return `#${clean}${aa}`;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** Pick dark or light text for highest contrast against `bg`. */
export function bestTextOn(bg: string, darkPref = '#14171a', lightPref = '#ffffff'): string {
  const cDark = contrastRatio(darkPref, bg);
  const cLight = contrastRatio(lightPref, bg);
  if (cDark >= cLight) return cDark >= 4.5 ? darkPref : '#000000';
  return cLight >= 4.5 ? lightPref : '#ffffff';
}

/** Nudge `fg` away from `bg` until contrast meets `minRatio` (preserving hue). */
export function ensureContrast(fg: string, bg: string, minRatio: number): string {
  if (contrastRatio(fg, bg) >= minRatio) return fg;
  const target = relativeLuminance(bg) < 0.35 ? '#ffffff' : '#000000';
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(mixHex(fg, target, mid), bg) >= minRatio) hi = mid;
    else lo = mid;
  }
  return mixHex(fg, target, hi);
}

/* ---------------- exact Everforest overrides ---------------- */

const EVERFOREST_DARK_VARS: Record<string, string> = {
  '--mj-bg': '#21272c',
  '--mj-bg-2': '#2d353b',
  '--mj-bg-3': '#3d484d',
  '--mj-canvas': '#181d20',
  '--mj-fg': '#d3c6aa',
  '--mj-fg-2': '#9da9a0',
  '--mj-fg-3': '#7a8478',
  '--mj-line': 'rgba(211, 198, 170, 0.07)',
  '--mj-line-2': 'rgba(211, 198, 170, 0.14)',
  '--mj-hover': 'rgba(211, 198, 170, 0.05)',
  '--mj-active': 'rgba(211, 198, 170, 0.09)',
  '--mj-input': '#2d353b',
  '--mj-input-hover': '#343f44',
  '--mj-thumb': '#475258',
  '--mj-accent': '#7fbbb3',
  '--mj-accent-2': '#93c9c1',
  '--mj-accent-fg': '#1e2326',
  '--mj-accent-soft': 'rgba(127, 187, 179, 0.15)',
  '--mj-accent-soft-2': 'rgba(127, 187, 179, 0.3)',
  '--mj-override': '#d699b6',
  '--mj-override-soft': 'rgba(214, 153, 182, 0.16)',
  '--mj-warn': '#dbbc7f',
  '--mj-danger': '#e67e80',
  '--mj-success': '#a7c080',
  '--mj-shadow': '0 0 0 1px rgba(211, 198, 170, 0.08), 0 8px 20px rgba(0, 0, 0, 0.4), 0 24px 48px -12px rgba(0, 0, 0, 0.55)',
  '--mj-frame-shadow': '0 0 0 1px rgba(211, 198, 170, 0.06), 0 2px 6px rgba(0, 0, 0, 0.3), 0 30px 80px -20px rgba(0, 0, 0, 0.8)',
  '--mj-dot': 'rgba(211, 198, 170, 0.06)',
  '--mj-scroll': 'rgba(211, 198, 170, 0.16)',
  '--mj-grip': '#5d6a66',
  '--mj-grip-border': 'rgba(211, 198, 170, 0.22)',
  '--mj-pad': '#83c092',
  '--mj-pad-fg': '#1e2326',
  '--mj-pad-fill': 'rgba(131, 192, 146, 0.2)',
  '--mj-pad-hatch': 'rgba(131, 192, 146, 0.2)',
  '--mj-margin': '#dbbc7f',
  '--mj-margin-fg': '#1e2326',
  '--mj-margin-fill': 'rgba(219, 188, 127, 0.2)',
  '--mj-margin-hatch': 'rgba(219, 188, 127, 0.2)',
  '--mj-measure': '#c93a62',
  '--mj-measure-fg': '#ffffff',
  '--mj-code-bg': '#1e2326',
  '--mj-code-sel': '#4b6a6e',
  '--mj-tip-bg': '#1e2326',
  '--mj-tip-fg': '#d3c6aa',
};

const EVERFOREST_LIGHT_VARS: Record<string, string> = {
  '--mj-bg': '#fdf6e3',
  '--mj-bg-2': '#f4f0d9',
  '--mj-bg-3': '#e9e5cf',
  '--mj-canvas': '#efebd4',
  '--mj-fg': '#4f5b62',
  '--mj-fg-2': '#66736b',
  '--mj-fg-3': '#7d8a7f',
  '--mj-line': 'rgba(92, 106, 114, 0.12)',
  '--mj-line-2': 'rgba(92, 106, 114, 0.22)',
  '--mj-hover': 'rgba(92, 106, 114, 0.06)',
  '--mj-active': 'rgba(92, 106, 114, 0.11)',
  '--mj-input': '#f4f0d9',
  '--mj-input-hover': '#efebd4',
  '--mj-thumb': '#fffbef',
  '--mj-accent': '#2f7fae',
  '--mj-accent-2': '#286f99',
  '--mj-accent-fg': '#ffffff',
  '--mj-accent-soft': 'rgba(58, 148, 197, 0.13)',
  '--mj-accent-soft-2': 'rgba(58, 148, 197, 0.28)',
  '--mj-override': '#b8478f',
  '--mj-override-soft': 'rgba(223, 105, 186, 0.14)',
  '--mj-warn': '#a36200',
  '--mj-danger': '#c9393c',
  '--mj-success': '#6f8a00',
  '--mj-shadow': '0 0 0 1px rgba(92, 106, 114, 0.1), 0 6px 16px rgba(92, 80, 50, 0.12), 0 18px 40px -12px rgba(92, 80, 50, 0.18)',
  '--mj-frame-shadow': '0 0 0 1px rgba(92, 106, 114, 0.1), 0 4px 18px rgba(92, 80, 50, 0.1)',
  '--mj-dot': 'rgba(92, 106, 114, 0.08)',
  '--mj-scroll': 'rgba(92, 106, 114, 0.25)',
  '--mj-grip': '#fffbef',
  '--mj-grip-border': 'rgba(92, 106, 114, 0.5)',
  '--mj-pad': '#237a5a',
  '--mj-pad-fg': '#ffffff',
  '--mj-pad-fill': 'rgba(53, 167, 124, 0.16)',
  '--mj-pad-hatch': 'rgba(35, 122, 90, 0.16)',
  '--mj-margin': '#8f5b00',
  '--mj-margin-fg': '#ffffff',
  '--mj-margin-fill': 'rgba(223, 160, 0, 0.16)',
  '--mj-margin-hatch': 'rgba(143, 91, 0, 0.14)',
  '--mj-measure': '#c93a62',
  '--mj-measure-fg': '#ffffff',
  '--mj-code-bg': '#fdf6e3',
  '--mj-code-sel': '#c6dccd',
  '--mj-tip-bg': '#2d353b',
  '--mj-tip-fg': '#ece6d3',
};

/* ---------------- derivation ---------------- */

function diffVars(vars: Record<string, string>, p: OmarchyThemePalette): Record<string, string> {
  // Code is small text: every syntax color reads at 4.5:1, whatever the palette (light ones are pale).
  const onCode = (hex: string) => ensureContrast(hex, vars['--mj-code-bg'], 4.5);
  const red = onCode(p.red);
  const yellow = onCode(p.yellow);
  const orange = onCode(p.orange);
  const green = onCode(p.green);
  const cyan = onCode(p.cyan);
  const blue = onCode(p.blue);
  const magenta = onCode(p.magenta);
  return {
    '--mj-red': red,
    '--mj-yellow': yellow,
    '--mj-orange': orange,
    '--mj-green': green,
    '--mj-cyan': cyan,
    '--mj-blue': blue,
    '--mj-magenta': magenta,
  };
}

function pageVarsFor(vars: Record<string, string>, p: OmarchyThemePalette): Record<string, string> {
  const dark = p.mode === 'dark';
  const ground = dark ? vars['--mj-bg-2'] : vars['--mj-bg'];
  const raised = dark ? vars['--mj-input-hover'] : vars['--mj-bg-2'];
  const sunk = dark ? vars['--mj-bg'] : vars['--mj-bg-3'];
  const line = dark ? mixHex(ground, vars['--mj-fg'], 0.22) : mixHex(ground, vars['--mj-fg'], 0.2);
  const lineSoft = dark ? mixHex(ground, vars['--mj-fg'], 0.13) : mixHex(ground, vars['--mj-fg'], 0.11);
  const ink = vars['--mj-fg'];
  const inkHi = dark ? mixHex(p.brightForeground || ink, '#ffffff', 0.25) : mixHex(p.brightForeground || ink, '#000000', 0.25);
  return {
    '--ground': ground,
    '--raised': raised,
    '--sunk': sunk,
    '--line': line,
    '--line-soft': lineSoft,
    '--ink': ink,
    '--ink-hi': ensureContrast(inkHi, ground, 6),
    '--muted': vars['--mj-fg-2'],
    '--red': ensureContrast(p.red, ground, 3.5),
    '--yellow': ensureContrast(p.yellow, ground, 3.5),
    '--green': ensureContrast(p.green, ground, 3.5),
    '--aqua': ensureContrast(p.cyan, ground, 3.5),
    '--blue': ensureContrast(p.blue, ground, 3.5),
    '--purple': ensureContrast(p.magenta, ground, 3.5),
    '--accent': vars['--mj-accent'],
    '--accent-fg': vars['--mj-accent-fg'],
    '--page-scheme': p.mode,
  };
}

export function deriveThemeTokens(p: OmarchyThemePalette): ResolvedThemeTokens {
  let core: Record<string, string>;

  if (p.id === 'everforest') {
    core = { ...EVERFOREST_DARK_VARS };
  } else if (p.id === 'everforest-light') {
    core = { ...EVERFOREST_LIGHT_VARS };
  } else if (p.mode === 'dark') {
    const fg = p.foreground;
    // Handle pure-black themes (e.g. Vantablack where background=#000000 < darkBackground)
    const invertedBlack = relativeLuminance(p.background) < relativeLuminance(p.darkBackground);
    const canvas = invertedBlack ? p.background : p.darkerBackground;
    let bg = invertedBlack ? mixHex(p.background, fg, 0.04) : p.darkBackground;
    if (bg.toLowerCase() === canvas.toLowerCase()) bg = mixHex(canvas, fg, 0.04);
    let bg2 = invertedBlack ? mixHex(p.background, fg, 0.08) : p.background;
    if (bg2.toLowerCase() === bg.toLowerCase()) bg2 = mixHex(bg, fg, 0.05);
    let inputHover = p.lighterBackground;
    if (inputHover.toLowerCase() === bg2.toLowerCase() || relativeLuminance(inputHover) <= relativeLuminance(bg2)) {
      inputHover = mixHex(bg2, fg, 0.07);
    }
    let bg3 = p.selection;
    if (bg3.toLowerCase() === bg2.toLowerCase() || bg3.toLowerCase() === bg.toLowerCase()) {
      bg3 = mixHex(bg2, fg, 0.13);
    }
    let thumb = p.muted;
    if (thumb.toLowerCase() === bg3.toLowerCase() || thumb.toLowerCase() === bg2.toLowerCase()) {
      thumb = mixHex(bg3, fg, 0.12);
    }
    const fg2 = ensureContrast(
      p.lightForeground.toLowerCase() === fg.toLowerCase() ? mixHex(fg, bg, 0.25) : p.lightForeground,
      bg,
      4.5,
    );
    const fg3 = ensureContrast(
      contrastRatio(p.darkForeground, bg) >= 2.8 ? p.darkForeground : mixHex(fg, bg, 0.45),
      bg,
      3.1,
    );
    const accent = ensureContrast(p.accent, bg, 3.2);
    const accent2 = mixHex(accent, '#ffffff', 0.14);
    const accentFg = bestTextOn(accent, canvas, '#ffffff');
    const override = ensureContrast(p.magenta, bg, 3.2);
    const warn = ensureContrast(p.yellow, bg, 3.5);
    const danger = ensureContrast(p.red, bg, 3.5);
    const success = ensureContrast(p.green, bg, 3.5);
    const pad = ensureContrast(p.cyan, bg, 3.2);
    const codeBg = mixHex(bg, canvas, 0.35);
    const codeSel = mixHex(bg3, accent, 0.25);

    core = {
      '--mj-bg': bg,
      '--mj-bg-2': bg2,
      '--mj-bg-3': bg3,
      '--mj-canvas': canvas,
      '--mj-fg': fg,
      '--mj-fg-2': fg2,
      '--mj-fg-3': fg3,
      '--mj-line': rgba(fg, 0.08),
      '--mj-line-2': rgba(fg, 0.16),
      '--mj-hover': rgba(fg, 0.06),
      '--mj-active': rgba(fg, 0.11),
      '--mj-input': bg2,
      '--mj-input-hover': inputHover,
      '--mj-thumb': thumb,
      '--mj-accent': accent,
      '--mj-accent-2': accent2,
      '--mj-accent-fg': accentFg,
      '--mj-accent-soft': rgba(accent, 0.16),
      '--mj-accent-soft-2': rgba(accent, 0.32),
      '--mj-override': override,
      '--mj-override-soft': rgba(override, 0.16),
      '--mj-warn': warn,
      '--mj-danger': danger,
      '--mj-success': success,
      '--mj-shadow': `0 0 0 1px ${rgba(fg, 0.09)}, 0 8px 20px rgba(0, 0, 0, 0.42), 0 24px 48px -12px rgba(0, 0, 0, 0.58)`,
      '--mj-frame-shadow': `0 0 0 1px ${rgba(fg, 0.07)}, 0 2px 6px rgba(0, 0, 0, 0.32), 0 30px 80px -20px rgba(0, 0, 0, 0.8)`,
      '--mj-dot': rgba(fg, 0.06),
      '--mj-scroll': rgba(fg, 0.18),
      '--mj-grip': mixHex(bg3, fg, 0.22),
      '--mj-grip-border': rgba(fg, 0.22),
      '--mj-pad': pad,
      '--mj-pad-fg': bestTextOn(pad, canvas, '#ffffff'),
      '--mj-pad-fill': rgba(pad, 0.2),
      '--mj-pad-hatch': rgba(pad, 0.2),
      '--mj-margin': warn,
      '--mj-margin-fg': bestTextOn(warn, canvas, '#ffffff'),
      '--mj-margin-fill': rgba(warn, 0.2),
      '--mj-margin-hatch': rgba(warn, 0.2),
      '--mj-measure': '#c93a62',
      '--mj-measure-fg': '#ffffff',
      '--mj-code-bg': codeBg,
      '--mj-code-sel': codeSel,
      '--mj-tip-bg': mixHex(canvas, bg, 0.4),
      '--mj-tip-fg': fg,
    };
  } else {
    // Light theme derivation (matching Everforest Light's clean layered elevation)
    const fg = p.foreground;
    const bg = p.background;
    let bg2 = p.darkBackground;
    if (bg2.toLowerCase() === bg.toLowerCase()) bg2 = mixHex(bg, fg, 0.05);
    let bg3 = p.darkerBackground;
    if (bg3.toLowerCase() === bg2.toLowerCase()) bg3 = mixHex(bg, fg, 0.11);
    const canvas =
      p.lighterBackground.toLowerCase() !== bg.toLowerCase() &&
      relativeLuminance(p.lighterBackground) > 0.7
        ? p.lighterBackground
        : bg2;
    const inputHover = mixHex(bg2, bg3, 0.55);
    const thumb = mixHex(bg, '#ffffff', 0.7);
    const fg2 = ensureContrast(
      p.lightForeground.toLowerCase() === fg.toLowerCase() ? mixHex(fg, bg, 0.22) : p.lightForeground,
      bg,
      4.8,
    );
    const fg3 = ensureContrast(
      contrastRatio(p.darkForeground, bg) >= 3.2 ? p.darkForeground : mixHex(fg, bg, 0.42),
      bg,
      3.3,
    );
    const accent = ensureContrast(p.accent, bg, 3.6);
    const accent2 = mixHex(accent, '#000000', 0.14);
    const accentFg = bestTextOn(accent, '#14171a', '#ffffff');
    const override = ensureContrast(p.magenta, bg, 3.5);
    const warn = ensureContrast(p.yellow, bg, 3.5);
    const danger = ensureContrast(p.red, bg, 3.8);
    const success = ensureContrast(p.green, bg, 3.5);
    const pad = ensureContrast(p.cyan, bg, 3.5);
    const codeBg = bg;
    const codeSel = mixHex(bg, accent, 0.2);

    core = {
      '--mj-bg': bg,
      '--mj-bg-2': bg2,
      '--mj-bg-3': bg3,
      '--mj-canvas': canvas,
      '--mj-fg': fg,
      '--mj-fg-2': fg2,
      '--mj-fg-3': fg3,
      '--mj-line': rgba(fg, 0.12),
      '--mj-line-2': rgba(fg, 0.22),
      '--mj-hover': rgba(fg, 0.06),
      '--mj-active': rgba(fg, 0.11),
      '--mj-input': bg2,
      '--mj-input-hover': inputHover,
      '--mj-thumb': thumb,
      '--mj-accent': accent,
      '--mj-accent-2': accent2,
      '--mj-accent-fg': accentFg,
      '--mj-accent-soft': rgba(accent, 0.13),
      '--mj-accent-soft-2': rgba(accent, 0.26),
      '--mj-override': override,
      '--mj-override-soft': rgba(override, 0.14),
      '--mj-warn': warn,
      '--mj-danger': danger,
      '--mj-success': success,
      '--mj-shadow': `0 0 0 1px ${rgba(fg, 0.1)}, 0 6px 16px ${rgba(fg, 0.12)}, 0 18px 40px -12px ${rgba(fg, 0.18)}`,
      '--mj-frame-shadow': `0 0 0 1px ${rgba(fg, 0.1)}, 0 4px 18px ${rgba(fg, 0.1)}`,
      '--mj-dot': rgba(fg, 0.08),
      '--mj-scroll': rgba(fg, 0.24),
      '--mj-grip': thumb,
      '--mj-grip-border': rgba(fg, 0.45),
      '--mj-pad': pad,
      '--mj-pad-fg': bestTextOn(pad, '#14171a', '#ffffff'),
      '--mj-pad-fill': rgba(pad, 0.16),
      '--mj-pad-hatch': rgba(pad, 0.16),
      '--mj-margin': warn,
      '--mj-margin-fg': bestTextOn(warn, '#14171a', '#ffffff'),
      '--mj-margin-fill': rgba(warn, 0.16),
      '--mj-margin-hatch': rgba(warn, 0.14),
      '--mj-measure': '#c93a62',
      '--mj-measure-fg': '#ffffff',
      '--mj-code-bg': codeBg,
      '--mj-code-sel': codeSel,
      '--mj-tip-bg': fg,
      '--mj-tip-fg': bg,
    };
  }

  // Two text strengths under the main one, and both read as small text on every
  // surface they sit on (the panel, its fields, the canvas around the email).
  for (const surface of [core['--mj-bg'], core['--mj-bg-2'], core['--mj-canvas']]) {
    core['--mj-fg-3'] = ensureContrast(core['--mj-fg-3'], surface, 4.5);
    core['--mj-fg-2'] = ensureContrast(core['--mj-fg-2'], surface, 5.6);
  }

  const vars: Record<string, string> = { ...core, ...diffVars(core, p) };
  const pageVars = pageVarsFor(vars, p);

  return {
    id: p.id,
    name: p.name,
    mode: p.mode,
    vars,
    pageVars,
    swatches: [
      vars['--mj-canvas'],
      vars['--mj-bg'],
      vars['--mj-bg-2'],
      vars['--mj-fg'],
      vars['--mj-accent'],
      vars['--mj-danger'],
      vars['--mj-warn'],
      vars['--mj-success'],
    ],
    canvasBg: vars['--mj-canvas'],
    themeColor: vars['--mj-bg'],
  };
}

const cache = new Map<string, ResolvedThemeTokens>();

export function getThemePalette(id: string): OmarchyThemePalette | undefined {
  return OMARCHY_THEMES.find((t) => t.id === id);
}

export function getThemeTokens(id: string): ResolvedThemeTokens {
  let hit = cache.get(id);
  if (hit) return hit;
  const p = getThemePalette(id) ?? OMARCHY_THEMES[0];
  hit = deriveThemeTokens(p);
  cache.set(p.id, hit);
  return hit;
}

export function allThemeTokens(): ResolvedThemeTokens[] {
  return OMARCHY_THEMES.map((p) => getThemeTokens(p.id));
}

/** Serialize a theme's CSS custom properties into a declaration block. */
export function themeCssDeclarations(tokens: ResolvedThemeTokens): string {
  const lines = Object.entries(tokens.vars).map(([k, v]) => `  ${k}: ${v};`);
  lines.push(`  color-scheme: ${tokens.mode};`);
  return lines.join('\n');
}

/** Build a Monaco `IStandaloneThemeData` for any Omarchy theme. */
export function buildMonacoThemeData(id: string) {
  const p = getThemePalette(id) ?? OMARCHY_THEMES[0];
  const t = getThemeTokens(p.id);
  const strip = (hex: string) => hex.replace(/^#/, '');
  const dark = t.mode === 'dark';
  const bg = t.vars['--mj-code-bg'];
  const fg = t.vars['--mj-fg'];
  const fg2 = t.vars['--mj-fg-2'];
  const fg3 = t.vars['--mj-fg-3'];
  const red = t.vars['--mj-red'];
  const yellow = t.vars['--mj-yellow'];
  const orange = t.vars['--mj-orange'];
  const green = t.vars['--mj-green'];
  const cyan = t.vars['--mj-cyan'];
  const blue = t.vars['--mj-blue'];
  const magenta = t.vars['--mj-magenta'];
  const vmMuted = mixHex(magenta, fg3, 0.5);

  return {
    base: dark ? ('vs-dark' as const) : ('vs' as const),
    // Never inherit: VS Code's own rules are more specific than ours (`attribute.value.html`,
    // `metatag.html`, `attribute.value.number.css`…) and would win over the palette.
    inherit: false,
    rules: [
      { token: '', foreground: strip(fg), background: strip(bg) },
      { token: 'comment', foreground: strip(fg3), fontStyle: 'italic' },
      { token: 'invalid', foreground: strip(t.vars['--mj-danger']) },
      { token: 'emphasis', fontStyle: 'italic' },
      { token: 'strong', fontStyle: 'bold' },
      // Markup
      { token: 'tag', foreground: strip(red) },
      { token: 'metatag', foreground: strip(magenta) },
      { token: 'metatag.content', foreground: strip(yellow) },
      { token: 'attribute.name', foreground: strip(yellow) },
      { token: 'attribute.value', foreground: strip(green) },
      { token: 'delimiter', foreground: strip(fg3) },
      // CSS / SCSS
      { token: 'attribute.value.number', foreground: strip(orange) },
      { token: 'attribute.value.unit', foreground: strip(orange) },
      { token: 'attribute.value.hex', foreground: strip(cyan) },
      { token: 'meta', foreground: strip(magenta) },
      // Scripts, JSON, `.mah` styles
      { token: 'string', foreground: strip(green) },
      { token: 'string.escape', foreground: strip(cyan) },
      { token: 'string.key', foreground: strip(yellow) },
      { token: 'keyword', foreground: strip(magenta) },
      { token: 'keyword.json', foreground: strip(orange) },
      { token: 'number', foreground: strip(orange) },
      { token: 'number.hex', foreground: strip(cyan) },
      { token: 'constant', foreground: strip(orange) },
      { token: 'regexp', foreground: strip(cyan) },
      { token: 'type', foreground: strip(blue) },
      { token: 'variable', foreground: strip(cyan) },
      { token: 'predefined', foreground: strip(blue) },
      { token: 'annotation', foreground: strip(blue) },
      { token: 'operator', foreground: strip(fg2) },
      { token: 'key', foreground: strip(yellow) },
      // Velocity
      { token: 'keyword.vtl', foreground: strip(magenta), fontStyle: 'bold' },
      { token: 'variable.vtl', foreground: strip(cyan) },
      { token: 'comment.vtl', foreground: strip(fg3), fontStyle: 'italic' },
      { token: 'comment.vm', foreground: strip(vmMuted), fontStyle: '' },
      { token: 'comment.vm.keyword', foreground: strip(magenta), fontStyle: 'bold' },
      { token: 'comment.vm.set', foreground: strip(orange), fontStyle: 'bold' },
      { token: 'comment.vm.variable', foreground: strip(cyan), fontStyle: '' },
      { token: 'comment.vm.string', foreground: strip(yellow), fontStyle: '' },
      { token: 'comment.vm.number', foreground: strip(orange), fontStyle: '' },
      { token: 'comment.vm.operator', foreground: strip(blue), fontStyle: '' },
      { token: 'comment.vm.punct', foreground: strip(fg2), fontStyle: '' },
      { token: 'comment.vm.ident', foreground: strip(fg), fontStyle: '' },
      { token: 'comment.vm.note', foreground: strip(fg3), fontStyle: 'italic' },
    ],
    colors: {
      'editor.background': bg,
      'editor.foreground': fg,
      // Bracket pairs, by depth (Monaco's defaults are gold / pink / blue).
      'editorBracketHighlight.foreground1': yellow,
      'editorBracketHighlight.foreground2': magenta,
      'editorBracketHighlight.foreground3': blue,
      'editorBracketHighlight.unexpectedBracket.foreground': t.vars['--mj-danger'],
      'editorLink.activeForeground': t.vars['--mj-accent'],
      'editorLineNumber.foreground': dark ? mixHex(bg, fg, 0.3) : mixHex(bg, fg, 0.32),
      'editorLineNumber.activeForeground': fg2,
      'editor.lineHighlightBackground': hexAlpha(t.vars['--mj-bg-2'], 0.5),
      'editor.lineHighlightBorder': '#00000000',
      'editor.selectionBackground': t.vars['--mj-code-sel'],
      'editor.inactiveSelectionBackground': mixHex(t.vars['--mj-code-sel'], bg, 0.35),
      'editor.selectionHighlightBackground': hexAlpha(t.vars['--mj-code-sel'], 0.45),
      'editor.wordHighlightBackground': hexAlpha(t.vars['--mj-bg-3'], 0.65),
      'editorError.foreground': t.vars['--mj-danger'],
      'editorWarning.foreground': t.vars['--mj-warn'],
      'editorOverviewRuler.errorForeground': t.vars['--mj-danger'],
      'editorOverviewRuler.warningForeground': t.vars['--mj-warn'],
      'editorCursor.foreground': fg,
      'editorIndentGuide.background1': t.vars['--mj-bg-2'],
      'editorIndentGuide.activeBackground1': t.vars['--mj-bg-3'],
      'editorWhitespace.foreground': t.vars['--mj-bg-3'],
      'editorGutter.background': bg,
      'scrollbarSlider.background': hexAlpha(fg, 0.14),
      'scrollbarSlider.hoverBackground': hexAlpha(fg, 0.22),
      'editorWidget.background': t.vars['--mj-bg-2'],
      'editorWidget.border': t.vars['--mj-bg-3'],
      // Every use of a name (Shift+F12)
      'peekView.border': t.vars['--mj-accent'],
      'peekViewTitle.background': t.vars['--mj-bg-2'],
      'peekViewTitleLabel.foreground': fg,
      'peekViewTitleDescription.foreground': fg2,
      'peekViewEditor.background': t.vars['--mj-bg'],
      'peekViewEditorGutter.background': t.vars['--mj-bg'],
      'peekViewEditor.matchHighlightBackground': hexAlpha(yellow, 0.25),
      'peekViewResult.background': t.vars['--mj-bg-2'],
      'peekViewResult.fileForeground': fg,
      'peekViewResult.lineForeground': fg2,
      'peekViewResult.matchHighlightBackground': hexAlpha(yellow, 0.25),
      'peekViewResult.selectionBackground': hexAlpha(t.vars['--mj-accent'], 0.22),
      'peekViewResult.selectionForeground': fg,
      // Changes between two versions
      'diffEditor.insertedLineBackground': hexAlpha(t.vars['--mj-success'], 0.1),
      'diffEditor.removedLineBackground': hexAlpha(t.vars['--mj-danger'], 0.1),
      'diffEditor.insertedTextBackground': hexAlpha(t.vars['--mj-success'], 0.16),
      'diffEditor.removedTextBackground': hexAlpha(t.vars['--mj-danger'], 0.2),
      'diffEditorGutter.insertedLineBackground': hexAlpha(t.vars['--mj-success'], 0.16),
      'diffEditorGutter.removedLineBackground': hexAlpha(t.vars['--mj-danger'], 0.16),
      'diffEditorOverview.insertedForeground': hexAlpha(t.vars['--mj-success'], 0.7),
      'diffEditorOverview.removedForeground': hexAlpha(t.vars['--mj-danger'], 0.7),
      'diffEditor.diagonalFill': hexAlpha(fg, 0.07),
      'diffEditor.border': mixHex(bg, fg, 0.12),
      'diffEditor.unchangedRegionBackground': t.vars['--mj-bg'],
      'diffEditor.unchangedRegionForeground': fg2,
      'diffEditor.unchangedRegionShadow': '#00000000',
      'diffEditor.unchangedCodeBackground': '#00000000',
    },
  };
}

/**
 * Map an Omarchy theme to Chrome DevTools' (`chii`) CSS custom properties
 * (`--sys-color-*`, `--color-*`, syntax tokens, scrollbars). Setting these on
 * the DevTools iframe's `:root` pierces every ShadowRoot inside DevTools.
 */
export function buildDevToolsVars(id: string): Record<string, string> {
  const t = getThemeTokens(id);
  const dark = t.mode === 'dark';
  const bg = t.vars['--mj-code-bg'];
  const panel = t.vars['--mj-bg'];
  const surface = t.vars['--mj-bg-2'];
  const raised = t.vars['--mj-bg-3'];
  const inputHover = t.vars['--mj-input-hover'];
  const fg = t.vars['--mj-fg'];
  const fg2 = t.vars['--mj-fg-2'];
  const fg3 = t.vars['--mj-fg-3'];
  const line = t.vars['--mj-line'];
  const line2 = t.vars['--mj-line-2'];
  const hover = t.vars['--mj-hover'];
  const active = t.vars['--mj-active'];
  const accent = t.vars['--mj-accent'];
  const accentFg = t.vars['--mj-accent-fg'];
  const accentSoft = t.vars['--mj-accent-soft'];
  const accentSoft2 = t.vars['--mj-accent-soft-2'];
  const danger = t.vars['--mj-danger'];
  const warn = t.vars['--mj-warn'];
  const success = t.vars['--mj-success'];
  const red = t.vars['--mj-red'];
  const yellow = t.vars['--mj-yellow'];
  const orange = t.vars['--mj-orange'];
  const green = t.vars['--mj-green'];
  const cyan = t.vars['--mj-cyan'];
  const blue = t.vars['--mj-blue'];
  const magenta = t.vars['--mj-magenta'];
  const scroll = t.vars['--mj-scroll'];

  const tonalContainer = mixHex(bg, accent, dark ? 0.24 : 0.16);
  const onTonalContainer = ensureContrast(fg, tonalContainer, 4.5);
  const errorSurface = mixHex(bg, danger, dark ? 0.2 : 0.13);
  const warnSurface = mixHex(bg, warn, dark ? 0.2 : 0.15);
  const greenSurface = mixHex(bg, success, dark ? 0.2 : 0.14);
  const onDanger = bestTextOn(danger, bg, '#ffffff');
  const onWarn = bestTextOn(warn, bg, '#ffffff');
  const onSuccess = bestTextOn(success, bg, '#ffffff');

  return {
    // Base & elevated surfaces
    '--sys-color-cdt-base': bg,
    '--sys-color-cdt-base-container': panel,
    '--sys-color-base': bg,
    '--sys-color-base-container': panel,
    '--sys-color-base-container-elevated': surface,
    '--sys-color-surface': bg,
    '--sys-color-surface1': panel,
    '--sys-color-surface2': surface,
    '--sys-color-surface3': inputHover,
    '--sys-color-surface4': raised,
    '--sys-color-surface5': raised,
    '--sys-color-surface-variant': surface,
    '--sys-color-neutral-container': surface,
    '--sys-color-omnibox-container': surface,
    '--color-background': bg,
    '--color-background-elevation-0': panel,
    '--color-background-elevation-1': surface,
    '--color-background-elevation-2': raised,
    '--color-background-elevation-dark-only': dark ? surface : bg,
    '--color-background-highlight': raised,
    '--color-background-opacity-50': rgba(bg, 0.5),
    '--color-background-opacity-80': rgba(bg, 0.8),
    '--color-grid-default': bg,
    '--color-grid-stripe': panel,
    '--color-grid-selected': surface,
    '--color-grid-focus-selected': tonalContainer,
    '--color-grid-hovered': hover,

    // Text & icons
    '--sys-color-on-surface': fg,
    '--sys-color-on-base': fg,
    '--sys-color-on-surface-subtle': fg2,
    '--sys-color-on-surface-secondary': fg2,
    '--sys-color-on-surface-primary': accent,
    '--sys-color-inverse-surface': fg,
    '--sys-color-inverse-on-surface': bg,
    '--sys-color-inverse-primary': accent,
    '--color-on-surface': fg,
    '--color-on-surface-variant': fg2,
    '--color-text-primary': fg,
    '--color-text-secondary': fg2,
    '--color-text-secondary-selected': onTonalContainer,
    '--color-text-disabled': fg3,
    '--text-primary': fg,
    '--text-secondary': fg2,
    '--text-disabled': fg3,
    '--ui-text': fg2,

    // Accent, selection, hover, focus
    '--sys-color-primary': accent,
    '--sys-color-primary-bright': accent,
    '--sys-color-on-primary': accentFg,
    '--sys-color-secondary': accent,
    '--sys-color-on-secondary': accentFg,
    '--sys-color-tonal-container': tonalContainer,
    '--sys-color-on-tonal-container': onTonalContainer,
    '--sys-color-tonal-outline': accent,
    '--sys-color-state-focus-ring': accent,
    '--sys-color-state-focus-select': accent,
    '--sys-color-state-focus-highlight': hover,
    '--sys-color-state-hover-on-subtle': hover,
    '--sys-color-state-hover-on-prominent': active,
    '--sys-color-state-header-hover': active,
    '--sys-color-state-on-header-hover': fg,
    '--sys-color-state-ripple-primary': accentSoft2,
    '--sys-color-state-ripple-neutral-on-subtle': active,
    '--sys-color-state-disabled': fg3,
    '--sys-color-state-disabled-container': hover,
    '--color-primary': accent,
    '--color-primary-bright': accent,
    '--color-primary-old': accent,
    '--color-primary-variant': accent,
    '--color-on-primary': accentFg,
    '--color-link': accent,
    '--text-link': accent,
    '--color-checkbox-accent-color': accent,
    '--color-input-outline-active': accent,
    '--color-button-outline-focus': accentSoft2,
    '--color-button-primary-text': accentFg,
    '--color-background-hover-overlay': hover,
    '--color-selection-highlight': accentSoft2,
    '--color-selection-highlight-border': accent,
    '--color-match-highlight': accentSoft,
    '--color-editor-selection': t.vars['--mj-code-sel'],
    '--color-editor-selection-blurred': mixHex(t.vars['--mj-code-sel'], bg, 0.4),
    '--color-selected-option': onTonalContainer,
    '--color-selected-option-background': tonalContainer,
    '--color-selected-option-outline': accent,
    '--color-highlighted-line': accentSoft,
    '--color-completion-hover': hover,
    '--color-iconbutton-hover': hover,
    '--color-iconbutton-pressed': active,
    '--app-color-active-breadcrumb': accent,

    // Dividers & borders
    '--sys-color-divider': line,
    '--sys-color-on-base-divider': line,
    '--sys-color-divider-prominent': line2,
    '--sys-color-outline': line2,
    '--sys-color-neutral-outline': line2,
    '--divider-line': line,
    '--color-details-hairline': line2,
    '--color-details-hairline-light': line,
    '--color-input-outline': line2,
    '--input-outline': line2,

    // Semantic palette
    '--sys-color-error': danger,
    '--sys-color-error-bright': danger,
    '--sys-color-on-error': onDanger,
    '--sys-color-error-outline': danger,
    '--sys-color-error-container': errorSurface,
    '--sys-color-on-error-container': danger,
    '--sys-color-surface-error': errorSurface,
    '--sys-color-on-surface-error': danger,
    '--color-error': danger,
    '--color-error-bright': danger,
    '--color-error-text': danger,
    '--color-error-border': danger,
    '--color-error-background': errorSurface,
    '--color-accent-red': danger,
    '--color-red': danger,
    '--color-input-outline-error': danger,

    '--sys-color-yellow': warn,
    '--sys-color-yellow-bright': warn,
    '--sys-color-on-yellow': onWarn,
    '--sys-color-yellow-outline': warn,
    '--sys-color-yellow-container': warnSurface,
    '--sys-color-on-yellow-container': warn,
    '--sys-color-surface-yellow': warnSurface,
    '--sys-color-surface-yellow-high': mixHex(bg, warn, dark ? 0.28 : 0.22),
    '--sys-color-on-surface-yellow': warn,
    '--color-yellow': warn,
    '--color-yellow-bright': warn,

    '--sys-color-green': success,
    '--sys-color-green-bright': success,
    '--sys-color-on-green': onSuccess,
    '--sys-color-tertiary': success,
    '--sys-color-tertiary-bright': success,
    '--sys-color-on-tertiary': onSuccess,
    '--sys-color-tertiary-container': greenSurface,
    '--sys-color-on-tertiary-container': success,
    '--sys-color-surface-green': greenSurface,
    '--sys-color-on-surface-green': success,
    '--color-tertiary': success,
    '--color-tertiary-bright': success,
    '--color-accent-green': success,
    '--color-accent-green-background': greenSurface,
    '--color-green': success,

    '--sys-color-orange': orange,
    '--sys-color-orange-bright': orange,
    '--sys-color-on-orange': bestTextOn(orange, bg, '#ffffff'),
    '--color-orange': orange,
    '--color-orange-bright': orange,
    '--sys-color-blue': blue,
    '--sys-color-blue-bright': blue,
    '--sys-color-on-blue': bestTextOn(blue, bg, '#ffffff'),
    '--sys-color-cyan': cyan,
    '--sys-color-cyan-bright': cyan,
    '--sys-color-on-cyan': bestTextOn(cyan, bg, '#ffffff'),
    '--color-turqoise': cyan,
    '--color-turqoise-bright': cyan,
    '--sys-color-purple': magenta,
    '--sys-color-purple-bright': magenta,
    '--sys-color-on-purple': bestTextOn(magenta, bg, '#ffffff'),
    '--sys-color-pink': magenta,
    '--sys-color-pink-bright': magenta,
    '--sys-color-on-pink': bestTextOn(magenta, bg, '#ffffff'),
    '--color-purple': magenta,
    '--color-purple-bright': magenta,
    '--sys-color-neutral-bright': fg3,

    // Syntax highlighting (Elements DOM tree, Styles pane, Console, Sources)
    '--sys-color-token-tag': red,
    '--color-token-tag': red,
    '--sys-color-token-attribute': yellow,
    '--color-token-attribute': yellow,
    '--sys-color-token-attribute-value': green,
    '--color-token-attribute-value': green,
    '--sys-color-token-property': fg,
    '--color-token-property': fg,
    '--sys-color-token-property-special': cyan,
    '--sys-color-token-string': green,
    '--sys-color-token-string-special': green,
    '--color-token-string': green,
    '--color-token-string-special': green,
    '--sys-color-token-keyword': magenta,
    '--color-token-keyword': magenta,
    '--sys-color-token-number': orange,
    '--color-token-number': orange,
    '--sys-color-token-atom': orange,
    '--color-token-atom': orange,
    '--sys-color-token-type': blue,
    '--color-token-type': blue,
    '--sys-color-token-definition': blue,
    '--color-token-definition': blue,
    '--sys-color-token-builtin': blue,
    '--color-token-builtin': blue,
    '--sys-color-token-variable': fg,
    '--color-token-variable': fg,
    '--sys-color-token-variable-special': cyan,
    '--color-token-variable-special': cyan,
    '--sys-color-token-comment': fg3,
    '--color-token-comment': fg3,
    '--sys-color-token-meta': fg3,
    '--color-token-meta': fg3,
    '--sys-color-token-subtle': fg2,
    '--sys-color-token-pseudo-element': magenta,
    '--sys-color-token-inserted': success,
    '--color-token-inserted': success,
    '--sys-color-token-deleted': danger,
    '--color-token-deleted': danger,

    // Legacy syntax & chrome tokens
    '--color-syntax-1': red,
    '--color-syntax-2': magenta,
    '--color-syntax-3': blue,
    '--color-syntax-4': orange,
    '--color-syntax-5': cyan,
    '--color-syntax-6': green,
    '--color-syntax-7': fg,
    '--color-syntax-8': fg2,
    '--color-line-number': fg3,
    '--color-scrollbar-mac': scroll,
    '--color-scrollbar-mac-hover': fg3,
    '--color-scrollbar-other': scroll,
    '--color-scrollbar-other-hover': fg3,
  };
}
