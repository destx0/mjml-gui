/**
 * The tabs in every header (their corners, height and marks: ui/headerCss.ts) and
 * the Space+Tab Workspace Switcher. Uses `--mj-*` tokens exclusively so it adapts cleanly to
 * all 28 palettes and all structural looks.
 */
import { spaced } from '../spacing/scale';

const STYLE_ID = 'data-mah-views-css';

const CSS = `
/* ---------------- Top-bar ViewStrip (inside existing 44px header) ---------------- */
.mah-vstrip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 100%;
  height: calc(var(--mj-bar-h) + 2px);
  font: 500 12px/1 var(--mj-font-ui);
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
  font: 600 12px/1 var(--mj-font-ui);
  cursor: pointer;
  flex: none;
  max-width: 118px;
  transition: background var(--ds-fast);
}
.mah-vstrip-ws-bar {
  width: 8px;
  height: 8px;
  border-radius: var(--ds-round);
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
  color: var(--mj-fg-2);
  font: 500 12px/1 var(--mj-font-ui);
  cursor: pointer;
  /* Narrower, its name says nothing: the last ones go behind "N more". */
  min-width: 92px;
  max-width: 168px;
  flex: 0 1 auto;
  transition: background var(--ds-fast), color var(--ds-fast), border-color var(--ds-fast);
}
.mah-vtab-new { animation: mj-grow var(--mj-slow) var(--mj-ease); }
.mah-vtab:hover { background: var(--ds-row-hover); color: var(--mj-fg); }
.mah-vtab[data-dragged] { opacity: 0.65; }
.mah-vtab[hidden] { display: none; }

.mah-vtab-pinned {
  padding: 0;
  width: var(--mj-bar-h);
  min-width: var(--mj-bar-h);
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

/* No room of its own until it shows: the names of the other tabs have it. Over the name's end, so no tab gets wider. */
.mah-vtab-close {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  margin-left: -19px;
  margin-right: -2px;
  pointer-events: none;
  padding: 0;
  border: 0;
  border-radius: var(--ds-r-in);
  background: transparent;
  color: var(--mj-fg-2);
  cursor: pointer;
  flex: none;
  opacity: 0;
  transition: opacity var(--ds-fast), background var(--ds-fast), color var(--ds-fast);
}
.mah-vtab:hover .mah-vtab-close,
.mah-vtab:focus-within .mah-vtab-close,
.mah-vtab[aria-selected="true"] .mah-vtab-close {
  opacity: 1;
  pointer-events: auto;
}
.mah-vtab[aria-selected="true"] .mah-vtab-close { margin-left: 1px; }
.mah-vtab:not([aria-selected="true"]):is(:hover, :focus-within) .mah-vtab-label {
  -webkit-mask-image: linear-gradient(to left, transparent 16px, #000 28px);
  mask-image: linear-gradient(to left, transparent 16px, #000 28px);
}
.mah-vtab-close:hover {
  background: var(--ds-row-hover);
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
  color: var(--mj-fg-2);
  font: 500 12px/1 var(--mj-font-ui);
  cursor: pointer;
  flex: none;
  white-space: nowrap;
  transition: background var(--ds-fast), color var(--ds-fast);
}
.mah-vstrip-btn:hover,
.mah-vstrip-btn[aria-expanded="true"] {
  background: var(--ds-row-hover);
  color: var(--mj-fg);
}
.mah-vstrip-btn svg { width: 14px; height: 14px; }
.mah-vstrip-more { padding: 0 7px; font-variant-numeric: tabular-nums; }
@media (max-width: 640px) {
  .mah-vtab:not(.mah-vtab-pinned) { min-width: 46px; }
  .mah-vstrip { gap: 0; }
}
.mah-vstrip-more[hidden], .mah-vstrip-ws[hidden] { display: none !important; }

/* ---------------- Minimal Vertical Space+Tab Switcher ---------------- */
.mah-switcher-panel {
  display: flex;
  flex-direction: column;
  width: min(304px, calc(100vw - 32px));
  max-height: min(420px, calc(100vh - 64px));
  padding: 6px;
  overflow: hidden;
  font: 500 13px/1.3 var(--mj-font-ui);
}

.mah-switcher-filter {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 4px 8px 7px;
  margin-bottom: 4px;
  border-bottom: 1px solid var(--mj-line-2);
  color: var(--mj-fg-3);
}
.mah-switcher-filter[hidden] { display: none; }
.mah-switcher-filter-ico { display: inline-flex; flex: none; }
.mah-switcher-filter-ico svg { width: 13px; height: 13px; }
.mah-switcher-input {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--mj-fg);
  font: 500 12.5px/1.2 var(--mj-font-ui);
}

.mah-switcher-list {
  flex: 1 1 auto;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.mah-switcher-div {
  height: 1px;
  background: var(--mj-line-2);
  margin: 4px 6px;
  flex: none;
}

.mah-switcher-row {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: none;
  min-height: var(--ds-row);
  height: calc(var(--ds-row) + 2px);
  padding: 0 9px;
  border-radius: var(--ds-r-ctl);
  color: var(--mj-fg-2);
  cursor: pointer;
  user-select: none;
  transition: background var(--ds-fast), color var(--ds-fast);
}
.mah-switcher-row:hover { background: var(--ds-row-hover); color: var(--mj-fg); }
.mah-switcher-row[aria-selected="true"] { background: var(--ds-row-on); color: var(--ds-row-on-ink); box-shadow: var(--ds-row-on-shadow); }
.mah-switcher-row-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  flex: none;
  color: var(--mj-fg-3);
}
.mah-switcher-row[aria-selected="true"] .mah-switcher-row-ico { color: var(--mj-accent); }
.mah-switcher-row-ico svg { width: 15px; height: 15px; }
.mah-switcher-row-title {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 12.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mah-switcher-row[data-active="true"] .mah-switcher-row-title { color: var(--mj-fg); }
.mah-switcher-row-dirty {
  width: 6px;
  height: 6px;
  border-radius: var(--ds-round);
  background: var(--mj-warn);
  flex: none;
}
.mah-switcher-row-sub {
  font-size: 11px;
  color: var(--mj-fg-3);
  white-space: nowrap;
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mah-switcher-row-del {
  display: none;
  place-items: center;
  width: 18px;
  height: 18px;
  margin-right: -3px;
  padding: 0;
  border: 0;
  border-radius: var(--ds-r-in);
  background: transparent;
  color: var(--mj-fg-3);
  cursor: pointer;
  flex: none;
}
.mah-switcher-row:hover .mah-switcher-row-del,
.mah-switcher-row[aria-selected="true"] .mah-switcher-row-del { display: inline-grid; }
.mah-switcher-row-del:hover { background: var(--ds-row-hover); color: var(--mj-fg); }
.mah-switcher-row-del svg { width: 11px; height: 11px; }

.mah-switcher-empty {
  padding: 16px 10px;
  text-align: center;
  color: var(--mj-fg-3);
  font-size: 12px;
}
`;

export function ensureViewsCss(): void {
  if (typeof document === 'undefined') return;
  if (document.querySelector(`style[${STYLE_ID}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ID, '');
  style.textContent = spaced(CSS);
  document.head.append(style);
}
