/**
 * Editor theme: Figma-like tokens (light + dark) and the restyle of every
 * core GrapesJS surface the plugin shows (top bar, layers, blocks, traits,
 * modal, asset manager, rich text toolbar, color picker, canvas overlays).
 *
 * Tokens live on <html> (`data-mjml-theme`), so popovers mounted in <body>
 * (device bar menus, color picker) share them. Only `--mj-*` variables and
 * selectors scoped to the editor are added — nothing leaks to the host page.
 */
export type ThemeMode = 'light' | 'dark' | 'system';
export const THEME_KEY = 'mjml-theme';
const STYLE_ATTR = 'data-mjml-theme-css';

const LIGHT = `
  --mj-font: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --mj-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --mj-bg: #ffffff;
  --mj-bg-2: #f5f5f5;
  --mj-bg-3: #ebebeb;
  --mj-canvas: #f0f0f0;
  --mj-fg: #1e1e1e;
  --mj-fg-2: rgba(0, 0, 0, 0.6);
  --mj-fg-3: rgba(0, 0, 0, 0.38);
  --mj-line: #e6e6e6;
  --mj-line-2: #d9d9d9;
  --mj-hover: rgba(0, 0, 0, 0.05);
  --mj-active: rgba(0, 0, 0, 0.09);
  --mj-input: #f5f5f5;
  --mj-input-hover: #ededed;
  --mj-accent: #0d99ff;
  --mj-accent-2: #007be5;
  --mj-accent-fg: #ffffff;
  --mj-accent-soft: #e5f4ff;
  --mj-accent-soft-2: #bde3ff;
  --mj-override: #8a38f5;
  --mj-override-soft: #f2e9fe;
  --mj-warn: #b86200;
  --mj-danger: #f24822;
  --mj-shadow: 0 2px 5px rgba(0, 0, 0, 0.15), 0 10px 16px rgba(0, 0, 0, 0.12), 0 0 0.5px rgba(0, 0, 0, 0.15);
  --mj-frame-shadow: 0 0 0 1px rgba(0, 0, 0, 0.06), 0 4px 18px rgba(0, 0, 0, 0.08);
  --mj-scroll: rgba(0, 0, 0, 0.18);
  color-scheme: light;
`;

const DARK = `
  --mj-bg: #2c2c2c;
  --mj-bg-2: #383838;
  --mj-bg-3: #444444;
  --mj-canvas: #1e1e1e;
  --mj-fg: #ffffff;
  --mj-fg-2: rgba(255, 255, 255, 0.7);
  --mj-fg-3: rgba(255, 255, 255, 0.42);
  --mj-line: #444444;
  --mj-line-2: #555555;
  --mj-hover: rgba(255, 255, 255, 0.06);
  --mj-active: rgba(255, 255, 255, 0.1);
  --mj-input: #383838;
  --mj-input-hover: #404040;
  --mj-accent-soft: rgba(13, 153, 255, 0.2);
  --mj-accent-soft-2: rgba(13, 153, 255, 0.35);
  --mj-override: #b58bff;
  --mj-override-soft: rgba(138, 56, 245, 0.22);
  --mj-warn: #ffb547;
  --mj-shadow: 0 2px 5px rgba(0, 0, 0, 0.35), 0 10px 24px rgba(0, 0, 0, 0.45), 0 0 0.5px rgba(255, 255, 255, 0.25);
  --mj-frame-shadow: 0 0 0 1px rgba(255, 255, 255, 0.06), 0 4px 18px rgba(0, 0, 0, 0.4);
  --mj-scroll: rgba(255, 255, 255, 0.2);
  color-scheme: dark;
`;

const E = '.gjs-editor-cont';

export const THEME_CSS = `
html[data-mjml-theme] { ${LIGHT} }
html[data-mjml-theme="dark"] { ${DARK} }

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
${E} .gjs-cv-canvas { background: var(--mj-canvas); }
${E} .gjs-frame-wrapper { box-shadow: var(--mj-frame-shadow); }
${E} .gjs-cv-canvas .gjs-highlighter, ${E} .gjs-cv-canvas .gjs-highlighter-sel { outline: 1px solid var(--mj-accent) !important; outline-offset: -1px; }
${E} .gjs-badge {
  background: var(--mj-accent); color: #fff; font: 500 11px/1 var(--mj-font); padding: 4px 6px; border-radius: 3px;
  white-space: nowrap; box-shadow: none;
}
${E} .gjs-badge__icon { display: none; }
${E} .gjs-badge__name { padding: 0; }
${E} .gjs-toolbar { background: var(--mj-bg); color: var(--mj-fg); border-radius: 6px; box-shadow: var(--mj-shadow); padding: 2px; }
${E} .gjs-toolbar-item { width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; border-radius: 4px; padding: 0; }
${E} .gjs-toolbar-item:hover { background: var(--mj-hover); }
${E} .gjs-toolbar-item svg { width: 15px; height: 15px; }
${E} .gjs-placeholder, ${E} .gjs-placeholder-int { border-color: transparent var(--mj-accent) !important; }
${E} .gjs-placeholder-int { background-color: var(--mj-accent) !important; box-shadow: 0 0 0 1px #fff; }
${E} .gjs-resizer-h { border: 1px solid var(--mj-accent); background: #fff; border-radius: 1px; width: 8px; height: 8px; }
${E} .gjs-offset-v-top, ${E} .gjs-offset-v-bottom, ${E} .gjs-offset-v-left, ${E} .gjs-offset-v-right,
${E} .gjs-padding-v-top, ${E} .gjs-padding-v-bottom, ${E} .gjs-padding-v-left, ${E} .gjs-padding-v-right { background-color: rgba(13, 153, 255, 0.12); }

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
${E} .gjs-trt-traits { font-size: 11px; }
${E} .gjs-trt-trait { padding: 3px 0; display: flex; align-items: center; gap: 8px; }
${E} .gjs-trt-trait .gjs-label-wrp { width: 72px; min-width: 72px; color: var(--mj-fg-2); }
${E} .gjs-trt-trait .gjs-label { font-weight: 400; }
${E} .gjs-trt-trait .gjs-field-wrp { flex: 1; }
${E} .gjs-trt-trait .gjs-field { height: 28px; display: flex; align-items: center; }
${E} .gjs-trt-trait .gjs-field input, ${E} .gjs-trt-trait .gjs-field select { height: 26px; padding: 0 8px; width: 100%; }
${E} .gjs-trt-trait .gjs-field-checkbox { width: 16px; height: 16px; padding: 0; background: var(--mj-input); }
${E} .gjs-trt-header { display: none; }

/* ---------- layers ---------- */
${E} .gjs-layer-manager, ${E} .gjs-layers { background: transparent; }
${E} .gjs-layer { background: transparent; color: var(--mj-fg); font-size: 11px; position: relative; }
${E} .gjs-layer-title-c { background: transparent !important; }
${E} .gjs-layer-title { background: transparent; border: 0; padding-top: 0; padding-bottom: 0; height: 32px; display: flex; align-items: center; }
${E} .gjs-layer-title:hover { background: var(--mj-hover); }
${E} .gjs-layer.gjs-selected > .gjs-layer-title-c .gjs-layer-title,
${E} .gjs-layer.gjs-selected .gjs-layer-title { background: var(--mj-accent-soft); }
${E} .gjs-layer.gjs-hovered .gjs-layer-title { background: var(--mj-hover); }
${E} .gjs-layer.gjs-selected.gjs-hovered .gjs-layer-title { background: var(--mj-accent-soft); }
${E} .gjs-layer.gjs-selected .gjs-layer-name { font-weight: 600; }
${E} .gjs-layer-title-inn { display: flex; align-items: center; gap: 6px; min-width: 0; }
${E} .gjs-layer-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0; margin: 0 48px 0 0; height: auto; max-width: none; line-height: 16px; letter-spacing: 0; font-weight: 400; flex: 1 1 auto; min-width: 0; }
${E} .gjs-layer-title { font-weight: 400; letter-spacing: 0; font-size: 12px; }
${E} .gjs-layer__icon { padding: 0; max-width: none; width: auto; }
${E} .gjs-layer__icon { display: inline-flex; color: var(--mj-fg-2); }
${E} .gjs-layer__icon svg { width: 14px; height: 14px; }
${E} .gjs-layer-caret { width: 14px; display: inline-flex; justify-content: center; color: var(--mj-fg-3); position: static; }
${E} .gjs-layer-caret svg { width: 14px; height: 14px; }
${E} .gjs-layer-vis { left: auto; right: 6px; top: 0; height: 32px; padding: 0; display: flex; align-items: center; opacity: 0; color: var(--mj-fg-2); z-index: 1; }
${E} .gjs-layer-title-c:hover ~ .gjs-layer-vis, ${E} .gjs-layer-vis:hover { opacity: 1; }
${E} .gjs-layer.gjs-layer--hidden > .gjs-layer-vis, ${E} .gjs-layer-vis:has(.gjs-layer-vis-off[style*="inline"]) { opacity: 1; }
${E} .gjs-layer-vis svg { width: 14px; height: 14px; }
${E} .gjs-layer-count { display: none; }
${E} .gjs-layer-move { right: 28px; top: 0; height: 32px; padding: 0; display: flex; align-items: center; opacity: 0; color: var(--mj-fg-3); cursor: grab; }
${E} .gjs-layer-title-c:hover ~ .gjs-layer-move { opacity: 1; }
${E} .gjs-layer-move svg { width: 14px; height: 14px; }
${E} .gjs-layer.gjs-layer--hidden { opacity: 0.45; }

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
${E} .gjs-block-label { font-size: 11px; }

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
${E} .gjs-rte-actionbar { display: flex; }
${E} .gjs-rte-action { color: var(--mj-fg); border: 0; border-radius: 5px; width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; }
${E} .gjs-rte-action:hover { background: var(--mj-hover); }
${E} .gjs-rte-active { background: var(--mj-accent-soft); color: var(--mj-accent); }

/* ---------- color picker (spectrum, mounted in <body>) ---------- */
.sp-container.gjs-one-bg, .sp-container { background: var(--mj-bg, #fff); border: 0; border-radius: 10px; box-shadow: var(--mj-shadow); font-family: var(--mj-font); }
.sp-container button { border-radius: 5px; }

/* ---------- preview mode ---------- */
${E}.mjml-preview .gjs-cv-canvas { left: 0 !important; width: 100% !important; top: 0 !important; height: 100% !important; }
`;

/** Canvas (iframe) CSS: selection outlines and editing affordances. */
export const CANVAS_THEME_CSS = `
.gjs-selected { outline: 2px solid #0d99ff !important; outline-offset: -2px !important; }
.gjs-selected-parent { outline: 1px dashed rgba(13, 153, 255, 0.6) !important; outline-offset: -1px; }
.gjs-dashed *[data-gjs-highlightable] { outline: 1px dashed rgba(13, 153, 255, 0.28); outline-offset: -1px; }
.gjs-freezed { opacity: 0.5; pointer-events: none; }
*::selection { background: rgba(13, 153, 255, 0.28); }
`;

function ensureThemeCss() {
  if (typeof document === 'undefined' || document.head.querySelector(`style[${STYLE_ATTR}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = THEME_CSS;
  document.head.appendChild(style);
}

const prefersDark = () => !!globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches;

export function readThemeMode(fallback: ThemeMode): ThemeMode {
  try {
    const stored = globalThis.localStorage?.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
  } catch {
    // storage unavailable
  }
  return fallback;
}

/** Resolve and apply a theme mode. Returns the applied theme (`light` | `dark`). */
export function applyTheme(mode: ThemeMode, persist = false): 'light' | 'dark' {
  ensureThemeCss();
  const theme = mode === 'system' ? (prefersDark() ? 'dark' : 'light') : mode;
  if (typeof document !== 'undefined') document.documentElement.setAttribute('data-mjml-theme', theme);
  if (persist) {
    try {
      globalThis.localStorage?.setItem(THEME_KEY, mode);
    } catch {
      // storage unavailable
    }
  }
  return theme;
}

export const currentTheme = (): 'light' | 'dark' =>
  typeof document !== 'undefined' && document.documentElement.getAttribute('data-mjml-theme') === 'dark' ? 'dark' : 'light';
