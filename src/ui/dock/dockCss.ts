/**
 * Styles for the 3-dock editor workbench (Left, Right, Bottom), the unified
 * 4-edge Blender-style icon rail, drag-and-drop overlays, and structural Look
 * adaptations across all 28 palettes and 5 Looks.
 */

export const DOCK_STYLE_ATTR = 'data-mjml-dock-css';

const TOP = 'var(--mj-topbar-h, 44px)';
const STATUS = 'var(--mjml-status-h, 0px)';
const LEFT = 'var(--mjml-left-w, 240px)';
const VIEWS = 'var(--mjml-views-w, 284px)';
const DOCK_L = 'var(--mjml-dock-l, 0px)';
const DOCK_R = 'var(--mjml-dock-r, 0px)';
const BOTTOM = 'var(--mjml-bottom-h, 0px)';

export const DOCK_CSS = `
/* ---------- 3-dock shell layout ---------- */
.mjf-left {
  display: flex;
  flex-direction: row;
  min-width: 0;
  overflow: hidden;
}
.mjf-codewrap {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.mjf-codewrap[hidden] { display: none !important; }

.mj-left-split-grip {
  position: relative;
  flex: none;
  width: 5px;
  margin: 0 -2px;
  cursor: ew-resize;
  z-index: 6;
  outline: none;
}
.mj-left-split-grip::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 2px;
  width: 1px;
  background: var(--mj-line);
  transition: background .12s, width .12s, left .12s;
}
.mj-left-split-grip:is(:hover, :focus-visible, .is-active)::after {
  left: 1px;
  width: 3px;
  background: var(--mj-accent);
}
.mj-left-split-grip[hidden] { display: none !important; }

.mjf-panel-host.mjf-bottom {
  position: absolute;
  top: auto;
  left: calc(${LEFT} + ${DOCK_L});
  right: calc(${VIEWS} + ${DOCK_R});
  bottom: ${STATUS};
  height: ${BOTTOM};
  z-index: 3;
  display: flex;
  box-sizing: border-box;
  border-top: var(--mj-border-w, 1px) solid var(--mj-line);
  background: var(--mj-bg);
  color: var(--mj-fg);
  font: 12px/16px var(--mj-font-ui, var(--mj-font));
  overflow: hidden;
}
.mjf-panel-host.mjf-bottom[hidden] { display: none !important; }
.mjml-splitter.mjml-bottom-resize {
  top: auto;
  left: calc(${LEFT} + ${DOCK_L});
  right: calc(${VIEWS} + ${DOCK_R});
  bottom: calc(${STATUS} + ${BOTTOM});
  transform: translateY(50%);
}
.mjml-splitter.mjml-bottom-resize[hidden] { display: none !important; }
.mjml-preview .mjf-bottom,
.mjml-preview .mjml-bottom-resize { display: none !important; }

/* Bottom dock toggle in the status bar (>= 24x24px) */
.mjf-status-bottom-toggle {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--mj-r-sm, 5px);
  background: none;
  color: var(--mj-fg-3);
  cursor: pointer;
}
.mjf-status-bottom-toggle svg { width: 14px; height: 14px; }
.mjf-status-bottom-toggle:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjf-status-bottom-toggle[aria-pressed="true"] { color: var(--mj-accent); }
.mjf-status-bottom-toggle:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mjf-status-full > .mjf-status-lenses > .mjf-status-bottom-toggle { display: none; }
.mjf-status-toggle[data-reopen="true"] {
  color: var(--mj-accent);
  background: var(--mj-accent-soft);
}

/* ---------- Dock slot container (rail + body) ---------- */
.mj-dock-slot {
  --mj-dock-rail: 32px;
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: row;
  background: var(--mj-bg);
  position: relative;
  overflow: hidden;
}
.mj-dock-slot[hidden] { display: none !important; }
.mj-dock-slot[data-rail-side="left"] { flex-direction: row; }
.mj-dock-slot[data-rail-side="right"] { flex-direction: row-reverse; }
.mj-dock-slot[data-rail-side="top"] { flex-direction: column; }
.mj-dock-slot[data-rail-side="bottom"] { flex-direction: column-reverse; }

/* When Code is open alongside the Left dock side view, the side view takes its sidebar share. */
.mjf-left.has-both > .mj-dock-slot--left {
  flex: none;
  width: var(--mj-left-side-w, 224px);
  min-width: 170px;
  max-width: 55%;
}

.mj-dock-body {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--mj-bg);
  overflow: hidden;
}

.mj-dock-panels {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  position: relative;
  overflow: hidden;
}
.mj-dock-panels > .mj-dock-pane {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.mj-dock-panels > .mj-dock-pane[hidden] { display: none !important; }
.mj-dock-panels > .mj-dock-pane > * {
  flex: 1;
  min-width: 0;
  min-height: 0;
}

/* ---------- Unified 4-Edge Blender-Style Icon Rail ---------- */
.mj-dock-rail {
  flex: none;
  display: flex;
  align-items: stretch;
  gap: 2px;
  background: var(--mj-canvas);
  user-select: none;
  box-sizing: border-box;
}
.mj-dock-rail[hidden] { display: none !important; }

.mj-dock-rail[aria-orientation="vertical"] {
  flex-direction: column;
  width: var(--mj-dock-rail, 32px);
}
.mj-dock-rail[aria-orientation="horizontal"] {
  flex-direction: row;
  height: var(--mj-dock-rail, 32px);
}
/* The icons scroll when there are more than fit; the tail stays where it is. */
.mj-dock-rail-tabs {
  flex: 0 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  gap: 2px;
  scrollbar-width: none;
}
.mj-dock-rail-tabs::-webkit-scrollbar { display: none; }
.mj-dock-rail-tabs[aria-orientation="vertical"] { flex-direction: column; margin: -2px 0; padding: 2px 0; overflow: hidden auto; }
.mj-dock-rail-tabs[aria-orientation="horizontal"] { flex-direction: row; margin: 0 -2px; padding: 0 2px; overflow: auto hidden; }

/* The far end: the open panel's own tool, the dock's menu, close. */
.mj-dock-rail-tail, .mj-dock-rail-acts { flex: none; display: flex; align-items: center; gap: 2px; }
.mj-dock-rail[aria-orientation="vertical"] > .mj-dock-rail-tail { margin-top: auto; padding-top: 4px; flex-direction: column; }
.mj-dock-rail[aria-orientation="vertical"] .mj-dock-rail-acts { flex-direction: column; }
.mj-dock-rail[aria-orientation="horizontal"] > .mj-dock-rail-tail { margin-left: auto; padding-left: 4px; }
.mj-dock-rail-acts > [hidden], .mj-dock-rail-acts:not(:has(> :not([hidden]))) { display: none !important; }
.mj-dock-rail :is(.mj-dock-rail-tool, .mj-dock-rail-acts > button) {
  flex: none;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--mj-r-sm, 5px);
  background: none;
  color: var(--mj-fg-3);
  cursor: pointer;
  transition: color var(--mj-fast, .12s), background-color var(--mj-fast, .12s);
}
.mj-dock-rail :is(.mj-dock-rail-tool, .mj-dock-rail-acts > button) svg { width: 15px; height: 15px; pointer-events: none; }
.mj-dock-rail :is(.mj-dock-rail-tool, .mj-dock-rail-acts > button):hover { background: var(--mj-hover); color: var(--mj-fg); }
.mj-dock-rail :is(.mj-dock-rail-tool, .mj-dock-rail-acts > button):focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mj-dock-rail .mj-dock-rail-acts > button[aria-pressed="true"] { background: var(--mj-active); color: var(--mj-accent); }

.mj-dock-rail[data-edge="left"] { padding: 4px 0 4px 3px; }
.mj-dock-rail[data-edge="right"] { padding: 4px 3px 4px 0; }
.mj-dock-rail[data-edge="top"] { padding: 3px 4px 0; }
.mj-dock-rail[data-edge="bottom"] { padding: 0 4px 3px; }

.mj-dock-rail-btn {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: 29px;
  height: 28px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--mj-fg-3);
  cursor: pointer;
  transition: color var(--mj-fast, .12s), background-color var(--mj-fast, .12s), opacity var(--mj-mid, .18s);
}
.mj-dock-rail[aria-orientation="horizontal"] .mj-dock-rail-btn {
  width: 32px;
  height: 29px;
}
.mj-dock-rail[data-edge="left"] .mj-dock-rail-btn { border-radius: var(--mj-r-sm, 4px) 0 0 var(--mj-r-sm, 4px); }
.mj-dock-rail[data-edge="right"] .mj-dock-rail-btn { border-radius: 0 var(--mj-r-sm, 4px) var(--mj-r-sm, 4px) 0; }
.mj-dock-rail[data-edge="top"] .mj-dock-rail-btn { border-radius: var(--mj-r-sm, 4px) var(--mj-r-sm, 4px) 0 0; }
.mj-dock-rail[data-edge="bottom"] .mj-dock-rail-btn { border-radius: 0 0 var(--mj-r-sm, 4px) var(--mj-r-sm, 4px); }

.mj-dock-rail-btn > svg { width: 16px; height: 16px; pointer-events: none; }
.mj-dock-rail-btn:hover { color: var(--mj-fg); background: var(--mj-hover); }
.mj-dock-rail-btn[aria-selected="true"] {
  background: var(--mj-bg);
  color: var(--mj-accent);
}
.mj-dock-rail-btn:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mj-dock-rail-btn[data-dragging="true"] { opacity: 0.45; }

/* Insertion mark while reordering within a rail */
.mj-dock-rail-btn[data-drop-before="true"]::before,
.mj-dock-rail-btn[data-drop-after="true"]::after {
  content: '';
  position: absolute;
  background: var(--mj-accent);
  border-radius: 1px;
  pointer-events: none;
  z-index: 2;
}
.mj-dock-rail[aria-orientation="vertical"] .mj-dock-rail-btn[data-drop-before="true"]::before {
  left: 3px; right: 3px; top: -2px; height: 2px;
}
.mj-dock-rail[aria-orientation="vertical"] .mj-dock-rail-btn[data-drop-after="true"]::after {
  left: 3px; right: 3px; bottom: -2px; height: 2px;
}
.mj-dock-rail[aria-orientation="horizontal"] .mj-dock-rail-btn[data-drop-before="true"]::before {
  top: 3px; bottom: 3px; left: -2px; width: 2px;
}
.mj-dock-rail[aria-orientation="horizontal"] .mj-dock-rail-btn[data-drop-after="true"]::after {
  top: 3px; bottom: 3px; right: -2px; width: 2px;
}

.mj-dock-rail-badge {
  position: absolute;
  right: 2px;
  bottom: 1px;
  min-width: 12px;
  padding: 0 2px;
  border-radius: 3px;
  background: var(--mj-canvas);
  color: var(--mj-accent);
  font: 700 9.5px/11px var(--mj-font);
  font-variant-numeric: tabular-nums;
  text-align: center;
  pointer-events: none;
}
.mj-dock-rail-btn[aria-selected="true"] > .mj-dock-rail-badge { background: var(--mj-bg); }
.mj-dock-rail-badge:empty { display: none; }

/* ---------- Drag-and-drop dock overlays ---------- */
html.mjml-dock-dragging iframe { pointer-events: none !important; }

.mj-dock-dropzones {
  position: absolute;
  top: ${TOP};
  bottom: ${STATUS};
  left: 0;
  right: 0;
  z-index: 40;
  pointer-events: none;
  display: none;
}
html.mjml-dock-dragging .mj-dock-dropzones { display: block; }

.mj-dock-dropzone {
  position: absolute;
  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  border: 2px dashed color-mix(in srgb, var(--mj-accent) 45%, transparent);
  background: color-mix(in srgb, var(--mj-accent) 8%, transparent);
  transition: background-color .12s, border-color .12s;
}
.mj-dock-dropzone[hidden] { display: none; }
.mj-dock-slot[data-drop-over]::after {
  content: '';
  position: absolute;
  inset: 4px;
  z-index: 5;
  border: 2px dashed var(--mj-accent);
  border-radius: var(--mj-r-md, 8px);
  background: color-mix(in srgb, var(--mj-accent) 10%, transparent);
  pointer-events: none;
}
.mj-dock-dropzone--left {
  top: 8px; bottom: 8px; left: 8px; width: 84px;
  border-radius: var(--mj-r-md, 8px);
}
.mj-dock-dropzone--right {
  top: 8px; bottom: 8px; right: 8px; width: 84px;
  border-radius: var(--mj-r-md, 8px);
}
.mj-dock-dropzone--bottom {
  left: max(104px, calc(${LEFT} + ${DOCK_L} + 12px)); right: max(104px, calc(${VIEWS} + ${DOCK_R} + 12px)); bottom: 8px; height: 72px;
  border-radius: var(--mj-r-md, 8px);
}
.mj-dock-dropzone.is-over {
  border-style: solid;
  border-color: var(--mj-accent);
  background: color-mix(in srgb, var(--mj-accent) 20%, transparent);
}
.mj-dock-dropzone-pill {
  padding: 4px 10px;
  border-radius: var(--mj-r-sm, 5px);
  background: var(--mj-bg);
  color: var(--mj-fg);
  border: 1px solid var(--mj-line-2);
  font: 600 11px/1.2 var(--mj-font-ui, var(--mj-font));
  box-shadow: var(--mj-elevation-sm, 0 1px 4px rgb(0 0 0 / .2));
  pointer-events: none;
}
.mj-dock-dropzone.is-over > .mj-dock-dropzone-pill {
  background: var(--mj-accent);
  color: var(--mj-accent-fg);
  border-color: transparent;
}

/* ---------- Problems dock panel ---------- */
.mj-problems-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
  padding: 6px;
  gap: 2px;
  font: 12px/17px var(--mj-font-ui, var(--mj-font));
}
.mj-problems-panel > button {
  flex: none;
  border: 0;
  background: none;
  font: inherit;
  text-align: left;
}
.mj-problems-panel > button:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mj-problems-empty {
  padding: 16px 12px;
  color: var(--mj-fg-3);
  text-align: center;
}

/* ---------- Structural Look adaptations ---------- */
html[data-mah-look="glass"] .mjf-bottom,
html[data-mah-look="glass"] .mj-dock-body {
  background: var(--mj-glass-bg, var(--mj-bg));
  backdrop-filter: blur(14px);
}
html[data-mah-look="glass"] .mj-dock-rail-btn[aria-selected="true"] {
  background: var(--mj-glass-bg, var(--mj-bg));
}
html[data-mah-look="tactile"] .mj-dock-rail-btn[aria-selected="true"] {
  box-shadow: var(--mj-elevation-sm);
}
html[data-mah-look="swiss"] .mjf-bottom { border-top: 1.5px solid var(--mj-line-2); }
html[data-mah-look="swiss"] .mj-dock-rail-btn { border-radius: 0 !important; }
html[data-mah-look="swiss"] .mj-dock-rail-btn[aria-selected="true"] {
  box-shadow: inset 0 0 0 1px var(--mj-line-2);
}
html[data-mah-look="terminal"] .mj-dock-rail-btn { border-radius: 0 !important; }

@media (prefers-reduced-motion: reduce) {
  .mj-dock-rail-btn, .mj-dock-rail-tool, .mj-dock-dropzone, .mj-left-split-grip::after { transition: none; }
}
`;

export function ensureDockStyles(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): void {
  if (!doc?.head || doc.head.querySelector(`style[${DOCK_STYLE_ATTR}]`)) return;
  const style = doc.createElement('style');
  style.setAttribute(DOCK_STYLE_ATTR, '');
  style.textContent = DOCK_CSS;
  doc.head.appendChild(style);
}
