/**
 * Styles for what draws itself in Studio (mhw-*): the code, the previews and
 * their tools, the file tree, the Inspector. The page around them is Svelte
 * (studio/view). Everything reads the `--mj-*` tokens, so it follows the theme
 * and the Look (ui/looks.ts); what only one Look has is at the end.
 */
import { ensureEditorCss } from '../codeEditor/editorCss';

const STYLE_ATTR = 'data-mhw-studio';

const CSS = `
.mhw[hidden], .mhw [hidden] { display: none !important; }
.mhw {
  --mhw-card-w: 264px;
  --mj-brand-yahoo: #a37bff;
  --mhw-r: calc(var(--mj-r-xs, 3px) * 4 / 3); /* what you press */
  --mhw-r-mark: min(2px, var(--mj-r-xs, 2px)); /* marks in code and on the email */
  position: fixed; inset: 0; z-index: 900;
  display: grid; grid-template-rows: var(--mj-topbar-h, 44px) minmax(0, 1fr) 26px;
  background: var(--mj-bg); color: var(--mj-fg);
  font: 12px/1.35 var(--mj-font-ui, var(--mj-font, Inter, ui-sans-serif, system-ui, sans-serif));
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
.mhw-diff-del { background: color-mix(in srgb, var(--mj-danger) 24%, transparent); border-radius: var(--mhw-r-mark); }
.mhw-diff-add { background: color-mix(in srgb, var(--mj-success) 26%, transparent); border-radius: var(--mhw-r-mark); }
.mhw-sync-line { background: var(--mj-accent-soft) !important; }
.mhw-sync-span {
  background: var(--mj-accent-soft) !important;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mj-accent) 45%, transparent);
  border-radius: var(--mhw-r-mark);
}

/* ---------- The drawer: a rail of icons on one edge, the active one's tab running into the panel ---------- */
.mhw-drawer { --mhw-panel: var(--mj-canvas); --mhw-rail: var(--mj-bg-2); display: flex; background: var(--mhw-panel); }
.mhw-drawer[data-edge="right"] { flex-direction: row-reverse; }
.mhw-drawer[data-edge="top"] { flex-direction: column; }
.mhw-drawer[data-edge="bottom"] { flex-direction: column-reverse; }
.mhw-rail, .mhw-rail-tabs { display: flex; min-width: 0; min-height: 0; }
.mhw-rail { flex: none; background: var(--mhw-rail); user-select: none; }
.mhw-rail-tabs { flex: 0 1 auto; gap: 2px; scrollbar-width: none; }
.mhw .mhw-rail-tabs::-webkit-scrollbar { display: none; }
.mhw-rail[aria-orientation="vertical"], [aria-orientation="vertical"] > .mhw-rail-tabs { flex-direction: column; }
.mhw-rail[aria-orientation="vertical"] { width: 32px; }
.mhw-rail[aria-orientation="horizontal"] { height: 32px; }
[aria-orientation="vertical"] > .mhw-rail-tabs { overflow: hidden auto; }
[aria-orientation="horizontal"] > .mhw-rail-tabs { overflow: auto hidden; }
[data-edge="left"] > .mhw-rail { padding: 4px 0 4px 3px; }
[data-edge="right"] > .mhw-rail { padding: 4px 3px 4px 0; }
[data-edge="top"] > .mhw-rail { padding: 3px 4px 0; }
[data-edge="bottom"] > .mhw-rail { padding: 0 4px 3px; }
.mhw-rail-tab {
  position: relative; flex: none; display: grid; place-items: center; width: 29px; height: 28px; padding: 0; border: 0;
  background: none; color: var(--mj-fg-2); cursor: pointer; transition: color var(--mj-fast, .12s);
}
.mhw-rail[aria-orientation="horizontal"] .mhw-rail-tab { width: 32px; height: 29px; }
[data-edge="left"] .mhw-rail-tab { border-radius: var(--mhw-r) 0 0 var(--mhw-r); }
[data-edge="right"] .mhw-rail-tab { border-radius: 0 var(--mhw-r) var(--mhw-r) 0; }
[data-edge="top"] .mhw-rail-tab { border-radius: var(--mhw-r) var(--mhw-r) 0 0; }
[data-edge="bottom"] .mhw-rail-tab { border-radius: 0 0 var(--mhw-r) var(--mhw-r); }
.mhw-rail-tab:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-rail-tab[aria-selected="true"] { background: var(--mhw-panel); color: var(--mj-accent); }
.mhw-rail-tab:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mhw-rail-tab[data-badge]::after {
  content: attr(data-badge); position: absolute; right: 1px; bottom: 1px; padding: 0 1px; border-radius: var(--mj-r-xs, 3px); background: var(--mhw-rail); color: var(--mj-warn);
  font: 600 10px/11px var(--mj-font-ui, var(--mj-font)); font-variant-numeric: tabular-nums;
}
.mhw-rail-tab[aria-selected="true"]::after { background: var(--mhw-panel); }
.mhw-rail-more { flex: none; display: flex; align-items: center; gap: 2px; }
.mhw-rail-more .mj-tabs-dots { width: 26px; height: 26px; border-radius: var(--mhw-r); color: var(--mj-fg-2); }
.mhw-rail-more .mj-tabs-dots svg { width: 15px; height: 15px; }
[aria-orientation="vertical"] > .mhw-rail-more { flex-direction: column; margin-top: auto; padding-top: 4px; }
[aria-orientation="horizontal"] > .mhw-rail-more { margin-left: auto; padding-left: 4px; }

/* ---------- The files: @pierre/trees (an email with test data is a folder: email, XML, derived.vm, cases/) ---------- */
.mhw-tree {
  --mhw-tree-tools: 62px; /* the buttons beside its filter */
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
  --trees-font-family-override: var(--mj-font-ui, var(--mj-font));
  --trees-border-radius-override: calc(var(--mj-r-xs, 3px) * 1.6); /* 6px, as compact as its rows */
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
  flex: 1; min-height: 0; overflow: auto; position: relative; scrollbar-gutter: stable; /* a long email's scroll bar takes no width from what was fitted */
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
  padding: 10px 14px; border-radius: var(--mj-r-md, 8px);
  background: var(--mj-bg); border: 1px solid var(--mj-line-2); box-shadow: var(--mj-elevation-md, var(--mj-shadow));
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
  background: #fff; border-radius: var(--mj-r-sm, 5px);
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
.mhw ::-webkit-scrollbar-thumb { background: var(--mj-scroll, rgba(211, 198, 170, .18)); border-radius: min(8px, calc(var(--mj-r-xs, 3px) * 3)); border: 2px solid transparent; background-clip: content-box; }
.mhw ::-webkit-scrollbar-thumb:hover { background-color: var(--mj-fg-3); }
/* The Inspector's and Compatibility's buttons, in the status bar. */
.mhw-st-btn {
  display: inline-flex; align-items: center; gap: 4px;
  height: 20px; padding: 0 5px; border: 0; border-radius: var(--mhw-r);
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
  width: 22px; height: 22px; padding: 0; border: 0; border-radius: var(--mhw-r);
  background: transparent; color: var(--mj-fg-3); cursor: pointer;
}
.mhw-insp-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-insp-btn[aria-pressed="true"], .mhw-st-btn.mhw-insp-st[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.mhw-insp-badge { flex: none; padding: 1px 7px; border-radius: min(9px, calc(var(--mj-r-xs, 3px) * 3)); font-size: 11px; background: var(--mj-bg-2); color: var(--mj-fg-3); white-space: nowrap; }
.mhw-insp-badge[data-state="ok"] { color: var(--mj-success); }
.mhw-insp-badge[data-state="real"] { color: var(--mj-warn); }
.mhw-insp-crumb {
  display: inline-flex; align-items: center; gap: 5px; min-width: 0; height: 22px; padding: 0 6px;
  border: 0; border-radius: var(--mhw-r); background: transparent; color: var(--mj-fg-3); font: inherit; cursor: pointer;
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
  position: absolute; z-index: 4; pointer-events: none; border-radius: var(--mj-r-xs, 3px);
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
  position: absolute; bottom: 10px; left: 4px; padding: 0 5px; border-radius: var(--mj-r-xs, 3px); white-space: nowrap;
  background: var(--mj-bg); color: var(--mj-fg-3); font: 600 11px/16px var(--mj-font-ui, var(--mj-font)); font-variant-numeric: tabular-nums;
}
.mhw-wg-guide.is-on .mhw-wg-guide-label { color: var(--mj-accent); }
/* Measuring (Alt over the preview): box model, padding/margin numbers, distances. Fixed to the window. */
.mhw-ms { position: fixed; inset: 0; z-index: 60; pointer-events: none; font: 11px var(--mj-font-ui, var(--mj-font)); }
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
  transform: translate(-50%, -50%); padding: 0 4px; border-radius: var(--mj-r-xs, 3px);
  font: 600 11px/14px var(--mj-font-ui, var(--mj-font)); white-space: nowrap; font-variant-numeric: tabular-nums;
}
.mhw-ms-num.is-padding { background: var(--mj-pad); color: var(--mj-pad-fg); }
.mhw-ms-num.is-margin { background: var(--mj-margin); color: var(--mj-margin-fg); }
.mhw-ms-num.is-gap { background: var(--mj-measure); color: var(--mj-measure-fg); }
.mhw-ms-tag {
  display: flex; gap: 6px; padding: 1px 6px; border-radius: var(--mj-r-xs, 3px); background: var(--mj-tip-bg); color: var(--mj-tip-fg);
  font: 11px/16px var(--mj-font-ui, var(--mj-font)); white-space: nowrap; font-variant-numeric: tabular-nums;
}
.mhw-ms-tag b { font-weight: 600; }
.mhw-ms-ref { border: 1px dashed var(--mj-measure); }
.mhw-ms-ref.is-picked { border-style: solid; }
.mhw-ms-gap.is-h { height: 1px !important; background: var(--mj-measure); }
.mhw-ms-gap.is-v { width: 1px !important; background: var(--mj-measure); }
.mhw-ms-measure[hidden] { display: none; }
.mhw-ms-measure { box-shadow: 0 0 0 1px var(--mj-accent); background: color-mix(in srgb, var(--mj-accent) 14%, transparent); }
.mhw-ms-measure::after {
  content: attr(data-size); position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  padding: 1px 6px; border-radius: var(--mj-r-xs, 3px); background: var(--mj-accent); color: var(--mj-accent-fg);
  font: 600 12px/16px var(--mj-font-ui, var(--mj-font)); white-space: nowrap; font-variant-numeric: tabular-nums;
}
/* The elements a hovered selector or class matches. */
.mhw-matches { position: absolute; inset: 0 auto auto 0; width: 0; height: 0; z-index: 4; pointer-events: none; }
.mhw-match {
  position: absolute; border-radius: var(--mhw-r-mark);
  box-shadow: 0 0 0 1.5px var(--mj-accent); background: color-mix(in srgb, var(--mj-accent) 12%, transparent);
}

/* ---------- Looks: what the tokens alone don't say (Classic is all of the above) ---------- */
/* Glass: what floats over the previews is frosted. */
html[data-mah-look="glass"] .mhw :is(.mhw-busy-card, [data-clients-card], [data-findings], [data-conflict]) {
  background: var(--mj-glass-bg); border-color: var(--mj-glass-rim);
  -webkit-backdrop-filter: blur(14px) saturate(1.25); backdrop-filter: blur(14px) saturate(1.25);
}
html[data-mah-look="glass"] .mhw-rail-tab[aria-selected="true"] { box-shadow: var(--mj-glass-spec); }

/* Tactile: keys that stand up, and stay down while on; the previews lie in a well. */
html[data-mah-look="tactile"] .mhw { --mhw-tree-field: var(--mj-tactile-well); }
html[data-mah-look="tactile"] .mhw-rail { padding: 4px; }
html[data-mah-look="tactile"] .mhw-rail[aria-orientation="vertical"] { width: 36px; }
html[data-mah-look="tactile"] .mhw-rail[aria-orientation="horizontal"] { height: 36px; }
html[data-mah-look="tactile"] .mhw .mhw-rail-tab { width: 28px; height: 28px; border-radius: var(--mhw-r); }
html[data-mah-look="tactile"] .mhw-rail-tabs { margin: -1px; padding: 1px; gap: 4px; }
html[data-mah-look="tactile"] .mhw-rail-tab[aria-selected="true"] {
  background-image: linear-gradient(180deg, color-mix(in srgb, #fff 8%, transparent), rgb(0 0 0 / .05)); box-shadow: var(--mj-tactile-raise);
}
html[data-mah-look="tactile"] .mhw :is(.mhw-st-btn, .mhw-insp-btn)[aria-pressed="true"] { box-shadow: var(--mj-tactile-press); }
html[data-mah-look="tactile"] .mhw-center { box-shadow: inset 0 2px 5px rgb(0 0 0 / .18); }

/* Swiss and Terminal: flat. A sheet has an outline instead of a shadow. */
html:is([data-mah-look="swiss"], [data-mah-look="terminal"]) .mhw { --mj-frame-shadow: 0 0 0 var(--mj-border-w) var(--mj-line-2); }
html:is([data-mah-look="swiss"], [data-mah-look="terminal"]) .mhw-wg-grip::before { border-radius: var(--mj-r-xs); box-shadow: none; }

/* Swiss: heavier rules, bold headings, the open tab underlined. */
html[data-mah-look="swiss"] .mhw :is([aria-label="Code"], .mhw-drawer) { border-right-width: var(--mj-border-w); border-right-color: var(--mj-line-2); }
html[data-mah-look="swiss"] .mhw :is([data-code-head], .mhw-out-sub) { border-bottom-width: var(--mj-border-w); border-bottom-color: var(--mj-line-2); }
html[data-mah-look="swiss"] .mhw-insp { border-top-width: var(--mj-border-w); }
html[data-mah-look="swiss"] .mhw :is(.mhw-out-sub, .mhw-card-name) { font-family: var(--mj-font-heading); font-weight: 700; letter-spacing: var(--mj-tracking); }
html[data-mah-look="swiss"] .mhw-rail-tab[aria-selected="true"] { color: var(--mj-fg); box-shadow: inset 0 -2px 0 var(--mj-accent); }

/* Terminal: the open tab in a hairline box. */
html[data-mah-look="terminal"] .mhw-rail-tab[aria-selected="true"] { box-shadow: inset 0 0 0 1px var(--mj-line-2); }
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
