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
  /* Everforest Light, the counterpart of the dark palette. */
  --mj-bg: #fdf6e3;
  --mj-bg-2: #f4f0d9;
  --mj-bg-3: #e9e5cf;
  --mj-canvas: #efebd4;
  --mj-fg: #4f5b62;
  --mj-fg-2: #66736b;
  --mj-fg-3: #7d8a7f;
  --mj-line: rgba(92, 106, 114, 0.12);
  --mj-line-2: rgba(92, 106, 114, 0.22);
  --mj-hover: rgba(92, 106, 114, 0.06);
  --mj-active: rgba(92, 106, 114, 0.11);
  --mj-input: #f4f0d9;
  --mj-input-hover: #efebd4;
  --mj-accent: #2f7fae;
  --mj-accent-2: #286f99;
  --mj-accent-fg: #ffffff;
  --mj-accent-soft: rgba(58, 148, 197, 0.13);
  --mj-accent-soft-2: rgba(58, 148, 197, 0.28);
  --mj-override: #b8478f;
  --mj-override-soft: rgba(223, 105, 186, 0.14);
  --mj-warn: #a36200;
  --mj-danger: #c9393c;
  --mj-success: #6f8a00;
  --mj-shadow: 0 0 0 1px rgba(92, 106, 114, 0.1), 0 6px 16px rgba(92, 80, 50, 0.12), 0 18px 40px -12px rgba(92, 80, 50, 0.18);
  --mj-frame-shadow: 0 0 0 1px rgba(92, 106, 114, 0.1), 0 4px 18px rgba(92, 80, 50, 0.1);
  --mj-scroll: rgba(92, 106, 114, 0.25);
  --mj-thumb: #fffbef;
  --mj-dot: rgba(92, 106, 114, 0.08);
  --mj-glow: rgba(255, 251, 239, 0.6);
  /* Canvas instruments: frame grips, box model, distance guides. */
  --mj-grip: #fffbef;
  --mj-grip-border: rgba(92, 106, 114, 0.5);
  --mj-pad: #237a5a;
  --mj-pad-fg: #ffffff;
  --mj-pad-fill: rgba(53, 167, 124, 0.16);
  --mj-pad-hatch: rgba(35, 122, 90, 0.16);
  --mj-margin: #8f5b00;
  --mj-margin-fg: #ffffff;
  --mj-margin-fill: rgba(223, 160, 0, 0.16);
  --mj-margin-hatch: rgba(143, 91, 0, 0.14);
  --mj-measure: #c93a62;
  --mj-measure-fg: #ffffff;
  color-scheme: light;
`;

/**
 * Dark: the Everforest palette (Omarchy). Layered by elevation rather than
 * borders — desk < panels < controls < raised thumbs — so the white email
 * sheet is the only bright object in the room.
 */
const DARK = `
  --mj-bg: #21272c;
  --mj-bg-2: #2d353b;
  --mj-bg-3: #3d484d;
  --mj-canvas: #181d20;
  --mj-fg: #d3c6aa;
  --mj-fg-2: #9da9a0;
  --mj-fg-3: #7a8478;
  --mj-line: rgba(211, 198, 170, 0.07);
  --mj-line-2: rgba(211, 198, 170, 0.14);
  --mj-hover: rgba(211, 198, 170, 0.05);
  --mj-active: rgba(211, 198, 170, 0.09);
  --mj-input: #2d353b;
  --mj-input-hover: #343f44;
  --mj-thumb: #475258;
  --mj-accent: #7fbbb3;
  --mj-accent-2: #93c9c1;
  --mj-accent-fg: #1e2326;
  --mj-accent-soft: rgba(127, 187, 179, 0.15);
  --mj-accent-soft-2: rgba(127, 187, 179, 0.3);
  --mj-override: #d699b6;
  --mj-override-soft: rgba(214, 153, 182, 0.16);
  --mj-warn: #dbbc7f;
  --mj-danger: #e67e80;
  --mj-success: #a7c080;
  --mj-shadow: 0 0 0 1px rgba(211, 198, 170, 0.08), 0 8px 20px rgba(0, 0, 0, 0.4), 0 24px 48px -12px rgba(0, 0, 0, 0.55);
  --mj-frame-shadow: 0 0 0 1px rgba(211, 198, 170, 0.06), 0 2px 6px rgba(0, 0, 0, 0.3), 0 30px 80px -20px rgba(0, 0, 0, 0.8);
  --mj-dot: rgba(211, 198, 170, 0.06);
  --mj-glow: rgba(167, 192, 128, 0.05);
  --mj-scroll: rgba(211, 198, 170, 0.16);
  --mj-grip: #5d6a66;
  --mj-grip-border: rgba(211, 198, 170, 0.22);
  --mj-pad: #83c092;
  --mj-pad-fg: #1e2326;
  --mj-pad-fill: rgba(131, 192, 146, 0.2);
  --mj-pad-hatch: rgba(131, 192, 146, 0.2);
  --mj-margin: #dbbc7f;
  --mj-margin-fg: #1e2326;
  --mj-margin-fill: rgba(219, 188, 127, 0.2);
  --mj-margin-hatch: rgba(219, 188, 127, 0.2);
  --mj-measure: #c93a62;
  --mj-measure-fg: #ffffff;
  color-scheme: dark;
`;

const E = '.gjs-editor-cont';

export const THEME_CSS = `
html[data-mjml-theme] { ${LIGHT} }
html[data-mjml-theme="dark"] { ${DARK} }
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
/* The desk: a faint dot grid under a soft pool of light where the email sits. */
${E} .gjs-cv-canvas {
  background-color: var(--mj-canvas);
  background-image:
    radial-gradient(ellipse 60% 70% at 50% 35%, var(--mj-glow), transparent 70%),
    radial-gradient(var(--mj-dot) 1px, transparent 1.2px);
  background-size: 100% 100%, 16px 16px;
  background-position: 0 0, 8px 8px;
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
${E} .gjs-layer-title-inn { padding-right: 48px; }
${E} .gjs-layer-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0; margin: 0; height: auto; max-width: none; line-height: 16px; letter-spacing: 0; font-weight: 400; flex: 0 1 auto; min-width: 0; }
${E} .gjs-layer-title-inn:not(:has(.mjl-sum)) .gjs-layer-name { flex: 1 1 auto; }
${E} .mjl-sum { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mj-fg-3); font-size: 11px; line-height: 16px; }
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
/* Leaf rows keep the caret's room, so they line up with their siblings. */
${E} .gjs-layer-no-chld .gjs-layer-caret { display: inline-flex !important; visibility: hidden; }
/* Rows inside an #if / #foreach block are indented under it. */
/* The core indents from 30px + 10px/level: start at the panel gutter (16px). */
${E} .gjs-layer-title-inn { margin-left: calc(var(--mjtpl-depth, 0) * 12px - 24px); }
${E} .gjs-layer__t-mj-tpl .gjs-layer-name { font-family: var(--mj-mono); font-size: 11px; color: var(--mj-fg-2); font-variant-ligatures: none; font-feature-settings: 'liga' 0, 'calt' 0; }
/* The root (Body) is always open: its caret would only mislead. */
${E} .mjf-layers > .gjs-layer > .gjs-layer-title-c .gjs-layer-caret { visibility: hidden; }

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
${E} .gjs-rte-actionbar { display: flex; }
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
