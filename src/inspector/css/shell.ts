/** The side panels the app is made of, and the status bar under them. */

export const SHELL_CSS = `
/* ---------- shell panels ---------- */
.mjf-panel-host { position: absolute; top: var(--mj-topbar-h, 44px); bottom: var(--mjml-status-h, 0px); z-index: 3; background: var(--mj-bg); color: var(--mj-fg); font: 12px/16px var(--mj-font-ui); }
.mjf-left { left: 0; width: var(--mjml-left-w, 240px); border-right: var(--mj-border-w, 1px) solid var(--mj-line); display: flex; }
.mjf-right { right: 0; width: var(--mjml-views-w, 284px); border-left: var(--mj-border-w, 1px) solid var(--mj-line); display: flex; flex-direction: column; }
.mjf-panel-host[hidden], .mjml-left-resize[hidden], .mjf-right-off > .mjml-views-resize { display: none; }
.mjf-design-host { position: relative; flex: 1; min-height: 0; }
.mjf-design-host[hidden] { display: none; }
/* ---------- status bar: full width, split along the panes above it ---------- */
/* (+1px: the panels' widths exclude their border, so the hairlines line up.) */
.mjf-has-status { --mjml-status-h: 28px; }
.mjf-status {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 31; height: var(--mjml-status-h, 28px); box-sizing: border-box;
  display: flex; align-items: stretch; min-width: 0;
  background: var(--mj-bg); color: var(--mj-fg-2); border-top: var(--mj-border-w, 1px) solid var(--mj-line);
  font: 500 12px/1 var(--mj-font-ui); white-space: nowrap; user-select: none;
}
.mjf-status-pane { display: flex; align-items: center; gap: 2px; min-width: 0; box-sizing: border-box; padding: 0 6px; overflow: hidden; }
.mjf-status-pane-l { flex: none; width: calc(var(--mjml-left-w, 240px) + 1px); border-right: 1px solid var(--mj-line); }
.mjf-status-canvas { flex: 1; justify-content: center; }
.mjf-status-lenses { flex: none; width: calc(var(--mjml-views-w, 284px) + 1px); border-left: 1px solid var(--mj-line); }
.mjf-status-slot { display: flex; align-items: center; gap: 2px; min-width: 0; height: 100%; }
/* Clients and dark sit right after the viewport, behind a hairline. */
.mjf-status-lens:not(:empty)::before { content: ''; flex: none; width: 1px; height: 14px; margin: 0 4px 0 2px; background: var(--mj-line-2, var(--mj-line)); }
/* A side panel hidden: its status pane keeps only what it holds, no hairline. */
.mjf-status:not(.mjf-status-code-on):not(.mjf-status-full) > .mjf-status-pane-l { width: auto; max-width: 45%; border-right: 0; }
.mjf-status-right-off > .mjf-status-lenses { width: auto; border-left: 0; }
/* Show/hide the code sidebar and the Design panel: the bar's two ends. */
.mjf-status-toggle {
  flex: none; display: inline-grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--ds-r-in);
  background: none; color: var(--mj-fg-3); cursor: pointer;
}
.mjf-status-toggle svg { width: 14px; height: 14px; }
.mjf-status-toggle:hover { background: var(--ds-row-hover); color: var(--mj-fg); }
.mjf-status-toggle[aria-pressed="true"] { color: var(--mj-fg); }
.mjf-status-left, .mjf-status-code { display: flex; align-items: center; gap: 2px; min-width: 0; height: 100%; }
.mjf-status-code { margin-right: 2px; }
.mjf-status-left { flex: 0 1 auto; overflow: hidden; }
.mjf-status-code { flex: 0 0 auto; }
/* Files, Changes, Graph next to the sidebar toggle, then a hairline before branch and file. */
.mjf-status-views { flex: none; display: flex; align-items: center; height: 100%; }
.mjf-status-views:has(.mjml-dock-activity:not([hidden]))::after { content: ''; flex: none; width: 1px; height: 14px; margin: 0 2px 0 4px; background: var(--mj-line-2, var(--mj-line)); }
.mjf-status-spacer { flex: 1; min-width: 6px; }
/* A phone: over the canvas, not beside it (dock/host.ts). */
@media (max-width: 599px) {
  .mjf-left.mjf-left, .mjf-right.mjf-right { width: 100%; border: 0; z-index: 6; }
  .mjml-left-resize, .mjf-right > .mjml-views-resize, .mjml-views-resize { display: none; }
}
/* No room for it all: every part as wide as it is, and the bar swipes sideways. */
@media (max-width: 800px) {
  .mjf-status { overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
  .mjf-status > .mjf-status-pane.mjf-status-pane { flex: none; width: auto; max-width: none; border: 0; }
  .mjf-status > .mjf-status-canvas.mjf-status-canvas { flex: 1 0 auto; }
  .mjf-status-slot, .mjf-status-left { flex: none; }
}
/* Code full screen: the left pane's status takes the whole bar. */
.mjf-status-full > .mjf-status-pane-l { flex: 1; width: auto; border: 0; }
.mjf-status-full > .mjf-status-canvas { display: none; }
/* …but the code view's status stays at its right end. */
.mjf-status-full > .mjf-status-lenses { width: auto; border-left: 0; }
.mjf-status-full > .mjf-status-lenses > .mjf-status-toggle { display: none; }
/* The code view's status row, hosted in the bar. */
.mjf-status .mjml-dock-status { height: 100%; padding: 0; gap: 4px; border: 0; background: none; min-width: 0; }
.mjf-status .mjml-dock-status > .mjml-dock-spacer, .mjf-status .mjml-dock-status .is-synced { display: none; }
.mjf-status .mjml-dock-act { min-width: 24px; height: 24px; padding: 0 4px; gap: 3px; }
.mjf-status .mjml-dock-activity { gap: 0; }
.mjf-status .mjml-dock-act-badge { min-width: 0; height: auto; padding: 0; background: none; font-size: 11px; font-weight: 600; }
.mjf-status .mjml-dock-act:has(.mjml-dock-act-badge:not([hidden])) .mjml-dock-act-ico { margin-right: -1px; }
.mjf-status .mjml-dock-problems { padding: 0 6px; height: 24px; gap: 8px; }
.mjf-status .mjml-dock-problems span::before { width: 6px; height: 6px; }
/* Preview: the canvas takes the window; the viewport and lenses stay. */
.mjml-preview .mjf-status-pane-l { display: none !important; }
.mjml-preview .mjf-status-lenses { display: none !important; }

/* The code view fills the left panel (its width is the panel's). */
.mjf-codepanel { position: relative; flex: 1; min-height: 0; overflow: hidden; }
.mjf-codepanel > .mjml-code-dock { top: 0; bottom: 0; left: 0; right: 0; width: auto !important; border: 0; z-index: auto; }
.mjf-codepanel .mjml-code-dock-resize { display: none; }
/* The code tabs and actions are the left panel's first row. */
.mjf-codehead { flex: none; display: flex; min-width: 0; }
.mjf-codehead > .mjf-code-bar { flex: 1; min-width: 0; height: 36px; padding: 0 6px; gap: 2px; overflow: hidden; }
.mjf-code-bar .mjml-dock-tab { height: 24px; padding: 0 8px; border: 0; border-radius: var(--ds-r-ctl); color: var(--mj-fg-2); font-weight: 500; opacity: 1; }
.mjf-code-bar .mjml-dock-tab:hover { color: var(--mj-fg); background: var(--ds-row-hover); }
.mjf-code-bar .mjml-dock-tab.is-active { color: var(--ds-seg-on-ink); background: var(--ds-sheen), var(--ds-seg-on); box-shadow: var(--ds-seg-on-shadow); }
.mjf-code-bar .mjml-dock-style-tab { height: 24px; border: 0; border-radius: var(--ds-r-ctl); }
.mjf-code-bar .mjml-dock-style-tab.is-active { background: var(--ds-sheen), var(--ds-seg-on); box-shadow: var(--ds-seg-on-shadow); }
.mjf-code-bar .mjml-dock-style-tab .mjml-dock-tab { background: none; box-shadow: none; padding: 0 4px 0 8px; }
.mjf-code-bar .mjml-dock-icon { width: 26px; height: 26px; }
.mjf-code-bar .mjml-dock-close { display: none; }
.mjf-code-bar .mjml-dock-apply { height: 24px; padding: 0 10px; margin: 0 2px 0 4px; }
.mjf-left-full { right: 0; width: auto; z-index: 30; }
.mjf-left-full ~ .mjml-left-resize { display: none; }
.mjf-tab[hidden], .mjf-tab[data-off] { display: none; }
.mjf-tabs { display: flex; align-items: center; height: 40px; padding: 0 3px; border-bottom: 1px solid var(--mj-line); flex: none; overflow-x: auto; scrollbar-width: none; }
.mjf-tabs::-webkit-scrollbar { display: none; }
.mjf-tablist { display: flex; flex: none; }
.mjf-tabs .mj-tabs-dots { height: 28px; margin-left: auto; }
.mjf-tab {
  flex: none; height: 28px; padding: 0 3px; border: 0; border-radius: var(--ds-r-ctl); background: none; color: var(--mj-fg-2);
  font: 600 11px/1 var(--mj-font-ui); white-space: nowrap; cursor: pointer;
}
.mjf-tab:hover { color: var(--mj-fg); background: var(--ds-row-hover); }
.mjf-tab[aria-selected="true"] { color: var(--ds-seg-on-ink); background: var(--ds-sheen), var(--ds-seg-on); box-shadow: var(--ds-seg-on-shadow); }
.mjf-tabpanel { flex: 1; min-height: 0; overflow: auto; }
.mjf-tabpanel[hidden] { display: none; }
.mah-insp { position: relative; overflow: hidden; }
.mah-insp > div { position: absolute; inset: 0; }
.mah-insp > [hidden] { display: none; }
.mah-insp-dev:not([hidden]) { display: flex; flex-direction: column; }
.mah-insp-back { flex: none; display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 0; border-bottom: 1px solid var(--mj-line); background: none; color: var(--mj-fg-2); font: inherit; font-size: 12px; cursor: pointer; }
.mah-insp-back:hover { color: var(--mj-fg); background: var(--ds-row-hover); }
.mah-insp-back svg { width: 14px; height: 14px; }
.mah-insp-frame { position: relative; flex: 1; min-height: 0; }
.mah-insp iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: var(--mj-bg); }
.mjf-empty-search { padding: 16px; color: var(--mj-fg-3); text-align: center; }
`;
