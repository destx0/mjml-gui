/** Styles of what only .mah blocks have in the Design panel. */
import { CLS } from '../../../inspector/fields';
import { CONDITIONS_CSS } from '../conditions';

export const MAH_PANEL_CSS = `
${CONDITIONS_CSS}
.mah-chips { display: flex; flex-wrap: wrap; gap: 3px; padding: 2px 0 3px; }
.mah-chips:empty { display: none; }
.mah-chip { display: inline-flex; align-items: center; gap: 2px; font: 500 12px/18px var(--mj-mono, ui-monospace, monospace); padding: 0 2px 0 6px; border-radius: 4px; background: var(--mj-bg-3, rgba(127,127,127,.15)); color: var(--mj-fg); }
.mah-chip button { border: 0; background: none; color: inherit; opacity: .6; cursor: pointer; padding: 0 3px; font-size: 13px; line-height: 1; }
.mah-chip button:hover { opacity: 1; }
.mah-chip[data-some] { background: none; box-shadow: inset 0 0 0 1px var(--mj-line-2); }
.mah-chip button.mah-chip-give { font: inherit; padding: 0; opacity: 1; }
.mah-chip button.mah-chip-n { min-width: 16px; height: 16px; margin-left: 3px; padding: 0 4px; border-radius: 3px; font: 600 10.5px/16px var(--mj-font); font-variant-numeric: tabular-nums; opacity: 1; color: var(--mj-fg-2); }
.mah-chip button.mah-chip-n:hover, .mah-chip button.mah-chip-n[aria-pressed="true"] { background: var(--mj-magenta, #d699b6); color: var(--mj-bg); }
.mah-code { width: 100%; box-sizing: border-box; min-height: 56px; resize: vertical; font: 12px/1.5 var(--mj-mono, ui-monospace, monospace); background: var(--mj-bg-2, transparent); color: var(--mj-fg); border: 1px solid var(--mj-border, rgba(127,127,127,.3)); border-radius: 6px; padding: 6px 8px; }
.mah-path { flex: 1; min-width: 0; font-size: 12px; line-height: 24px; color: var(--mj-fg-2, inherit); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mah-warn { padding: 4px 4px 4px 18px; font-size: 12px; color: var(--mj-override, #e69875); }
.mah-part-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; min-height: 28px; padding: 4px 8px 4px 9px; border-bottom: 1px solid var(--mj-line); }
.mah-part-line > .${CLS}-link { margin: 0; }
.${CLS}-link.mah-part-prop { padding: 1px 6px; border-radius: 4px; background: var(--mj-bg-3); font: 500 11.5px/16px var(--mj-mono) !important; }
.mah-attrs { display: grid; gap: 2px; }
.mah-attrs > .${CLS}-row { grid-template-columns: var(--mjf-lab) minmax(0, 1fr) 24px; column-gap: 4px; }
.mah-attrs .${CLS}-row-lab { display: block; line-height: var(--mjf-field); text-align: right; overflow: hidden; text-overflow: ellipsis; }
.mah-attrs > .${CLS}-input { margin-left: calc(var(--mjf-lab) + 4px); margin-right: 28px; }
.mah-field-wrap { display: flex; align-items: center; gap: 2px; width: 100%; min-width: 0; }
.mah-field-wrap > :first-child { flex: 1; min-width: 0; }
.mah-slot-list { display: flex; flex-wrap: wrap; gap: 4px; }
.mah-slot-hint { line-height: 1.45; color: var(--mj-fg-2, inherit); margin: 0 4px 6px 18px; }
.mah-token-pop { flex-flow: column nowrap; width: 200px; max-height: 260px; overflow: auto; gap: 2px; padding: 5px; }
.mah-tok-item {
  display: flex; align-items: center; flex: none; gap: 7px; width: 100%; padding: 4px 6px; border: 0; border-radius: 5px;
  background: none; color: var(--mj-fg); cursor: pointer; text-align: left; font: 12px/1.3 var(--mj-font, sans-serif);
}
.mah-tok-item:hover { background: var(--mj-hover, rgba(255,255,255,.08)); }
.mah-tok-item[aria-pressed="true"] { background: var(--mj-accent-soft, rgba(127,187,179,.18)); }
.mah-tok-sw {
  width: 14px; height: 14px; border-radius: 4px; flex: none;
  background: linear-gradient(var(--sw), var(--sw)), repeating-conic-gradient(#d9d9d9 0 25%, #fff 0 50%) 0 0 / 6px 6px;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.2);
}
.mah-tok-name { font-family: var(--mj-mono, ui-monospace, monospace); font-weight: 500; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mah-tok-val { font-family: var(--mj-mono, ui-monospace, monospace); font-size: 11px; color: var(--mj-fg-3, #888); flex: none; }
.mah-style-pop {
  position: fixed; z-index: 1000; width: 250px; max-height: 320px; display: flex; flex-direction: column;
  background: var(--mj-bg-1, var(--mj-bg)); color: var(--mj-fg); border-radius: 9px; padding: 6px; box-sizing: border-box;
  box-shadow: 0 8px 28px rgba(0,0,0,.38), 0 0 0 1px var(--mj-line, rgba(255,255,255,.08));
}
.mah-style-search {
  width: 100%; height: 26px; padding: 0 8px; margin-bottom: 6px; box-sizing: border-box;
  border: 1px solid var(--mj-line-2, rgba(255,255,255,.12)); border-radius: 5px;
  background: var(--mj-input, rgba(0,0,0,.2)); color: var(--mj-fg); font: 12px var(--mj-font, sans-serif); outline: none;
}
.mah-style-search:focus { border-color: var(--mj-accent); }
.mah-style-list { overflow: auto; flex: 1; display: flex; flex-direction: column; gap: 1px; }
.mah-style-group { padding: 6px 6px 2px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .05em; color: var(--mj-fg-3, #888); }
.mah-style-item {
  display: flex; align-items: center; gap: 6px; width: 100%; padding: 4px 6px; border: 0; border-radius: 5px;
  background: none; color: var(--mj-fg); cursor: pointer; text-align: left; font: 12px/1.3 var(--mj-font, sans-serif);
}
.mah-style-item:hover { background: var(--mj-hover, rgba(255,255,255,.08)); }
.mah-style-item[aria-pressed="true"] { background: var(--mj-accent-soft, rgba(127,187,179,.18)); }
.mah-style-check { width: 12px; text-align: center; color: var(--mj-accent); font-weight: 700; flex: none; }
.mah-style-name { font-family: var(--mj-mono, ui-monospace, monospace); font-weight: 500; flex: none; }
.mah-style-meta { font-size: 11px; color: var(--mj-fg-3, #888); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; text-align: right; }
.mah-style-empty { padding: 12px 6px; text-align: center; color: var(--mj-fg-3, #888); font-size: 12px; }
`;
