/** Styles of what only .mah blocks have in the Design panel. */
import { CLS } from '../../../inspector/fields';
import { CONDITIONS_CSS } from '../conditions';

export const MAH_PANEL_CSS = `
${CONDITIONS_CSS}
.mah-chips { display: flex; flex-wrap: wrap; gap: 3px; padding: 2px 0 3px; }
.mah-chips:empty { display: none; }
.mah-chip { display: inline-flex; align-items: center; gap: 2px; font: 500 12px/18px var(--mj-mono, ui-monospace, monospace); padding: 0 2px 0 6px; border-radius: var(--ds-r-in); background: var(--mj-bg-3, rgba(127,127,127,.15)); color: var(--mj-fg); }
.mah-chip button { border: 0; background: none; color: var(--mj-fg-2); cursor: pointer; padding: 0 3px; font-size: 13px; line-height: 1; }
.mah-chip button:hover { color: var(--mj-fg); }
.mah-chip[data-some] { background: none; box-shadow: inset 0 0 0 1px var(--mj-line-2); }
.mah-chip button.mah-chip-give { font: inherit; padding: 0; color: inherit; }
.mah-chip button.mah-chip-n { min-width: 16px; height: 16px; margin-left: 3px; padding: 0 4px; border-radius: var(--ds-r-in); font: 600 11px/16px var(--mj-font-ui); font-variant-numeric: tabular-nums; color: var(--mj-fg-2); }
.mah-chip button.mah-chip-n:hover, .mah-chip button.mah-chip-n[aria-pressed="true"] { background: var(--mj-magenta, #d699b6); color: var(--mj-bg); }
.mah-code { width: 100%; box-sizing: border-box; min-height: 56px; resize: vertical; font: 12px/1.5 var(--mj-mono, ui-monospace, monospace); color: var(--mj-fg); padding: 6px 8px; }
.mah-path { flex: 1; min-width: 0; font-size: 12px; line-height: 24px; color: var(--mj-fg-2, inherit); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mah-warn { padding: 4px 4px 4px 18px; font-size: 12px; color: var(--mj-override, #e69875); }
.mah-part-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-height: 28px; padding: 4px 8px 4px 9px; border-bottom: 1px solid var(--mj-line); }
.mah-part-line > .${CLS}-link { margin: 0; }
.${CLS}-link.mah-part-prop { padding: 1px 6px; border-radius: var(--ds-r-in); background: var(--mj-bg-3); font: 500 12px/16px var(--mj-mono) !important; }
.mah-attrs { display: grid; gap: 2px; }
.mah-attrs > .${CLS}-row { grid-template-columns: var(--mjf-lab) minmax(0, 1fr) 24px; column-gap: 4px; }
.mah-attrs .${CLS}-row-lab { display: block; line-height: var(--mjf-field); text-align: right; overflow: hidden; text-overflow: ellipsis; }
.mah-attrs > .${CLS}-input { margin-left: calc(var(--mjf-lab) + 4px); margin-right: 28px; }
.mah-field-wrap { display: flex; align-items: center; gap: 2px; width: 100%; min-width: 0; }
.mah-field-wrap > :first-child { flex: 1; min-width: 0; }
.mah-slot-list { display: flex; flex-wrap: wrap; gap: 4px; }
.mah-slot-hint { line-height: 1.45; color: var(--mj-fg-2, inherit); margin: 0 4px 6px 18px; }
.mah-part-pop { --mjf-field: var(--ds-field-h); --mjf-gap: 2px; --mjf-r: var(--ds-r-ctl); --mjf-lab: 26%; display: flex; flex-direction: column; gap: 4px; position: fixed; z-index: 40; width: 280px; max-height: calc(100vh - 16px); overflow-y: auto; padding: 8px 10px; font: 12px/1.4 var(--mj-font-ui, system-ui, sans-serif); color: var(--mj-fg); animation: mj-pop var(--mj-mid, .18s) var(--mj-ease, ease-out); }
.mah-part-pop *, .mah-part-pop *::before, .mah-part-pop *::after { box-sizing: border-box; }
:where(.mah-part-pop) button { font: inherit; color: inherit; }
.mah-part-pop svg { width: 14px; height: 14px; flex: none; }
.mah-token-pop { flex-flow: column nowrap; width: 200px; max-height: 260px; overflow: auto; gap: 2px; padding: 5px; }
.mah-tok-item {
  display: flex; align-items: center; flex: none; gap: 7px; width: 100%; padding: 4px 6px; border: 0; border-radius: var(--ds-r-ctl);
  background: none; color: var(--mj-fg); cursor: pointer; text-align: left; font: 12px/1.3 var(--mj-font-ui, sans-serif);
}
.mah-tok-item:hover { background: var(--ds-row-hover); }
.mah-tok-item[aria-pressed="true"] { background: var(--ds-row-on); color: var(--ds-row-on-ink); box-shadow: var(--ds-row-on-shadow); }
.mah-tok-sw {
  width: 14px; height: 14px; border-radius: var(--ds-r-in); flex: none;
  background: linear-gradient(var(--sw), var(--sw)), repeating-conic-gradient(#d9d9d9 0 25%, #fff 0 50%) 0 0 / 6px 6px;
  box-shadow: inset 0 0 0 1px var(--mj-line-2);
}
.mah-tok-name { font-family: var(--mj-mono, ui-monospace, monospace); font-weight: 500; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mah-tok-val { font-family: var(--mj-mono, ui-monospace, monospace); font-size: 11px; color: var(--mj-fg-3, #888); flex: none; }
.mah-style-pop {
  position: fixed; z-index: 1000; width: 250px; max-height: 320px; display: flex; flex-direction: column;
  padding: 6px; box-sizing: border-box;
}
.mah-style-search {
  flex: none; width: 100%; height: var(--ds-ctl); padding: 0 8px; margin-bottom: 6px; box-sizing: border-box; color: var(--mj-fg); font: 12px var(--mj-font-ui, sans-serif);
}
.mah-style-list { overflow: auto; flex: 1; display: flex; flex-direction: column; gap: 1px; }
.mah-style-group { padding: 6px 6px 2px; }
.mah-style-item {
  display: flex; align-items: center; gap: 6px; width: 100%; padding: 4px 6px; border: 0; border-radius: var(--ds-r-ctl);
  background: none; color: var(--mj-fg); cursor: pointer; text-align: left; font: 12px/1.3 var(--mj-font-ui, sans-serif);
}
.mah-style-item:hover { background: var(--ds-row-hover); }
.mah-style-item[aria-pressed="true"] { background: var(--ds-row-on); color: var(--ds-row-on-ink); box-shadow: var(--ds-row-on-shadow); }
.mah-style-check { width: 12px; text-align: center; color: var(--mj-accent); font-weight: 700; flex: none; }
.mah-style-name { font-family: var(--mj-mono, ui-monospace, monospace); font-weight: 500; flex: none; }
.mah-style-meta { font-size: 11px; color: var(--mj-fg-3, #888); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; text-align: right; }
.mah-style-empty { padding: 12px 6px; text-align: center; color: var(--mj-fg-3, #888); font-size: 12px; }
`;
