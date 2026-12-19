/**
 * Pure color derivation from an Omarchy palette to mahMail's CSS tokens,
 * Monaco theme, `@pierre/diffs` CSS variables, and standalone static page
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
  /** Main app `--mj-*` + `--diffs-*` CSS variables. */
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
  const red = ensureContrast(p.red, vars['--mj-code-bg'], 3.2);
  const yellow = ensureContrast(p.yellow, vars['--mj-code-bg'], 3.2);
  const orange = ensureContrast(p.orange, vars['--mj-code-bg'], 3.2);
  const green = ensureContrast(p.green, vars['--mj-code-bg'], 3.2);
  const cyan = ensureContrast(p.cyan, vars['--mj-code-bg'], 3.2);
  const blue = ensureContrast(p.blue, vars['--mj-code-bg'], 3.2);
  const magenta = ensureContrast(p.magenta, vars['--mj-code-bg'], 3.2);
  return {
    '--mj-red': red,
    '--mj-yellow': yellow,
    '--mj-orange': orange,
    '--mj-green': green,
    '--mj-cyan': cyan,
    '--mj-blue': blue,
    '--mj-magenta': magenta,
    '--diffs-bg': vars['--mj-code-bg'],
    '--diffs-fg': vars['--mj-fg'],
    '--diffs-background': vars['--mj-code-bg'],
    '--diffs-foreground': vars['--mj-fg'],
    '--diffs-token-comment': vars['--mj-fg-3'],
    '--diffs-token-string': green,
    '--diffs-token-string-expression': green,
    '--diffs-token-keyword': magenta,
    '--diffs-token-constant': orange,
    '--diffs-token-function': yellow,
    '--diffs-token-parameter': cyan,
    '--diffs-token-punctuation': vars['--mj-fg-2'],
    '--diffs-token-link': vars['--mj-accent'],
    '--diffs-token-inserted': vars['--mj-success'],
    '--diffs-token-deleted': vars['--mj-danger'],
    '--diffs-addition-color-override': vars['--mj-success'],
    '--diffs-deletion-color-override': vars['--mj-danger'],
    '--diffs-modified-color-override': vars['--mj-accent'],
    '--diffs-selection-color-override': vars['--mj-accent'],
    '--diffs-font-family': 'var(--mj-mono)',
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
    inherit: true,
    rules: [
      { token: 'comment', foreground: strip(fg3), fontStyle: 'italic' },
      { token: 'tag', foreground: strip(red) },
      { token: 'metatag', foreground: strip(red) },
      { token: 'attribute.name', foreground: strip(yellow) },
      { token: 'attribute.value', foreground: strip(green) },
      { token: 'string', foreground: strip(green) },
      { token: 'delimiter', foreground: strip(fg3) },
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
    },
  };
}
