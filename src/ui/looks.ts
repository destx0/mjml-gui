/**
 * Five orthogonal full-look structural themes (`data-mah-look="<id>"` on <html>):
 *   1. `classic`  — Today's clean Everforest workbench (default, zero regressions)
 *   2. `glass`    — Studio Glass (8–16 px geometry, translucent frosted popovers,
 *                   specular hairlines, soft ambient depth; WCAG AA over black & white)
 *   3. `tactile`  — Tactile Studio (sculpted chrome, raised buttons with highlight edge
 *                   & crisp press depth, inset input wells, warm surface separation)
 *   4. `swiss`    — Swiss Editorial (0 px sharp corners, 1.5–2 px structural rules, flat
 *                   zero-shadow surfaces, bold grotesk headings, underlined active tabs)
 *   5. `terminal` — Terminal Mono (0–2 px hairline chrome, monospace UI typography,
 *                   ultra-dense >=24 px rows, bracketed `[Tab]` feel)
 *
 * Every Look works orthogonally with all 28 color palettes and all 4 icon packs.
 */
import type { IconPackId } from '../icons';
import { HEADER_CSS } from './headerCss';

export type LookId = 'classic' | 'glass' | 'tactile' | 'swiss' | 'terminal';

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
  },
];

export const LOOK_IDS: readonly LookId[] = LOOKS.map((l) => l.id);

export function isLookId(value: unknown): value is LookId {
  return value === 'classic' || value === 'glass' || value === 'tactile' || value === 'swiss' || value === 'terminal';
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

export const LOOK_CSS = `
/* ==================== Base structural tokens (Classic default) ==================== */
html[data-mjml-theme] {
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
html[data-mah-look="glass"] {
  --mj-r-xs: 6px;
  --mj-r-sm: 9px;
  --mj-r-md: 12px;
  --mj-r-lg: 16px;
  --mj-border-w: 1px;
  --mj-control-h: 28px;
  --mj-row-h: 30px;
  --mj-topbar-h: 44px;
  --mj-elevation-sm: 0 2px 8px rgb(0 0 0 / 0.16), inset 0 1px 0 color-mix(in srgb, #ffffff 14%, transparent);
  --mj-elevation-md: 0 0 0 1px color-mix(in srgb, #ffffff 14%, var(--mj-line-2)), 0 12px 32px -6px rgb(0 0 0 / 0.34), inset 0 1px 0 color-mix(in srgb, #ffffff 16%, transparent);
  --mj-elevation-lg: 0 0 0 1px color-mix(in srgb, #ffffff 16%, var(--mj-line-2)), 0 22px 54px -12px rgb(0 0 0 / 0.48), inset 0 1px 0 color-mix(in srgb, #ffffff 18%, transparent);
  --mj-tracking: -0.005em;
  --mj-glass-bg: color-mix(in srgb, var(--mj-bg) var(--mj-glass-alpha, 94%), transparent);
  --mj-glass-bg-2: color-mix(in srgb, var(--mj-bg-2) var(--mj-glass-alpha, 94%), transparent);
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
html[data-mah-look="glass"] :is(.mjml-menu, .mjws-menu, .mjtp-modal, .mjws-dialog, .gjs-mdl-dialog, .gjs-toolbar, .gjs-rte-toolbar, .mjml-frame-hud, .mjf-brand-pop, .palette) {
  background: var(--mj-glass-bg) !important;
  backdrop-filter: blur(14px) saturate(1.25);
  -webkit-backdrop-filter: blur(14px) saturate(1.25);
  border: 1px solid var(--mj-glass-rim);
  box-shadow: var(--mj-elevation-lg);
}
html[data-mah-look="glass"] .mjws-menu {
  background: var(--mj-glass-bg-2) !important;
}
html[data-mah-look="glass"] .mjf-status {
  background: var(--mj-glass-bg);
  backdrop-filter: blur(12px) saturate(1.2);
  -webkit-backdrop-filter: blur(12px) saturate(1.2);
  box-shadow: var(--mj-glass-spec);
}
html[data-mah-look="glass"] :is(.mjf-panel-host, .mjml-code-dock, .mhw-left, .mhw-right) {
  box-shadow: var(--mj-glass-spec);
}
html[data-mah-look="glass"] :is(.mjws-btn, .mjtp-btn, .mjf-btn, .ui button[data-slot="button"]) {
  box-shadow: var(--mj-glass-spec), 0 1px 3px rgb(0 0 0 / 0.14);
}
html[data-mah-look="glass"] :is(.mjf-input, .mjws-input, .mjtp-search, .gjs-field) {
  border: 1px solid var(--mj-line-2);
  box-shadow: var(--mj-glass-spec);
}
html[data-mah-look="glass"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active, .mjf-seg-btn[aria-checked="true"], .mjws-seg button[aria-checked="true"]) {
  box-shadow: var(--mj-glass-spec), 0 2px 6px rgb(0 0 0 / 0.16);
}
html[data-mah-look="glass"] .gjs-frame-wrapper,
html[data-mah-look="glass"] .gjs-frame {
  border-radius: var(--mj-r-md);
}

/* ==================== 3. Tactile Studio ==================== */
html[data-mah-look="tactile"] {
  --mj-r-xs: 5px;
  --mj-r-sm: 7px;
  --mj-r-md: 9px;
  --mj-r-lg: 12px;
  --mj-border-w: 1px;
  --mj-control-h: 28px;
  --mj-row-h: 30px;
  --mj-topbar-h: 44px;
  --mj-elevation-sm: 0 1px 0 rgb(0 0 0 / 0.28), inset 0 1px 0 color-mix(in srgb, #ffffff 14%, transparent);
  --mj-elevation-md: 0 2px 6px rgb(0 0 0 / 0.24), 0 0 0 1px var(--mj-line-2), inset 0 1px 0 color-mix(in srgb, #ffffff 12%, transparent);
  --mj-elevation-lg: 0 14px 36px -6px rgb(0 0 0 / 0.42), 0 0 0 1px var(--mj-line-2), inset 0 1px 0 color-mix(in srgb, #ffffff 14%, transparent);
  --mj-tactile-raise: inset 0 1px 0 color-mix(in srgb, #ffffff 16%, transparent), 0 1px 2px rgb(0 0 0 / 0.26), 0 0 0 1px var(--mj-line-2);
  --mj-tactile-press: inset 0 2px 4px rgb(0 0 0 / 0.3), 0 0 0 1px var(--mj-line-2);
  --mj-tactile-well: inset 0 1.5px 3px rgb(0 0 0 / 0.24), inset 0 0 0 1px var(--mj-line-2), 0 1px 0 color-mix(in srgb, #ffffff 8%, transparent);
}
html[data-mjml-theme="light"][data-mah-look="tactile"] {
  --mj-tactile-raise: inset 0 1px 0 rgb(255 255 255 / 0.85), 0 1px 2px rgb(0 0 0 / 0.14), 0 0 0 1px var(--mj-line-2);
  --mj-tactile-press: inset 0 1.5px 3px rgb(0 0 0 / 0.16), 0 0 0 1px var(--mj-line-2);
  --mj-tactile-well: inset 0 1.5px 3px rgb(0 0 0 / 0.12), inset 0 0 0 1px var(--mj-line-2), 0 1px 0 rgb(255 255 255 / 0.7);
}
html[data-mah-look="tactile"] :is(.mjws-btn, .mjtp-btn, .mjf-btn, .gjs-pn-options .gjs-pn-btn.mjml-export-btn, .ui button[data-slot="button"]:not([data-variant="ghost"]):not([data-variant="link"])) {
  background-image: linear-gradient(180deg, color-mix(in srgb, #ffffff 7%, transparent), rgb(0 0 0 / 0.06));
  box-shadow: var(--mj-tactile-raise);
  border-color: transparent;
}
html[data-mah-look="tactile"] :is(.mjws-btn, .mjtp-btn, .mjf-btn, .gjs-pn-options .gjs-pn-btn.mjml-export-btn, .ui button[data-slot="button"]:not([data-variant="ghost"]):not([data-variant="link"])):active:not(:disabled) {
  box-shadow: var(--mj-tactile-press);
  transform: translateY(1px);
}
html[data-mah-look="tactile"] :is(.mjf-input, .mjws-input, .mjtp-search, .gjs-field, .ui input:not([type="checkbox"]):not([type="radio"]):not([type="color"])) {
  box-shadow: var(--mj-tactile-well);
  border-color: transparent;
}
/* The command palette's field is the whole row, not a box in it. */
html[data-mah-look="tactile"] .palette input { box-shadow: none !important; }
html[data-mah-look="tactile"] :is(.mjf-input, .mjws-input, .mjtp-search, .gjs-field):focus-within {
  box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.18), 0 0 0 1.5px var(--mj-accent);
}
html[data-mah-look="tactile"] :is(.mjf-seg, .mjws-seg, .mjtp-seg, .mj-slide) {
  box-shadow: var(--mj-tactile-well);
}
html[data-mah-look="tactile"] :is(.mjf-seg-btn[aria-checked="true"], .mjws-seg button[aria-checked="true"], .mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active) {
  background-image: linear-gradient(180deg, color-mix(in srgb, #ffffff 8%, transparent), rgb(0 0 0 / 0.05));
  box-shadow: var(--mj-tactile-raise);
}
html[data-mah-look="tactile"] :is(.mjtp-card, .mjtp-look-card, .mjtp-icon-card) {
  box-shadow: var(--mj-tactile-raise);
}
@media (prefers-reduced-motion: reduce) {
  html[data-mah-look="tactile"] button:active { transform: none !important; }
}

/* ==================== 4. Swiss Editorial ==================== */
/* Strictly 0 px sharp geometry, crisp 1.5–2 px structural rules, flat zero-shadow surfaces,
   bold grotesk headings, clean bottom-underlined active tabs — NO colored left-edge bars. */
html[data-mah-look="swiss"] {
  --mj-r-xs: 0px;
  --mj-r-sm: 0px;
  --mj-r-md: 0px;
  --mj-r-lg: 0px;
  --mj-border-w: 1.5px;
  --mj-control-h: 26px;
  --mj-row-h: 28px;
  --mj-topbar-h: 44px;
  --mj-elevation-sm: none;
  --mj-elevation-md: 0 0 0 1.5px var(--mj-line-2);
  --mj-elevation-lg: 0 0 0 2px var(--mj-fg-3);
  --mj-font-heading: 'Space Grotesk', var(--mj-font-ui);
  --mj-tracking: -0.015em;
}
html[data-mah-look="swiss"] :is(.gjs-editor-cont, .ui, .mjtp-modal, .mjws-dialog, .mjws-menu, .mjml-menu, .palette) :is(button, input, select, textarea, [class*="rounded"], .mjf-input, .mjf-seg, .mjf-btn, .mjf-tab, .mjf-cat, .mjws-btn, .mjws-input, .mjws-menu, .mjws-menu-item, .mjws-dialog, .mjml-menu, .mjtp-modal, .mjtp-active-pill, .mjtp-card, .mjtp-look-card, .mjtp-icon-card, .mjtp-search, .mjtp-seg, .mjtp-btn, .gjs-pn-btn, .gjs-toolbar, .gjs-toolbar-item, .gjs-frame-wrapper, .gjs-frame, .gjs-mdl-dialog, .palette) {
  border-radius: 0px !important;
}
/* Switches, sliding marks, tabs and handles: square too. */
html[data-mah-look="swiss"] :is(.mah-vstrip, .mah-switcher-panel, .mhw, .mj-path, .mjml-splitter, .mjml-frame-grip) *,
html[data-mah-look="swiss"] .mjml-frame-grip,
html[data-mah-look="swiss"] .mjml-frame-grip::before,
html[data-mah-look="swiss"] .mjml-frame-grip::after,
html[data-mah-look="swiss"] .mjf-switch::after,
html[data-mah-look="swiss"] :is(.mah-switcher-panel, .mj-path, .mah-search, .mjf-switch, [data-slot="switch"], [data-slot="switch-thumb"], [role="switch"], [role="switch"] > span, [role="tab"], .mjws-crumb *, .mjf-status button, .mjws-menu-swatch),
html[data-mah-look="swiss"] :is(.mjf-tablist, .mjws-mode, .mjws-seg, .mjtp-seg, .mjf-seg, .mjcp-seg, .mjc-seg, .mj-slide)::before {
  border-radius: 0 !important;
}
html[data-mah-look="swiss"] :is(.mjtp-modal, .mjws-dialog, .mjws-menu, .mjml-menu, .gjs-mdl-dialog, .gjs-toolbar, .gjs-rte-toolbar, .mjml-frame-hud, .mjf-brand-pop, .palette) {
  box-shadow: var(--mj-elevation-lg) !important;
  border: 2px solid var(--mj-line-2);
}
html[data-mah-look="swiss"] .mjf-left { border-right: 1.5px solid var(--mj-line-2); }
html[data-mah-look="swiss"] .mjf-right { border-left: 1.5px solid var(--mj-line-2); }
html[data-mah-look="swiss"] .mjf-status { border-top: 1.5px solid var(--mj-line-2); }
html[data-mah-look="swiss"] :is(.mjf-tabs, .mjf-head, .mjf-find, .mjf-sec, .mjml-dock-bar, .mjtp-head, .mjtp-controls) {
  border-bottom-width: 1.5px;
  border-bottom-color: var(--mj-line-2);
}
html[data-mah-look="swiss"] :is(h1, h2, h3, .mjtp-title, .mjws-dialog-title, .mjf-head-name, .gjs-mdl-title) {
  font-family: var(--mj-font-heading);
  font-weight: 700;
  letter-spacing: -0.02em;
}
html[data-mah-look="swiss"] :is(.mjf-sec-title, .mjml-menu-heading) {
  font-family: var(--mj-font-heading);
  font-weight: 700;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
/* Clean bottom-underlined active tabs (never left-edge bars). */
html[data-mah-look="swiss"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active, .mjf-code-bar .mjml-dock-tab.is-active) {
  background: transparent !important;
  color: var(--mj-fg) !important;
  border-bottom: 2px solid var(--mj-accent) !important;
  box-shadow: none !important;
}
html[data-mah-look="swiss"] .mjf-tablist::before { display: none !important; }
html[data-mah-look="swiss"] :is(.mjf-input, .mjws-input, .mjtp-search, .gjs-field) {
  border: 1.5px solid var(--mj-line-2);
  background: var(--mj-bg);
}
html[data-mah-look="swiss"] :is(.mjws-btn, .mjtp-btn, .mjf-btn) {
  border: 1.5px solid var(--mj-line-2);
  box-shadow: none !important;
}
html[data-mah-look="swiss"] :is(.mjtp-btn-primary, .mjws-btn-primary, .gjs-pn-options .gjs-pn-btn.mjml-export-btn) {
  border-color: var(--mj-accent);
}
html[data-mah-look="swiss"] .mjf-cat[aria-selected="true"] {
  background: var(--mj-bg);
  box-shadow: inset 0 -2px 0 var(--mj-accent);
}

/* ==================== 5. Terminal Mono ==================== */
/* 0–2 px hairline chrome, monospace UI typography, ultra-dense >=24 px rows,
   bracketed [Tab] feel — NO colored left-edge bars. */
html[data-mah-look="terminal"] {
  --mj-r-xs: 1px;
  --mj-r-sm: 1px;
  --mj-r-md: 2px;
  --mj-r-lg: 2px;
  --mj-border-w: 1px;
  --mj-control-h: 24px;
  --mj-row-h: 24px;
  --mj-topbar-h: 38px;
  --mj-elevation-sm: none;
  --mj-elevation-md: 0 0 0 1px var(--mj-line-2);
  --mj-elevation-lg: 0 0 0 1px var(--mj-accent);
  --mj-font-ui: var(--mj-mono);
  --mj-font-heading: var(--mj-font-ui);
  --mj-tracking: 0.01em;
}
/* The bars and tabs ask for the theme's own font: past its rule. */
html[data-mjml-theme][data-mah-look="terminal"] { --mj-font: var(--mj-mono); }
html[data-mah-look="terminal"] :is(.gjs-editor-cont, .ui, .mjtp-modal, .mjws-dialog, .mjws-menu, .mjml-menu, .palette) {
  font-family: var(--mj-font-ui);
  letter-spacing: var(--mj-tracking);
}
html[data-mah-look="terminal"] :is(.mjtp-modal, .mjws-dialog, .mjws-menu, .mjml-menu, .gjs-mdl-dialog, .gjs-toolbar, .gjs-rte-toolbar, .mjml-frame-hud, .mjf-brand-pop, .palette) {
  box-shadow: var(--mj-elevation-lg) !important;
  border: 1px solid var(--mj-line-2);
  border-radius: var(--mj-r-md) !important;
}
html[data-mah-look="terminal"] :is(.mjf-tabs, .mjf-head, .mjf-find, .mjml-dock-bar) {
  height: 32px;
}
html[data-mah-look="terminal"] .mjf-sec {
  padding-bottom: 4px;
}
html[data-mah-look="terminal"] :is(.mjws-menu-item, .mjml-menu button) {
  min-height: 24px;
  height: 24px;
}
/* Bracketed [Tab] feel on active tabs — zero colored left-edge bars. */
html[data-mah-look="terminal"] .mjf-tablist::before { display: none !important; }
html[data-mah-look="terminal"] .mjf-switch::after,
html[data-mah-look="terminal"] :is(.mah-vtab, .mah-vstrip-ws, .mah-vstrip-btn, .mah-search, .mjws-mode button, .mjws-crumb button, .mjws-save, .mj-path, .mj-path-step, .mjf-switch, [data-slot="switch"], [data-slot="switch-thumb"], .mah-switcher-panel, .mah-switcher-panel *) {
  border-radius: var(--mj-r-xs) !important;
}
html[data-mah-look="terminal"] :is(.mjws-mode, .mjws-seg, .mjf-seg, .mjtp-seg, .mj-slide)::before { border-radius: var(--mj-r-xs) !important; }
html[data-mah-look="terminal"] :is(.mjf-tab, .mjml-dock-tab, .mjf-code-bar .mjml-dock-tab) {
  border-radius: var(--mj-r-xs);
  min-height: 24px;
  height: 24px;
  padding: 0 5px;
}
html[data-mah-look="terminal"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active, .mjf-code-bar .mjml-dock-tab.is-active) {
  background: transparent !important;
  color: var(--mj-accent) !important;
  border-bottom-color: transparent !important;
  box-shadow: none !important;
}
html[data-mah-look="terminal"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active)::before {
  content: '[';
  margin-right: 1px;
  color: var(--mj-accent);
  font-weight: 700;
}
html[data-mah-look="terminal"] :is(.mjf-tab[aria-selected="true"], .mjml-dock-tab.is-active)::after {
  content: ']';
  margin-left: 1px;
  color: var(--mj-accent);
  font-weight: 700;
}
html[data-mah-look="terminal"] :is(.mjf-input, .mjws-input, .mjtp-search, .gjs-field, .mjws-btn, .mjtp-btn, .mjf-btn) {
  border: 1px solid var(--mj-line-2);
  border-radius: var(--mj-r-sm);
  box-shadow: none !important;
}
html[data-mah-look="terminal"] :is(.gjs-frame-wrapper, .gjs-frame) {
  border-radius: var(--mj-r-md);
}
`;

let activeLook: LookId | null = null;
let storageBound = false;
const listeners = new Set<(look: LookId) => void>();

export function ensureLookCss(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined) {
  if (!doc?.head) return;
  if (!doc.head.querySelector(`style[${LOOK_STYLE_ATTR}]`)) {
    const style = doc.createElement('style');
    style.setAttribute(LOOK_STYLE_ATTR, '');
    style.textContent = LOOK_CSS + HEADER_CSS;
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

/** Active structural Look id (`classic` | `glass` | `tactile` | `swiss` | `terminal`). */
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
