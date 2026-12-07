/**
 * All editor-chrome CSS added by the plugin, in one stylesheet.
 *
 * Layout model (Figma-like): a 48px top bar, the Layers / Code panel on
 * the left, the Design panel on the right and the canvas in between. Every
 * coordinate is driven by CSS variables on the editor container:
 *
 *   --mjml-left-w    left panel width        (default 240px)
 *   --mjml-views-w   right panel width       (default 264px)
 *   --mjml-dock-l    code dock on the left   (0px when closed)
 *   --mjml-dock-r    code dock on the right  (0px when closed)
 *
 * Canvas, top bar, panels and code dock all read the same variables, so
 * they can never overlap or drift apart. Colors come from theme.ts tokens.
 */
export const UI_STYLE_ATTR = 'data-mjml-ui';

const VIEWS = 'var(--mjml-views-w, 264px)';
const LEFT = 'var(--mjml-left-w, 240px)';
const DOCK_L = 'var(--mjml-dock-l, 0px)';
const DOCK_R = 'var(--mjml-dock-r, 0px)';
const TOP = '48px';
const ACCENT = 'var(--mj-accent, #0d99ff)';
const LINE = 'var(--mj-line, rgba(0,0,0,0.15))';
const SOFT = 'var(--mj-line, rgba(255,255,255,0.12))';

export const UI_CSS = `
/* ---------- layout (driven by CSS variables, see layout.ts) ---------- */
.gjs-editor-cont .gjs-cv-canvas {
  top: ${TOP}; height: calc(100% - ${TOP});
  left: calc(${LEFT} + ${DOCK_L});
  width: calc(100% - ${LEFT} - ${DOCK_L} - ${DOCK_R} - ${VIEWS});
}
.gjs-editor-cont .gjs-pn-commands { left: 0; width: 100%; height: ${TOP}; }
.gjs-editor-cont .gjs-pn-options { right: 0; top: 0; height: ${TOP}; }
.gjs-editor-cont .gjs-pn-views,
.gjs-editor-cont .gjs-pn-views-container { display: none !important; }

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
.mjml-views-resize { top: ${TOP}; right: ${VIEWS}; transform: translateX(50%); }
.mjml-left-resize { top: ${TOP}; left: ${LEFT}; transform: translateX(-50%); }

html.mjml-dragging iframe { pointer-events: none !important; }
html.mjml-dragging, html.mjml-dragging * { cursor: ew-resize !important; user-select: none !important; }
html.mjml-dragging .gjs-frame-wrapper--anim { transition: none !important; }

/* Core preview hides panels; hide our chrome with them. */
.mjml-preview .mjml-code-dock,
.mjml-preview .mjml-splitter,
.mjml-preview .mjf-panel-host,
.mjml-preview .mjml-left-resize,
.mjml-preview .mjml-frame-grip { display: none !important; }

/* ---------- top bar ---------- */
.gjs-editor-cont .gjs-pn-panel.gjs-pn-commands {
  background: var(--mj-bg); border-bottom: 1px solid ${LINE}; box-sizing: border-box; padding: 0 8px;
}
/* The right-hand button group sits on the bar: let its hairline show through. */
.gjs-editor-cont .gjs-pn-panel.gjs-pn-options { background: none; }
.gjs-pn-panel .gjs-pn-btn.mjml-sep { margin-left: 13px; }
.gjs-pn-panel .gjs-pn-btn.mjml-sep::before {
  content: ''; position: absolute; left: -8px; top: 8px; bottom: 8px; width: 1px;
  background: ${SOFT}; pointer-events: none;
}
.gjs-pn-panel .gjs-pn-btn.gjs-disabled { opacity: .3; cursor: default; pointer-events: none; }
.gjs-editor-cont .gjs-pn-panel.gjs-pn-devices-c {
  left: 50%; transform: translateX(-50%); top: 0; height: ${TOP}; padding: 0; background: none; z-index: 4;
}

/* ---------- canvas frame grips ---------- */
.gjs-frame-wrapper__left.mjml-frame-grip,
.gjs-frame-wrapper__right.mjml-frame-grip { width: 9px; transform: translateY(-50%); }
.gjs-frame-wrapper__left.mjml-frame-grip { left: -9px; }
.gjs-frame-wrapper__right.mjml-frame-grip { right: -9px; }
.gjs-frame-wrapper__left.mjml-frame-grip::after { left: 5px; }
.gjs-frame-wrapper__right.mjml-frame-grip::after { left: 3px; }
.gjs-frame-wrapper:hover .mjml-frame-grip::after { background: ${SOFT}; }
.gjs-frame-wrapper .mjml-frame-grip:hover::after,
.gjs-frame-wrapper .mjml-frame-grip.is-active::after { background: ${ACCENT}; width: 3px; }
.mjml-frame-size {
  position: absolute; top: 8px; left: 50%; transform: translateX(-50%);
  padding: 2px 8px; border-radius: 3px; background: rgba(0,0,0,.75); color: #fff;
  font: 11px/16px Helvetica, sans-serif; pointer-events: none; z-index: 5; display: none;
}
.mjml-frame-size.is-on { display: block; }

/* ---------- code dock ---------- */
.mjml-code-dock {
  position: absolute; top: ${TOP}; bottom: 0; left: ${LEFT}; z-index: 2;
  width: 480px; box-sizing: border-box; display: none; flex-direction: column;
  font-family: var(--mj-font, Helvetica, sans-serif); font-size: 11px;
  background: var(--mj-bg); color: var(--mj-fg);
  border-right: 1px solid ${LINE}; border-left: 1px solid ${LINE};
}
.mjml-code-dock.is-open { display: flex; }
.mjml-code-dock.is-fullscreen { left: 0; right: 0; width: auto !important; z-index: 30; }
/* Canvas selection mirrored in the MJML source */
.mjml-code-dock .mjml-code-sel { background: var(--mj-accent-soft, rgba(13, 153, 255, 0.10)); }
.mjml-code-dock .mjml-code-sel-gutter { background: var(--mj-accent, #0d99ff); width: 3px !important; margin-left: 3px; }
.mjml-code-dock .mjml-code-sel-tag { background: var(--mj-accent-soft-2, rgba(13, 153, 255, 0.28)); border-radius: 2px; }
.mjml-code-dock--right { left: auto; right: ${VIEWS}; }
.mjml-code-dock > .mjml-code-dock-resize { right: -5px; }
.mjml-code-dock--right > .mjml-code-dock-resize { right: auto; left: -5px; }

.mjml-dock-bar {
  display: flex; align-items: center; gap: 2px; flex: none;
  height: 40px; padding: 0 8px; border-bottom: 1px solid ${LINE}; background: var(--mj-bg);
}
.mjml-dock-spacer { flex: 1; }
.mjml-dock-tab {
  height: 100%; padding: 0 10px; background: none; border: 0;
  border-bottom: 2px solid transparent; color: inherit; font: inherit; font-weight: 600;
  opacity: .55; cursor: pointer;
}
.mjml-dock-tab:hover { opacity: .9; }
.mjml-dock-tab.is-active { opacity: 1; border-bottom-color: ${ACCENT}; }
.mjml-dock-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px; padding: 0; border: 0; border-radius: 5px;
  background: none; color: inherit; opacity: .7; cursor: pointer;
}
.mjml-dock-icon:hover { opacity: 1; background: var(--mj-hover); }
.mjml-dock-icon.is-on { opacity: 1; color: ${ACCENT}; }
.mjml-dock-icon svg { width: 16px; height: 16px; fill: currentColor; }
.mjml-dock-icon[hidden], .mjml-dock-apply[hidden] { display: none; }
.mjml-dock-sep { width: 1px; height: 16px; margin: 0 4px; background: ${SOFT}; }
.mjml-dock-apply { margin: 0 4px; padding: 4px 12px; font: inherit; font-size: 12px; }
.mjml-dock-apply:disabled { opacity: .4; cursor: default; }

.mjml-dock-banner {
  display: none; flex: none; padding: 8px 12px; font-size: 12px;
  white-space: pre-wrap; max-height: 120px; overflow: auto;
}
.mjml-dock-banner.is-on { display: block; }
.mjml-dock-banner--error { background: rgba(221,54,54,.15); border-bottom: 1px solid #dd3636; }
.mjml-dock-banner--warn {
  display: none; align-items: center; gap: 8px; white-space: normal;
  background: rgba(255,170,0,.12); border-bottom: 1px solid rgba(255,170,0,.6);
}
.mjml-dock-banner--warn.is-on { display: flex; }
.mjml-dock-banner--warn span { flex: 1; }
.mjml-dock-banner--warn button { font: inherit; font-size: 11px; padding: 3px 8px; }

.mjml-dock-body { flex: 1; position: relative; min-height: 0; }
.mjml-dock-body > div, .mjml-dock-body > textarea { position: absolute; inset: 0; display: none; }
.mjml-dock-body > .is-on { display: block; }
.mjml-dock-body > textarea {
  width: 100%; height: 100%; box-sizing: border-box; padding: 8px; border: 0; resize: none;
  background: #1e1e1e; color: #d4d4d4; font-family: monospace; font-size: 12px;
}
.mjml-dock-status {
  flex: none; display: flex; align-items: center; gap: 8px; padding: 5px 10px; font-size: 11px;
  color: var(--mj-fg-2); border-top: 1px solid ${LINE}; background: var(--mj-bg);
}
.mjml-dock-status .is-dirty { color: ${ACCENT}; }
`;

/** Inject the plugin chrome stylesheet once per document. */
export function ensureUiStyles(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined) {
  if (!doc?.head || doc.head.querySelector(`style[${UI_STYLE_ATTR}]`)) return;
  const style = doc.createElement('style');
  style.setAttribute(UI_STYLE_ATTR, '');
  style.textContent = UI_CSS;
  doc.head.appendChild(style);
}
