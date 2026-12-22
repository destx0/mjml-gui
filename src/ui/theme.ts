/**
 * Editor theme: Omarchy palette system (28 themes across dark + light) and
 * the restyle of every core GrapesJS surface the plugin shows (top bar,
 * layers, blocks, traits, modal, asset manager, rich text toolbar, color
 * picker, canvas overlays).
 *
 * Tokens live on <html> (`data-mjml-theme` for polarity `dark` | `light`,
 * `data-mjml-palette` for the active Omarchy theme id), so popovers mounted
 * in <body> (device bar menus, color picker, dialogs) share them. Only
 * `--mj-*` / `--diffs-*` variables and selectors scoped to the editor are
 * added — nothing leaks to the host page.
 */
import { onPref, pref } from '../settings/preferences';
import {
  OMARCHY_THEMES,
  ResolvedThemeTokens,
  allThemeTokens,
  getThemePalette,
  getThemeTokens,
  themeCssDeclarations,
} from './themeTokens';

export { OMARCHY_THEMES, getThemePalette, getThemeTokens };
export type { OmarchyThemePalette, ResolvedThemeTokens } from './themeTokens';

export type ThemePolarity = 'light' | 'dark';
export type ThemeMode = 'light' | 'dark' | 'system' | (string & Record<never, never>);

export const THEME_KEY = 'mjml-theme';
export const THEME_BG_KEY = 'mjml-theme-bg';
export const THEME_META_KEY = 'mjml-theme-meta';
export const DEFAULT_DARK_THEME = 'everforest';
export const DEFAULT_LIGHT_THEME = 'everforest-light';

const STYLE_ATTR = 'data-mjml-theme-css';
const PALETTE_STYLE_ATTR = 'data-mjml-palette-css';

const BASE_FONTS = `
  --mj-font: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --mj-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
`;

const LIGHT_FALLBACK = `${BASE_FONTS}\n${themeCssDeclarations(getThemeTokens(DEFAULT_LIGHT_THEME))}\n`;
const DARK_FALLBACK = `${BASE_FONTS}\n${themeCssDeclarations(getThemeTokens(DEFAULT_DARK_THEME))}\n`;

const E = '.gjs-editor-cont';

export const THEME_CSS = `
html[data-mjml-theme] { ${LIGHT_FALLBACK} }
html[data-mjml-theme="dark"] { ${DARK_FALLBACK} }
/* Browser surfaces follow the theme too. */
html[data-mjml-theme] { accent-color: var(--mj-accent); caret-color: var(--mj-accent); }
html[data-mjml-theme] ::selection { background: var(--mj-accent-soft-2); }
html[data-mjml-theme] :where(button, a, summary, [role="button"], [role="tab"], [tabindex]:not(input, textarea)):focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }

${E} { font-family: var(--mj-font); font-size: 11px; color: var(--mj-fg); background: var(--mj-canvas); -webkit-font-smoothing: antialiased; }
${E} .gjs-one-bg { background-color: var(--mj-bg); }
${E} .gjs-two-color { color: var(--mj-fg); }
${E} .gjs-three-bg { background-color: var(--mj-accent); color: var(--mj-accent-fg); }
${E} .gjs-four-color, ${E} .gjs-four-color-h:hover { color: var(--mj-accent); }
${E} * { scrollbar-width: thin; scrollbar-color: var(--mj-scroll) transparent; }
${E} ::-webkit-scrollbar { width: 8px; height: 8px; }
${E} ::-webkit-scrollbar-thumb { background: var(--mj-scroll); border-radius: 8px; border: 2px solid transparent; background-clip: padding-box; }
${E} ::-webkit-scrollbar-track { background: transparent; }

/* ---------- top bar ---------- */
${E} .gjs-pn-panel { box-shadow: none; }
${E} .gjs-pn-btn { color: var(--mj-fg); }
${E} .gjs-pn-commands .gjs-pn-btn:hover, ${E} .gjs-pn-options .gjs-pn-btn:hover { background: var(--mj-hover); }
${E} .gjs-pn-commands .gjs-pn-btn.gjs-pn-active, ${E} .gjs-pn-options .gjs-pn-btn.gjs-pn-active {
  background: var(--mj-accent-soft); color: var(--mj-accent); box-shadow: none;
}

/* ---------- canvas ---------- */
/* The desk: grey with a dot pattern, both picked from the canvas's
   right-click menu (canvasDesk.ts sets html[data-mj-desk] and
   [data-mj-desk-color]; no attribute = Dots on Grey). */
html[data-mjml-theme] { --mj-desk: #d2d4d4; --mj-desk-dot: rgba(38, 44, 48, 0.2); --mj-desk-major: rgba(38, 44, 48, 0.34); }
html[data-mjml-theme="dark"] { --mj-desk: #3a3f42; --mj-desk-dot: rgba(255, 255, 255, 0.13); --mj-desk-major: rgba(255, 255, 255, 0.26); }
/* Other desk colors (html[data-mj-desk-color]) come from canvasDesk.ts. */
${E} .gjs-cv-canvas {
  background-color: var(--mj-desk);
  background-image: radial-gradient(circle, var(--mj-desk-dot) 1px, transparent 1.5px);
  background-size: 16px 16px;
  background-position: 8px 8px;
}
html[data-mj-desk="fine"] ${E} .gjs-cv-canvas {
  background-image: radial-gradient(circle, var(--mj-desk-dot) 0.7px, transparent 1.1px);
  background-size: 8px 8px;
  background-position: 4px 4px;
}
html[data-mj-desk="large"] ${E} .gjs-cv-canvas {
  background-image: radial-gradient(circle, var(--mj-desk-dot) 1.6px, transparent 2.2px);
  background-size: 28px 28px;
  background-position: 14px 14px;
}
html[data-mj-desk="graph"] ${E} .gjs-cv-canvas {
  background-image:
    radial-gradient(circle, var(--mj-desk-major) 1.6px, transparent 2.2px),
    radial-gradient(circle, var(--mj-desk-dot) 0.8px, transparent 1.2px);
  background-size: 60px 60px, 12px 12px;
  background-position: 30px 30px, 6px 6px;
}
html[data-mj-desk="staggered"] ${E} .gjs-cv-canvas {
  background-image:
    radial-gradient(circle, var(--mj-desk-dot) 1.1px, transparent 1.6px),
    radial-gradient(circle, var(--mj-desk-dot) 1.1px, transparent 1.6px);
  background-size: 20px 20px;
  background-position: 0 0, 10px 10px;
}
${E} .gjs-frame-wrapper { box-shadow: var(--mj-frame-shadow); border-radius: 6px; }
/* The email sits on the canvas like an artboard: room on every side, so
   the resize grips in the gutter are never clipped behind the panels.
   The collapsible viewport dock hovers cleanly over the bottom edge. */
${E} .gjs-cv-canvas .gjs-frame-wrapper {
  top: calc(24px / var(--mj-fit, 1)) !important; bottom: calc(24px / var(--mj-fit, 1)); height: auto !important; margin: 0 auto;
  max-width: calc(100% - 48px / var(--mj-fit, 1)); border-radius: 6px;
}
/* Zoomed in past the canvas: keep the real width, centred (Space+drag pans). */
${E} .gjs-cv-canvas.mjml-canvas-overflow .gjs-frame-wrapper {
  max-width: none; left: calc(50% - var(--mj-frame-w, 100%) / 2) !important; right: auto; margin: 0;
}
${E} .gjs-frame { border-radius: 6px; }
${E} .gjs-cv-canvas .gjs-highlighter, ${E} .gjs-cv-canvas .gjs-highlighter-sel { outline: 1px solid var(--mj-accent) !important; outline-offset: -1px; }

/* Hover badge: icon + name pill, 4px above the element. */
${E} .gjs-badge {
  background: var(--mj-accent); color: var(--mj-accent-fg); font: 600 10.5px/12px var(--mj-font); padding: 3px 6px; border-radius: 4px;
  white-space: nowrap; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
}
${E} .gjs-badge__icon { display: inline-flex; vertical-align: top; width: 12px; height: 12px; margin-right: 4px; }
${E} .gjs-badge__icon svg { width: 12px; height: 12px; fill: none; stroke: currentColor; }
${E} .gjs-badge__name { display: inline-block; vertical-align: top; padding: 0; }

/* Component toolbar: elevated pill of 26px icon buttons. */
${E} .gjs-toolbar {
  background: var(--mj-bg); color: var(--mj-fg); border-radius: 8px; box-shadow: var(--mj-shadow); padding: 3px;
  display: inline-flex; align-items: center; gap: 2px;
}
${E} .gjs-toolbar > div { display: inline-flex; align-items: center; gap: 2px; }
${E} .gjs-toolbar-item {
  width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center; border-radius: 5px; padding: 0;
  color: var(--mj-fg-2); cursor: pointer; transition: background-color .12s, color .12s;
}
${E} .gjs-toolbar-item:hover { background: var(--mj-hover); color: var(--mj-fg); }
${E} .gjs-toolbar-item svg { width: 15px; height: 15px; fill: none; stroke: currentColor; }
${E} .gjs-toolbar-item.mjml-tlb-move { cursor: grab; }
${E} .gjs-toolbar-item.mjml-tlb-move:active { cursor: grabbing; }
${E} .gjs-toolbar-item.mjml-tlb-delete:hover { color: var(--mj-danger); background: color-mix(in srgb, var(--mj-danger) 14%, transparent); }
html.mjml-alt-measure ${E} .gjs-toolbar, body.mjih-dragging ${E} .gjs-toolbar, html.mjml-dragging ${E} .gjs-toolbar { visibility: hidden; }
/* Alt-measure: an unobstructed inspect view (the guides name the target). */
html.mjml-alt-measure ${E} .gjs-badge { display: none !important; }

/* Drop insertion: a 2px beam with round end caps. */
${E} .gjs-placeholder.horizontal, ${E} .gjs-placeholder.vertical { border-width: 0 !important; border-color: transparent !important; }
${E} .gjs-placeholder.horizontal { margin: -1px 0 0; }
${E} .gjs-placeholder.vertical { margin: 0 0 0 -1px; }
${E} .gjs-placeholder-int {
  position: relative; padding: 0; border-radius: 1px; background-color: var(--mj-accent) !important;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.85);
}
${E} .gjs-placeholder.horizontal .gjs-placeholder-int { height: 2px; width: 100%; }
${E} .gjs-placeholder.vertical .gjs-placeholder-int { width: 2px; height: 100%; }
${E} .gjs-placeholder-int::before, ${E} .gjs-placeholder-int::after {
  content: ''; position: absolute; width: 6px; height: 6px; border-radius: 50%;
  background: var(--mj-accent); box-shadow: 0 0 0 1.5px #fff;
}
${E} .gjs-placeholder.horizontal .gjs-placeholder-int::before { left: -3px; top: -2px; }
${E} .gjs-placeholder.horizontal .gjs-placeholder-int::after { right: -3px; top: -2px; }
${E} .gjs-placeholder.vertical .gjs-placeholder-int::before { top: -3px; left: -2px; }
${E} .gjs-placeholder.vertical .gjs-placeholder-int::after { bottom: -3px; left: -2px; }

${E} .gjs-resizer-h { border: 1px solid var(--mj-accent); background: #fff; border-radius: 1px; width: 8px; height: 8px; }
/* The box-model overlay (canvasInspector.ts) draws spacing accurately:
   the core's margin/padding fills would only clash with it. */
${E} .gjs-margin-v-el, ${E} .gjs-padding-v-el, ${E} .gjs-offset-v-top, ${E} .gjs-offset-v-bottom, ${E} .gjs-offset-v-left, ${E} .gjs-offset-v-right,
${E} .gjs-fixedmargin-v-el, ${E} .gjs-fixedpadding-v-el { background-color: transparent !important; }

@media (prefers-reduced-motion: reduce) {
  ${E} .gjs-toolbar-item, ${E} .gjs-block { transition: none; }
  ${E} .gjs-placeholder { transition: none !important; }
}

/* ---------- inputs / buttons (core) ---------- */
${E} .gjs-field, ${E} .gjs-input-holder input, ${E} .gjs-field input, ${E} .gjs-field select, ${E} .gjs-field textarea {
  background-color: var(--mj-input); color: var(--mj-fg); border: 1px solid transparent; border-radius: 5px; box-shadow: none; font: inherit;
}
${E} .gjs-field:hover { background-color: var(--mj-input-hover); }
${E} .gjs-field:focus-within { border-color: var(--mj-accent); background-color: var(--mj-bg); }
${E} .gjs-field input, ${E} .gjs-field select { border: 0; background: transparent; }
${E} .gjs-btn-prim, .gjs-mdl-dialog .gjs-btn-prim {
  background: var(--mj-accent); color: var(--mj-accent-fg); border: 0; border-radius: 5px; padding: 7px 12px;
  font: 500 11px/1 var(--mj-font); cursor: pointer;
}
${E} .gjs-btn-prim:hover, .gjs-mdl-dialog .gjs-btn-prim:hover { background: var(--mj-accent-2); }

/* ---------- traits (Settings section of the Design panel) ---------- */
/* Same grid and fields as the Design panel's own rows (64px label, 8px gap). */
${E} .gjs-trt-traits { font-size: 11px; display: grid; gap: 2px; }
${E} .gjs-trt-trait { padding: 0; min-height: 28px; display: grid; grid-template-columns: 64px minmax(0, 1fr); align-items: center; gap: 8px; }
${E} .gjs-trt-trait .gjs-label-wrp { width: auto; min-width: 0; color: var(--mj-fg-2); }
${E} .gjs-trt-trait .gjs-label { font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${E} .gjs-trt-trait .gjs-field-wrp { min-width: 0; }
${E} .gjs-trt-trait .gjs-field { height: 28px; display: flex; align-items: center; border-radius: 5px; border: 1px solid transparent; background: var(--mj-input); }
${E} .gjs-trt-trait .gjs-field:hover { border-color: var(--mj-line-2); background: var(--mj-input); }
${E} .gjs-trt-trait .gjs-field:focus-within { border-color: var(--mj-accent); background: var(--mj-bg); }
${E} .gjs-trt-trait .gjs-field input, ${E} .gjs-trt-trait .gjs-field select { height: 26px; padding: 0 6px; width: 100%; font: 11px var(--mj-font); color: var(--mj-fg); }
${E} .gjs-trt-trait .gjs-field input::placeholder { color: var(--mj-fg-3); opacity: 1; }
${E} .gjs-trt-trait .gjs-field-checkbox { width: 16px; height: 16px; padding: 0; background: var(--mj-input); }
${E} .gjs-trt-header { display: none; }

/* ---------- blocks ---------- */
${E} .gjs-blocks-c { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 6px; padding: 4px 12px 12px; }
${E} .gjs-block-categories { background: transparent; }
${E} .gjs-block-category { border: 0; }
${E} .gjs-block-category .gjs-title {
  background: transparent; border: 0; padding: 12px 12px 6px; font: 600 11px/1 var(--mj-font); color: var(--mj-fg);
  letter-spacing: 0; display: flex; align-items: center; gap: 4px;
}
${E} .gjs-block-category .gjs-title:hover { color: var(--mj-fg); }
${E} .gjs-block-category .gjs-caret-icon { order: 2; margin-left: auto; color: var(--mj-fg-3); }
${E} .gjs-block {
  width: auto; min-height: 0; height: auto; margin: 0; padding: 10px 6px 8px; border-radius: 6px;
  border: 1px solid var(--mj-line); background: var(--mj-bg); color: var(--mj-fg); box-shadow: none;
  font: 400 11px/1.25 var(--mj-font); display: flex; flex-direction: column; align-items: center; gap: 6px;
  transition: border-color .12s, background .12s;
}
${E} .gjs-block:hover { border-color: var(--mj-accent); background: var(--mj-accent-soft); color: var(--mj-fg); box-shadow: none; }
${E} .gjs-block__media { margin: 0; color: var(--mj-fg-2); }
${E} .gjs-block .mj-block-icon { display: block; width: 24px; height: 24px; }
${E} .gjs-block-label { font-size: 11px; }
/* .mah components: a wireframe preview across the whole row. */
${E} .gjs-block.mah-cmp-block { grid-column: 1 / -1; padding: 8px 8px 7px; }
${E} .gjs-block.mah-cmp-block .gjs-block__media { width: 100%; }
${E} .mah-cmp-preview { display: block; width: 100%; height: 56px; }

/* ---------- modal / asset manager ---------- */
.gjs-mdl-container { background-color: rgba(0, 0, 0, 0.35); }
.gjs-mdl-dialog {
  background: var(--mj-bg) !important; color: var(--mj-fg) !important; border-radius: 12px; border: 0;
  box-shadow: var(--mj-shadow); font-family: var(--mj-font); font-size: 12px; overflow: hidden;
}
.gjs-mdl-header { border-bottom: 1px solid var(--mj-line); padding: 14px 16px; }
.gjs-mdl-title { font: 600 13px/1.2 var(--mj-font); }
.gjs-mdl-btn-close { color: var(--mj-fg-2); font-size: 20px; opacity: 1; }
.gjs-mdl-content { border-top: 0; padding: 16px; }
.gjs-am-assets-cont, .gjs-am-file-uploader > form { background: var(--mj-bg-2); border-radius: 8px; border: 0; }
.gjs-am-add-asset .gjs-field { background: var(--mj-input); border-radius: 6px; }
.gjs-am-asset { border-bottom: 1px solid var(--mj-line); }
.gjs-am-assets-header, .gjs-am-file-uploader #gjs-am-title { color: var(--mj-fg-2); }

/* ---------- rich text toolbar ---------- */
${E} .gjs-rte-toolbar { background: var(--mj-bg) !important; border: 0; border-radius: 8px; box-shadow: var(--mj-shadow); padding: 2px; }
/* Two rows: one is wider than a narrow canvas. */
${E} .gjs-rte-actionbar { display: flex; flex-wrap: wrap; width: 252px; }
${E} .gjs-rte-action { color: var(--mj-fg); border: 0; border-radius: 5px; width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; }
${E} .gjs-rte-action:hover { background: var(--mj-hover); }
${E} .gjs-rte-active { background: var(--mj-accent-soft); color: var(--mj-accent); }

/* ---------- color picker (spectrum, mounted in <body>) ---------- */
.sp-container.gjs-one-bg, .sp-container { background: var(--mj-bg, #fff); border: 0; border-radius: 10px; box-shadow: var(--mj-shadow); font-family: var(--mj-font); }
.sp-container button { border-radius: 5px; }

/* ---------- preview mode ---------- */
/* The top bar stays (devices, exit with the eye button or Esc); the canvas
   fills the rest. The core's corner exit icon isn't used. */
${E}.mjml-preview .gjs-cv-canvas { left: 0 !important; width: 100% !important; top: 44px !important; height: calc(100% - 44px - var(--mjml-status-h, 0px)) !important; }
${E} .gjs-off-prv { display: none !important; }
`;

/** Canvas (iframe) CSS: selection outlines and editing affordances. */
export const CANVAS_THEME_CSS = `
:root { --mj-sel: #0d99ff; }
.gjs-selected { outline: 2px solid var(--mj-sel) !important; outline-offset: -2px !important; }
.gjs-selected-parent { outline: 1px dashed color-mix(in srgb, var(--mj-sel) 60%, transparent) !important; outline-offset: -1px; }
.gjs-dashed *[data-gjs-highlightable] { outline: 1px dashed color-mix(in srgb, var(--mj-sel) 30%, transparent); outline-offset: -1px; }
html.mjml-previewing .gjs-dashed *[data-gjs-highlightable] { outline: none !important; }
.gjs-freezed { opacity: 0.5; pointer-events: none; }
*::selection { background: color-mix(in srgb, var(--mj-sel) 30%, transparent); }
`;

/** Push the editor accent into a canvas frame (its CSS can't see our tokens). */
export function syncFrameAccent(doc?: Document | null) {
  if (!doc?.documentElement || typeof document === 'undefined') return;
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--mj-accent').trim();
  accent && doc.documentElement.style.setProperty('--mj-sel', accent);
}

const listeners = new Set<(tokens: ResolvedThemeTokens) => void>();
let storageBound = false;

function ensureThemeCss() {
  if (typeof document === 'undefined') return;
  if (!document.head.querySelector(`style[${STYLE_ATTR}]`)) {
    const style = document.createElement('style');
    style.setAttribute(STYLE_ATTR, '');
    style.textContent = THEME_CSS;
    document.head.appendChild(style);
  }
  if (!storageBound && typeof window !== 'undefined') {
    storageBound = true;
    window.addEventListener('storage', (e) => {
      if (e.key === THEME_KEY && e.newValue) applyTheme(e.newValue, false);
    });
  }
}

function applyPaletteCss(tokens: ResolvedThemeTokens) {
  if (typeof document === 'undefined') return;
  let style = document.head.querySelector<HTMLStyleElement>(`style[${PALETTE_STYLE_ATTR}]`);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute(PALETTE_STYLE_ATTR, '');
    document.head.appendChild(style);
  }
  style.textContent = `html[data-mjml-palette="${tokens.id}"] {\n${BASE_FONTS}${themeCssDeclarations(tokens)}\n}\n`;
}

const prefersDark = () => !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches;

export function isKnownThemeId(value: unknown): value is string {
  return typeof value === 'string' && !!getThemePalette(value);
}

/** Resolve a mode (`dark`, `light`, `system`, or any Omarchy theme id) to a concrete theme id. */
export function resolveThemeId(mode: ThemeMode): string {
  if (mode === 'system') {
    const dark = prefersDark();
    const own = pref(dark ? 'themeDark' : 'themeLight');
    return isKnownThemeId(own) ? own : dark ? DEFAULT_DARK_THEME : DEFAULT_LIGHT_THEME;
  }
  if (mode === 'dark') return DEFAULT_DARK_THEME;
  if (mode === 'light') return DEFAULT_LIGHT_THEME;
  return isKnownThemeId(mode) ? mode : DEFAULT_DARK_THEME;
}

export function readThemeMode(fallback: ThemeMode): ThemeMode {
  try {
    const stored = globalThis.localStorage?.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system' || isKnownThemeId(stored)) return stored;
  } catch {
    // storage unavailable
  }
  return fallback;
}

/** The theme goes with the computer's light or dark setting (which two themes: Settings). */
export const followsSystem = () => readThemeMode('dark') === 'system';

let watching = false;
/** Follow the computer's light/dark switch, and the two themes picked for it, while the theme is "system". */
export function watchSystemTheme() {
  if (watching || typeof globalThis.matchMedia !== 'function') return;
  watching = true;
  const again = () => followsSystem() && applyTheme('system', true);
  globalThis.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', again);
  onPref(['themeDark', 'themeLight'], again);
}

/** Subscribe to theme changes. Returns an unsubscribe function. */
export function onThemeChange(fn: (tokens: ResolvedThemeTokens) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** List every bundled theme with its resolved tokens and swatches. */
export function listThemes(): ResolvedThemeTokens[] {
  return allThemeTokens();
}

/**
 * Resolve and apply a theme (mode or Omarchy theme id).
 * Returns the applied polarity (`light` | `dark`).
 */
export function applyTheme(mode: ThemeMode, persist = false): ThemePolarity {
  ensureThemeCss();
  const id = resolveThemeId(mode);
  const tokens = getThemeTokens(id);
  applyPaletteCss(tokens);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-mjml-theme', tokens.mode);
    root.setAttribute('data-mjml-palette', tokens.id);
    root.style.background = tokens.canvasBg;
    const meta = document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = tokens.themeColor;
  }
  if (persist) {
    try {
      globalThis.localStorage?.setItem(THEME_KEY, mode === 'system' ? 'system' : tokens.id);
      globalThis.localStorage?.setItem(THEME_BG_KEY, tokens.canvasBg);
      globalThis.localStorage?.setItem(THEME_META_KEY, tokens.themeColor);
    } catch {
      // storage unavailable
    }
  }
  listeners.forEach((fn) => {
    try {
      fn(tokens);
    } catch {
      // listener errors never break theme switching
    }
  });
  return tokens.mode;
}

/** Polarity of the currently active theme (`light` | `dark`). */
export const currentTheme = (): ThemePolarity =>
  typeof document !== 'undefined' && document.documentElement.getAttribute('data-mjml-theme') === 'light' ? 'light' : 'dark';

/** Active Omarchy theme id (e.g. `everforest`, `tokyo-night`, `catppuccin-latte`). */
export const currentThemeId = (): string => {
  if (typeof document === 'undefined') return DEFAULT_DARK_THEME;
  const pal = document.documentElement.getAttribute('data-mjml-palette');
  if (isKnownThemeId(pal)) return pal;
  return document.documentElement.getAttribute('data-mjml-theme') === 'light' ? DEFAULT_LIGHT_THEME : DEFAULT_DARK_THEME;
};

/** Full resolved tokens & metadata for the currently active theme. */
export const currentThemeInfo = (): ResolvedThemeTokens => getThemeTokens(currentThemeId());
