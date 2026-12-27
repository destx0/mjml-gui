/** The Design panel: its header, search and scopes, foldable sections and rows. */
import { CLS } from '../fields/base';

export const PANEL_CSS = `
.${CLS}-panel {
  --mjf-field: var(--mj-control-h, 24px); --mjf-gap: 2px; --mjf-r: var(--mj-r-sm, 4px); --mjf-lab: 38%;
  position: absolute; inset: 0; display: flex; flex-direction: column;
  font: 12px/16px var(--mj-font-ui, var(--mj-font)); color: var(--mj-fg); background: var(--mj-bg); user-select: none;
}
.${CLS}-panel *, .${CLS}-panel *::before, .${CLS}-panel *::after { box-sizing: border-box; }
.${CLS}-panel button { font: inherit; color: inherit; }
.${CLS}-panel svg { width: 14px; height: 14px; flex: none; }
.${CLS}-scroll { position: relative; overflow: hidden auto; padding-bottom: 24px; container: mjf / inline-size; scrollbar-width: thin; }

/* ---------- header ---------- */
.${CLS}-head { flex: none; display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 6px 0 9px; border-bottom: var(--mj-border-w, 1px) solid var(--mj-line); }
.${CLS}-head-title { display: flex; align-items: center; gap: 8px; flex: 0 1 auto; min-width: 0; font-weight: 600; }
.${CLS}-head-ico { display: inline-flex; color: var(--mj-accent); }
.${CLS}-head-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${CLS}-head-type { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mj-fg-2); }
.${CLS}-head-actions { display: flex; flex: none; margin-left: auto; }
.${CLS}-head-parent { margin-left: 0; color: inherit; font-weight: inherit; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); text-underline-offset: 3px; }
.${CLS}-head-parent:hover { color: var(--mj-accent); }
.${CLS}-icon-btn {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 26px; height: 26px; padding: 0;
  border: 0; border-radius: var(--mjf-r, 4px); background: none; color: var(--mj-fg-2); cursor: pointer;
}
.${CLS}-icon-btn[hidden] { display: none; }
.${CLS}-icon-btn:hover:not(:disabled) { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-icon-btn:disabled { opacity: .3; cursor: default; }
.${CLS}-icon-btn[aria-pressed="true"] { background: var(--mj-active); color: var(--mj-fg); }

/* ---------- search, and what the styles are for ---------- */
.${CLS}-find { flex: none; display: flex; align-items: center; gap: 6px; height: 36px; padding: 0 6px; border-bottom: 1px solid var(--mj-line); }
.${CLS}-find > .mjf-search { flex: 1; min-width: 0; }
.mjf-search .${CLS}-input { cursor: text; padding-left: 7px; }
.mjf-search .${CLS}-lab { min-width: 14px; margin-right: 6px; }
.mjf-search input { padding: 0 4px 0 0; }
.mjf-search input::-webkit-search-cancel-button { appearance: none; }
.${CLS}-devices { flex: none; }
.${CLS}-devices .${CLS}-seg-btn { flex: none; gap: 2px; width: 28px; }
.${CLS}-devices-count { color: var(--mj-override); font: 600 11px/1 var(--mj-font); font-variant-numeric: tabular-nums; }
.${CLS}-devices-count:empty { display: none; }
.${CLS}-devices .${CLS}-seg-btn:has(> .${CLS}-devices-count:not(:empty)) { width: auto; min-width: 28px; padding: 0 4px; }
.${CLS}-scope {
  flex: none; display: flex; align-items: center; gap: 5px; height: 26px; padding: 0 5px 0 10px;
  background: var(--mj-override-soft); color: var(--mj-fg); border-bottom: 1px solid var(--mj-line); white-space: nowrap; animation: mj-fade var(--mj-mid, .18s) ease-out;
}
.${CLS}-scope[hidden] { display: none; }
.${CLS}-scope-name { color: var(--mj-override); font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
.${CLS}-scope .${CLS}-link { margin: 0 auto 0 0; }
.${CLS}-scope .${CLS}-icon-btn { width: 24px; height: 24px; }
.${CLS}-devices-clear { color: var(--mj-override) !important; }
.${CLS}-link { border: 0; background: none; padding: 0; margin-left: 6px; color: var(--mj-accent) !important; cursor: pointer; font-weight: 500 !important; }
.${CLS}-link:hover { text-decoration: underline; }
.${CLS}-head-parent.${CLS}-link { margin: 0; color: inherit !important; font-weight: inherit !important; }
.${CLS}-head-parent.${CLS}-link:hover { color: var(--mj-accent) !important; }

/* ---------- sections ---------- */
.${CLS}-sec { padding: 0 8px 6px 4px; border-bottom: var(--mj-border-w, 1px) solid var(--mj-line); }
.${CLS}-sec[hidden] { display: none; }
.${CLS}-sec-head { display: flex; align-items: center; gap: 4px; height: 26px; padding-left: 4px; border-radius: var(--mjf-r); }
.${CLS}-sec-title { display: flex; align-items: center; min-width: 0; font-weight: 600; transition: color var(--mj-slow, .24s); }
.${CLS}-sec-title > svg { display: none; }
.${CLS}-sec-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--mjf-gap); }
.${CLS}-sec-collapsible > .${CLS}-sec-head { padding-left: 0; cursor: pointer; }
.${CLS}-sec-collapsible > .${CLS}-sec-head:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${CLS}-sec-collapsible:not([data-open]) { padding-bottom: 0; }
.${CLS}-sec-collapsible:not([data-open]) > .${CLS}-sec-body { display: none; }
.${CLS}-chev.${CLS}-sec-chev { position: static; translate: none; transform: none; color: var(--mj-fg-3); transition: rotate var(--mj-fast, .12s); }
.${CLS}-sec-head:hover > .${CLS}-sec-chev { color: var(--mj-fg); }
.${CLS}-sec-collapsible:not([data-open]) > .${CLS}-sec-head > .${CLS}-sec-chev { rotate: -90deg; }
/* How much of a folded one is set. */
.${CLS}-sec-count { margin-left: 6px; color: var(--mj-fg-2); font-weight: 400; font-variant-numeric: tabular-nums; }
.${CLS}-sec-collapsible[data-open] > .${CLS}-sec-head :is(.${CLS}-sec-count, .${CLS}-devs-in) { display: none; }
/* Where the rail led. */
.${CLS}-cat-sec[data-arrived] .${CLS}-sec-title { color: var(--mj-accent); transition-duration: 0s; }

/* ---------- rows ---------- */
.${CLS}-row { display: grid; grid-template-columns: var(--mjf-lab) minmax(0, 1fr); gap: 0 8px; align-items: start; min-height: var(--mjf-field); border-radius: var(--mjf-r); transition: background-color .25s; }
.${CLS}-row[hidden] { display: none; }
.${CLS}-row[data-shown] { background: color-mix(in srgb, var(--mj-accent) 24%, transparent); scroll-margin-block: 72px; transition-duration: 0s; }
.${CLS}-row-lab {
  display: flex; align-items: center; justify-content: flex-end; gap: 4px; height: var(--mjf-field); min-width: 0;
  color: var(--mj-fg-2); border-radius: var(--mjf-r); outline: none;
}
.${CLS}-row-lab:not(:has(> .${CLS}-row-name)) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${CLS}-row-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${CLS}-row-lab[tabindex]:focus { color: var(--mj-accent); }
.${CLS}-row-drag { cursor: ew-resize; user-select: none; touch-action: pan-y; }
.${CLS}-row-drag:hover { color: var(--mj-fg); }
.${CLS}-row2 { display: flex; flex-wrap: wrap; gap: var(--mjf-gap) 4px; min-width: 0; }
.${CLS}-row2 > * { flex: 1 1 48px; min-width: 0; }
.${CLS}-row2 > .${CLS}-icon-btn { flex: none; width: 24px; height: 24px; }
.${CLS}-row2 > .${CLS}-seg { flex: 1 1 auto; min-width: max-content; }
.${CLS}-row2 > [hidden] { display: none; }
/* A list, or code: the whole width, its name above. */
.${CLS}-row:has(> :is(.mah-items, .mah-code)) { grid-template-columns: minmax(0, 1fr); }
.${CLS}-row:has(> :is(.mah-items, .mah-code)) > .${CLS}-row-lab { justify-content: flex-start; padding-left: 18px; }
.${CLS}-row > .${CLS}-row-lab:empty:has(+ :is(.mah-items, .mah-code)) { display: none; }
@container mjf (max-width: 220px) {
  .${CLS}-row { grid-template-columns: minmax(0, 1fr); padding-left: 18px; }
  .${CLS}-row > .${CLS}-row-lab { justify-content: flex-start; padding-left: 0; }
  .${CLS}-row > .${CLS}-row-lab:empty { display: none; }
}

/* Values a device has of its own. */
.${CLS}-devs { order: -1; display: inline-flex; flex: none; color: var(--mj-override); }
.${CLS}-devs-in { order: 1; margin-left: 6px; }
.${CLS}-devs svg { width: 12px; height: 12px; }
.${CLS}-dev { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 24px; padding: 0; border: 0; border-radius: 3px; background: none; color: inherit !important; cursor: pointer; }
.${CLS}-dev:hover { background: var(--mj-override-soft); }

.${CLS}-several { display: flex; flex-wrap: wrap; gap: 4px; padding-left: 18px; }
/* What the checks say. */
.${CLS}-delivery { padding-left: 18px; }
.${CLS}-src-note { display: none; align-items: center; gap: 6px; color: var(--mj-fg-2); line-height: 16px; min-height: 22px; cursor: default; }
.${CLS}-src-note[data-level] { display: flex; }
.${CLS}-src-note[data-level="warn"] svg { color: var(--mj-override); }
.${CLS}-src-note[data-level="info"] svg { color: var(--mj-fg-3); }
`;
