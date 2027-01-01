/**
 * All editor-chrome CSS added by the plugin, in one stylesheet.
 *
 * Layout model (Figma-like): a 44px top bar, the code sidebar on
 * the left (0px when hidden), the Design panel on the right and the canvas in between. Every
 * coordinate is driven by CSS variables on the editor container:
 *
 *   --mjml-left-w    left panel width        (0px when hidden)
 *   --mjml-views-w   right panel width       (default 284px, 0px when hidden)
 *   --mjml-dock-l    code dock on the left   (0px when closed)
 *   --mjml-dock-r    code dock on the right  (0px when closed)
 *   --mjml-status-h  bottom status bar       (0px without the app shell)
 *
 * Canvas, top bar, panels and code dock all read the same variables, so
 * they can never overlap or drift apart. Colors come from theme.ts tokens.
 */
import { spaced } from './spacing/scale';
export const UI_STYLE_ATTR = 'data-mjml-ui';

const VIEWS = 'var(--mjml-views-w, 284px)';
const LEFT = 'var(--mjml-left-w, 240px)';
const DOCK_L = 'var(--mjml-dock-l, 0px)';
const DOCK_R = 'var(--mjml-dock-r, 0px)';
const TOP = 'var(--mj-topbar-h, 44px)';
const STATUS = 'var(--mjml-status-h, 0px)';
const ACCENT = 'var(--mj-accent, #0d99ff)';
const LINE = 'var(--mj-line, rgba(0,0,0,0.15))';
const SOFT = 'var(--mj-line, rgba(255,255,255,0.12))';

export const UI_CSS = `
/* ---------- layout (driven by CSS variables, see layout.ts) ---------- */
/* clip, not hidden: focusing something below the edge must never scroll the whole app. */
.gjs-editor-cont { overflow: clip !important; }
.gjs-editor-cont .gjs-cv-canvas {
  top: ${TOP}; height: calc(100% - ${TOP} - ${STATUS} - var(--mjml-bottom-h, 0px));
  left: calc(${LEFT} + ${DOCK_L});
  width: calc(100% - ${LEFT} - ${DOCK_L} - ${DOCK_R} - ${VIEWS});
}
.gjs-editor-cont .gjs-pn-commands { left: 0; width: 100%; height: ${TOP}; }
.gjs-editor-cont .gjs-pn-options { right: 0; top: 0; height: ${TOP}; }

/* ---------- splitter handles ---------- */
.mjml-splitter {
  position: absolute; top: 0; bottom: 0; width: 9px;
  cursor: ew-resize; touch-action: none; z-index: 6; outline: none;
}
.mjml-splitter::after {
  content: ''; position: absolute; top: 0; bottom: 0; left: 4px; width: 1px;
  background: transparent; transition: background .12s, left .12s, width .12s;
}
.mjml-splitter:hover::after,
.mjml-splitter:focus-visible::after,
.mjml-splitter.is-active::after { left: 3px; width: 3px; background: ${ACCENT}; }
/* Between rows: a line across. */
.mjml-splitter[aria-orientation="horizontal"] { top: auto; bottom: auto; left: 0; right: 0; width: auto; height: 9px; cursor: ns-resize; }
.mjml-splitter[aria-orientation="horizontal"]::after { top: 4px; bottom: auto; left: 0; right: 0; width: auto; height: 1px; transition: background .12s, top .12s, height .12s; }
.mjml-splitter[aria-orientation="horizontal"]:is(:hover, :focus-visible, .is-active)::after { top: 3px; left: 0; width: auto; height: 3px; }
.mjml-views-resize { top: ${TOP}; bottom: ${STATUS}; right: ${VIEWS}; transform: translateX(50%); }
.mjml-left-resize { top: ${TOP}; bottom: ${STATUS}; left: ${LEFT}; transform: translateX(-50%); }

html.mjml-dragging iframe { pointer-events: none !important; }
html.mjml-dragging, html.mjml-dragging * { cursor: ew-resize !important; user-select: none !important; }
html.mjml-dragging-y, html.mjml-dragging-y * { cursor: ns-resize !important; }
html.mjml-dragging .gjs-frame-wrapper--anim { transition: none !important; }

/* Core preview hides panels; hide our chrome with them. */
.mjml-preview .mjml-code-dock,
.mjml-preview .mjml-splitter,
.mjml-preview .mjf-panel-host,
.mjml-preview .mjml-left-resize,
.mjml-preview .mjml-frame-grip { display: none !important; }

/* ---------- top bar ---------- */
.gjs-editor-cont .gjs-pn-panel.gjs-pn-commands {
  padding: 0 10px; /* its ground and line: headerCss.ts */
}
/* The right-hand button group sits on the bar: let its hairline show through. */
.gjs-editor-cont .gjs-pn-panel.gjs-pn-options { background: none; }
.gjs-pn-panel .mjml-sep { position: relative; margin-left: 11px; }
.gjs-pn-panel .mjml-sep::before {
  content: ''; position: absolute; left: -6px; top: 6px; bottom: 6px; width: 1px;
  background: ${SOFT}; pointer-events: none;
}
/* It still takes the pointer: a right-click on it is about it, and it does nothing when clicked. */
.gjs-pn-panel .gjs-pn-btn.gjs-disabled { opacity: .3; cursor: default; }
.gjs-pn-panel .gjs-pn-btn.gjs-disabled:hover { background: none !important; }

/* ---------- canvas frame grips ---------- */
/* Hit areas sit in the artboard gutter, full height, outside the frame.
   (The core centres these slots with top:50% + translateY(-50%); the
   splitter's top/bottom:0 would leave them shifted half off-screen.) */
.gjs-frame-wrapper__left.mjml-frame-grip,
.gjs-frame-wrapper__right.mjml-frame-grip {
  top: 0; bottom: 0; height: auto; width: 20px; transform: none; z-index: 6; cursor: ew-resize;
}
.gjs-frame-wrapper__left.mjml-frame-grip { left: -20px; right: auto; }
.gjs-frame-wrapper__right.mjml-frame-grip { right: -20px; left: auto; }
/* Zoomed: grips and HUD keep their on-screen size. */
.mjml-canvas-scaled .gjs-frame-wrapper__left.mjml-frame-grip,
.mjml-canvas-scaled .gjs-frame-wrapper__right.mjml-frame-grip { width: calc(20px / var(--mj-fit, 1)); }
.mjml-canvas-scaled .gjs-frame-wrapper__left.mjml-frame-grip { left: calc(-20px / var(--mj-fit, 1)); }
.mjml-canvas-scaled .gjs-frame-wrapper__right.mjml-frame-grip { right: calc(-20px / var(--mj-fit, 1)); }
.mjml-canvas-scaled .mjml-frame-grip::before { scale: calc(1 / var(--mj-fit, 1)); transform-origin: 0 0; }
.mjml-canvas-scaled .mjml-frame-hud { scale: calc(1 / var(--mj-fit, 1)); transform-origin: 0 0; top: calc(10px / var(--mj-fit, 1)); }
/* Resting pill: always visible, so the artboard reads as resizable. */
.mjml-frame-grip::before {
  content: ''; position: absolute; top: 50%; left: 50%; width: 5px; height: 48px; box-sizing: border-box;
  transform: translate(-50%, -50%); border-radius: var(--ds-round);
  background: var(--mj-grip, #6b7670); border: 1px solid var(--mj-grip-border, rgba(0,0,0,.2));
  box-shadow: var(--mj-elevation-sm);
  transition: width .14s ease-out, height .14s ease-out, background-color .14s, border-color .14s;
}
/* Edge rail, flush with the artboard. */
.gjs-frame-wrapper .mjml-frame-grip::after { top: 0; bottom: 0; width: 2px; background: transparent; transition: background-color .14s; }
.gjs-frame-wrapper .gjs-frame-wrapper__left.mjml-frame-grip::after { left: auto; right: 0; }
.gjs-frame-wrapper .gjs-frame-wrapper__right.mjml-frame-grip::after { left: 0; right: auto; }
.gjs-frame-wrapper .mjml-frame-grip:hover::before,
.gjs-frame-wrapper .mjml-frame-grip:focus-visible::before,
.gjs-frame-wrapper .mjml-frame-grip.is-active::before {
  width: 6px; height: 56px; background: ${ACCENT}; border-color: transparent;
}
.gjs-frame-wrapper .mjml-frame-grip:hover::after,
.gjs-frame-wrapper .mjml-frame-grip:focus-visible::after,
.gjs-frame-wrapper.mjml-frame-resizing .mjml-frame-grip::after { width: 2px; background: ${ACCENT}; }
html.mjml-dragging .gjs-frame-wrapper, html.mjml-dragging .gjs-frame { transition: none !important; }

/* Live drag HUD: [• Tablet] 700 px [Breakpoint] */
.mjml-frame-hud {
  position: absolute; top: 10px; left: 50%; transform: translateX(-50%); z-index: 7;
  display: none; align-items: center; gap: 8px; padding: 4px 10px;
  font: 500 12px/16px var(--mj-font-ui); font-variant-numeric: tabular-nums;
  white-space: nowrap; pointer-events: none;
}
.mjml-frame-hud.is-on { display: inline-flex; }
.mjml-frame-size { font-weight: 600; min-width: 4.5ch; text-align: center; }
.mjml-frame-tier { display: inline-flex; align-items: center; gap: 5px; color: var(--mj-fg-2); }
.mjml-frame-tier::before { content: ''; width: 6px; height: 6px; border-radius: var(--ds-round); background: var(--mj-fg-3); }
.mjml-frame-tier[data-tier="tablet"]::before, .mjml-frame-tier[data-tier="desktop"]::before { background: var(--mj-override); }
.mjml-frame-snap {
  padding: 0 6px; border-radius: var(--ds-r-in); background: var(--mj-accent-soft); color: var(--mj-accent-2);
  font-size: 11px; font-weight: 600;
}
.mjml-frame-snap[hidden] { display: none; }
@media (prefers-reduced-motion: reduce) {
  .mjml-splitter::after, .mjml-frame-grip::before, .gjs-frame-wrapper .mjml-frame-grip::after { transition: none; }
}

/* ---------- code dock ---------- */
.mjml-code-dock {
  position: absolute; top: ${TOP}; bottom: ${STATUS}; left: ${LEFT}; z-index: 2;
  width: 480px; box-sizing: border-box; display: none; flex-direction: column;
  font-family: var(--mj-font-ui); font-size: 12px;
  background: var(--mj-bg); color: var(--mj-fg);
  border-right: var(--mj-border-w, 1px) solid ${LINE}; border-left: var(--mj-border-w, 1px) solid ${LINE};
}
.mjml-code-dock.is-open { display: flex; }
.mjml-code-dock.is-fullscreen { left: 0; right: 0; width: auto !important; z-index: 30; }
/* Canvas selection mirrored in the source */
.mjml-code-dock .mjml-code-sel { background: var(--mj-accent-soft, rgba(13, 153, 255, 0.10)); }
.mjml-code-dock .mjml-code-sel-gutter { background: var(--mj-accent, #0d99ff); width: 3px !important; margin-left: 3px; }
.mjml-code-dock .mjml-code-sel-tag { background: var(--mj-accent-soft-2, rgba(13, 153, 255, 0.28)); border-radius: min(2px, var(--ds-r-in)); }
.mjml-code-dock--right { left: auto; right: ${VIEWS}; }
.mjml-code-dock > .mjml-code-dock-resize { right: -5px; }
.mjml-code-dock--right > .mjml-code-dock-resize { right: auto; left: -5px; }

.mjml-dock-bar {
  display: flex; align-items: center; gap: 2px; flex: none;
  height: 40px; padding: 0 8px; border-bottom: 1px solid ${LINE}; background: var(--mj-bg);
}
.mjml-dock-spacer { flex: 1; }
/* Too narrow for all: the tabs scroll, one of them always in full, and the buttons keep their places. */
.mjml-dock-tabs { display: flex; align-items: center; gap: 2px; flex: 0 1 auto; min-width: 84px; overflow-x: auto; scrollbar-width: none; }
.mjml-dock-tabs::-webkit-scrollbar { display: none; }
.mjml-dock-tabs > * { flex: none; }
.mjml-dock-tabs > .mjml-dock-tab { flex: 0 1 auto; min-width: 44px; overflow: hidden; text-overflow: ellipsis; }
.mjml-dock-bar > :not(.mjml-dock-tabs, .mjml-dock-spacer) { flex: none; }
.mjml-dock-tab {
  height: 24px; padding: 0 8px; border: 0; border-radius: var(--ds-r-ctl); background: none; color: var(--mj-fg-2);
  font: inherit; font-weight: 600; cursor: pointer; white-space: nowrap;
}
.mjml-dock-tab:hover { color: var(--mj-fg); }
.mjml-dock-tab.is-active { color: var(--ds-seg-on-ink); background: var(--ds-sheen), var(--ds-seg-on); box-shadow: var(--ds-seg-on-shadow); }
.mjml-dock-style-tab { display: inline-flex; align-items: center; height: 24px; min-width: 84px; max-width: 190px; border-radius: var(--ds-r-ctl); }
.mjml-dock-style-tab[hidden] { display: none; }
.mjml-dock-style-tab.is-active { background: var(--ds-sheen), var(--ds-seg-on); box-shadow: var(--ds-seg-on-shadow); }
.mjml-dock-style-tab .mjml-dock-tab {
  flex: 1; min-width: 0; text-align: left; background: none; box-shadow: none; padding: 0 4px 0 10px; overflow: hidden; text-overflow: ellipsis;
}
.mjml-dock-tab-close {
  display: inline-flex; align-items: center; justify-content: center;
  width: 18px; height: 18px; margin-right: 4px; padding: 0; border: 0; border-radius: var(--ds-r-in);
  background: none; color: var(--mj-fg-2); cursor: pointer; font-size: 13px; line-height: 1;
}
.mjml-dock-tab-close:hover { color: var(--mj-fg); background: var(--ds-row-hover); }
.mjml-dock-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--ds-r-ctl);
  background: none; color: var(--mj-fg-2); cursor: pointer;
}
.mjml-dock-icon:hover { color: var(--mj-fg); background: var(--ds-row-hover); }
.mjml-dock-icon.is-on { color: ${ACCENT}; }
.mjml-dock-icon svg { width: 16px; height: 16px; }
.mjml-dock-icon svg:not([data-i]) { fill: currentColor; }
.mjml-dock-icon[hidden], .mjml-dock-apply[hidden] { display: none; }
.mjml-dock-sep { width: 1px; height: 16px; margin: 0 4px; background: ${SOFT}; }
.mjml-dock-apply { height: 24px; margin: 0 4px; padding: 0 12px; font: 600 12px/1 var(--mj-font-ui); cursor: pointer; }
.mjml-dock-apply:disabled { opacity: .4; cursor: default; }

.mjml-dock-banner {
  display: none; flex: none; padding: 8px 12px; font-size: 12px;
  white-space: pre-wrap; max-height: 120px; overflow: auto;
}
.mjml-dock-banner.is-on { display: block; }
.mjml-dock-banner--error { background: color-mix(in srgb, var(--mj-danger, #e67e80) 12%, var(--mj-bg, #21272c)); color: var(--mj-fg, #d3c6aa); border-bottom: 1px solid var(--mj-danger, #e67e80); }
.mjml-dock-banner--warn {
  display: none; align-items: center; gap: 8px; white-space: normal;
  background: color-mix(in srgb, var(--mj-warn, #dbbc7f) 12%, var(--mj-bg, #21272c)); color: var(--mj-fg, #d3c6aa);
  border-bottom: 1px solid color-mix(in srgb, var(--mj-warn, #dbbc7f) 60%, transparent);
}
.mjml-dock-banner--warn.is-on { display: flex; }
.mjml-dock-banner--warn span { flex: 1; }
.mjml-dock-banner--warn button { flex: none; height: 24px; padding: 0 9px; font: 500 12px/1 var(--mj-font-ui); cursor: pointer; }
.mjml-dock-banner--style {
  display: none; align-items: center; gap: 8px; white-space: normal; font-size: 12px;
}
.mjml-dock-banner--style.is-on { display: flex; }
.mjml-dock-banner--style span { flex: 1; }
.mjml-dock-banner--global {
  background: color-mix(in srgb, var(--mj-warn, #dbbc7f) 14%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--mj-warn, #dbbc7f) 50%, transparent);
  color: var(--mj-fg);
}
.mjml-dock-banner--override {
  background: var(--mj-accent-soft, rgba(13, 153, 255, 0.1));
  border-bottom: 1px solid var(--mj-accent-soft-2, rgba(13, 153, 255, 0.25));
  color: var(--mj-fg-2);
}
.mjml-dock-banner-btn {
  flex: none; height: 24px; padding: 0 9px; font: 500 12px/1 var(--mj-font-ui); cursor: pointer; white-space: nowrap;
}

.mjml-dock-main { flex: 1; display: flex; min-height: 0; position: relative; }
.mjml-dock-sidebar {
  flex: none; width: 204px; min-width: 150px; max-width: 360px;
  display: flex; flex-direction: column; min-height: 0;
  border-right: 1px solid ${LINE}; background: var(--mj-bg); overflow: hidden;
}
.mjml-dock-sidebar[hidden] { display: none; }
.mjml-dock-sidebar-resize {
  position: relative; width: 5px; margin: 0 -2px; flex: none;
  cursor: ew-resize; z-index: 4;
}
.mjml-dock-sidebar-resize[hidden] { display: none; }
.mjml-dock-sidebar-resize::after {
  content: ''; position: absolute; top: 0; bottom: 0; left: 2px; width: 1px;
  background: transparent; transition: background .12s;
}
.mjml-dock-sidebar-resize:hover::after,
.mjml-dock-sidebar-resize.is-active::after { background: ${ACCENT}; }
.mjml-dock-editor { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }

.mjml-dock-body { flex: 1; position: relative; min-height: 0; }
.mjml-dock-body > div, .mjml-dock-body > textarea { position: absolute; inset: 0; display: none; }
.mjml-dock-body > .is-on { display: block; }
/* Arriving, not blinking. The plain text stands in only for an editor that takes long, or never comes. */
.mjml-dock-body > div.is-on { animation: mj-fade var(--mj-mid, .18s) ease-out; }
.mjml-dock-body > textarea.is-on { animation: mj-fade .2s ease-out .35s both; }
.mjml-dock-body > textarea {
  width: 100%; height: 100%; box-sizing: border-box; padding: 8px; border: 0; resize: none;
  background: var(--mj-code-bg, var(--mj-canvas)); color: var(--mj-fg); font-family: var(--mj-mono, monospace); font-size: 12px;
}
/* Bottom bar: activity (sidebar views) on the left, file status on the right. */
.mjml-code-dock { container-type: inline-size; }
.mjml-dock-status {
  flex: none; display: flex; align-items: center; gap: 8px; height: 30px; box-sizing: border-box; padding: 0 8px 0 6px;
  font-size: 12px; color: var(--mj-fg-2); border-top: 1px solid ${LINE}; background: var(--mj-bg); white-space: nowrap; min-width: 0;
}
.mjml-dock-status-text { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.mjml-dock-activity { display: flex; align-items: center; gap: 2px; flex: none; }
.mjml-dock-activity[hidden] { display: none; }
.mjml-dock-act {
  display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px 0 6px; border: 0; border-radius: var(--ds-r-ctl);
  background: none; color: var(--mj-fg-2); font: 500 12px/1 var(--mj-font-ui); cursor: pointer;
}
.mjml-dock-act[data-off] { display: none; }
.mj-tabs-dots { flex: none; display: grid; place-items: center; width: 18px; height: 22px; padding: 0; border: 0; border-radius: var(--ds-r-ctl); background: none; color: var(--mj-fg-3); cursor: pointer; }
.mj-tabs-dots:hover, .mj-tabs-dots[aria-expanded="true"] { background: var(--ds-row-hover); color: var(--mj-fg); }
.mj-tabs-dots svg { width: 14px; height: 14px; }
[data-st][data-dragged] { opacity: .65; cursor: grabbing; }
.mjml-dock-act:hover { background: var(--ds-row-hover); color: var(--mj-fg); }
.mjml-dock-act.is-on { background: var(--ds-row-on); color: var(--ds-row-on-ink); }
.mjml-dock-act-ico { display: inline-flex; }
.mjml-dock-act-ico svg { width: 14px; height: 14px; }
.mjml-dock-act-ico svg:not([data-i]) { fill: currentColor; }
.mjml-dock-act-badge {
  min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; border-radius: var(--ds-r-in);
  display: inline-grid; place-items: center; background: var(--mj-accent-soft); color: var(--mj-accent-2, ${ACCENT});
  font: 700 11px/1 var(--mj-font-ui); font-variant-numeric: tabular-nums;
}
.mjml-dock-act-badge[hidden] { display: none; }
@container (max-width: 520px) {
  .mjml-dock-act-label { display: none; }
  .mjml-dock-act { padding: 0 6px; }
}
.mjml-dock-status .is-dirty { color: ${ACCENT}; }
.mjml-dock-status .is-error { color: var(--mj-danger, #e67e80); }

/* Problems (Error Lens totals) */
.mjml-dock-problems {
  display: inline-flex; align-items: center; gap: 10px; padding: 2px 6px; border: 0; border-radius: var(--ds-r-in);
  background: none; color: var(--mj-fg-2); font: inherit; font-variant-numeric: tabular-nums; cursor: pointer;
}
.mjml-dock-problems[hidden] { display: none; }
.mjml-dock-problems:hover { background: var(--ds-row-hover); color: var(--mj-fg); }
.mjml-dock-problems span { display: inline-flex; align-items: center; gap: 4px; }
.mjml-dock-problems span::before { content: ''; width: 7px; height: 7px; border-radius: var(--ds-round); }
.mjml-dock-problems-error::before { background: var(--mj-danger, #e67e80); }
.mjml-dock-problems-warning::before { background: var(--mj-warn, #dbbc7f); border-radius: min(1px, var(--ds-r-in)) !important; transform: rotate(45deg) scale(.85); }
.mjml-dock-problems .is-zero { color: var(--mj-fg-3); }
.mjml-dock-problems .is-zero::before { opacity: .5; }

/* Error Lens: tinted line, gutter icon, message after the code */
:is(.mjml-code-dock, .mhw) .mjml-lens-line--error { background: color-mix(in srgb, var(--mj-danger, #e67e80) 11%, transparent); }
:is(.mjml-code-dock, .mhw) .mjml-lens-line--warning { background: color-mix(in srgb, var(--mj-warn, #dbbc7f) 9%, transparent); }
:is(.mjml-code-dock, .mhw) .mjml-lens-glyph { display: flex; align-items: center; justify-content: center; }
:is(.mjml-code-dock, .mhw) .mjml-lens-glyph::before { content: ''; width: 8px; height: 8px; margin-left: 4px; border-radius: var(--ds-round); }
:is(.mjml-code-dock, .mhw) .mjml-lens-glyph--error::before { background: var(--mj-danger, #e67e80); }
:is(.mjml-code-dock, .mhw) .mjml-lens-glyph--warning::before { background: var(--mj-warn, #dbbc7f); border-radius: min(1px, var(--ds-r-in)); transform: rotate(45deg) scale(.85); }
:is(.mjml-code-dock, .mhw) .mjml-lens-msg::after {
  margin-left: 2.5ch; font-style: italic; white-space: pre; pointer-events: none;
}
:is(.mjml-code-dock, .mhw) .mjml-lens-msg--error::after { color: var(--mj-danger, #e67e80); }
:is(.mjml-code-dock, .mhw) .mjml-lens-msg--info::after { color: var(--mj-fg-3); }
:is(.mjml-code-dock, .mhw) .mjml-lens-msg--warning::after { color: var(--mj-warn, #dbbc7f); }

/* Hover: no "View Problem / No quick fixes" bar; the Compatibility hover
   replaces Monaco's row for its own markers (they link to the guide command). */
:is(.mjml-code-dock, .mhw) .monaco-hover .hover-row.status-bar { display: none; }
:is(.mjml-code-dock, .mhw) .monaco-hover .hover-row:has(a.code-link[href^="command:mahmail.compatGuide"]) { display: none; }
:is(.mjml-code-dock, .mhw) .monaco-hover .hover-row:has(a.code-link[href^="command:mahmail.compatGuide"]) + .hover-row { border-top: 0; }
:is(.mjml-code-dock, .mhw) .monaco-hover table { border-collapse: collapse; margin: 6px 0 0; }
:is(.mjml-code-dock, .mhw) .monaco-hover td { padding: 2px 8px 2px 0; vertical-align: top; border: 0; }
:is(.mjml-code-dock, .mhw) .monaco-hover td:first-child { padding-right: 6px; }
:is(.mjml-code-dock, .mhw) .monaco-hover img[src^="data:image/svg"] { vertical-align: -2px; }
:is(.mjml-code-dock, .mhw) .monaco-hover .markdown-hover a { color: var(--mj-accent); text-decoration: none; }
:is(.mjml-code-dock, .mhw) .monaco-hover .markdown-hover a:hover { text-decoration: underline; text-underline-offset: 3px; }
`;

/** Inject the plugin chrome stylesheet once per document. */
export function ensureUiStyles(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined) {
  if (!doc?.head || doc.head.querySelector(`style[${UI_STYLE_ATTR}]`)) return;
  const style = doc.createElement('style');
  style.setAttribute(UI_STYLE_ATTR, '');
  style.textContent = spaced(UI_CSS);
  doc.head.appendChild(style);
}
