/**
 * Styles for what draws itself in Studio (mhw-*): the code, the previews and
 * their tools, the file tree, the Inspector. The page around them is Svelte
 * (studio/view). Everything reads the `--mj-*` tokens, so it follows the theme.
 */
import { ensureEditorCss } from '../codeEditor/editorCss';

const STYLE_ATTR = 'data-mhw-studio';

const CSS = `
.mhw [hidden] { display: none !important; }
.mhw {
  --mhw-card-w: 264px;
  --mj-brand-yahoo: #a37bff;
  position: fixed; inset: 0; z-index: 900;
  display: grid; grid-template-rows: 44px minmax(0, 1fr) 26px;
  background: var(--mj-bg); color: var(--mj-fg);
  font: 12px/1.35 var(--mj-font, Inter, ui-sans-serif, system-ui, sans-serif);
  -webkit-font-smoothing: antialiased;
}
.mhw *, .mhw *::before, .mhw *::after { box-sizing: border-box; }
/* Svelte views in it (.ui) size their own. */
.mhw svg:where(:not(.ui svg)) { width: 14px; height: 14px; flex: none; display: inline-block; }
.mhw-dot-ring {
  width: 8px; height: 8px; border-radius: 50%; flex: none; display: inline-block;
  border: 1.5px solid var(--mj-accent); border-top-color: transparent;
  animation: mhw-spin 0.8s linear infinite;
}
@keyframes mhw-spin { to { transform: rotate(360deg); } }

/* ---------- The code ---------- */
.mhw-code-body { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: row; }
.mhw-code-body > .mhw-code-split { flex: 1; }
.mhw-code-split {
  flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: row;
  position: relative;
}
.mhw-editor-box {
  flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column;
  position: relative;
}
.mhw-editor-box[hidden] { display: none; }
.mhw-code-split[data-mode="split"] .mhw-output-box {
  border-left: 1px solid var(--mj-line-2);
}
.mhw-out-sub {
  height: 26px; flex: none; display: flex; align-items: center; justify-content: space-between;
  padding: 0 8px 0 10px; background: var(--mj-canvas);
  border-bottom: 1px solid var(--mj-line);
  font-size: 11px; font-weight: 600; color: var(--mj-fg-2);
}
.mhw-out-sub[hidden] { display: none; }
.mhw-monaco-host { flex: 1; min-height: 0; min-width: 0; position: relative; }
.mhw-fallback-input, .mhw-fallback-output {
  position: absolute; inset: 0; margin: 0; padding: 10px 12px;
  border: 0; outline: none; resize: none;
  background: var(--mj-bg); color: var(--mj-fg);
  font: 12px/1.6 var(--mj-mono, ui-monospace, monospace);
  overflow: auto;
}
.mhw-fallback-output {
  background: var(--mj-canvas); color: var(--mj-fg-2);
  white-space: pre-wrap; word-break: break-all;
}
.mhw-fallback-output.is-nowrap { white-space: pre; word-break: normal; }
.mhw-fallback-input[hidden], .mhw-fallback-output[hidden] { display: none; }
/* Split's diff: what the tools removed (input) and added (output); spacing is ignored. */
.mhw-diff-del { background: color-mix(in srgb, var(--mj-danger) 24%, transparent); border-radius: 2px; }
.mhw-diff-add { background: color-mix(in srgb, var(--mj-success) 26%, transparent); border-radius: 2px; }
.mhw-sync-line { background: var(--mj-accent-soft) !important; }
.mhw-sync-span {
  background: var(--mj-accent-soft) !important;
  box-shadow: inset 0 0 0 1px rgba(127, 187, 179, 0.45);
  border-radius: 2px;
}

/* ---------- The files: @pierre/trees (an email with test data is a folder: email, XML, derived.vm, cases/) ---------- */
.mhw-tree {
  flex: 1; min-height: 0; position: relative; overflow: hidden;
  --trees-bg-override: var(--mj-canvas);
  --trees-bg-muted-override: var(--mj-hover);
  --trees-fg-override: var(--mj-fg);
  --trees-fg-muted-override: var(--mj-fg-3);
  --trees-accent-override: var(--mj-accent);
  --trees-border-color-override: var(--mj-line);
  --trees-selected-bg-override: var(--mj-accent-soft);
  --trees-selected-fg-override: var(--mj-fg);
  --trees-selected-focused-border-color-override: transparent;
  --trees-focus-ring-color-override: var(--mj-accent);
  --trees-input-bg-override: var(--mj-bg);
  --trees-search-bg-override: var(--mj-bg);
  --trees-search-fg-override: var(--mj-fg);
  --trees-scrollbar-thumb-override: var(--mj-scroll, rgba(211, 198, 170, .18));
  --trees-indent-guide-bg-override: var(--mj-line);
  --trees-font-family-override: var(--mj-font);
  --trees-font-size-override: 11.5px;
  --trees-git-modified-color-override: var(--mj-warn);
  --trees-git-added-color-override: var(--mj-success);
  --trees-status-added-override: var(--mj-success);
  --trees-status-modified-override: var(--mj-warn);
}
.mhw-tree > file-tree-container { display: block; width: 100%; height: 100%; }

/* ---------- The previews on their dotted desk ---------- */
.mhw-center {
  display: flex; flex-direction: column; min-height: 0; min-width: 0; position: relative;
  background-color: var(--mj-desk, #2c3135);
  background-image: radial-gradient(circle, var(--mj-desk-dot, rgba(255,255,255,0.08)) 1px, transparent 1.5px);
  background-size: 16px 16px; background-position: 8px 8px;
}
.mhw-stage {
  flex: 1; min-height: 0; overflow: auto; position: relative;
  padding: 14px 20px 44px; /* its right side makes room for the Clients card (Preview.svelte) */
}
.mhw-stage-slots { position: relative; display: flex; flex-direction: column; align-items: center; min-height: 100%; }
.mhw-slot { display: flex; flex-direction: column; align-items: safe center; width: 100%; }
/* Zoomed past the width, one client scrolls sideways instead of running under the Clients card. */
.mhw-stage[data-view="one"] .mhw-stage-slots { width: max-content; min-width: 100%; }
/* Kept previews stay laid out (so a render finishing in the background measures right), just unseen. */
.mhw .mhw-slot[hidden] { display: flex !important; position: absolute; top: 0; left: 0; height: 0; overflow: hidden; visibility: hidden; pointer-events: none; }
.mhw-busy-card {
  display: inline-flex; align-items: center; gap: 8px;
  padding: 10px 14px; border-radius: 8px;
  background: var(--mj-bg); border: 1px solid var(--mj-line-2); box-shadow: var(--mj-shadow);
  color: var(--mj-fg-2); font-size: 12px; white-space: nowrap;
  animation: mhw-card-in .14s ease-out;
}
/* Nothing drawn yet: no blank white sheet, just the pill in the middle of the preview. */
.mhw-slot:not([hidden]):has(> .mjcp-sheet > .mhw-busy-card) { flex: 1; justify-content: center; }
.mhw .mjcp-sheet:has(> .mhw-busy-card) {
  display: flex; align-items: center; justify-content: center;
  background: transparent; box-shadow: none;
}
/* All Clients Grid */
.mhw-grid {
  display: flex; flex-wrap: wrap; align-items: flex-start; gap: 16px;
}
.mhw-grid[hidden] { display: none; }
.mhw-card {
  display: flex; flex-direction: column; gap: 6px;
  padding: 0; border: 0; background: none; color: inherit; font: inherit;
  text-align: left; cursor: pointer;
}
.mhw-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 2px; }
.mhw-card-name { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: var(--mj-fg); }
.mhw-card-meta { font-size: 11px; color: var(--mj-fg-3); font-variant-numeric: tabular-nums; }
/* The thumbnails follow the zoom; their titles keep their size. */
.mhw-card-well {
  zoom: var(--mhw-grid-zoom, 1);
  display: block; position: relative; overflow: hidden; max-height: 360px; min-height: 100px;
  background: #fff; border-radius: 5px;
  box-shadow: var(--mj-frame-shadow, 0 4px 18px rgba(0,0,0,.3));
  transition: box-shadow .12s;
}
.mhw-card:hover .mhw-card-well,
.mhw-card.is-active .mhw-card-well {
  box-shadow: 0 0 0 2px var(--mj-accent), var(--mj-frame-shadow, 0 4px 18px rgba(0,0,0,.3));
}
.mhw-card-well .mjcp-layer { pointer-events: none; }
.mhw-card-well img { display: block; width: 100%; height: auto; }
@keyframes mhw-card-in { from { opacity: 0; transform: translateY(-4px) scale(.98); } }
@media (prefers-reduced-motion: reduce) { .mhw-busy-card { animation: none; } }
.mhw-cicon { width: 12px; height: 12px; flex: none; display: block; object-fit: contain; }
html[data-mjml-theme="light"] .mhw { --mj-brand-yahoo: #6001d2; }

/* Thin scrollbars that follow the theme. */
.mhw * { scrollbar-width: thin; scrollbar-color: var(--mj-scroll, rgba(211, 198, 170, .18)) transparent; }
.mhw ::-webkit-scrollbar { width: 8px; height: 8px; }
.mhw ::-webkit-scrollbar-track, .mhw ::-webkit-scrollbar-corner { background: transparent; }
.mhw ::-webkit-scrollbar-thumb { background: var(--mj-scroll, rgba(211, 198, 170, .18)); border-radius: 8px; border: 2px solid transparent; background-clip: content-box; }
.mhw ::-webkit-scrollbar-thumb:hover { background-color: var(--mj-fg-3); }
/* The Inspector's and Compatibility's buttons, in the status bar. */
.mhw-st-btn {
  display: inline-flex; align-items: center; gap: 4px;
  height: 20px; padding: 0 5px; border: 0; border-radius: 4px;
  background: transparent; color: var(--mj-fg-3); font: inherit; cursor: pointer;
}
.mhw-st-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-st-btn[aria-pressed="true"] { color: var(--mj-fg); }
.mhw-st-btn svg { width: 13px; height: 13px; }

/* ---------- Inspector: DevTools in a drawer under the preview ---------- */
.mhw-insp {
  flex: none; position: relative; z-index: 13;
  display: flex; flex-direction: column; min-height: 0;
  background: var(--mj-bg); border-top: 1px solid var(--mj-line-2);
}
.mhw-insp[hidden] { display: none; }
.mhw-insp-grip { position: absolute; top: -4px; left: 0; right: 0; height: 8px; z-index: 2; cursor: ns-resize; touch-action: none; }
.mhw-insp-grip::after { content: ''; position: absolute; left: 0; right: 0; top: 3px; height: 2px; background: transparent; transition: background .12s; }
.mhw-insp-grip:hover::after, .mhw-insp.is-resizing .mhw-insp-grip::after { background: var(--mj-accent); }
/* While resizing, DevTools' frame mustn't swallow the pointer. */
.mhw-insp.is-resizing .mhw-insp-frame { pointer-events: none; }
/* Over DevTools' own tab bar, between its Elements tab and its ⚙: one row, not two. */
.mhw-insp-head {
  position: absolute; z-index: 1; top: 0; left: 120px; right: var(--mhw-insp-gear, 30px); height: var(--mhw-insp-bar, 27px);
  display: flex; align-items: center; justify-content: flex-end; gap: 4px; min-width: 0;
  font-size: 12px; color: var(--mj-fg-2); pointer-events: none;
}
.mhw-insp-head > * { pointer-events: auto; }
.mhw-insp-head > .mhw-insp-fill { pointer-events: none; }
.mhw-insp-badge[hidden] { display: none; }
.mhw-insp-btn {
  flex: none; display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; padding: 0; border: 0; border-radius: 4px;
  background: transparent; color: var(--mj-fg-3); cursor: pointer;
}
.mhw-insp-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-insp-btn[aria-pressed="true"], .mhw-st-btn.mhw-insp-st[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.mhw-insp-badge { flex: none; padding: 1px 7px; border-radius: 9px; font-size: 11px; background: var(--mj-bg-2); color: var(--mj-fg-3); white-space: nowrap; }
.mhw-insp-badge[data-state="ok"] { color: var(--mj-success); }
.mhw-insp-badge[data-state="real"] { color: var(--mj-warn); }
.mhw-insp-crumb {
  display: inline-flex; align-items: center; gap: 5px; min-width: 0; height: 22px; padding: 0 6px;
  border: 0; border-radius: 4px; background: transparent; color: var(--mj-fg-3); font: inherit; cursor: pointer;
}
.mhw-insp-crumb[hidden] { display: none; }
.mhw-insp-crumb:hover { background: var(--mj-hover); color: var(--mj-fg-2); }
.mhw-insp-crumb code { font: 11px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: var(--mj-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mhw-insp-fill { flex: 1; }
.mhw-insp-note {
  flex: none; display: flex; align-items: center; gap: 10px;
  padding: 8px 10px; border-bottom: 1px solid var(--mj-line);
  background: var(--mj-bg-2); color: var(--mj-fg-2); font-size: 12px;
}
.mhw-insp-note[hidden] { display: none; }
.mhw-insp-note .mhw-btn { flex: none; }
.mhw-insp-body { flex: 1; min-height: 0; position: relative; }
.mhw-insp-frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: var(--mj-bg); }
.mhw-input-box { position: relative; }

/* ---------- Over the previews ---------- */
/* Where a jump from the outline landed in the preview, for a moment. */
.mhw-flash {
  position: absolute; z-index: 4; pointer-events: none; border-radius: 3px;
  box-shadow: 0 0 0 2px var(--mj-accent); background: color-mix(in srgb, var(--mj-accent) 14%, transparent);
  animation: mhw-flash 1.4s ease-out forwards;
}
@keyframes mhw-flash { 0%, 60% { opacity: 1; } 100% { opacity: 0; } }
/* Width grips on the preview's sides (as in the home editor): a pill beside each edge, a guide per breakpoint while dragging. */
.mhw-wg { position: fixed; z-index: 4; pointer-events: none; overflow: hidden; }
.mhw-wg[hidden] { display: none; }
.mhw-wg-grip {
  position: absolute; width: 18px; pointer-events: auto; cursor: ew-resize; outline: none; touch-action: none;
}
/* The resting pill: always there, so the frame reads as resizable. */
.mhw-wg-grip::before {
  content: ''; position: absolute; top: 50%; left: 50%; width: 5px; height: 44px; box-sizing: border-box;
  transform: translate(-50%, -50%); border-radius: 999px;
  background: var(--mj-grip, #6b7670); border: 1px solid rgba(0, 0, 0, .2); box-shadow: 0 1px 2px rgba(0, 0, 0, .18);
  transition: width .14s ease-out, height .14s ease-out, background-color .14s, border-color .14s;
}
/* The edge itself, lit on hover and while dragging. */
.mhw-wg-grip::after { content: ''; position: absolute; top: 0; bottom: 0; width: 2px; background: transparent; transition: background-color .14s; }
.mhw-wg-grip.is-left::after { right: 0; }
.mhw-wg-grip.is-right::after { left: 0; }
.mhw-wg-grip:hover::before, .mhw-wg-grip:focus-visible::before, .mhw-wg-grip.is-active::before {
  width: 6px; height: 56px; background: var(--mj-accent); border-color: transparent;
}
.mhw-wg-grip:hover::after, .mhw-wg-grip:focus-visible::after, .mhw-wg.is-dragging .mhw-wg-grip::after { background: var(--mj-accent); }
.mhw-wg.is-custom .mhw-wg-grip::before { background: color-mix(in srgb, var(--mj-accent) 70%, var(--mj-grip, #6b7670)); }
html.mhw-wg-dragging, html.mhw-wg-dragging * { cursor: ew-resize !important; }
html.mhw-wg-dragging iframe { pointer-events: none; }
.mhw-wg-guides { position: absolute; inset: 0; }
.mhw-wg-guide { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px dashed color-mix(in srgb, var(--mj-fg) 28%, transparent); }
.mhw-wg-guide.is-client { border-left-style: solid; border-left-color: color-mix(in srgb, var(--mj-fg) 22%, transparent); }
.mhw-wg-guide.is-on { border-left-color: var(--mj-accent); }
.mhw-wg-guide-label {
  position: absolute; bottom: 10px; left: 4px; padding: 0 5px; border-radius: 3px; white-space: nowrap;
  background: var(--mj-bg); color: var(--mj-fg-3); font: 600 11px/16px var(--mj-font); font-variant-numeric: tabular-nums;
}
.mhw-wg-guide.is-on .mhw-wg-guide-label { color: var(--mj-accent); }
/* Measuring (Alt over the preview): box model, padding/margin numbers, distances. Fixed to the window. */
.mhw-ms { position: fixed; inset: 0; z-index: 60; pointer-events: none; font: 11px var(--mj-font); }
.mhw-ms > *, .mhw-ms-marks > * { position: fixed; box-sizing: border-box; }
.mhw-ms-marks { position: fixed; inset: 0; }
.mhw-ms-catch { pointer-events: auto; cursor: crosshair; }
.mhw-ms.is-off > :not(.mhw-ms-catch) { display: none; }
/* DevTools' own box-model colours, so both read the same. */
.mhw-ms-ring { border-style: solid; }
.mhw-ms-ring.is-margin { border-color: rgba(246, 178, 107, .5); }
.mhw-ms-ring.is-border { border-color: rgba(255, 229, 153, .6); }
.mhw-ms-ring.is-padding { border-color: rgba(147, 196, 125, .5); }
.mhw-ms-content { background: rgba(111, 168, 220, .35); box-shadow: 0 0 0 1px rgba(111, 168, 220, .9); }
.mhw-ms-num {
  transform: translate(-50%, -50%); padding: 0 4px; border-radius: 3px;
  font: 600 11px/14px var(--mj-font); white-space: nowrap; font-variant-numeric: tabular-nums;
}
.mhw-ms-num.is-padding { background: #93c47d; color: #1d2a17; }
.mhw-ms-num.is-margin { background: #f6b26b; color: #2e1d0b; }
.mhw-ms-num.is-gap { background: #e67e80; color: #fff; }
.mhw-ms-tag {
  display: flex; gap: 6px; padding: 1px 6px; border-radius: 3px; background: #2b3339; color: #d3c6aa;
  font: 11px/16px var(--mj-font); white-space: nowrap; font-variant-numeric: tabular-nums;
}
.mhw-ms-tag b { color: #7fbbb3; font-weight: 600; }
.mhw-ms-ref { border: 1px dashed #e67e80; }
.mhw-ms-ref.is-picked { border-style: solid; }
.mhw-ms-gap.is-h { height: 1px !important; background: #e67e80; }
.mhw-ms-gap.is-v { width: 1px !important; background: #e67e80; }
.mhw-ms-measure[hidden] { display: none; }
.mhw-ms-measure { box-shadow: 0 0 0 1px var(--mj-accent); background: color-mix(in srgb, var(--mj-accent) 14%, transparent); }
.mhw-ms-measure::after {
  content: attr(data-size); position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  padding: 1px 6px; border-radius: 3px; background: var(--mj-accent); color: var(--mj-accent-fg);
  font: 600 12px/16px var(--mj-font); white-space: nowrap; font-variant-numeric: tabular-nums;
}
/* The elements a hovered selector or class matches. */
.mhw-matches { position: absolute; inset: 0 auto auto 0; width: 0; height: 0; z-index: 4; pointer-events: none; }
.mhw-match {
  position: absolute; border-radius: 2px;
  box-shadow: 0 0 0 1.5px var(--mj-accent); background: color-mix(in srgb, var(--mj-accent) 12%, transparent);
}
`;

export function ensureStudioCss(): void {
  ensureEditorCss();
  if (typeof document === 'undefined') return;
  if (document.head.querySelector(`style[${STYLE_ATTR}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = CSS;
  document.head.appendChild(style);
}
