/**
 * Studio's styles (mhw-*).
 * Reuses mahMail's `--mj-*` tokens so Light and Dark themes follow automatically.
 */
const STYLE_ATTR = 'data-mhw-studio';

const CSS = `
.mhw [hidden] { display: none !important; }
.mhw {
  --mhw-left-w: 500px;
  --mhw-drawer-w: 236px;
  --mhw-card-w: 264px;
  --mj-brand-yahoo: #a37bff;
  position: fixed; inset: 0; z-index: 900;
  display: grid; grid-template-rows: 42px minmax(0, 1fr) 26px;
  background: var(--mj-bg); color: var(--mj-fg);
  font: 12px/1.35 var(--mj-font, Inter, ui-sans-serif, system-ui, sans-serif);
  -webkit-font-smoothing: antialiased;
}
.mhw *, .mhw *::before, .mhw *::after { box-sizing: border-box; }
.mhw svg { width: 14px; height: 14px; flex: none; display: inline-block; }

/* ---------- Top Bar ---------- */
.mhw-top {
  display: grid; grid-template-columns: 1fr auto 1fr; align-items: center;
  padding: 0 12px; background: var(--mj-bg);
  border-bottom: 1px solid var(--mj-line);
  gap: 8px; z-index: 30; /* above the Clients card, so the Send popover is never under it */
}
.mhw-top-l, .mhw-top-r { display: flex; align-items: center; gap: 4px; min-width: 0; }
.mhw-top-r { justify-content: flex-end; position: relative; }
.mhw-top-l .mjws-brandbar { margin: 0; }
.mhw-sep { width: 1px; height: 15px; background: var(--mj-line-2); margin: 0 4px; flex: none; }

.mhw-crumb {
  display: inline-flex; align-items: center; gap: 6px;
  height: 28px; max-width: 420px; padding: 0 10px;
  border: 0; border-radius: 6px; background: transparent;
  color: var(--mj-fg); font: 500 12px/1 inherit; cursor: pointer;
}
.mhw-crumb:hover { background: var(--mj-hover); }
.mhw-crumb-folder { color: var(--mj-fg-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mhw-crumb-slash { color: var(--mj-fg-3); opacity: 0.45; }
.mhw-crumb-file {
  font-weight: 600; display: inline-flex; align-items: center; gap: 6px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mhw-crumb svg { width: 12px; height: 12px; color: var(--mj-fg-3); }

/* ---------- Buttons & Pills ---------- */
.mhw-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  height: 26px; padding: 0 8px; border: 0; border-radius: 6px;
  background: transparent; color: var(--mj-fg-2);
  font: 500 11.5px/1 inherit; cursor: pointer; white-space: nowrap;
  transition: background .1s, color .1s;
}
.mhw-btn:hover:not(:disabled) { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-btn:disabled { opacity: 0.36; cursor: default; }
.mhw-btn-subtle { background: var(--mj-bg-2); color: var(--mj-fg); }
.mhw-btn-subtle:hover:not(:disabled) { background: var(--mj-bg-3); }
.mhw-btn-primary { background: var(--mj-accent); color: var(--mj-accent-fg); font-weight: 600; padding: 0 10px; }
.mhw-btn-primary:hover:not(:disabled) { filter: brightness(1.06); background: var(--mj-accent); color: var(--mj-accent-fg); }
.mhw-btn-warn { background: color-mix(in srgb, var(--mj-warn) 16%, transparent); color: var(--mj-warn); font-weight: 600; }
.mhw-btn-icon { width: 26px; padding: 0; }
.mhw-btn-xs { height: 22px; padding: 0 6px; font-size: 11px; }
.mhw-btn-xs.mhw-btn-icon { width: 22px; padding: 0; }

.mhw-dot { width: 6px; height: 6px; border-radius: 50%; flex: none; display: inline-block; }
.mhw-dot-dirty { background: var(--mj-accent); }
.mhw-dot-disk { background: var(--mj-warn); }
.mhw-dot-ok { background: var(--mj-success); }
.mhw-dot-ring {
  width: 8px; height: 8px; border-radius: 50%; flex: none; display: inline-block;
  border: 1.5px solid var(--mj-accent); border-top-color: transparent;
  animation: mhw-spin 0.8s linear infinite;
}
@keyframes mhw-spin { to { transform: rotate(360deg); } }

/* ---------- Segmented Controls ---------- */
.mhw-seg {
  display: inline-flex; padding: 2px; border-radius: 6px;
  background: var(--mj-bg-2); flex: none;
}
.mhw-seg button {
  height: 22px; padding: 0 9px; border: 0; border-radius: 4.5px;
  background: transparent; color: var(--mj-fg-3);
  font: 500 11px/1 inherit; cursor: pointer; white-space: nowrap;
}
.mhw-seg button:hover { color: var(--mj-fg); }
.mhw-seg button[aria-checked="true"] { background: var(--mj-bg-3); color: var(--mj-fg); }

/* ---------- 3-Pane Body & Resizable Splitters ---------- */
.mhw-body {
  display: grid;
  grid-template-columns: var(--mhw-left-w) minmax(0, 1fr);
  min-height: 0; position: relative;
}
.mhw.is-left-off .mhw-body { grid-template-columns: 0 minmax(0, 1fr); }
/* Panes keep their columns when one is hidden. */
.mhw-left { grid-column: 1; }
.mhw-center { grid-column: 2; }
.mhw-drawer { grid-column: 1; }
.mhw-code-col { grid-column: 2; }
.mhw.is-left-off .mhw-left,
.mhw.is-right-off .mhw-right { display: none; }

.mhw-splitter {
  position: absolute; top: 0; bottom: 0; width: 9px; z-index: 8;
  cursor: ew-resize; touch-action: none;
}
.mhw-splitter::after {
  content: ''; position: absolute; top: 0; bottom: 0; left: 4px; width: 1px;
  background: transparent; transition: background .12s, width .12s, left .12s;
}
.mhw-splitter:hover::after, .mhw-splitter.is-active::after {
  left: 3px; width: 3px; background: var(--mj-accent);
}
.mhw-split-l { left: calc(var(--mhw-left-w) - 4px); }
.mhw.is-left-off .mhw-split-l { display: none; }
.mhw-split-d { left: calc(var(--mhw-drawer-w) - 4px); }
.mhw.is-left-off .mhw-split-d, .mhw.is-drawer-off .mhw-split-d { display: none; }

/* ---------- Left Pane: Collapsible File Drawer + Code Pane ---------- */
.mhw-left {
  display: grid; grid-template-columns: var(--mhw-drawer-w) minmax(0, 1fr);
  min-height: 0; min-width: 0; background: var(--mj-bg);
  border-right: 1px solid var(--mj-line);
}
.mhw.is-drawer-off .mhw-left { grid-template-columns: 0 minmax(0, 1fr); }
.mhw.is-drawer-off .mhw-drawer { display: none; }
/* Files only: the sidebar is just the file list. */
.mhw.is-code-off:not(.is-left-off) .mhw-body { grid-template-columns: var(--mhw-drawer-w) minmax(0, 1fr); }
.mhw.is-code-off .mhw-left { grid-template-columns: var(--mhw-drawer-w) 0; }
.mhw.is-code-off .mhw-code-col { display: none; }
.mhw.is-code-off .mhw-drawer { border-right: 0; }
.mhw.is-code-off .mhw-split-l { display: none; }

.mhw-drawer {
  display: flex; flex-direction: column; min-height: 0; min-width: 0;
  background: var(--mj-canvas); border-right: 1px solid var(--mj-line);
}
.mhw-pane-head {
  height: 34px; flex: none; display: flex; align-items: center; justify-content: space-between;
  padding: 0 8px 0 10px; border-bottom: 1px solid var(--mj-line); gap: 6px;
}
.mhw-drawer-title {
  font-size: 11px; font-weight: 600; color: var(--mj-fg-2);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mhw-drawer-acts { display: flex; align-items: center; gap: 1px; flex: none; }
.mhw-drawer-acts[hidden] { display: none; }
.mhw-drawer-title { flex: 1; min-width: 0; }

/* The drawer's views: Files, Search (icons on the left). */
.mhw-view-tabs { display: flex; align-items: center; gap: 1px; flex: none; margin-left: -4px; }
.mhw-view-tab {
  display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px;
  border: 0; border-radius: 5px; background: transparent; color: var(--mj-fg-3); cursor: pointer;
}
.mhw-view-tab svg { width: 14px; height: 14px; }
.mhw-view-tab:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-view-tab[aria-selected="true"] { color: var(--mj-fg); background: var(--mj-hover); }
.mhw[data-drawer="search"] .mhw-reconnect-slot, .mhw[data-drawer="search"] .mhw-drawer-foot { display: none; }
.mhw-tree[hidden] { display: none; }

/* The code and its outline side by side; the outline's left edge resizes it. */
.mhw-code-body { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: row; }
.mhw-code-body > .mhw-code-split { flex: 1; }
.mhw-outline-grip { flex: none; width: 5px; margin: 0 -2px; position: relative; z-index: 2; cursor: col-resize; }
.mhw-outline-grip::after { content: ''; position: absolute; top: 0; bottom: 0; left: 2px; width: 1px; background: var(--mj-line); }
.mhw-outline-grip:hover::after { background: var(--mj-accent); }
.mhw-outline-grip[hidden] { display: none; }
/* Outline: the email's sections. */
.mhw-outline { flex: none; width: var(--mhw-outline-w, 210px); min-height: 0; min-width: 0; display: flex; flex-direction: column; background: var(--mj-bg); }
.mhw-outline[hidden] { display: none; }
.mhw-outline-head { flex: none; display: flex; align-items: center; gap: 2px; padding: 6px 6px 4px 8px; }
.mhw-outline-filter {
  flex: 1; min-width: 0; height: 24px; padding: 0 8px;
  border: 1px solid var(--mj-line); border-radius: 6px; background: var(--mj-bg);
  color: var(--mj-fg); font: 11.5px var(--mj-font); outline: none;
}
.mhw-outline-filter:focus { border-color: var(--mj-accent); }
.mhw-outline-list { flex: 1; min-height: 0; overflow: auto; padding: 2px 4px 10px; }
.mhw-outline-empty { padding: 14px 12px; color: var(--mj-fg-3); font-size: 11.5px; }
.mhw-outline-empty[hidden] { display: none; }
.mhw-ol-row {
  position: relative; display: flex; align-items: center; gap: 4px; height: 24px;
  padding: 0 4px 0 calc(var(--depth) * 12px + 2px); border-radius: 5px;
  font-size: 11.5px; color: var(--mj-fg-2); cursor: pointer; white-space: nowrap;
}
.mhw-ol-row:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-ol-row.is-seen { background: color-mix(in srgb, var(--mj-fg) 5%, transparent); }
.mhw-ol-row.is-here { background: var(--mj-accent-soft); color: var(--mj-fg); }
.mhw-ol-row[data-kind="region"] .mhw-ol-icon { color: var(--mj-accent); }
.mhw-ol-row[data-kind="region"] .mhw-ol-label { color: var(--mj-fg); font-weight: 600; }
.mhw-ol-row.is-in .mhw-ol-label { color: var(--mj-fg); }
.mhw-ol-row.is-dragging { opacity: .45; }
.mhw-ol-row.is-drop-before { box-shadow: inset 0 2px 0 var(--mj-accent); }
.mhw-ol-row.is-drop-after { box-shadow: inset 0 -2px 0 var(--mj-accent); }
.mhw-ol-row.is-drop-no { cursor: no-drop; }
.mhw-ol-twist {
  flex: none; width: 14px; height: 14px; padding: 0; border: 0; background: none;
  color: var(--mj-fg-3); display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.mhw-ol-twist svg { width: 10px; height: 10px; transform: rotate(-90deg); transition: transform .12s ease-out; }
.mhw-ol-row[aria-expanded="true"] .mhw-ol-twist svg { transform: none; }
.mhw-ol-icon { flex: none; display: inline-flex; color: var(--mj-fg-3); }
.mhw-ol-icon svg { width: 12px; height: 12px; }
.mhw-ol-row[data-kind="if"] .mhw-ol-icon, .mhw-ol-row[data-kind="branch"] .mhw-ol-icon,
.mhw-ol-row[data-kind="loop"] .mhw-ol-icon, .mhw-ol-row[data-kind="velocity"] .mhw-ol-icon { color: var(--mj-magenta); }
.mhw-ol-row[data-kind="mso"] .mhw-ol-icon { color: var(--mj-blue); }
.mhw-ol-row[data-kind="if"] .mhw-ol-label, .mhw-ol-row[data-kind="branch"] .mhw-ol-label,
.mhw-ol-row[data-kind="loop"] .mhw-ol-label, .mhw-ol-row[data-kind="velocity"] .mhw-ol-label,
.mhw-ol-row[data-kind="mso"] .mhw-ol-label { font-family: var(--mj-mono, ui-monospace, monospace); font-size: 11px; }
.mhw-ol-label { flex: 0 1 auto; min-width: 24px; overflow: hidden; text-overflow: ellipsis; }
/* The detail gives way first. */
.mhw-ol-detail { flex: 0 100 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--mj-fg-3); font-size: 10.5px; }
.mhw-ol-fold {
  flex: none; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: none;
  color: var(--mj-fg-3); display: none; align-items: center; justify-content: center; cursor: pointer;
}
.mhw-ol-fold svg { width: 11px; height: 11px; }
.mhw-ol-row:hover .mhw-ol-fold { display: inline-flex; }
.mhw-ol-fold:hover { background: var(--mj-hover); color: var(--mj-fg); }

/* Files: @pierre/trees (an email with test data is a folder: email, XML, derived.vm, cases/). */
.mhw-reconnect-slot { padding: 6px 8px 0; flex: none; }
.mhw-reconnect { width: 100%; justify-content: flex-start; }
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
  --trees-status-modified-override: var(--mj-warn);
}
.mhw-tree > file-tree-container { display: block; width: 100%; height: 100%; }

.mhw-drawer-empty {
  padding: 18px 12px; color: var(--mj-fg-3); font-size: 11.5px; line-height: 1.5;
}
.mhw-drawer-foot {
  padding: 6px 8px; border-top: 1px solid var(--mj-line);
  display: flex; align-items: center; justify-content: space-between;
  font-size: 10.5px; color: var(--mj-fg-3); flex: none;
}

/* ---------- Code Pane (Monaco Input | Output | Split) ---------- */
.mhw-code-col {
  display: flex; flex-direction: column; min-height: 0; min-width: 0;
  background: var(--mj-bg);
}
.mhw-code-head-l, .mhw-code-head-r { display: flex; align-items: center; gap: 6px; min-width: 0; }
.mhw-sync-pill {
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 10.5px; color: var(--mj-accent); white-space: nowrap;
}
.mhw-sync-pill svg { width: 11px; height: 11px; }
.mhw-sync-pill[hidden] { display: none; }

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
  font-size: 10.5px; font-weight: 600; color: var(--mj-fg-2);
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

/* Monaco bidirectional line-sync decorations */
/* Split's diff: what the tools removed (input) and added (output); spacing is ignored. */
.mhw-diff-del { background: color-mix(in srgb, var(--mj-danger) 24%, transparent); border-radius: 2px; }
.mhw-diff-add { background: color-mix(in srgb, var(--mj-success) 26%, transparent); border-radius: 2px; }
.mhw-sync-line { background: var(--mj-accent-soft) !important; }
.mhw-sync-span {
  background: var(--mj-accent-soft) !important;
  box-shadow: inset 0 0 0 1px rgba(127, 187, 179, 0.45);
  border-radius: 2px;
}

/* ---------- Center Pane: Dotted Desk & Emulator Previews ---------- */
.mhw-center {
  display: flex; flex-direction: column; min-height: 0; min-width: 0; position: relative;
  background-color: var(--mj-desk, #2c3135);
  background-image: radial-gradient(circle, var(--mj-desk-dot, rgba(255,255,255,0.08)) 1px, transparent 1.5px);
  background-size: 16px 16px; background-position: 8px 8px;
}
/* The status bar's summary ("1 change") follows the client's name. */
.mhw-center-sum[data-level="error"] { color: var(--mj-danger); }
.mhw-st-size { display: inline-flex; align-items: center; gap: 5px; font-variant-numeric: tabular-nums; color: var(--mj-fg-3); }
.mhw-st-arrow { color: var(--mj-fg-3); }
.mhw-st-out { color: var(--mj-fg-2); }
.mhw-st-out[data-level="warn"] { color: var(--mj-warn); }
.mhw-st-out[data-level="error"] { color: var(--mj-danger); }

.mhw-stage {
  flex: 1; min-height: 0; overflow: auto; position: relative;
  padding: 14px 20px 44px;
}
/* With the Clients card open, the preview keeps clear of it: the card, its 16px inset and a 20px gap. */
.mhw:not(.is-right-off) .mhw-stage { padding-right: calc(var(--mhw-card-w) + 36px); }
.mhw-stage-slots { position: relative; display: flex; flex-direction: column; align-items: center; min-height: 100%; }
.mhw-slot { display: flex; flex-direction: column; align-items: safe center; width: 100%; }
/* Zoomed past the width, one client scrolls sideways instead of running under the Clients card. */
.mhw-stage[data-view="one"] .mhw-stage-slots { width: max-content; min-width: 100%; }
/* Kept previews stay laid out (so a render finishing in the background measures right), just unseen. */
.mhw .mhw-slot[hidden] { display: flex !important; position: absolute; top: 0; left: 0; height: 0; overflow: hidden; visibility: hidden; pointer-events: none; }

.mhw-sheet-wrap { position: relative; display: flex; justify-content: safe center; width: 100%; }
/* All: the thumbnails follow the zoom; their titles keep their size. */
.mhw-card-well { zoom: var(--mhw-grid-zoom, 1); }

/* Zoom, in the status bar: − 64% + */
.mhw-zoom { display: inline-flex; align-items: center; gap: 0; flex: none; }
.mhw-zoom[hidden] { display: none; }
.mhw-zoom-btn, .mhw-zoom-label {
  height: 20px; border: 0; border-radius: 4px; background: transparent; color: var(--mj-fg-3);
  cursor: pointer; display: inline-flex; align-items: center; justify-content: center; font: inherit;
}
.mhw-zoom-btn { width: 20px; padding: 0; }
.mhw-zoom-btn svg { width: 12px; height: 12px; }
.mhw-zoom-label { min-width: 38px; padding: 0 3px; font-variant-numeric: tabular-nums; color: var(--mj-fg-2); }
.mhw-zoom-label[data-fit] { color: var(--mj-fg-3); }
.mhw-zoom-btn:hover:not(:disabled), .mhw-zoom-label:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-zoom-btn:disabled { opacity: .35; cursor: default; }
.mhw-zoom:not([hidden]) + .mhw-st-size::before { content: "·"; margin-right: 2px; color: var(--mj-fg-3); }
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
.mhw-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 0 2px; }
.mhw-card-name { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: var(--mj-fg); }
.mhw-card-head { align-items: center; }
.mhw-card-meta { font-size: 10.5px; color: var(--mj-fg-3); font-variant-numeric: tabular-nums; }
.mhw-card-well {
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

/* Empty State */
.mhw-empty {
  max-width: 360px; margin: 72px auto 0; padding: 24px 22px;
  border-radius: 9px; background: var(--mj-bg); border: 1px solid var(--mj-line-2);
  text-align: center; box-shadow: var(--mj-shadow);
}
.mhw-empty[hidden] { display: none; }
.mhw-empty h2 { margin: 0 0 6px; font-size: 14px; font-weight: 600; color: var(--mj-fg); }
.mhw-empty p { margin: 0 0 16px; font-size: 12px; line-height: 1.5; color: var(--mj-fg-2); }
.mhw-empty-acts { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.mhw-empty-hint { margin-top: 12px; font-size: 11px; color: var(--mj-fg-3); }

/* Findings Popover */
.mhw-findings-pop {
  position: absolute; bottom: 52px; right: 16px; z-index: 15;
  width: 310px; max-height: 420px; overflow: auto;
  padding: 12px; border-radius: 8px;
  background: var(--mj-bg); border: 1px solid var(--mj-line-2);
  box-shadow: var(--mj-shadow);
}
.mhw-findings-pop[hidden] { display: none; }
.mhw-findings-head {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 8px; font-size: 12px; font-weight: 600;
}

/* Conflict / Status Toast Banner */
.mhw-banner {
  position: absolute; bottom: 14px; left: 50%; transform: translateX(-50%); z-index: 14;
  display: flex; align-items: center; gap: 10px; max-width: calc(100% - 24px);
  padding: 8px 12px; border-radius: 8px;
  background: var(--mj-bg); border: 1px solid var(--mj-line-2);
  box-shadow: var(--mj-shadow); font-size: 11.5px;
}
.mhw-banner[hidden] { display: none; }
.mhw-banner-msg { color: var(--mj-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ---------- Floating card: Clients + collapsible Tools ---------- */
.mhw-card-toggle {
  display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 7px 0 8px;
  border: 1px solid var(--mj-line-2); border-radius: 6px; background: transparent;
  color: var(--mj-fg-2); font: 500 11.5px/1 inherit; cursor: pointer;
}
.mhw-card-toggle:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-card-toggle[aria-expanded="true"] { background: var(--mj-bg-2); color: var(--mj-fg); }
.mhw-card-toggle svg { width: 13px; height: 13px; flex: none; }
.mhw-card-toggle svg:last-child { width: 11px; height: 11px; color: var(--mj-fg-3); transition: transform .14s ease-out; }
.mhw-card-toggle[aria-expanded="true"] svg:last-child { transform: rotate(180deg); }
.mhw-right {
  position: absolute; top: 10px; right: 16px; z-index: 12;
  width: var(--mhw-card-w); max-height: calc(100% - 60px); /* leaves room for the zoom below */
  display: flex; flex-direction: column; min-height: 0; overflow: hidden;
  background: var(--mj-bg); border: 1px solid var(--mj-line-2); border-radius: 10px;
  box-shadow: var(--mj-shadow);
  transform-origin: top right; animation: mhw-card-in .14s ease-out;
}
.mhw.is-right-off .mhw-right { display: none; }
.mhw-chead { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 8px 0; }
.mhw-chead-acts { display: flex; align-items: center; gap: 2px; }
.mhw-dark-btn[aria-pressed="true"] { background: var(--mj-bg-3); color: var(--mj-fg); }
@keyframes mhw-card-in { from { opacity: 0; transform: translateY(-4px) scale(.98); } }
@media (prefers-reduced-motion: reduce) { .mhw-right, .mhw-busy-card { animation: none; } }
.mhw-clients {
  flex: none; overflow-y: auto; padding: 8px;
}
.mhw-ctabs {
  display: grid; grid-template-columns: repeat(5, 1fr); gap: 2px; padding: 2px;
  background: var(--mj-bg-2); border-radius: 6px;
}
.mhw-ctab {
  position: relative; height: 28px; border: 0; border-radius: 4px; padding: 0;
  background: transparent; color: var(--mj-fg-2); cursor: pointer;
  display: flex; align-items: center; justify-content: center;
}
.mhw-ctab .mhw-cicon { width: 14px; height: 14px; }
.mhw-ctab:hover { background: var(--mj-hover); }
.mhw-ctab[aria-selected="true"] { background: var(--mj-bg-3); color: var(--mj-fg); }
.mhw-ctab[data-empty] .mhw-cicon { opacity: .35; filter: grayscale(1); }
.mhw-ctab:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mhw-cgroup {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font-size: 10px; font-weight: 600; color: var(--mj-fg-3);
  padding: 9px 6px 3px; letter-spacing: 0.03em;
}
.mhw-cgroup-n { font-weight: 500; letter-spacing: 0; font-variant-numeric: tabular-nums; }
.mhw-cicon { width: 12px; height: 12px; flex: none; display: block; object-fit: contain; }
html[data-mjml-theme="light"] .mhw { --mj-brand-yahoo: #6001d2; }
.mhw-cfail { display: inline-flex; color: var(--mj-danger); flex: none; }
.mhw-cfail svg { width: 12px; height: 12px; }
.mhw-crow {
  display: flex; align-items: center; gap: 7px; width: 100%;
  height: 26px; padding: 0 6px; border: 0; border-radius: 5px;
  background: transparent; color: var(--mj-fg-2);
  font: 11.5px/1 inherit; cursor: pointer; text-align: left;
}
.mhw-crow:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-crow.is-active { background: var(--mj-accent-soft); color: var(--mj-fg); font-weight: 500; }
.mhw-chk {
  width: 13px; height: 13px; border-radius: 3px; border: 1px solid var(--mj-line-2);
  background: transparent; color: var(--mj-accent-fg);
  display: inline-flex; align-items: center; justify-content: center;
  flex: none; padding: 0; cursor: pointer;
}
.mhw-chk svg { width: 9px; height: 9px; opacity: 0; }
.mhw-chk[aria-checked="true"] { background: var(--mj-accent); border-color: var(--mj-accent); }
.mhw-chk[aria-checked="true"] svg { opacity: 1; }
.mhw-cname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.mhw-workers {
  margin-top: 8px; padding: 7px 6px 2px; border-top: 1px solid var(--mj-line);
  display: flex; flex-direction: column; gap: 4px;
  font-size: 10.5px; color: var(--mj-fg-3);
}
.mhw-worker-line { display: flex; align-items: center; gap: 6px; min-height: 22px; }
.mhw-worker-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mhw-worker-line[data-busy] .mhw-worker-text { opacity: .6; }

/* Collapsible Tools Accordion */
.mhw-tools {
  border-top: 1px solid var(--mj-line-2); flex: 1; min-height: 0;
  display: flex; flex-direction: column;
}
.mhw-tools.is-collapsed { flex: none; }
.mhw-right .mhw-tools { flex: 0 1 auto; }
.mhw-right .mhw-tools { border-top-color: var(--mj-line-2); }
.mhw-right .mhw-tools-head { font: 500 11.5px/1 inherit; letter-spacing: 0; text-transform: none; height: 32px; }
.mhw-tools-head {
  height: 34px; display: flex; align-items: center; gap: 8px;
  padding: 0 12px 0 0; color: var(--mj-fg-2);
  font: 600 10.5px/1 inherit; letter-spacing: 0.05em; text-transform: uppercase;
  border-bottom: 1px solid var(--mj-line); width: 100%;
}
.mhw-tools-fold {
  flex: 1; min-width: 0; height: 100%; display: flex; align-items: center; justify-content: space-between;
  padding: 0 4px 0 12px; border: 0; background: transparent; color: inherit; font: inherit;
  letter-spacing: inherit; text-transform: inherit; cursor: pointer;
}
.mhw-tools-fold:hover { color: var(--mj-fg); }
/* Every tool at once: on, off, or some (knob in the middle). */
.mhw-sw[aria-checked="mixed"] { background: var(--mj-accent-soft-2); }
.mhw-sw[aria-checked="mixed"]::after { left: 7px; background: var(--mj-accent); }
.mhw-tools-head-l { display: flex; align-items: center; gap: 5px; }
.mhw-tools-head svg { width: 11px; height: 11px; transition: transform .12s; }
.mhw-tools.is-collapsed .mhw-tools-head svg { transform: rotate(-90deg); }
.mhw-tools.is-collapsed .mhw-tools-head { border-bottom: 0; }
.mhw-tools-delta { font-variant-numeric: tabular-nums; text-transform: none; letter-spacing: 0; }

.mhw-tools-body {
  padding: 6px 10px 8px; display: flex; flex-direction: column; gap: 2px;
  flex: 1; min-height: 0; overflow-y: auto;
}
.mhw-tools.is-collapsed .mhw-tools-body { display: none; }
.mhw-trow {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  min-height: 26px; padding: 2px 2px;
}
.mhw-trow-l { display: flex; align-items: center; gap: 4px; min-width: 0; flex: 1; }
.mhw-tlabel {
  border: 0; background: transparent; color: var(--mj-fg);
  font: 11.5px/1.2 inherit; cursor: pointer; padding: 0; text-align: left;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mhw-tlabel.is-off { color: var(--mj-fg-2); }
.mhw-tmore {
  border: 0; background: transparent; color: var(--mj-fg-3);
  padding: 0 3px; cursor: pointer; display: inline-flex; align-items: center;
}
.mhw-tmore svg { width: 11px; height: 11px; transition: transform .1s; }
.mhw-tmore[aria-expanded="true"] svg { transform: rotate(90deg); }
.mhw-tdelta { font-size: 10.5px; color: var(--mj-fg-3); font-variant-numeric: tabular-nums; margin-right: 4px; }

.mhw-sw {
  width: 24px; height: 14px; border-radius: 999px; border: 0; padding: 0;
  background: var(--mj-bg-3); position: relative; flex: none; cursor: pointer;
  transition: background .12s;
}
.mhw-sw::after {
  content: ''; position: absolute; top: 2px; left: 2px; width: 10px; height: 10px;
  border-radius: 50%; background: var(--mj-fg-2); transition: left .12s, background .12s;
}
.mhw-sw[aria-checked="true"] { background: var(--mj-accent); }
.mhw-sw[aria-checked="true"]::after { left: 12px; background: var(--mj-accent-fg); }

.mhw-chars-panel {
  margin: 2px 0 6px; padding: 6px 8px 6px 14px; border-radius: 6px; background: var(--mj-bg-2);
  display: flex; flex-direction: column; gap: 6px;
}
.mhw-chars-panel[hidden] { display: none; }
.mhw-chars-grp { font-size: 10px; font-weight: 600; color: var(--mj-fg-3); margin-bottom: 2px; }
.mhw-chars-opt {
  display: flex; align-items: center; justify-content: space-between;
  padding: 2px 0; font-size: 11px; color: var(--mj-fg-2);
}
.mhw-chars-opt[data-idle] { opacity: 0.45; }

/* Status bar: ‹ the case shown 3/22 › · client · changes */
.mhw-case-pill { display: inline-flex; align-items: center; gap: 0; min-width: 0; max-width: 300px; flex: 0 1 auto; }
.mhw-case-pill:not([hidden]) + .mhw-st-msg::before { content: "·"; margin-right: 7px; color: var(--mj-fg-3); }
.mhw-case-btn, .mhw-case-label {
  height: 20px; border: 0; border-radius: 4px; background: transparent; color: var(--mj-fg-3);
  cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex: none; font: inherit;
}
.mhw-case-btn { width: 20px; padding: 0; }
.mhw-case-btn svg { width: 12px; height: 12px; }
.mhw-case-btn:disabled { opacity: .35; cursor: default; }
.mhw-case-prev svg { transform: rotate(90deg); }
.mhw-case-next svg { transform: rotate(-90deg); }
.mhw-case-label { flex: 0 1 auto; min-width: 0; gap: 6px; padding: 0 4px; color: var(--mj-fg); font-weight: 500; }
.mhw-case-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mhw-case-n { color: var(--mj-fg-3); font-weight: 400; font-variant-numeric: tabular-nums; }
.mhw-case-pill[data-level="error"] .mhw-case-name { color: var(--mj-danger); }
.mhw-case-btn:hover:not(:disabled), .mhw-case-label:hover { background: var(--mj-hover); color: var(--mj-fg); }

/* The code head while test data is open: email › derived.vm */
.mhw-data-crumb { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 11.5px; }
.mhw-data-crumb-doc {
  border: 0; background: transparent; padding: 3px 4px; border-radius: 4px; cursor: pointer;
  color: var(--mj-fg-3); font: inherit; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mhw-data-crumb-doc:hover { color: var(--mj-fg); background: var(--mj-hover); }
.mhw-data-crumb-sep { color: var(--mj-fg-3); }
.mhw-data-crumb-file { color: var(--mj-fg); font-weight: 600; white-space: nowrap; }
.mhw-data-crumb-err { color: var(--mj-danger); font-size: 10.5px; cursor: help; }
.mhw-case-data svg { width: 13px; height: 13px; }
.mhw-case-data[aria-pressed="true"] { color: var(--mj-accent); }

/* One case's data, in the editor's place: Name | Value | From */
.mhw-case-filter {
  width: 150px; height: 22px; padding: 0 8px; box-sizing: border-box;
  border: 1px solid var(--mj-line); border-radius: 5px; background: var(--mj-bg-2);
  color: var(--mj-fg); font: 11.5px inherit; outline: none;
}
.mhw-case-filter:focus { border-color: var(--mj-accent); }
.mhw-case-filter[hidden] { display: none; }
.mhw-case-view { flex: 1; min-height: 0; overflow: auto; }
.mhw-case-view[hidden] { display: none; }
.mhw-case-table { width: 100%; border-collapse: collapse; font-size: 12px; table-layout: fixed; }
.mhw-case-table th {
  position: sticky; top: 0; z-index: 1; background: var(--mj-bg);
  text-align: left; font-weight: 500; font-size: 10.5px; color: var(--mj-fg-3);
  padding: 6px 10px; border-bottom: 1px solid var(--mj-line);
}
.mhw-case-table th:nth-child(1) { width: 38%; }
.mhw-case-table th:nth-child(3) { width: 112px; }
.mhw-case-table td { padding: 3px 10px; border-bottom: 1px solid var(--mj-line-2, var(--mj-line)); vertical-align: top; }
.mhw-case-table tr:hover td { background: var(--mj-hover); }
.mhw-case-k, .mhw-case-v { font-family: var(--mj-mono, ui-monospace, monospace); font-size: 11.5px; }
.mhw-case-copy {
  border: 0; background: transparent; padding: 0; color: var(--mj-fg-2); font: inherit; cursor: copy;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left;
}
.mhw-case-copy:hover { color: var(--mj-accent); }
.mhw-case-v { color: var(--mj-fg); overflow-wrap: anywhere; }
.mhw-case-text[data-empty] { color: var(--mj-fg-3); font-style: italic; font-family: var(--mj-font, inherit); }
.mhw-case-table tr[data-group] .mhw-case-text { color: var(--mj-fg-3); }
.mhw-case-flag {
  display: inline-block; margin-left: 8px; padding: 0 5px; border-radius: 4px;
  font-size: 10.5px; line-height: 16px; cursor: help;
  background: var(--mj-bg-3); color: var(--mj-fg-2);
}
.mhw-case-flag[data-flag="true"] { color: var(--mj-success); }
.mhw-case-flag[data-flag="false"] { color: var(--mj-danger); }
.mhw-case-from { color: var(--mj-fg-3); font-size: 11px; white-space: nowrap; }
.mhw-case-from[data-from="derived"] { color: var(--mj-warn); }
.mhw-case-empty { padding: 14px 12px; color: var(--mj-fg-3); font-size: 12px; }
.mhw-case-empty.is-error { color: var(--mj-danger); }

/* Thin scrollbars that follow the theme. */
.mhw * { scrollbar-width: thin; scrollbar-color: var(--mj-scroll, rgba(211, 198, 170, .18)) transparent; }
.mhw ::-webkit-scrollbar { width: 8px; height: 8px; }
.mhw ::-webkit-scrollbar-track, .mhw ::-webkit-scrollbar-corner { background: transparent; }
.mhw ::-webkit-scrollbar-thumb { background: var(--mj-scroll, rgba(211, 198, 170, .18)); border-radius: 8px; border: 2px solid transparent; background-clip: content-box; }
.mhw ::-webkit-scrollbar-thumb:hover { background-color: var(--mj-fg-3); }

.mhw-tools-foot {
  padding: 8px 12px; border-top: 1px solid var(--mj-line);
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  font-size: 11px; font-variant-numeric: tabular-nums;
}
.mhw-size-ok { color: var(--mj-success); font-weight: 600; }
.mhw-size-warn { color: var(--mj-danger); font-weight: 600; }

/* ---------- Bottom Status Bar ----------
   Split along the panes above (statusBar.ts): the code's items under the code,
   the preview's under the preview, centred on it. */
.mhw-status {
  position: relative; display: grid; grid-template-columns: var(--mhw-left-w) minmax(0, 1fr); align-items: stretch;
  background: var(--mj-bg); border-top: 1px solid var(--mj-line);
  font-size: 11px; color: var(--mj-fg-3); font-variant-numeric: tabular-nums;
}
.mhw.is-code-off:not(.is-left-off) .mhw-status { grid-template-columns: var(--mhw-drawer-w) minmax(0, 1fr); }
.mhw.is-left-off .mhw-status { grid-template-columns: auto minmax(0, 1fr); }
.mhw-st-code {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 7px; min-width: 0;
  padding: 0 8px; border-right: 1px solid var(--mj-line);
}
.mhw.is-left-off .mhw-st-code { border-right: 0; max-width: 40vw; }
/* Too narrow (files only) for words: the folder and messages go rather than shrink to a sliver. */
.mhw:not(.is-left-off) .mhw-st-code { container: mhw-stcode / inline-size; }
@container mhw-stcode (max-width: 320px) {
  .mhw-st-item[data-st="folder"], .mhw-st-item[data-st="messages"] { display: none; }
}
.mhw-st-view { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 7px; min-width: 0; padding: 0 8px; }
.mhw-st-zone { display: flex; align-items: center; gap: 7px; min-width: 0; }
.mhw-st-c { justify-content: center; color: var(--mj-fg-2); }
.mhw-st-lr, .mhw-st-r { justify-content: flex-end; }
.mhw-st-item { display: flex; align-items: center; gap: 4px; min-width: 0; flex: none; }
.mhw-st-item[data-st="folder"], .mhw-st-item[data-st="messages"], .mhw-st-item[data-st="client"], .mhw-st-item[data-st="changes"] { flex: 0 1 auto; }
/* Hidden by you, or nothing in it right now. */
.mhw-st-item[hidden], .mhw-st-item:not(:has(> :not([hidden]):not(:empty))) { display: none; }
.mhw-st-insp { display: flex; align-items: center; gap: 2px; }
.mhw-st-item[data-st="client"]:not([hidden]) + .mhw-st-item[data-st="changes"] .mhw-center-sum::before { content: "·"; margin-right: 7px; color: var(--mj-fg-3); }
/* Arranging: empty sections take a drop; the caret marks where it lands. */
.mhw-status.is-arranging .mhw-st-zone { min-width: 44px; min-height: 18px; align-self: center; border-radius: 4px; outline: 1px dashed var(--mj-line-2); outline-offset: -1px; }
.mhw-st-item.is-dragging { opacity: .45; }
.mhw-st-caret { position: absolute; top: 4px; bottom: 4px; width: 2px; border-radius: 1px; background: var(--mj-accent); pointer-events: none; }
.mhw-st-caret[hidden] { display: none; }

/* The status bar's menu (right-click): show, hide and move its items. */
.mhw-stmenu {
  position: fixed; z-index: 1000; width: 250px; max-height: min(520px, 75vh); display: flex; flex-direction: column;
  background: var(--mj-bg); color: var(--mj-fg); border-radius: 8px; font-size: 12px;
  box-shadow: 0 0 0 1px var(--mj-line-2), 0 12px 32px rgba(0, 0, 0, .35);
}
.mhw-stm-list { overflow-y: auto; padding: 4px; }
.mhw-stm-sec { padding-bottom: 2px; border-radius: 6px; }
.mhw-stm-sec + .mhw-stm-sec { margin-top: 2px; }
.mhw-stm-head { padding: 7px 8px 3px; color: var(--mj-fg-3); font-size: 10.5px; font-weight: 600; letter-spacing: .02em; }
.mhw-stm-row {
  display: flex; align-items: center; gap: 6px; width: 100%; height: 28px; padding: 0 8px 0 2px;
  border: 0; border-radius: 5px; background: none; color: var(--mj-fg); font: inherit; text-align: left; cursor: pointer;
}
.mhw-stm-row:hover, .mhw-stm-row:focus-visible { background: var(--mj-hover); outline: none; }
.mhw-stm-row[aria-checked="false"] .mhw-stm-label { color: var(--mj-fg-3); }
.mhw-stm-grip { display: inline-flex; color: var(--mj-fg-3); cursor: grab; opacity: .55; }
.mhw-stm-row:hover .mhw-stm-grip { opacity: 1; }
.mhw-stm-grip svg { width: 14px; height: 14px; }
.mhw-stm-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mhw-stm-check { display: inline-flex; color: var(--mj-accent); }
.mhw-stm-check svg { width: 13px; height: 13px; }
.mhw-stm-row[aria-checked="false"] .mhw-stm-check { visibility: hidden; }
.mhw-stm-empty { margin: 0 4px 2px; padding: 5px 8px; border-radius: 5px; color: var(--mj-fg-3); font-size: 11px; }
.mhw-stmenu.is-arranging .mhw-stm-empty { outline: 1px dashed var(--mj-line-2); outline-offset: -1px; }
.mhw-stm-row.is-drop { box-shadow: inset 0 2px 0 var(--mj-accent); }
.mhw-stm-sec.is-drop-end { box-shadow: inset 0 -2px 0 var(--mj-accent); }
.mhw-stm-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 6px 8px 6px 10px; border-top: 1px solid var(--mj-line); color: var(--mj-fg-3); font-size: 11px;
}
.mhw-stm-reset {
  height: 22px; padding: 0 8px; border: 0; border-radius: 5px; background: transparent;
  color: var(--mj-fg-2); font: inherit; cursor: pointer;
}
.mhw-stm-reset:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-st-btn {
  display: inline-flex; align-items: center; gap: 4px;
  height: 20px; padding: 0 5px; border: 0; border-radius: 4px;
  background: transparent; color: var(--mj-fg-3); font: inherit; cursor: pointer;
}
.mhw-st-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-st-btn[aria-pressed="true"] { color: var(--mj-fg); }
.mhw-st-btn svg { width: 13px; height: 13px; }
.mhw-st-msg { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mhw-st-media { color: var(--mj-accent); }
.mhw-st-reset { margin-left: 4px; border: 0; background: none; color: var(--mj-fg-3); font-size: 12px; width: 18px; height: 18px; border-radius: 4px; cursor: pointer; padding: 0; vertical-align: middle; }
.mhw-st-reset:hover { background: var(--mj-hover); color: var(--mj-fg); }

/* ---------- Quick Switcher (Cmd+P) & Send Popover ---------- */
.mhw-quick-bg {
  position: fixed; inset: 0; z-index: 950;
  background: rgba(0, 0, 0, 0.28);
  display: flex; align-items: flex-start; justify-content: center; padding-top: 64px;
}
.mhw-quick-bg[hidden] { display: none; }
.mhw-quick {
  width: 440px; max-width: calc(100vw - 24px);
  background: var(--mj-bg); border: 1px solid var(--mj-line-2);
  border-radius: 9px; box-shadow: var(--mj-shadow); overflow: hidden;
}
.mhw-quick-head {
  display: flex; align-items: center; gap: 8px;
  padding: 10px 12px; border-bottom: 1px solid var(--mj-line);
}
.mhw-quick-input {
  flex: 1; border: 0; background: transparent; color: var(--mj-fg);
  font: 12.5px/1.3 inherit; outline: none;
}
.mhw-quick-list { max-height: 340px; overflow-y: auto; padding: 4px; }
.mhw-quick-item {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  width: 100%; padding: 7px 10px; border: 0; border-radius: 6px;
  background: transparent; color: var(--mj-fg-2); font: 12px/1.2 inherit;
  cursor: pointer; text-align: left;
}
.mhw-quick-item:hover, .mhw-quick-item.is-sel { background: var(--mj-accent-soft); color: var(--mj-fg); }
.mhw-quick-path { font-size: 10.5px; color: var(--mj-fg-3); margin-left: 6px; }
.mhw-quick-foot {
  display: flex; align-items: center; justify-content: space-between;
  padding: 7px 10px; border-top: 1px solid var(--mj-line);
  font-size: 11px; color: var(--mj-fg-3);
}

/* Send: a modal over everything. Everyone sent to before, ticked or not; add more at the top. */
.mhw-send-bg {
  position: fixed; inset: 0; z-index: 60;
  display: flex; align-items: flex-start; justify-content: center; padding: 12vh 16px 16px;
  background: rgba(14, 17, 19, 0.58);
}
html[data-mjml-theme="light"] .mhw-send-bg { background: rgba(60, 56, 40, 0.32); }
.mhw-send {
  width: min(560px, 100%); max-height: 76vh; display: flex; flex-direction: column;
  background: var(--mj-bg); border: 1px solid var(--mj-line-2); border-radius: 12px;
  box-shadow: var(--mj-shadow);
  animation: mhw-send-in .16s cubic-bezier(.2, .8, .2, 1);
}
@keyframes mhw-send-in { from { opacity: 0; transform: translateY(6px) scale(.985); } }
@media (prefers-reduced-motion: reduce) { .mhw-send { animation: none; } }
.mhw-send-head { display: flex; align-items: flex-start; gap: 12px; padding: 16px 12px 12px 18px; }
.mhw-send-head-t { flex: 1; min-width: 0; }
.mhw-send-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--mj-fg); line-height: 1.3; }
.mhw-send-subject {
  margin-top: 3px; font-size: 12px; color: var(--mj-fg-2);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.mhw-send-add { display: flex; gap: 8px; padding: 0 18px 12px; }
.mhw-send-input {
  flex: 1; min-width: 0; height: 32px; padding: 0 10px; border-radius: 7px;
  border: 1px solid var(--mj-line-2); background: var(--mj-input, var(--mj-bg-2));
  color: var(--mj-fg); font: 12.5px/1 inherit; outline: none;
}
.mhw-send-input::placeholder { color: var(--mj-fg-3); }
.mhw-send-input:focus { border-color: var(--mj-accent); box-shadow: 0 0 0 3px var(--mj-accent-soft); }
.mhw-send-add .mhw-btn { height: 32px; padding: 0 12px; }
.mhw-send-all {
  display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 18px;
  border-top: 1px solid var(--mj-line); border-bottom: 1px solid var(--mj-line);
  font-size: 11.5px; color: var(--mj-fg-2); cursor: pointer; user-select: none;
}
.mhw-send-all:hover { color: var(--mj-fg); }
.mhw-send-all-l { flex: 1; }
.mhw-send-count { font-variant-numeric: tabular-nums; color: var(--mj-fg-3); }
.mhw-send-list { flex: 1; min-height: 132px; overflow-y: auto; padding: 6px 8px; }
.mhw-send-person {
  display: flex; align-items: center; gap: 10px; min-height: 38px; padding: 4px 10px;
  border-radius: 7px; cursor: pointer; user-select: none;
}
.mhw-send-person:hover { background: var(--mj-hover); }
.mhw-send-person[aria-checked="true"] { background: var(--mj-accent-soft); }
.mhw-send-who { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.mhw-send-name { font-size: 12.5px; color: var(--mj-fg); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mhw-send-addr { font-size: 12.5px; color: var(--mj-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mhw-send-name + .mhw-send-addr { font-size: 11.5px; color: var(--mj-fg-2); }
.mhw-send-forget {
  width: 24px; height: 24px; flex: none; border: 0; border-radius: 5px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; color: var(--mj-fg-3); cursor: pointer; opacity: 0;
}
.mhw-send-forget svg { width: 12px; height: 12px; }
.mhw-send-person:hover .mhw-send-forget, .mhw-send-person:focus-within .mhw-send-forget, .mhw-send-forget:focus-visible { opacity: 1; }
.mhw-send-forget:hover { background: var(--mj-active); color: var(--mj-fg); }
.mhw-send-person:focus-visible, .mhw-send-all:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mhw-send-empty { padding: 28px 12px; text-align: center; font-size: 12px; color: var(--mj-fg-3); }
.mhw-send-err { padding: 0 18px; font-size: 11.5px; color: var(--mj-danger); }
.mhw-send-err:not(:empty) { padding-bottom: 10px; }
.mhw-send-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 12px 12px 12px 18px; border-top: 1px solid var(--mj-line);
}
.mhw-send-from { font-size: 11.5px; color: var(--mj-fg-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mhw-send-acts { display: flex; gap: 8px; flex: none; }
.mhw-send-acts .mhw-btn { height: 30px; padding: 0 12px; }
.mhw-chk[aria-checked="mixed"] { background: var(--mj-accent); border-color: var(--mj-accent); }
.mhw-chk[aria-checked="mixed"] svg { opacity: 1; }

/* Drag overlay */
.mhw.is-dragging::after {
  content: 'Drop HTML or Velocity files to open, or XML data';
  position: fixed; inset: 12px; z-index: 980;
  display: flex; align-items: center; justify-content: center;
  border-radius: 10px; border: 2px dashed var(--mj-accent);
  background: rgba(24, 29, 32, 0.72); color: var(--mj-fg);
  font: 600 14px/1 inherit; pointer-events: none;
}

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
  font-size: 11.5px; color: var(--mj-fg-2); pointer-events: none;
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
.mhw-insp-badge { flex: none; padding: 1px 7px; border-radius: 9px; font-size: 10.5px; background: var(--mj-bg-2); color: var(--mj-fg-3); white-space: nowrap; }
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
  background: var(--mj-bg-2); color: var(--mj-fg-2); font-size: 11.5px;
}
.mhw-insp-note[hidden] { display: none; }
.mhw-insp-note .mhw-btn { flex: none; }
.mhw-insp-body { flex: 1; min-height: 0; position: relative; }
.mhw-insp-frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: var(--mj-bg); }
/* The drawer takes the bottom of the preview: what floats there moves up with it. */
.mhw-right { max-height: calc(100% - 60px - var(--mhw-insp-h, 0px)); }
.mhw-banner { bottom: calc(14px + var(--mhw-insp-h, 0px)); }
.mhw-findings-pop { bottom: calc(52px + var(--mhw-insp-h, 0px)); }
/* The tag the Inspector picked, in the code. */
.mhw-inspect-tag { background: color-mix(in srgb, var(--mj-warn) 24%, transparent); }
/* Sticky header over the code: the blocks you're inside (stickyHeader.ts). */
.mhw-input-box { position: relative; }
.mhw-sticky {
  position: absolute; z-index: 5; top: 0; left: 0; right: 10px;
  display: flex; flex-direction: column; background: var(--mj-code-bg, var(--mj-bg));
  border-bottom: 1px solid var(--mj-line);
}
.mhw-sticky[hidden] { display: none; }
.mhw-sticky-row {
  display: flex; align-items: center; gap: 8px; height: 20px; width: 100%; padding: 0 8px 0 0;
  border: 0; background: transparent; color: var(--mj-fg-2); cursor: pointer; text-align: left;
  font: 12px/20px var(--mj-mono, ui-monospace, monospace); white-space: nowrap;
}
.mhw-sticky-row:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-sticky-line { flex: none; width: 42px; text-align: right; color: var(--mj-fg-3); font-size: 11px; }
.mhw-sticky-text { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; padding-left: calc(var(--depth) * 10px); }
.mhw-sticky-detail { flex: 0 100 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--mj-fg-3); font: 10.5px var(--mj-font); }
.mhw-sticky-row[data-kind="if"] .mhw-sticky-text, .mhw-sticky-row[data-kind="branch"] .mhw-sticky-text,
.mhw-sticky-row[data-kind="loop"] .mhw-sticky-text, .mhw-sticky-row[data-kind="velocity"] .mhw-sticky-text { color: var(--mj-magenta); }
.mhw-sticky-row[data-kind="mso"] .mhw-sticky-text { color: var(--mj-blue); }
.mhw-sticky-row[data-kind="section"] .mhw-sticky-text, .mhw-sticky-row[data-kind="region"] .mhw-sticky-text { font-family: var(--mj-font); }
.mhw-sticky-shadow { position: absolute; left: 0; right: 0; bottom: -7px; height: 6px; pointer-events: none; background: linear-gradient(rgba(0,0,0,.18), transparent); }
/* Where a jump from the outline landed in the preview, for a moment. */
.mhw-flash {
  position: absolute; z-index: 4; pointer-events: none; border-radius: 3px;
  box-shadow: 0 0 0 2px var(--mj-accent); background: color-mix(in srgb, var(--mj-accent) 14%, transparent);
  animation: mhw-flash 1.4s ease-out forwards;
}
@keyframes mhw-flash { 0%, 60% { opacity: 1; } 100% { opacity: 0; } }
.mhw-st-scrollsync[aria-pressed="true"] { color: var(--mj-accent); }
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
  background: var(--mj-bg); color: var(--mj-fg-3); font: 600 10px/16px var(--mj-font); font-variant-numeric: tabular-nums;
}
.mhw-wg-guide.is-on .mhw-wg-guide-label { color: var(--mj-accent); }
.mhw-st-width[aria-pressed="true"] { color: var(--mj-accent); }
/* Measuring (Alt over the preview): box model, padding/margin numbers, distances. Fixed to the window. */
.mhw-ms { position: fixed; inset: 0; z-index: 60; pointer-events: none; font: 10.5px var(--mj-font); }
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
  font: 600 10px/14px var(--mj-font); white-space: nowrap; font-variant-numeric: tabular-nums;
}
.mhw-ms-num.is-padding { background: #93c47d; color: #1d2a17; }
.mhw-ms-num.is-margin { background: #f6b26b; color: #2e1d0b; }
.mhw-ms-num.is-gap { background: #e67e80; color: #fff; }
.mhw-ms-tag {
  display: flex; gap: 6px; padding: 1px 6px; border-radius: 3px; background: #2b3339; color: #d3c6aa;
  font: 10.5px/16px var(--mj-font); white-space: nowrap; font-variant-numeric: tabular-nums;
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
  font: 600 11px/16px var(--mj-font); white-space: nowrap; font-variant-numeric: tabular-nums;
}
/* Your own sections in the code: where each starts and ends. */
.mhw .monaco-editor .mhw-section-open { background: color-mix(in srgb, var(--mj-accent) 9%, transparent); box-shadow: inset 0 1px 0 color-mix(in srgb, var(--mj-accent) 55%, transparent); }
.mhw .monaco-editor .mhw-section-close { background: color-mix(in srgb, var(--mj-accent) 6%, transparent); box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--mj-accent) 40%, transparent); }
/* Pins (bookmarks): a bookmark in the gutter; a list at the top of the outline beside the code. */
.mhw-pin-glyph {
  background: var(--mj-accent);
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 2.5h7v11L8 10.8l-3.5 2.7z'/%3E%3C/svg%3E") center / 12px 12px no-repeat;
          mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 2.5h7v11L8 10.8l-3.5 2.7z'/%3E%3C/svg%3E") center / 12px 12px no-repeat;
}
.mhw-pins { flex: none; max-height: 40%; display: flex; flex-direction: column; border-bottom: 1px solid var(--mj-line); padding-bottom: 4px; }
.mhw-pins[hidden] { display: none; }
.mhw-pins-head { padding: 6px 10px 2px; font-size: 10.5px; color: var(--mj-fg-3); text-transform: uppercase; letter-spacing: .04em; }
.mhw-pins-list { overflow: auto; padding: 0 4px; }
.mhw-pins-file { padding: 6px 6px 2px; font-size: 10.5px; color: var(--mj-fg-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mhw-pins-row {
  display: flex; align-items: center; gap: 6px; height: 22px; padding: 0 4px 0 6px; border-radius: 5px;
  font-size: 11.5px; color: var(--mj-fg-2); cursor: pointer; white-space: nowrap; outline: none;
}
.mhw-pins-row:hover, .mhw-pins-row:focus-visible { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-pins-line { flex: none; min-width: 26px; text-align: right; color: var(--mj-accent); font-variant-numeric: tabular-nums; font-size: 10.5px; }
.mhw-pins-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font: 11px var(--mj-mono, ui-monospace, monospace); }
.mhw-pins-x { display: none; flex: none; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: none; color: var(--mj-fg-3); cursor: pointer; }
.mhw-pins-row:hover .mhw-pins-x, .mhw-pins-row:focus-visible .mhw-pins-x { display: inline-block; }
.mhw-pins-x:hover { background: var(--mj-hover); color: var(--mj-fg); }
/* Search view: find and replace in every email; the batch zip at its foot. */
.mhw-search { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.mhw-search[hidden] { display: none; }
.mhw-search-row { display: flex; align-items: center; gap: 2px; margin: 6px 8px 0 4px; flex: none; }
.mhw-search-row[hidden] { display: none; }
.mhw-search-twist, .mhw-search-twist-gap { flex: none; width: 18px; height: 26px; }
.mhw-search-twist { display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 4px; background: none; color: var(--mj-fg-3); cursor: pointer; }
.mhw-search-twist:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-search-twist svg { transition: transform .12s ease-out; }
.mhw-search-twist[aria-expanded="true"] svg { transform: rotate(90deg); }
.mhw-search-box {
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 1px; height: 26px; padding: 0 3px 0 0;
  border: 1px solid var(--mj-line); border-radius: 6px; background: var(--mj-bg);
}
.mhw-search-box:focus-within { border-color: var(--mj-accent); }
.mhw-search-input { flex: 1; min-width: 0; height: 100%; padding: 0 8px; border: 0; background: none; color: var(--mj-fg); font: 11.5px var(--mj-font); outline: none; }
.mhw-search-opt {
  flex: none; height: 20px; min-width: 22px; padding: 0 4px; border: 0; border-radius: 4px; background: none;
  color: var(--mj-fg-3); font: 600 10.5px var(--mj-mono, ui-monospace, monospace); cursor: pointer;
}
.mhw-search-opt:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-search-opt[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.mhw-search-replall {
  flex: none; height: 26px; margin-left: 4px; padding: 0 8px; border: 1px solid var(--mj-line); border-radius: 6px;
  background: var(--mj-bg); color: var(--mj-fg-2); font: 11px var(--mj-font); cursor: pointer; white-space: nowrap;
}
.mhw-search-replall:hover { color: var(--mj-fg); background: var(--mj-hover); }
.mhw-search-replall.is-armed { border-color: var(--mj-warn); color: var(--mj-warn); }
.mhw-search-summary { flex: none; padding: 6px 12px 4px 26px; font-size: 10.5px; color: var(--mj-fg-3); min-height: 14px; }
.mhw-search-summary.is-error { color: var(--mj-danger); }
.mhw-search-list { flex: 1; min-height: 0; overflow: auto; padding: 0 4px 8px; }
.mhw-search-file {
  display: flex; align-items: center; gap: 5px; height: 22px; padding: 0 4px; border-radius: 5px;
  font-size: 11.5px; color: var(--mj-fg); cursor: pointer; white-space: nowrap;
}
.mhw-search-file:hover { background: var(--mj-hover); }
.mhw-search-ftwist { flex: none; color: var(--mj-fg-3); transition: transform .12s ease-out; }
.mhw-search-file[aria-expanded="true"] .mhw-search-ftwist { transform: rotate(90deg); }
.mhw-search-fname { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.mhw-search-fdir { flex: 0 100 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--mj-fg-3); font-size: 10.5px; }
.mhw-search-fcount { margin-left: auto; flex: none; padding: 0 6px; border-radius: 8px; background: var(--mj-bg-3); color: var(--mj-fg-2); font-size: 10px; line-height: 15px; font-variant-numeric: tabular-nums; }
.mhw-search-frepl { display: none; flex: none; height: 18px; padding: 0 6px; border: 0; border-radius: 4px; background: var(--mj-bg-3); color: var(--mj-fg-2); font: 10.5px var(--mj-font); cursor: pointer; }
.mhw-search-file:hover .mhw-search-frepl { display: inline-block; }
.mhw-search-frepl:hover { color: var(--mj-fg); }
.mhw-search-hit {
  display: flex; align-items: baseline; gap: 6px; padding: 2px 4px 2px 20px; border-radius: 5px; cursor: pointer;
  font: 11px/16px var(--mj-mono, ui-monospace, monospace); color: var(--mj-fg-2); white-space: nowrap; outline: none;
}
.mhw-search-hit:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-search-ln { flex: none; min-width: 26px; text-align: right; color: var(--mj-fg-3); font-size: 10px; font-variant-numeric: tabular-nums; }
.mhw-search-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.mhw-search-text mark { background: color-mix(in srgb, var(--mj-warn) 30%, transparent); color: var(--mj-fg); border-radius: 2px; }
.mhw-search-more { padding: 2px 4px 4px 52px; font-size: 10.5px; color: var(--mj-fg-3); }
.mhw-search-foot { flex: none; display: flex; flex-direction: column; gap: 4px; padding: 8px; border-top: 1px solid var(--mj-line); }
.mhw-search-batch {
  height: 26px; padding: 0 8px; border: 1px solid var(--mj-line); border-radius: 6px; background: var(--mj-bg);
  color: var(--mj-fg-2); font: 11px var(--mj-font); cursor: pointer; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mhw-search-batch:hover:not(:disabled) { color: var(--mj-fg); background: var(--mj-hover); }
.mhw-search-batch:disabled { opacity: .5; cursor: default; }
/* The elements a hovered selector or class matches. */
.mhw-matches { position: absolute; inset: 0 auto auto 0; width: 0; height: 0; z-index: 4; pointer-events: none; }
.mhw-match {
  position: absolute; border-radius: 2px;
  box-shadow: 0 0 0 1.5px var(--mj-accent); background: color-mix(in srgb, var(--mj-accent) 12%, transparent);
}
`;

export function ensureStudioCss(): void {
  if (typeof document === 'undefined') return;
  if (document.head.querySelector(`style[${STYLE_ATTR}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = CSS;
  document.head.appendChild(style);
}
