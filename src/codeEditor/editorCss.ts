/**
 * Styles of the code editor's own parts, the same in the project's code view
 * and in Studio: the header of the blocks you're inside (stickyHeader.ts),
 * bookmarks and section marks, the Layers and Search views.
 */
const STYLE_ATTR = 'data-mhw-editor';

const CSS = `
.mhw-outline, .mhw-search { box-sizing: border-box; font: 12px/1.35 var(--mj-font, Inter, ui-sans-serif, system-ui, sans-serif); text-align: left; }
.mhw-outline *, .mhw-search *, .mhw-sticky, .mhw-sticky * { box-sizing: border-box; }
.mhw-outline svg, .mhw-search svg { width: 14px; height: 14px; flex: none; display: inline-block; }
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
.mhw-btn-xs { height: 22px; padding: 0 6px; font-size: 12px; }
.mhw-btn-xs.mhw-btn-icon { width: 22px; padding: 0; }
.mhw-outline { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; }
.mhw-outline[hidden] { display: none; }
.mhw-outline-head { flex: none; display: flex; align-items: center; gap: 2px; padding: 6px 6px 4px 8px; }
.mhw-outline-filter {
  flex: 1; min-width: 0; height: 24px; padding: 0 8px;
  border: 1px solid var(--mj-line); border-radius: 6px; background: var(--mj-bg);
  color: var(--mj-fg); font: 12px var(--mj-font); outline: none;
}
.mhw-outline-filter:focus { border-color: var(--mj-accent); }
.mhw-outline-list { flex: 1; min-height: 0; overflow: auto; padding: 2px 4px 10px; }
.mhw-outline-empty { padding: 14px 12px; color: var(--mj-fg-3); font-size: 12px; }
.mhw-outline-empty[hidden] { display: none; }
.mhw-ol-row {
  position: relative; display: flex; align-items: center; gap: 4px; height: 24px;
  padding: 0 4px 0 calc(var(--depth) * 12px + 2px); border-radius: 5px;
  font-size: 12px; color: var(--mj-fg-2); cursor: pointer; white-space: nowrap;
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
.mhw-ol-row[data-kind="mso"] .mhw-ol-label { font-family: var(--mj-mono, ui-monospace, monospace); font-size: 12px; }
.mhw-ol-label { flex: 0 1 auto; min-width: 24px; overflow: hidden; text-overflow: ellipsis; }
.mhw-ol-detail { flex: 0 100 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--mj-fg-3); font-size: 11px; }
.mhw-ol-fold {
  flex: none; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: none;
  color: var(--mj-fg-3); display: none; align-items: center; justify-content: center; cursor: pointer;
}
.mhw-ol-fold svg { width: 11px; height: 11px; }
.mhw-ol-row:hover .mhw-ol-fold { display: inline-flex; }
.mhw-ol-fold:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-inspect-tag { background: color-mix(in srgb, var(--mj-warn) 24%, transparent); }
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
.mhw-sticky-line { flex: none; width: 42px; text-align: right; color: var(--mj-fg-3); font-size: 12px; }
.mhw-sticky-text { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; padding-left: calc(var(--depth) * 10px); }
.mhw-sticky-detail { flex: 0 100 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--mj-fg-3); font: 11px var(--mj-font); }
.mhw-sticky-row[data-kind="if"] .mhw-sticky-text, .mhw-sticky-row[data-kind="branch"] .mhw-sticky-text,
.mhw-sticky-row[data-kind="loop"] .mhw-sticky-text, .mhw-sticky-row[data-kind="velocity"] .mhw-sticky-text { color: var(--mj-magenta); }
.mhw-sticky-row[data-kind="mso"] .mhw-sticky-text { color: var(--mj-blue); }
.mhw-sticky-row[data-kind="section"] .mhw-sticky-text, .mhw-sticky-row[data-kind="region"] .mhw-sticky-text { font-family: var(--mj-font); }
.mhw-sticky-shadow { position: absolute; left: 0; right: 0; bottom: -7px; height: 6px; pointer-events: none; background: linear-gradient(rgba(0,0,0,.18), transparent); }
.monaco-editor .mhw-section-open { background: color-mix(in srgb, var(--mj-accent) 9%, transparent); box-shadow: inset 0 1px 0 color-mix(in srgb, var(--mj-accent) 55%, transparent); }
.monaco-editor .mhw-section-close { background: color-mix(in srgb, var(--mj-accent) 6%, transparent); box-shadow: inset 0 -1px 0 color-mix(in srgb, var(--mj-accent) 40%, transparent); }
.monaco-editor .mah-changed-line { font-weight: 700; }
.monaco-editor .mah-changed-line-added { color: var(--mj-success) !important; }
.monaco-editor .mah-changed-line-modified { color: var(--mj-warn) !important; }
.monaco-editor .mah-changed-line-deleted { color: var(--mj-danger) !important; text-decoration: underline 2px; text-underline-offset: 2px; }
.mhw-pin-glyph {
  background: var(--mj-accent);
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 2.5h7v11L8 10.8l-3.5 2.7z'/%3E%3C/svg%3E") center / 12px 12px no-repeat;
          mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 2.5h7v11L8 10.8l-3.5 2.7z'/%3E%3C/svg%3E") center / 12px 12px no-repeat;
}
.mhw-pins { flex: none; max-height: 40%; display: flex; flex-direction: column; border-bottom: 1px solid var(--mj-line); padding-bottom: 4px; }
.mhw-pins[hidden] { display: none; }
.mhw-pins-head { padding: 6px 10px 2px; font-size: 11px; color: var(--mj-fg-3); text-transform: uppercase; letter-spacing: .04em; }
.mhw-pins-list { overflow: auto; padding: 0 4px; }
.mhw-pins-file { padding: 6px 6px 2px; font-size: 11px; color: var(--mj-fg-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mhw-pins-row {
  display: flex; align-items: center; gap: 6px; height: 22px; padding: 0 4px 0 6px; border-radius: 5px;
  font-size: 12px; color: var(--mj-fg-2); cursor: pointer; white-space: nowrap; outline: none;
}
.mhw-pins-row:hover, .mhw-pins-row:focus-visible { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-pins-line { flex: none; min-width: 26px; text-align: right; color: var(--mj-accent); font-variant-numeric: tabular-nums; font-size: 11px; }
.mhw-pins-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font: 12px var(--mj-mono, ui-monospace, monospace); }
.mhw-pins-x { display: none; flex: none; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 4px; background: none; color: var(--mj-fg-3); cursor: pointer; }
.mhw-pins-row:hover .mhw-pins-x, .mhw-pins-row:focus-visible .mhw-pins-x { display: inline-block; }
.mhw-pins-x:hover { background: var(--mj-hover); color: var(--mj-fg); }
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
.mhw-search-input { flex: 1; min-width: 0; height: 100%; padding: 0 8px; border: 0; background: none; color: var(--mj-fg); font: 12px var(--mj-font); outline: none; }
.mhw-search-opt {
  flex: none; height: 20px; min-width: 22px; padding: 0 4px; border: 0; border-radius: 4px; background: none;
  color: var(--mj-fg-3); font: 600 11px var(--mj-mono, ui-monospace, monospace); cursor: pointer;
}
.mhw-search-opt:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-search-opt[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.mhw-search-replall {
  flex: none; height: 26px; margin-left: 4px; padding: 0 8px; border: 1px solid var(--mj-line); border-radius: 6px;
  background: var(--mj-bg); color: var(--mj-fg-2); font: 12px var(--mj-font); cursor: pointer; white-space: nowrap;
}
.mhw-search-replall:hover { color: var(--mj-fg); background: var(--mj-hover); }
.mhw-search-replall.is-armed { border-color: var(--mj-warn); color: var(--mj-warn); }
.mhw-search-summary { flex: none; padding: 6px 12px 4px 26px; font-size: 11px; color: var(--mj-fg-3); min-height: 14px; }
.mhw-search-summary.is-error { color: var(--mj-danger); }
.mhw-search-list { flex: 1; min-height: 0; overflow: auto; padding: 0 4px 8px; }
.mhw-search-file {
  display: flex; align-items: center; gap: 5px; height: 22px; padding: 0 4px; border-radius: 5px;
  font-size: 12px; color: var(--mj-fg); cursor: pointer; white-space: nowrap;
}
.mhw-search-file:hover { background: var(--mj-hover); }
.mhw-search-ftwist { flex: none; color: var(--mj-fg-3); transition: transform .12s ease-out; }
.mhw-search-file[aria-expanded="true"] .mhw-search-ftwist { transform: rotate(90deg); }
.mhw-search-fname { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.mhw-search-fdir { flex: 0 100 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--mj-fg-3); font-size: 11px; }
.mhw-search-fcount { margin-left: auto; flex: none; padding: 0 6px; border-radius: 8px; background: var(--mj-bg-3); color: var(--mj-fg-2); font-size: 11px; line-height: 15px; font-variant-numeric: tabular-nums; }
.mhw-search-frepl { display: none; flex: none; height: 18px; padding: 0 6px; border: 0; border-radius: 4px; background: var(--mj-bg-3); color: var(--mj-fg-2); font: 11px var(--mj-font); cursor: pointer; }
.mhw-search-file:hover .mhw-search-frepl { display: inline-block; }
.mhw-search-frepl:hover { color: var(--mj-fg); }
.mhw-search-hit {
  display: flex; align-items: baseline; gap: 6px; padding: 2px 4px 2px 20px; border-radius: 5px; cursor: pointer;
  font: 12px/16px var(--mj-mono, ui-monospace, monospace); color: var(--mj-fg-2); white-space: nowrap; outline: none;
}
.mhw-search-hit:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mhw-search-ln { flex: none; min-width: 26px; text-align: right; color: var(--mj-fg-3); font-size: 11px; font-variant-numeric: tabular-nums; }
.mhw-search-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.mhw-search-text mark { background: color-mix(in srgb, var(--mj-warn) 30%, transparent); color: var(--mj-fg); border-radius: 2px; }
.mhw-search-more { padding: 2px 4px 4px 52px; font-size: 11px; color: var(--mj-fg-3); }
.mhw-search-foot { flex: none; display: flex; flex-direction: column; gap: 4px; padding: 8px; border-top: 1px solid var(--mj-line); }
.mhw-search-batch {
  height: 26px; padding: 0 8px; border: 1px solid var(--mj-line); border-radius: 6px; background: var(--mj-bg);
  color: var(--mj-fg-2); font: 12px var(--mj-font); cursor: pointer; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.mhw-search-batch:hover:not(:disabled) { color: var(--mj-fg); background: var(--mj-hover); }
.mhw-search-batch:disabled { opacity: .5; cursor: default; }
`;

export function ensureEditorCss(): void {
  if (typeof document === 'undefined' || document.head.querySelector(`style[${STYLE_ATTR}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = CSS;
  document.head.appendChild(style);
}
