/**
 * Styles for what draws itself in Studio (mhw-*): the code, the previews and
 * their tools, the file tree, the Inspector. The page around them is Svelte
 * (studio/view). Everything reads the `--mj-*` tokens, so it follows the theme
 * and the Look (ui/looks.ts); what only one Look has is at the end.
 */
import { ensureEditorCss } from '../codeEditor/editorCss';
import { spaced } from '../ui/spacing/scale';

const STYLE_ATTR = 'data-mhw-studio';

const CSS = `
.mhw[hidden], .mhw [hidden] { display: none !important; }
.mhw {
  --mhw-card-w: 264px;
  --mj-brand-yahoo: #a37bff;
  --mhw-r: var(--ds-r-in); /* small keys: status bar, Inspector */
  --mhw-r-mark: min(2px, var(--ds-r-in)); /* marks in code and on the email */
  position: fixed; inset: 0; z-index: 900;
  display: grid; grid-template-rows: var(--mj-topbar-h, 44px) minmax(0, 1fr) calc(26px + var(--mah-ctl, 0px));
  background: var(--mj-bg); color: var(--mj-fg);
  font: 12px/1.35 var(--mj-font-ui);
  -webkit-font-smoothing: antialiased;
}
.mhw *, .mhw *::before, .mhw *::after { box-sizing: border-box; }
/* Svelte views in it (.ui) size their own. */
.mhw svg:where(:not(.ui svg)) { width: 14px; height: 14px; flex: none; display: inline-block; }
.mhw-dot-ring {
  width: 8px; height: 8px; border-radius: var(--ds-round); flex: none; display: inline-block;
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

/* ---------- The drawer: a rail of icons on one edge, the open one's lit ---------- */
.mhw-drawer { --mhw-panel: var(--mj-bg); --mhw-rail: var(--mj-canvas); display: flex; background: var(--mhw-panel); }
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
.mhw-rail[aria-orientation="vertical"] { padding: 4px 2px; }
.mhw-rail[aria-orientation="horizontal"] { padding: 2px 4px; }
.mhw-rail-tab {
  position: relative; flex: none; display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0;
  background: none; color: var(--mj-fg-2); cursor: pointer; transition: color var(--ds-fast);
}
.mhw-rail-tab:hover { background: var(--ds-row-hover); color: var(--mj-fg); }
.mhw-rail-tab[aria-selected="true"] { background: var(--ds-sheen), var(--ds-rail-on); color: var(--ds-rail-on-ink); }
.mhw-rail-tab[data-badge]::after {
  content: attr(data-badge); position: absolute; right: 1px; bottom: 1px; padding: 0 1px; border-radius: var(--ds-r-in); background: var(--mhw-rail); color: var(--mj-warn);
  font: 600 10px/11px var(--mj-font-ui); font-variant-numeric: tabular-nums;
}
.mhw-rail-tab[aria-selected="true"]::after { background: none; }
.mhw-rail-more { flex: none; display: flex; align-items: center; gap: 2px; }
.mhw-rail-more .mj-tabs-dots { width: 26px; height: 26px; border-radius: var(--mhw-r); color: var(--mj-fg-2); }
.mhw-rail-more .mj-tabs-dots svg { width: 15px; height: 15px; }
[aria-orientation="vertical"] > .mhw-rail-more { flex-direction: column; margin-top: auto; padding-top: 4px; }
[aria-orientation="horizontal"] > .mhw-rail-more { margin-left: auto; padding-left: 4px; }

/* ---------- The files: @pierre/trees (an email with test data is a folder: email, XML, derived.vm, cases/) ---------- */
.mhw-tree {
  --mhw-tree-tools: 62px; /* the buttons beside its filter */
  flex: 1; min-height: 0; position: relative; overflow: hidden;
  --trees-bg-override: var(--mj-bg);
  --trees-bg-muted-override: var(--ds-row-hover);
  --trees-fg-override: var(--mj-fg);
  --trees-fg-muted-override: var(--mj-fg-3);
  --trees-accent-override: var(--mj-accent);
  --trees-border-color-override: var(--mj-line);
  --trees-selected-bg-override: var(--ds-row-on);
  --trees-selected-fg-override: var(--mj-fg);
  --trees-selected-focused-border-color-override: transparent;
  --trees-focus-ring-color-override: var(--mj-accent);
  --trees-input-bg-override: var(--ds-field);
  --trees-search-bg-override: var(--ds-field);
  --trees-search-fg-override: var(--mj-fg);
  --trees-scrollbar-thumb-override: var(--mj-scroll, rgba(211, 198, 170, .18));
  --trees-indent-guide-bg-override: var(--mj-line);
  --trees-font-family-override: var(--mj-font-ui);
  --trees-border-radius-override: var(--ds-r-ctl);
  --trees-font-size-override: 12px;
  --trees-git-modified-color-override: var(--mj-warn);
  --trees-git-added-color-override: var(--mj-success);
  --trees-status-added-override: var(--mj-success);
  --trees-status-modified-override: var(--mj-warn);
}
.mhw-tree > file-tree-container { display: block; width: 100%; height: 100%; }

/* The artwork where the panel's list ends (ui/footArt): as tall as what is free. */
.mhw-foot { position: absolute; inset: auto 0 0; z-index: 1; height: 0; pointer-events: none; }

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
  padding: 10px 14px;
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
  background: #fff; border-radius: var(--ds-r-ctl);
  box-shadow: var(--mj-frame-shadow);
  transition: box-shadow .12s;
}
.mhw-card:hover .mhw-card-well,
.mhw-card.is-active .mhw-card-well {
  box-shadow: 0 0 0 2px var(--mj-accent), var(--mj-frame-shadow);
}
.mhw-card-well .mjcp-layer { pointer-events: none; }
.mhw-card-well img { display: block; width: 100%; height: auto; }
@keyframes mhw-card-in { from { opacity: 0; transform: translateY(-4px) scale(.98); } }
@media (prefers-reduced-motion: reduce) { .mhw-busy-card { animation: none; } }
.mhw-cicon { width: 12px; height: 12px; flex: none; display: block; object-fit: contain; }
html[data-mjml-theme="light"] .mhw { --mj-brand-yahoo: #6001d2; }

/* The Inspector's and Compatibility's buttons, in the status bar. */
.mhw-st-btn {
  display: inline-flex; align-items: center; gap: 4px;
  height: 20px; padding: 0 5px; border: 0; border-radius: var(--mhw-r);
  background: transparent; color: var(--mj-fg-3); font: inherit; cursor: pointer;
}
.mhw-st-btn:hover { background: var(--ds-row-hover); color: var(--mj-fg); }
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
.mhw-insp-btn:hover { background: var(--ds-row-hover); color: var(--mj-fg); }
.mhw-insp-btn[aria-pressed="true"], .mhw-st-btn.mhw-insp-st[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.mhw-insp-badge { flex: none; padding: 1px 7px; border-radius: var(--ds-round); font-size: 11px; background: var(--mj-bg-2); color: var(--mj-fg-3); white-space: nowrap; }
.mhw-insp-badge[data-state="ok"] { color: var(--mj-success); }
.mhw-insp-badge[data-state="real"] { color: var(--mj-warn); }
.mhw-insp-crumb {
  display: inline-flex; align-items: center; gap: 5px; min-width: 0; height: 22px; padding: 0 6px;
  border: 0; border-radius: var(--mhw-r); background: transparent; color: var(--mj-fg-3); font: inherit; cursor: pointer;
}
.mhw-insp-crumb[hidden] { display: none; }
.mhw-insp-crumb:hover { background: var(--ds-row-hover); color: var(--mj-fg-2); }
.mhw-insp-crumb code { font: 11px/1 var(--mj-mono); color: var(--mj-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mhw-insp-fill { flex: 1; }
.mhw-insp-note {
  flex: none; display: flex; align-items: center; gap: 10px;
  padding: 8px 10px; border-bottom: 1px solid var(--mj-line);
  background: var(--mj-bg-2); color: var(--mj-fg-2); font-size: 12px;
}
.mhw-insp-note[hidden] { display: none; }
.mhw-insp-note .mhw-btn { flex: none; }
.mhw-insp-body { flex: 1; min-height: 0; position: relative; }
.mhw-insp-body[hidden] { display: none; }
.mhw-insp-frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: var(--mj-bg); }
.mhw-input-box { position: relative; }

/* ---------- Over the previews ---------- */
/* Where a jump from the outline landed in the preview, for a moment. */
.mhw-flash {
  position: absolute; z-index: 4; pointer-events: none; border-radius: var(--ds-r-in);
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
  transform: translate(-50%, -50%); border-radius: var(--ds-round);
  background: var(--mj-grip, #6b7670); border: 1px solid rgba(0, 0, 0, .2); box-shadow: var(--mj-elevation-sm);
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
  position: absolute; bottom: 10px; left: 4px; padding: 0 5px; border-radius: var(--ds-r-in); white-space: nowrap;
  background: var(--mj-bg); color: var(--mj-fg-3); font: 600 11px/16px var(--mj-font-ui); font-variant-numeric: tabular-nums;
}
.mhw-wg-guide.is-on .mhw-wg-guide-label { color: var(--mj-accent); }
/* X-ray: what the email measures, drawn in the slot over it, its labels at the right (xray/draw.ts). */
.mhw-stage[data-xray-labels] .mhw-slot[data-kind="one"] { padding-right: 184px; } /* XRAY_GUTTER */
.mhw-xr { position: absolute; z-index: 3; pointer-events: none; font: 11px/15px var(--mj-font-ui); }
.mhw:has(> .mhw-ms:not(.is-off)) .mhw-xr { visibility: hidden; } /* Alt measures: one set of numbers at a time */
.mhw-xr > *, .mhw-xr-part { position: absolute; box-sizing: border-box; }
.mhw-xr-box { outline: 1px solid color-mix(in srgb, var(--mj-measure) 45%, transparent); }
.mhw-xr-box.is-on { outline: 1.5px solid var(--mj-measure); }
.mhw-xr-arc { position: absolute; border: 0 solid var(--mj-accent); }
.mhw-xr-arc.is-tl { top: 0; left: 0; border-width: 2px 0 0 2px; border-top-left-radius: var(--r); }
.mhw-xr-arc.is-tr { top: 0; right: 0; border-width: 2px 2px 0 0; border-top-right-radius: var(--r); }
.mhw-xr-arc.is-br { bottom: 0; right: 0; border-width: 0 2px 2px 0; border-bottom-right-radius: var(--r); }
.mhw-xr-arc.is-bl { bottom: 0; left: 0; border-width: 0 0 2px 2px; border-bottom-left-radius: var(--r); }
.mhw-xr-band { inset: 0; }
.mhw-xr-part.is-padding { background: rgba(147, 196, 125, .5); }
.mhw-xr-part.is-margin { background: rgba(246, 178, 107, .5); }
.mhw-xr-part.is-gap { background: color-mix(in srgb, var(--mj-measure) 26%, transparent); }
.mhw-xr-num {
  z-index: 1; transform: translate(-50%, -50%); padding: 0 3px; border-radius: var(--ds-r-in);
  font: 600 10.5px/13px var(--mj-font-ui); white-space: nowrap; font-variant-numeric: tabular-nums;
}
.mhw-xr-num.is-padding { background: var(--mj-pad); color: var(--mj-pad-fg); }
.mhw-xr-num.is-margin { background: var(--mj-margin); color: var(--mj-margin-fg); }
.mhw-xr-num.is-gap { background: var(--mj-measure); color: var(--mj-measure-fg); }
.mhw-xr-num.is-on { z-index: 2; }
.mhw-xr-num:not(.is-on) .mhw-xr-made { display: none; }
.mhw-xr-leads { left: 0; top: 0; width: 100%; height: 100%; overflow: visible; }
.mhw-xr-leads path { fill: none; stroke: var(--mj-fg-3); stroke-width: 1; opacity: .45; }
.mhw-xr-leads path.is-on { stroke: var(--mj-measure); stroke-width: 1.5; opacity: 1; }
.mhw-xr-label {
  display: flex; flex-direction: column; width: 160px; padding: 1px 4px; border: 0; border-radius: var(--ds-r-in);
  background: transparent; color: var(--mj-fg); font: inherit; text-align: left; font-variant-numeric: tabular-nums; pointer-events: auto; cursor: pointer;
}
.mhw-xr-label > span { display: flex; flex-wrap: wrap; column-gap: 5px; }
.mhw-xr-label > span > span { min-width: 0; overflow-wrap: anywhere; }
.mhw-xr-label .is-dim { color: var(--mj-fg-3); }
.mhw-xr-label i { display: inline-block; width: 9px; height: 9px; margin-right: 3px; border-radius: 50%; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mj-fg) 30%, transparent); }
.mhw-xr-label.is-on { background: var(--mj-hover); }
.mhw-xr-label.is-card { z-index: 3; width: max-content; max-width: 168px; padding: 3px 7px; background: var(--mj-tip-bg); color: var(--mj-tip-fg); pointer-events: none; }
.mhw-xr-label.is-card .is-dim { color: inherit; opacity: .7; }
.mhw-xr > .mhw-xr-label.is-card:not(.is-on) { display: none; }
.mhw-xr > :is(.mhw-xr-box, .mhw-xr-band, .mhw-xr-num, .mhw-xr-label) { transition: opacity .12s ease-out; }
.mhw-xr.is-pointing > :is(.mhw-xr-box, .mhw-xr-band, .mhw-xr-num, .mhw-xr-label):not(.is-on) { opacity: .2; }
/* Measuring (Alt over the preview): box model, padding/margin numbers, distances. Fixed to the window. */
.mhw-ms { position: fixed; inset: 0; z-index: 60; pointer-events: none; font: 11px var(--mj-font-ui); }
.mhw-ms > *, .mhw-ms-marks > * { position: fixed; box-sizing: border-box; }
.mhw-ms-marks { position: fixed; inset: 0; }
.mhw-ms-catch { pointer-events: auto; cursor: crosshair; }
.mhw-ms.is-off > :not(.mhw-ms-catch) { display: none; }
/* DevTools' own box-model colours, so both read the same. */
.mhw-ms-ring { border-style: solid; }
.mhw-ms-ring.is-margin { border-color: rgba(246, 178, 107, .5); }
.mhw-ms-ring.is-border { border-color: rgba(255, 229, 153, .6); }
.mhw-ms-ring.is-padding { border-color: rgba(147, 196, 125, .5); }
.mhw-ms-content { background: rgba(111, 168, 220, .35); box-shadow: 0 0 0 1px color-mix(in srgb, #6fa8dc 90%, transparent); }
.mhw-ms-num {
  transform: translate(-50%, -50%); padding: 0 4px; border-radius: var(--ds-r-in);
  font: 600 11px/14px var(--mj-font-ui); white-space: nowrap; font-variant-numeric: tabular-nums;
}
.mhw-ms-num.is-padding { background: var(--mj-pad); color: var(--mj-pad-fg); }
.mhw-ms-num.is-margin { background: var(--mj-margin); color: var(--mj-margin-fg); }
.mhw-ms-num.is-gap { background: var(--mj-measure); color: var(--mj-measure-fg); }
.mhw-ms-tag {
  display: flex; gap: 6px; padding: 1px 6px; border-radius: var(--ds-r-in); background: var(--mj-tip-bg); color: var(--mj-tip-fg);
  font: 11px/16px var(--mj-font-ui); white-space: nowrap; font-variant-numeric: tabular-nums;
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
  padding: 1px 6px; border-radius: var(--ds-r-in); background: var(--mj-accent); color: var(--mj-accent-fg);
  font: 600 12px/16px var(--mj-font-ui); white-space: nowrap; font-variant-numeric: tabular-nums;
}
/* The elements a hovered selector or class matches. */
.mhw-matches { position: absolute; inset: 0 auto auto 0; width: 0; height: 0; z-index: 4; pointer-events: none; }
.mhw-match {
  position: absolute; border-radius: var(--mhw-r-mark);
  box-shadow: 0 0 0 1.5px var(--mj-accent); background: color-mix(in srgb, var(--mj-accent) 12%, transparent);
}

/* ---------- Looks: what the tokens alone don't say (Classic is all of the above) ---------- */
/* Glass: the drawer catches the light on its top edge. */
html[data-mah-look="glass"] .mhw-drawer { box-shadow: var(--mj-glass-spec); }

/* Tactile: keys stand up and stay down while on; the previews lie in a well. */
html[data-mah-look="tactile"] .mhw { --mhw-tree-field: var(--mj-tactile-well); }
html[data-mah-look="tactile"] .mhw-rail-tabs { margin: -1px; padding: 1px; gap: 4px; }
html[data-mah-look="tactile"] .mhw :is(.mhw-st-btn, .mhw-insp-btn)[aria-pressed="true"] { box-shadow: var(--mj-tactile-press); }
html:is([data-mah-look="tactile"], [data-mah-look="blender"]) .mhw-center { box-shadow: inset 0 2px 5px color-mix(in srgb, black 18%, transparent); }

/* Blender: tiled rounded areas separated by recessed gutters. */
html[data-mah-look="blender"] .mhw > .relative.grid { background: var(--mj-dcc-gap); }
html[data-mah-look="blender"] .mhw [aria-label="Code"] {
  border: 0;
  padding: 2px;
  gap: 3px;
  background: var(--mj-dcc-gap);
}
html[data-mah-look="blender"] .mhw [aria-label="Code"] > :is(.mhw-drawer, [data-code]) {
  border-radius: var(--mj-dcc-area-r);
  background: var(--mj-bg);
  box-shadow: var(--mj-dcc-edge);
  overflow: hidden;
}
html[data-mah-look="blender"] .mhw .mhw-center {
  background-clip: padding-box;
  border: 2px solid var(--mj-dcc-gap);
  border-radius: calc(var(--mj-dcc-area-r) + 2px);
}
html[data-mah-look="blender"] .mhw [data-clients-card="right"] {
  background-clip: padding-box;
  border: 2px solid var(--mj-dcc-gap);
  border-radius: calc(var(--mj-dcc-area-r) + 2px);
  overflow: hidden;
}
html[data-mah-look="blender"] .mhw .mhw-insp {
  border-top: 3px solid var(--mj-dcc-gap);
  border-radius: var(--mj-dcc-area-r) var(--mj-dcc-area-r) 0 0;
}

/* Swiss, Terminal and Linear: flat. A sheet has an outline instead of a shadow. */
html:is([data-mah-look="swiss"], [data-mah-look="terminal"], [data-mah-look="linear"]) .mhw { --mj-frame-shadow: 0 0 0 var(--mj-border-w) var(--mj-line-2); }
html:is([data-mah-look="swiss"], [data-mah-look="terminal"], [data-mah-look="linear"]) .mhw-wg-grip::before { box-shadow: none; }

/* Swiss: heavier rules. Swiss and Paper: the Look's heading face on what names a part. */
html[data-mah-look="swiss"] .mhw :is([aria-label="Code"], .mhw-drawer) { border-right-width: var(--mj-border-w); border-right-color: var(--mj-line-2); }
html[data-mah-look="swiss"] .mhw :is([data-code-head], .mhw-out-sub) { border-bottom-width: var(--mj-border-w); border-bottom-color: var(--mj-line-2); }
html[data-mah-look="swiss"] .mhw-insp { border-top-width: var(--mj-border-w); }
html:is([data-mah-look="swiss"], [data-mah-look="paper"]) .mhw .mhw-card-name { font-family: var(--ds-h-font); font-weight: var(--ds-h-weight); letter-spacing: var(--ds-h-track); }
`;

export function ensureStudioCss(): void {
  ensureEditorCss();
  if (typeof document === 'undefined') return;
  if (document.head.querySelector(`style[${STYLE_ATTR}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = spaced(CSS);
  document.head.appendChild(style);
}
