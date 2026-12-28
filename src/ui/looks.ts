/**
 * The eight Looks (`data-mah-look="<id>"` on <html>): how the app is built, not
 * what colours it has. Each works with every palette and every icon pack.
 *
 *   classic    the workbench as it always was      swiss     square, ruled, flat
 *   glass      rounded, frosted, soft depth        terminal  monospace, dense, [tabs]
 *   tactile    raised keys, sunken fields          blender   compact, bevelled, joined
 *   linear     hairlines and quiet steps           paper     soft slips, book headings
 *
 * A Look sets sizes, corners, shadows and lines here, and `--ds-*` values in
 * designSystem.ts, which paints every control from them. A new Look is an entry
 * in LOOKS, a block in each, and one in headerCss.ts and htmlTools/studioCss.ts.
 */
import type { IconPackId } from '../icons';
import { DS_CSS } from './designSystem';
import { HEADER_CSS } from './headerCss';
import { spaced } from './spacing/scale';

export type LookId = 'classic' | 'glass' | 'tactile' | 'swiss' | 'terminal' | 'blender' | 'linear' | 'paper';

export const LOOK_KEY = 'mahmail.look';
export const DEFAULT_LOOK: LookId = 'classic';
export const LOOK_STYLE_ATTR = 'data-mah-look-css';

/** Opacity (0..1) of translucent frosted surfaces in Studio Glass (WCAG AA safe over #000 and #fff). */
export const GLASS_SURFACE_ALPHA = 0.94;

export interface LookInfo {
  readonly id: LookId;
  readonly name: string;
  readonly shortName: string;
  readonly tagline: string;
  readonly keywords: string;
  /** Optional suggested palette id (offered as a one-click suggestion, never forced). */
  readonly suggestedPalette: string;
  /** Optional suggested palette display name. */
  readonly suggestedPaletteName: string;
  /** Optional companion icon pack hint for previews. */
  readonly suggestedIconPack: IconPackId;
  /** How its little picture is drawn, for whoever draws one: in its own tokens under `data-look-preview`, or from these. */
  readonly preview: LookPreview;
}

export interface LookPreview {
  /** Corners in px: the frame, and what is in it. */
  readonly radius: number;
  readonly inner: number;
  /** Lines around things, in px. */
  readonly line: number;
  /** How the open tab shows. */
  readonly tab: 'fill' | 'raised' | 'underline' | 'brackets' | 'accent';
  readonly heading: 'sans' | 'grotesk' | 'mono' | 'serif';
}

export const LOOKS: readonly LookInfo[] = [
  {
    id: 'classic',
    name: 'Classic',
    shortName: 'Classic',
    tagline: 'Balanced workbench chrome with crisp hairlines',
    keywords: 'classic default everforest workbench standard theme style appearance look',
    suggestedPalette: 'everforest',
    suggestedPaletteName: 'Everforest',
    suggestedIconPack: 'duotone',
    preview: { radius: 5, inner: 3, line: 1, tab: 'fill', heading: 'sans' },
  },
  {
    id: 'glass',
    name: 'Studio Glass',
    shortName: 'Glass',
    tagline: 'Rounded translucent popovers, specular rims & soft depth',
    keywords: 'glass studio frosted blur translucent rounded modern macos theme style appearance look',
    suggestedPalette: 'catppuccin',
    suggestedPaletteName: 'Catppuccin',
    suggestedIconPack: 'line',
    preview: { radius: 9, inner: 6, line: 1, tab: 'raised', heading: 'sans' },
  },
  {
    id: 'tactile',
    name: 'Tactile Studio',
    shortName: 'Tactile',
    tagline: 'Sculpted raised controls, inset wells & warm surface depth',
    keywords: 'tactile sculpted raised 3d bevel studio hardware Skeuomorphic theme style appearance look',
    suggestedPalette: 'gruvbox',
    suggestedPaletteName: 'Gruvbox',
    suggestedIconPack: 'solid',
    preview: { radius: 7, inner: 5, line: 1, tab: 'raised', heading: 'sans' },
  },
  {
    id: 'swiss',
    name: 'Swiss Editorial',
    shortName: 'Swiss',
    tagline: 'Razor-sharp 0 px grid, bold rules, flat surfaces & underlined tabs',
    keywords: 'swiss editorial brutalist flat sharp architectural minimal grid theme style appearance look',
    suggestedPalette: 'flexoki-light',
    suggestedPaletteName: 'Flexoki Light',
    suggestedIconPack: 'sharp',
    preview: { radius: 0, inner: 0, line: 1.5, tab: 'underline', heading: 'grotesk' },
  },
  {
    id: 'terminal',
    name: 'Terminal Mono',
    shortName: 'Terminal',
    tagline: 'Ultra-dense monospace chrome, hairline frames & [bracketed] tabs',
    keywords: 'terminal mono monospace dense hacker tui vim bracketed compact theme style appearance look',
    suggestedPalette: 'tokyo-night',
    suggestedPaletteName: 'Tokyo Night',
    suggestedIconPack: 'sharp',
    preview: { radius: 1, inner: 1, line: 1, tab: 'brackets', heading: 'mono' },
  },
  {
    id: 'blender',
    name: 'Blender',
    shortName: 'Blender',
    tagline: 'Tiled rounded areas, recessed resize seams, 24 px lit keys & dark wells',
    keywords: 'blender 3d dcc compact dense bevel tiled areas resize splitters professional tool theme style appearance look',
    suggestedPalette: 'matte-black',
    suggestedPaletteName: 'Matte Black',
    suggestedIconPack: 'solid',
    preview: { radius: 4, inner: 3, line: 1, tab: 'accent', heading: 'sans' },
  },
  {
    id: 'linear',
    name: 'Linear',
    shortName: 'Linear',
    tagline: 'Quiet hairlines, 6 px corners & tight, airy type',
    keywords: 'linear minimal minimalist quiet subtle hairline modern clean saas theme style appearance look',
    suggestedPalette: 'tokyo-night',
    suggestedPaletteName: 'Tokyo Night',
    suggestedIconPack: 'line',
    preview: { radius: 6, inner: 4, line: 1, tab: 'fill', heading: 'sans' },
  },
  {
    id: 'paper',
    name: 'Paper',
    shortName: 'Paper',
    tagline: 'Roomy controls, soft corners, warm lines & book headings',
    keywords: 'paper editorial warm book serif stationery soft comfortable reading theme style appearance look',
    suggestedPalette: 'flexoki-light',
    suggestedPaletteName: 'Flexoki Light',
    suggestedIconPack: 'duotone',
    preview: { radius: 8, inner: 6, line: 1, tab: 'raised', heading: 'serif' },
  },
];

export const LOOK_IDS: readonly LookId[] = LOOKS.map((l) => l.id);

export function isLookId(value: unknown): value is LookId {
  return LOOKS.some((l) => l.id === value);
}

export function getLookInfo(id: LookId): LookInfo {
  return LOOKS.find((l) => l.id === id) ?? LOOKS[0];
}

export function readLook(fallback: LookId = DEFAULT_LOOK): LookId {
  try {
    const raw = globalThis.localStorage?.getItem(LOOK_KEY);
    if (isLookId(raw)) return raw;
  } catch {
    // storage unavailable
  }
  return fallback;
}

const edge = (percent: number) => `inset 0 0 0 1px color-mix(in srgb, #000000 ${percent}%, var(--mj-bg))`;
/** The Look worn by the app, and the one a picture of it shows (`data-look-preview`). */
const look = (id: LookId) => `html[data-mah-look="${id}"], [data-look-preview="${id}"]`;

/**
 * What a Look is made of: its sizes, corners, shadows and lines. What controls
 * make of them is in designSystem.ts; here is only what a token can't say.
 */
export const LOOK_CSS = `
/* ==================== Base structural tokens (Classic default) ==================== */
html[data-mjml-theme], [data-look-preview] {
  --mj-r-xs: 3px;
  --mj-r-sm: 5px;
  --mj-r-md: 8px;
  --mj-r-lg: 12px;
  --mj-border-w: 1px;
  --mj-control-h: 26px;
  --mj-row-h: 28px;
  --mj-topbar-h: 44px;
  --mj-elevation-sm: 0 1px 2px rgb(0 0 0 / 0.14);
  --mj-elevation-md: var(--mj-shadow);
  --mj-elevation-lg: var(--mj-shadow);
  --mj-font-ui: var(--mj-font);
  --mj-font-heading: var(--mj-font-ui);
  --mj-tracking: 0em;
  --mj-glass-alpha: 94%;
}

/* ==================== 2. Studio Glass ==================== */
${look('glass')} {
  --mj-r-xs: 6px;
  --mj-r-sm: 9px;
  --mj-r-md: 12px;
  --mj-r-lg: 16px;
  --mj-control-h: 28px;
  --mj-row-h: 30px;
  --mj-elevation-sm: 0 2px 8px rgb(0 0 0 / 0.16), inset 0 1px 0 color-mix(in srgb, #ffffff 14%, transparent);
  --mj-elevation-md: 0 0 0 1px color-mix(in srgb, #ffffff 14%, var(--mj-line-2)), 0 12px 32px -6px rgb(0 0 0 / 0.34), inset 0 1px 0 color-mix(in srgb, #ffffff 16%, transparent);
  --mj-elevation-lg: 0 0 0 1px color-mix(in srgb, #ffffff 16%, var(--mj-line-2)), 0 22px 54px -12px rgb(0 0 0 / 0.48), inset 0 1px 0 color-mix(in srgb, #ffffff 18%, transparent);
  --mj-tracking: -0.005em;
  --mj-glass-bg: color-mix(in srgb, var(--mj-bg) var(--mj-glass-alpha, 94%), transparent);
  --mj-glass-rim: color-mix(in srgb, #ffffff 15%, var(--mj-line-2));
  --mj-glass-spec: inset 0 1px 0 color-mix(in srgb, #ffffff 15%, transparent);
}
/* Strengthen secondary/muted ink on Glass so 94%-opaque surfaces pass WCAG AA over both #000 and #fff across all 28 palettes. */
html[data-mjml-theme="dark"][data-mah-look="glass"] {
  --mj-fg-2: color-mix(in srgb, var(--mj-fg) 90%, var(--mj-bg));
  --mj-fg-3: color-mix(in srgb, var(--mj-fg) 82%, var(--mj-bg));
}
html[data-mjml-theme="light"][data-mah-look="glass"] {
  --mj-fg-2: color-mix(in srgb, var(--mj-fg) 94%, #000000);
  --mj-fg-3: color-mix(in srgb, var(--mj-fg) 96%, var(--mj-bg));
}
html[data-mah-look="glass"] :is(.mjf-panel-host, .mjml-code-dock, .mhw-left, .mhw-right, .mjf-status) { box-shadow: var(--mj-glass-spec); }

/* ==================== 3. Tactile Studio ==================== */
${look('tactile')} {
  --mj-r-xs: 5px;
  --mj-r-sm: 7px;
  --mj-r-md: 9px;
  --mj-r-lg: 12px;
  --mj-control-h: 28px;
  --mj-row-h: 30px;
  --mj-elevation-sm: 0 1px 0 rgb(0 0 0 / 0.28), inset 0 1px 0 color-mix(in srgb, #ffffff 14%, transparent);
  --mj-elevation-md: 0 2px 6px rgb(0 0 0 / 0.24), 0 0 0 1px var(--mj-line-2), inset 0 1px 0 color-mix(in srgb, #ffffff 12%, transparent);
  --mj-elevation-lg: 0 14px 36px -6px rgb(0 0 0 / 0.42), 0 0 0 1px var(--mj-line-2), inset 0 1px 0 color-mix(in srgb, #ffffff 14%, transparent);
  --mj-tactile-raise: inset 0 1px 0 color-mix(in srgb, #ffffff 16%, transparent), 0 1px 2px rgb(0 0 0 / 0.26), 0 0 0 1px var(--mj-line-2);
  --mj-tactile-press: inset 0 2px 4px rgb(0 0 0 / 0.3), 0 0 0 1px var(--mj-line-2);
  --mj-tactile-well: inset 0 1.5px 3px rgb(0 0 0 / 0.24), inset 0 0 0 1px var(--mj-line-2), 0 1px 0 color-mix(in srgb, #ffffff 8%, transparent);
}
html[data-mjml-theme="light"][data-mah-look="tactile"], html[data-mjml-theme="light"] [data-look-preview="tactile"] {
  --mj-tactile-raise: inset 0 1px 0 rgb(255 255 255 / 0.85), 0 1px 2px rgb(0 0 0 / 0.14), 0 0 0 1px var(--mj-line-2);
  --mj-tactile-press: inset 0 1.5px 3px rgb(0 0 0 / 0.16), 0 0 0 1px var(--mj-line-2);
  --mj-tactile-well: inset 0 1.5px 3px rgb(0 0 0 / 0.12), inset 0 0 0 1px var(--mj-line-2), 0 1px 0 rgb(255 255 255 / 0.7);
}

/* ==================== 4. Swiss Editorial ==================== */
/* Strictly 0 px sharp geometry, crisp 1.5–2 px structural rules, flat zero-shadow surfaces,
   bold grotesk headings, clean bottom-underlined active tabs — NO colored left-edge bars. */
${look('swiss')} {
  --mj-r-xs: 0px;
  --mj-r-sm: 0px;
  --mj-r-md: 0px;
  --mj-r-lg: 0px;
  --mj-border-w: 1.5px;
  --mj-elevation-sm: 0 0 0 0 transparent;
  --mj-elevation-md: 0 0 0 1.5px var(--mj-line-2);
  --mj-elevation-lg: 0 0 0 2px var(--mj-fg-3);
  --mj-font-heading: 'Space Grotesk Full', var(--mj-font-ui);
  --mj-tracking: -0.015em;
}
html[data-mah-look="swiss"] .mjf-left { border-right: 1.5px solid var(--mj-line-2); }
html[data-mah-look="swiss"] .mjf-right { border-left: 1.5px solid var(--mj-line-2); }
html[data-mah-look="swiss"] .mjf-status { border-top: 1.5px solid var(--mj-line-2); }
html[data-mah-look="swiss"] :is(.mjf-tabs, .mjf-head, .mjf-find, .mjf-sec, .mjml-dock-bar, .mjtp-head, .mjtp-controls) {
  border-bottom-width: 1.5px;
  border-bottom-color: var(--mj-line-2);
}
/* The line under the open tab stands still: no mark slides over it. */
html[data-mah-look="swiss"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active) { background: none !important; font-weight: 700; }

/* ==================== 5. Terminal Mono ==================== */
/* 0–2 px hairline chrome, monospace UI typography, ultra-dense >=24 px rows,
   bracketed [Tab] feel — NO colored left-edge bars. */
${look('terminal')} {
  --mj-r-xs: 1px;
  --mj-r-sm: 1px;
  --mj-r-md: 2px;
  --mj-r-lg: 2px;
  --mj-control-h: 24px;
  --mj-row-h: 24px;
  --mj-topbar-h: 38px;
  --mj-elevation-sm: 0 0 0 0 transparent;
  --mj-elevation-md: 0 0 0 1px var(--mj-line-2);
  --mj-elevation-lg: 0 0 0 1px var(--mj-accent);
  --mj-font-ui: var(--mj-mono);
  --mj-tracking: 0.01em;
}
/* The bars and tabs ask for the theme's own font: past its rule. */
html[data-mjml-theme][data-mah-look="terminal"] { --mj-font: var(--mj-mono); }
html[data-mah-look="terminal"] :is(.mjf-tabs, .mjf-head, .mjf-find, .mjml-dock-bar) { height: 32px; }
html[data-mah-look="terminal"] .mjf-sec { padding-bottom: 4px; }
/* The open tab stands in brackets, and in nothing else. */
html[data-mah-look="terminal"] :is(.mjf-tab, .mjml-dock-tab) { height: 24px; min-height: 24px; padding: 0 5px; }
html[data-mah-look="terminal"] .mjf-tablist::before { display: none !important; }
html[data-mah-look="terminal"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active) { background: none !important; box-shadow: none !important; }
html[data-mah-look="terminal"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active)::before,
html[data-mah-look="terminal"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active)::after { color: var(--mj-accent); font-weight: 600; }
html[data-mah-look="terminal"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active)::before { content: '['; margin-right: 1px; }
html[data-mah-look="terminal"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active)::after { content: ']'; margin-left: 1px; }

/* ==================== 6. Blender ==================== */
/* Tiled rounded areas cut out of a dark recessed backdrop with visible resize seams, 4 px corners, 24 px controls, 26 px rows. */
${look('blender')} {
  --mj-r-xs: 3px;
  --mj-r-sm: 4px;
  --mj-r-md: 5px;
  --mj-r-lg: 6px;
  --mj-control-h: 24px;
  --mj-row-h: 26px;
  --mj-dcc-edge: ${edge(48)};
  --mj-dcc-gap: color-mix(in srgb, #000000 62%, var(--mj-bg));
  --mj-dcc-area-r: 6px;
  --mj-dcc-grip: color-mix(in srgb, var(--mj-fg) 22%, transparent);
  --mj-elevation-sm: 0 1px 1px rgb(0 0 0 / 0.2);
  --mj-elevation-md: 0 0 0 1px color-mix(in srgb, #000000 55%, var(--mj-bg)), 0 4px 12px rgb(0 0 0 / 0.3);
  --mj-elevation-lg: 0 0 0 1px color-mix(in srgb, #000000 55%, var(--mj-bg)), 0 8px 22px rgb(0 0 0 / 0.42);
}
html[data-mjml-theme="light"][data-mah-look="blender"], html[data-mjml-theme="light"] [data-look-preview="blender"] {
  --mj-dcc-edge: ${edge(26)};
  --mj-dcc-gap: color-mix(in srgb, #000000 18%, var(--mj-bg));
  --mj-dcc-grip: color-mix(in srgb, var(--mj-fg) 24%, transparent);
  --mj-elevation-md: 0 0 0 1px color-mix(in srgb, #000000 28%, var(--mj-bg)), 0 4px 12px rgb(0 0 0 / 0.14);
  --mj-elevation-lg: 0 0 0 1px color-mix(in srgb, #000000 28%, var(--mj-bg)), 0 8px 22px rgb(0 0 0 / 0.2);
}
html[data-mjml-theme][data-mah-look="blender"] {
  --mj-line: color-mix(in srgb, #000000 26%, var(--mj-bg));
  --mj-line-2: color-mix(in srgb, #000000 42%, var(--mj-bg));
}
html[data-mjml-theme="light"][data-mah-look="blender"] {
  --mj-line: color-mix(in srgb, #000000 12%, var(--mj-bg));
  --mj-line-2: color-mix(in srgb, #000000 22%, var(--mj-bg));
}
/* Blender tiled areas: rounded editor regions separated by dark recessed gutters. */
html[data-mah-look="blender"] .gjs-editor-cont { background: var(--mj-dcc-gap); }
html[data-mah-look="blender"] :is(.mjf-left, .mjf-right, .mjf-bottom) {
  border: 0;
  padding: 2px;
  background: var(--mj-dcc-gap);
  box-sizing: border-box;
}
html[data-mah-look="blender"] .mjf-left.has-both { gap: 3px; }
html[data-mah-look="blender"] :is(.mjf-left, .mjf-right, .mjf-bottom) > :is(.mj-dock-slot, .mjf-codewrap) {
  border-radius: var(--mj-dcc-area-r);
  box-shadow: var(--mj-dcc-edge);
  overflow: hidden;
}
html[data-mah-look="blender"] .gjs-editor-cont .gjs-cv-canvas {
  box-sizing: border-box;
  background-clip: padding-box;
  border: 2px solid var(--mj-dcc-gap);
  border-radius: calc(var(--mj-dcc-area-r) + 2px);
}
html[data-mah-look="blender"] .mjf-status { border-top: 2px solid var(--mj-dcc-gap); }

/* Blender tiled areas on PNG Fixer (and pages with [data-png-workspace]). */
html[data-mah-look="blender"] [data-png-workspace] {
  background: var(--mj-dcc-gap);
  padding: 3px;
  gap: 3px;
}
html[data-mah-look="blender"] [data-png-workspace] > :is([data-rail], [data-png-stage]) {
  border: 0;
  border-radius: var(--mj-dcc-area-r);
  box-shadow: var(--mj-dcc-edge);
}
html[data-mah-look="blender"] [data-png-workspace] > [data-ds-splitter="vertical"] { margin: 0 -6px; }
html[data-mah-look="blender"] [data-page="png"] > footer { border-top: 2px solid var(--mj-dcc-gap); }

/* Blender resize seams: resting recessed grip pill in every gutter, accent beam on hover/drag. */
html[data-mah-look="blender"] :is(.mjml-splitter:not([aria-orientation="horizontal"]), .mj-left-split-grip, [data-ds-splitter="vertical"])::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 2px;
  height: 28px;
  transform: translate(-50%, -50%);
  border-radius: var(--ds-round);
  background: var(--mj-dcc-grip);
  pointer-events: none;
  transition: background-color var(--ds-fast), height var(--ds-fast), opacity var(--ds-fast);
}
html[data-mah-look="blender"] :is(.mjml-splitter[aria-orientation="horizontal"], .mhw-insp-grip)::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  width: 28px;
  height: 2px;
  transform: translate(-50%, -50%);
  border-radius: var(--ds-round);
  background: var(--mj-dcc-grip);
  pointer-events: none;
  transition: background-color var(--ds-fast), width var(--ds-fast), opacity var(--ds-fast);
}
html[data-mah-look="blender"] :is(.mjml-splitter, .mj-left-split-grip, [data-ds-splitter], .mhw-insp-grip):is(:hover, :focus-visible, .is-active)::before,
html[data-mah-look="blender"] .mhw-insp.is-resizing > .mhw-insp-grip::before {
  background: var(--mj-accent);
  opacity: 0;
}

/* ==================== 7. Linear ==================== */
/* Quiet: hairlines of a few percent, 6 px corners, tight letters, nothing raised. */
${look('linear')} {
  --mj-r-xs: 4px;
  --mj-r-sm: 6px;
  --mj-r-md: 8px;
  --mj-r-lg: 12px;
  --mj-control-h: 28px;
  --mj-row-h: 30px;
  --mj-elevation-sm: 0 1px 2px rgb(0 0 0 / 0.1);
  --mj-elevation-md: 0 0 0 1px color-mix(in srgb, var(--mj-fg) 10%, var(--mj-bg)), 0 4px 16px rgb(0 0 0 / 0.18);
  --mj-elevation-lg: 0 0 0 1px color-mix(in srgb, var(--mj-fg) 10%, var(--mj-bg)), 0 2px 6px rgb(0 0 0 / 0.1), 0 16px 40px -8px rgb(0 0 0 / 0.34);
  --mj-tracking: -0.015em;
}
html[data-mjml-theme][data-mah-look="linear"] {
  --mj-line: color-mix(in srgb, var(--mj-fg) 7%, transparent);
  --mj-line-2: color-mix(in srgb, var(--mj-fg) 12%, transparent);
}

/* ==================== 8. Paper ==================== */
/* A desk with paper on it: 30 px controls, 8–10 px corners, warm lines, book headings. */
${look('paper')} {
  --mj-r-xs: 6px;
  --mj-r-sm: 8px;
  --mj-r-md: 10px;
  --mj-r-lg: 14px;
  --mj-control-h: 28px;
  --mj-row-h: 32px;
  --mj-elevation-sm: 0 1px 3px rgb(40 26 12 / 0.18);
  --mj-elevation-md: 0 0 0 1px var(--mj-line-2), 0 6px 18px rgb(40 26 12 / 0.2);
  --mj-elevation-lg: 0 0 0 1px var(--mj-line-2), 0 14px 38px -8px rgb(40 26 12 / 0.36);
  --mj-font-heading: 'Literata', Georgia, serif;
  --mj-tracking: 0em;
}
html[data-mjml-theme][data-mah-look="paper"] {
  --mj-line: color-mix(in srgb, #c9a67a 16%, var(--mj-bg));
  --mj-line-2: color-mix(in srgb, #c9a67a 30%, var(--mj-bg));
}
html[data-mjml-theme="light"][data-mah-look="paper"] {
  --mj-line: color-mix(in srgb, #a07c4c 20%, var(--mj-bg));
  --mj-line-2: color-mix(in srgb, #a07c4c 38%, var(--mj-bg));
}

/* ==================== The page on the desk ==================== */
html:is([data-mah-look="glass"], [data-mah-look="terminal"], [data-mah-look="blender"], [data-mah-look="linear"], [data-mah-look="paper"]) :is(.gjs-frame-wrapper, .gjs-frame) { border-radius: var(--mj-r-md); }
`;

let activeLook: LookId | null = null;
let storageBound = false;
const listeners = new Set<(look: LookId) => void>();

export function ensureLookCss(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined) {
  if (!doc?.head) return;
  if (!doc.head.querySelector(`style[${LOOK_STYLE_ATTR}]`)) {
    const style = doc.createElement('style');
    style.setAttribute(LOOK_STYLE_ATTR, '');
    style.textContent = spaced(LOOK_CSS + DS_CSS + HEADER_CSS);
    doc.head.appendChild(style);
  }
}

function bindStorageSync() {
  if (storageBound || typeof window === 'undefined') return;
  storageBound = true;
  window.addEventListener('storage', (e) => {
    if (e.key === LOOK_KEY) {
      applyLook(isLookId(e.newValue) ? e.newValue : DEFAULT_LOOK, false);
    }
  });
}

/** Subscribe to structural Look changes. Returns an unsubscribe function. */
export function onLookChange(fn: (look: LookId) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The Look the app wears. */
export function currentLook(): LookId {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-mah-look');
    if (isLookId(attr)) {
      activeLook = attr;
      return attr;
    }
  }
  if (activeLook) return activeLook;
  activeLook = readLook();
  return activeLook;
}

/** Full metadata for the currently active Look. */
export function currentLookInfo(): LookInfo {
  return getLookInfo(currentLook());
}

/** Apply a structural Look to `<html>` (`data-mah-look`) and optionally persist it. */
export function applyLook(id: LookId, persist = false): LookId {
  ensureLookCss();
  bindStorageSync();
  const resolved = isLookId(id) ? id : DEFAULT_LOOK;
  activeLook = resolved;
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-mah-look', resolved);
  }
  if (persist) {
    try {
      globalThis.localStorage?.setItem(LOOK_KEY, resolved);
    } catch {
      // storage unavailable
    }
  }
  listeners.forEach((fn) => {
    try {
      fn(resolved);
    } catch {
      // listener errors never break look switching
    }
  });
  return resolved;
}

/** Internal test helper to reset cached module state between test cases. */
export function _resetLookState() {
  activeLook = null;
}
