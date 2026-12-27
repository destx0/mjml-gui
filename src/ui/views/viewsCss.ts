/**
 * The tabs in every header (their corners, height and marks: ui/headerCss.ts) and
 * the Space+Tab Workspace Switcher. Uses `--mj-*` tokens exclusively so it adapts cleanly to
 * all 28 palettes and all structural looks.
 */

const STYLE_ID = 'data-mah-views-css';

const CSS = `
/* ---------------- Top-bar ViewStrip (inside existing 44px header) ---------------- */
.mah-vstrip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
  height: 30px;
  font: 500 12px/1 var(--mj-font);
  color: var(--mj-fg-2);
  user-select: none;
}

.mah-vstrip-in-topbar {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  z-index: 2;
  max-width: min(560px, calc(100% - 620px));
}
@media (max-width: 1760px) {
  .mah-vstrip-in-topbar { left: 120px; transform: translateY(-50%); max-width: calc(100vw - 720px); }
}
@media (max-width: 1400px) {
  .mah-vstrip-in-topbar { max-width: calc(100vw - 672px); }
}

.mah-vstrip-ws {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 8px;
  border: 0;
  color: var(--mj-fg);
  font: 600 11.5px/1 var(--mj-font);
  cursor: pointer;
  flex: none;
  max-width: 118px;
  transition: background 120ms ease;
}
.mah-vstrip-ws:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.mah-vstrip-ws-bar {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
  background: var(--mah-ws-color, var(--mj-accent));
}
.mah-vstrip-ws-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mah-vstrip-ws svg { width: 12px; height: 12px; flex: none; opacity: 0.7; }

.mah-vstrip-list {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  /* Room for the open tab's edge and shadow. */
  margin: -2px;
  padding: 2px;
  overflow: hidden;
}

.mah-vtab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 6px 0 8px;
  background: transparent;
  color: var(--mj-fg-3);
  font: 500 12px/1 var(--mj-font);
  cursor: pointer;
  /* Narrower, its name says nothing: the last ones go behind "N more". */
  min-width: 92px;
  max-width: 168px;
  flex: 0 1 auto;
  transition: background 110ms ease, color 110ms ease, border-color 110ms ease;
}
.mah-vtab:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mah-vtab[aria-selected="true"] {
  color: var(--mj-fg);
}
.mah-vtab:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.mah-vtab[data-dragged] { opacity: 0.65; }
.mah-vtab[hidden] { display: none; }

.mah-vtab-pinned {
  padding: 0;
  width: 28px;
  min-width: 28px;
  justify-content: center;
  flex: none;
}

.mah-vtab-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  flex: none;
  color: var(--mj-fg-3);
}
.mah-vtab[aria-selected="true"] .mah-vtab-ico { color: var(--mj-accent); }
.mah-vtab-ico svg { width: 13.5px; height: 13.5px; }

.mah-vtab-label {
  line-height: 1.4; /* a "p" keeps its tail */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.mah-vtab[data-dirty="true"] .mah-vtab-label {
  font-style: italic;
}

.mah-vtab-close {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  margin-left: 1px;
  margin-right: -2px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--mj-fg-3);
  cursor: pointer;
  flex: none;
  opacity: 0;
  transition: opacity 100ms ease, background 100ms ease, color 100ms ease;
}
.mah-vtab:hover .mah-vtab-close,
.mah-vtab:focus-within .mah-vtab-close,
.mah-vtab[aria-selected="true"] .mah-vtab-close {
  opacity: 0.8;
}
.mah-vtab-close:hover {
  opacity: 1 !important;
  background: var(--mj-hover);
  color: var(--mj-fg);
}
.mah-vtab-close svg { width: 11px; height: 11px; }

.mah-vstrip-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 0 5px;
  border: 0;
  background: transparent;
  color: var(--mj-fg-3);
  font: 500 11.5px/1 var(--mj-font);
  cursor: pointer;
  flex: none;
  white-space: nowrap;
  transition: background 110ms ease, color 110ms ease;
}
.mah-vstrip-btn:hover,
.mah-vstrip-btn[aria-expanded="true"] {
  background: var(--mj-hover);
  color: var(--mj-fg);
}
.mah-vstrip-btn:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.mah-vstrip-btn svg { width: 14px; height: 14px; }
.mah-vstrip-more { padding: 0 7px; font-variant-numeric: tabular-nums; }
.mah-vstrip-more[hidden], .mah-vstrip-ws[hidden] { display: none !important; }

/* ---------------- Upgraded Space+Tab Workspace Switcher ---------------- */
.mah-switcher-panel {
  display: flex;
  flex-direction: column;
  width: min(560px, calc(100vw - 32px));
  max-height: min(520px, calc(100vh - 64px));
  border-radius: 14px;
  background: var(--mj-bg);
  border: 1px solid var(--mj-line);
  box-shadow: 0 24px 64px rgb(0 0 0 / .44), 0 4px 16px rgb(0 0 0 / .24);
  overflow: hidden;
  font: 500 12.5px/1.3 var(--mj-font);
  color: var(--mj-fg);
}

.mah-switcher-modes {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 10px 8px;
  border-bottom: 1px solid var(--mj-line-2);
}
.mah-switcher-mode {
  flex: 1 1 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 40px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--mj-fg-3);
  font: 500 12.5px/1 var(--mj-font);
  cursor: pointer;
}
.mah-switcher-mode svg { width: 18px; height: 18px; stroke-width: 1.6; flex: none; }
.mah-switcher-mode:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mah-switcher-mode[aria-selected="true"] {
  background: var(--mj-active);
  color: var(--mj-fg);
  border-color: var(--mj-line-2);
}
.mah-switcher-mode[aria-selected="true"] svg { color: var(--mj-accent); }

.mah-switcher-search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--mj-line-2);
  color: var(--mj-fg-3);
}
.mah-switcher-search svg { width: 14px; height: 14px; flex: none; }
.mah-switcher-input {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--mj-fg);
  font: 500 12.5px/1.2 var(--mj-font);
}
.mah-switcher-input::placeholder { color: var(--mj-fg-3); }
.mah-switcher-hint {
  font-size: 11px;
  color: var(--mj-fg-3);
  white-space: nowrap;
}

.mah-switcher-list {
  flex: 1 1 auto;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 270px;
}

.mah-switcher-row {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 34px;
  padding: 0 9px;
  border-radius: 8px;
  color: var(--mj-fg-2);
  cursor: pointer;
}
.mah-switcher-row:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mah-switcher-row[aria-selected="true"] {
  background: var(--mj-active);
  color: var(--mj-fg);
}
.mah-switcher-row-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex: none;
  color: var(--mj-fg-3);
}
.mah-switcher-row[aria-selected="true"] .mah-switcher-row-ico { color: var(--mj-accent); }
.mah-switcher-row-ico svg { width: 15px; height: 15px; }
.mah-switcher-row-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mah-switcher-row[data-dirty="true"] .mah-switcher-row-title { font-style: italic; }
.mah-switcher-row-detail {
  font-size: 11px;
  color: var(--mj-fg-3);
  white-space: nowrap;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mah-switcher-row-ws {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--mj-fg-3);
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--mj-hover);
  white-space: nowrap;
}
.mah-switcher-row-del {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--mj-fg-3);
  cursor: pointer;
  opacity: 0;
}
.mah-switcher-row:hover .mah-switcher-row-del,
.mah-switcher-row[aria-selected="true"] .mah-switcher-row-del { opacity: 0.75; }
.mah-switcher-row-del:hover { opacity: 1 !important; background: var(--mj-hover); color: var(--mj-fg); }
.mah-switcher-row-del svg { width: 12px; height: 12px; }

.mah-switcher-empty {
  padding: 18px 12px;
  text-align: center;
  color: var(--mj-fg-3);
  font-size: 12px;
}

.mah-switcher-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-top: 1px solid var(--mj-line-2);
  background: var(--mj-chrome);
  flex-wrap: wrap;
}
.mah-switcher-foot-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.mah-switcher-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 25px;
  padding: 0 8px;
  border: 1px solid var(--mj-line-2);
  border-radius: 6px;
  background: transparent;
  color: var(--mj-fg-2);
  font: 500 11.5px/1 var(--mj-font);
  cursor: pointer;
}
.mah-switcher-pill:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mah-switcher-pill[aria-pressed="true"] {
  background: var(--mj-active);
  color: var(--mj-fg);
  border-color: var(--mj-accent);
}
.mah-switcher-pill svg { width: 12.5px; height: 12.5px; }
`;

export function ensureViewsCss(): void {
  if (typeof document === 'undefined') return;
  if (document.querySelector(`style[${STYLE_ID}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ID, '');
  style.textContent = CSS;
  document.head.append(style);
}
