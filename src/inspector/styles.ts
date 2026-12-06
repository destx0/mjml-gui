/** Design panel + shell panels CSS (Figma-like, theme tokens from ui/theme.ts). */
const C = 'mjf';

export const INSPECTOR_CSS = `
.${C}-panel {
  position: absolute; inset: 0; display: flex; flex-direction: column;
  font: 11px/16px var(--mj-font); color: var(--mj-fg); background: var(--mj-bg); user-select: none;
}
.${C}-panel *, .${C}-panel *::before, .${C}-panel *::after { box-sizing: border-box; }
.${C}-panel button { font: inherit; color: inherit; }
.${C}-panel svg { width: 16px; height: 16px; flex: none; }
.${C}-scroll { flex: 1; overflow-y: auto; overflow-x: hidden; padding-bottom: 32px; }

/* ---------- header ---------- */
.${C}-head {
  display: grid; grid-template-columns: 1fr auto; align-items: center; row-gap: 0;
  padding: 10px 8px 8px 16px; border-bottom: 1px solid var(--mj-line);
}
.${C}-head-title { display: flex; align-items: center; gap: 8px; min-width: 0; font-weight: 600; font-size: 12px; }
.${C}-head-ico { display: inline-flex; color: var(--mj-accent); }
.${C}-head-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${C}-head-type { grid-column: 1 / -1; color: var(--mj-fg-3); padding-left: 24px; }
.${C}-head-actions { display: flex; gap: 2px; }
.${C}-icon-btn {
  display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0;
  border: 0; border-radius: 5px; background: none; color: var(--mj-fg-2); cursor: pointer;
}
.${C}-icon-btn:hover:not(:disabled) { background: var(--mj-hover); color: var(--mj-fg); }
.${C}-icon-btn:disabled { opacity: 0.3; cursor: default; }
.${C}-icon-btn[aria-pressed="true"] { background: var(--mj-active); color: var(--mj-fg); }

/* ---------- device strip ---------- */
.${C}-tierbar { padding: 10px 12px; border-bottom: 1px solid var(--mj-line); display: grid; gap: 8px; }
.${C}-tierbar-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; padding: 2px; border-radius: 6px; background: var(--mj-bg-2); }
.${C}-tierbar-btn {
  position: relative; display: flex; align-items: center; justify-content: center; gap: 5px; height: 26px;
  border: 0; border-radius: 5px; background: none; color: var(--mj-fg-2); cursor: pointer; font-weight: 500;
}
.${C}-tierbar-btn svg { width: 14px; height: 14px; }
.${C}-tierbar-btn:hover { color: var(--mj-fg); }
.${C}-tierbar-btn[aria-checked="true"] { background: var(--mj-thumb, var(--mj-bg)); color: var(--mj-fg); box-shadow: 0 0 0 1px var(--mj-line), 0 1px 2px rgba(0,0,0,.12); }
.${C}-tierbar[data-tier="tablet"] .${C}-tierbar-btn[aria-checked="true"],
.${C}-tierbar[data-tier="desktop"] .${C}-tierbar-btn[aria-checked="true"] { color: var(--mj-override); }
.${C}-dot { position: absolute; top: 4px; right: 6px; width: 5px; height: 5px; border-radius: 50%; background: var(--mj-override); }
.${C}-tierbar-note { color: var(--mj-fg-2); line-height: 15px; }
.${C}-tierbar-note b { color: var(--mj-fg); font-weight: 600; }
.${C}-tierbar[data-tier="tablet"] .${C}-tierbar-note b, .${C}-tierbar[data-tier="desktop"] .${C}-tierbar-note b { color: var(--mj-override); }
.${C}-tierbar-head { display: flex; align-items: center; gap: 6px; font-weight: 600; color: var(--mj-fg); }
.${C}-tierbar-head svg { width: 14px; height: 14px; color: var(--mj-fg-2); }
.${C}-tierbar[data-tier="tablet"] .${C}-tierbar-head, .${C}-tierbar[data-tier="desktop"] .${C}-tierbar-head,
.${C}-tierbar[data-tier="tablet"] .${C}-tierbar-head svg, .${C}-tierbar[data-tier="desktop"] .${C}-tierbar-head svg { color: var(--mj-override); }
.${C}-tierbar-warn {
  display: grid; grid-template-columns: 14px 1fr; gap: 6px; padding: 6px 8px; border-radius: 5px;
  background: color-mix(in srgb, var(--mj-override) 12%, transparent); color: var(--mj-fg-2); line-height: 15px;
}
.${C}-tierbar-warn svg { width: 14px; height: 14px; color: var(--mj-override); margin-top: 1px; }
.${C}-tierbar-warn b { color: var(--mj-fg); font-weight: 600; }
.${C}-tierbar-actions { display: flex; flex-wrap: wrap; gap: 4px 12px; }
.${C}-tierbar-actions .${C}-link { margin-left: 0; }
.${C}-link { border: 0; background: none; padding: 0; margin-left: 6px; color: var(--mj-accent); cursor: pointer; font-weight: 500; }
.${C}-link:hover { text-decoration: underline; }

/* ---------- sections ---------- */
.${C}-sec { border-bottom: 1px solid var(--mj-line); padding: 12px 0 10px; }
.${C}-sec-head { display: flex; align-items: center; justify-content: space-between; padding: 0 12px 0 16px; height: 24px; margin-bottom: 4px; }
.${C}-sec-title { display: flex; align-items: center; gap: 6px; font-weight: 600; }
.${C}-sec-title svg { width: 14px; height: 14px; color: var(--mj-fg-3); }
.${C}-sec-body { display: grid; gap: 6px; padding: 0 12px 0 16px; }
.${C}-sec-collapsible .${C}-sec-head { cursor: pointer; margin-bottom: 0; }
.${C}-sec-collapsible .${C}-sec-body { display: none; margin-top: 6px; }
.${C}-sec-collapsible[data-open] .${C}-sec-body { display: grid; }
.${C}-sec-chev { color: var(--mj-fg-3); transform: rotate(-90deg); transition: transform .12s; display: inline-flex; }
.${C}-sec-collapsible[data-open] .${C}-sec-chev { transform: none; }
.${C}-sec-card { background: linear-gradient(var(--mj-accent-soft), transparent 64px); }
.${C}-sec-card .${C}-sec-title svg { color: var(--mj-accent); }

.${C}-row { display: grid; grid-template-columns: 64px minmax(0, 1fr); align-items: center; gap: 8px; min-height: 28px; }
.${C}-row[hidden] { display: none; }
.${C}-row-lab { color: var(--mj-fg-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.${C}-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; min-width: 0; }
.${C}-row2[data-top] { grid-template-columns: 1fr; }
.${C}-note { color: var(--mj-fg-3); padding: 2px 0; }
.${C}-note[hidden] { display: none; }

/* ---------- inputs ---------- */
.${C}-input {
  position: relative; display: flex; align-items: center; height: 28px; min-width: 0;
  border-radius: 5px; background: var(--mj-input); border: 1px solid transparent; cursor: text;
}
.${C}-input:hover { border-color: var(--mj-line-2); }
.${C}-input:focus-within { border-color: var(--mj-accent); background: var(--mj-bg); }
.${C}-input input, .${C}-input select {
  flex: 1; min-width: 0; height: 100%; padding: 0 6px; border: 0; outline: 0; background: none;
  color: var(--mj-fg); font: inherit; font-variant-numeric: tabular-nums;
}
.${C}-input input::placeholder { color: var(--mj-fg-3); }
.${C}-input select { appearance: none; -webkit-appearance: none; cursor: pointer; padding-right: 22px; }
.${C}-input select option { color: initial; background: initial; }
.${C}-area { height: auto; align-items: stretch; }
.${C}-area textarea {
  flex: 1; min-width: 0; padding: 6px; border: 0; outline: 0; background: none; resize: vertical; min-height: 44px;
  color: var(--mj-fg); font: inherit; line-height: 16px;
}
.${C}-area textarea::placeholder { color: var(--mj-fg-3); }
.${C}-row:has(> .${C}-area) { align-items: start; }
.${C}-row:has(> .${C}-area) > .${C}-row-lab { padding-top: 6px; }
.${C}-row-hint { min-height: 0; margin-top: -4px; }
.${C}-row-hint > .${C}-field-hint { grid-column: 2; }
.${C}-field-hint { color: var(--mj-fg-3); line-height: 15px; }
.${C}-mono { font-family: var(--mj-mono) !important; font-size: 10.5px !important; }
.${C}-lab {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 24px; height: 100%;
  color: var(--mj-fg-3); cursor: ew-resize; font-weight: 500;
}
.${C}-lab svg { width: 14px; height: 14px; }
.${C}-lab-static { cursor: default; }
.${C}-lab:empty { display: none; }
.${C}-lab + input { padding-left: 0; }
.${C}-unit { flex: none; padding-right: 6px; color: var(--mj-fg-3); font-size: 10px; }
.${C}-chev { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); display: inline-flex; color: var(--mj-fg-3); pointer-events: none; }
.${C}-chev svg { width: 14px; height: 14px; }
.${C}-row2 > .${C}-full, .${C}-sec-body > .${C}-full { grid-column: 1 / -1; }
html.mjf-scrubbing, html.mjf-scrubbing * { cursor: ew-resize !important; user-select: none !important; }
html.mjf-scrubbing iframe { pointer-events: none !important; }

/* tier states */
.${C}-reset {
  display: none; flex: none; align-items: center; justify-content: center; width: 20px; height: 20px; margin-right: 3px;
  border: 0; border-radius: 4px; background: none; color: var(--mj-override); cursor: pointer; padding: 0;
}
.${C}-reset svg { width: 12px; height: 12px; }
.${C}-reset:hover { background: var(--mj-override-soft); }
[data-overridden] > .${C}-reset { display: inline-flex; }
/* An override reads in the value itself: value, unit and field icon take the
   override color, and the reset button sits where the unit ends. */
.${C}-input[data-overridden] :is(input, select, .${C}-lab, .${C}-unit),
.${C}-box[data-overridden] .${C}-input :is(input, .${C}-lab, .${C}-unit) { color: var(--mj-override); }
.${C}-input[data-inherited] input::placeholder { color: var(--mj-fg-2); }

/* segmented */
.${C}-seg { display: flex; gap: 1px; padding: 2px; border-radius: 5px; background: var(--mj-input); min-width: 0; align-items: center; }
.${C}-seg-btn {
  flex: 1; display: inline-flex; align-items: center; justify-content: center; height: 24px; min-width: 24px; padding: 0 4px;
  border: 0; border-radius: 4px; background: none; color: var(--mj-fg-2); cursor: pointer; white-space: nowrap;
}
.${C}-seg-btn svg { width: 15px; height: 15px; }
.${C}-seg-btn:hover { color: var(--mj-fg); }
.${C}-seg-btn[aria-checked="true"] { background: var(--mj-thumb, var(--mj-bg)); color: var(--mj-fg); box-shadow: 0 0 0 1px var(--mj-line), 0 1px 1px rgba(0,0,0,.12); }
.${C}-seg[data-overridden] .${C}-seg-btn[aria-checked="true"] { color: var(--mj-override); }
.${C}-decos { display: flex; gap: 6px; }
.${C}-decos .${C}-seg { flex: none; }

/* color */
.${C}-color { gap: 0; padding-left: 4px; }
.${C}-swatch {
  position: relative; flex: none; width: 18px; height: 18px; border-radius: 4px; overflow: hidden; cursor: pointer;
  background: linear-gradient(var(--sw, transparent), var(--sw, transparent)), repeating-conic-gradient(#d9d9d9 0 25%, #fff 0 50%) 0 0 / 8px 8px;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.12);
}
.${C}-swatch input { position: absolute; inset: -4px; width: calc(100% + 8px); height: calc(100% + 8px); opacity: 0; cursor: pointer; border: 0; padding: 0; }
.${C}-color > input[type="text"] { text-transform: none; }
.${C}-color-lab { color: var(--mj-fg-3); padding-right: 6px; }
.${C}-clear { display: none; width: 22px; height: 22px; border: 0; background: none; color: var(--mj-fg-3); cursor: pointer; padding: 0; border-radius: 4px; align-items: center; justify-content: center; }
.${C}-clear svg { width: 14px; height: 14px; }
.${C}-color:hover .${C}-clear { display: inline-flex; }
.${C}-color[data-empty] .${C}-clear { display: none !important; }
.${C}-clear:hover { background: var(--mj-hover); color: var(--mj-fg); }

/* toggle */
.${C}-toggle { display: flex; align-items: center; gap: 8px; height: 28px; cursor: pointer; }
.${C}-toggle input { position: absolute; opacity: 0; pointer-events: none; }
.${C}-switch { position: relative; width: 28px; height: 16px; border-radius: 8px; background: var(--mj-bg-3); transition: background .15s; flex: none; }
.${C}-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform .15s; }
.${C}-toggle input:checked + .${C}-switch { background: var(--mj-accent); }
.${C}-toggle input:checked + .${C}-switch::after { transform: translateX(12px); }
.${C}-toggle input:focus-visible + .${C}-switch { outline: 2px solid var(--mj-accent); outline-offset: 2px; }

/* box (padding) */
.${C}-box { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; align-items: start; }
.${C}-box-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.${C}-box-mode { width: 28px; height: 28px; }

/* border */
.${C}-border { display: grid; gap: 6px; position: relative; }
.${C}-border > .${C}-reset { position: absolute; right: -2px; top: -22px; }

/* image */
.${C}-img { display: flex; align-items: center; gap: 8px; }
.${C}-thumb {
  flex: none; width: 32px; height: 32px; border: 0; padding: 0; border-radius: 4px; cursor: pointer;
  background: var(--mj-bg-2) center / cover no-repeat; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08);
}
.${C}-thumb-lg { width: 56px; height: 40px; border-radius: 5px; }
.${C}-thumb:hover { box-shadow: inset 0 0 0 2px var(--mj-accent); }
.${C}-btn {
  height: 28px; padding: 0 10px; border: 0; border-radius: 5px; background: var(--mj-bg-2); color: var(--mj-fg);
  cursor: pointer; font-weight: 500;
}
.${C}-btn:hover { background: var(--mj-bg-3); }

/* icon size: slider + number + per-device chips */
.${C}-size { display: grid; grid-template-columns: minmax(0, 1fr) 64px; gap: 8px; align-items: center; }
.${C}-size-input input { text-align: left; }
.${C}-slider { -webkit-appearance: none; appearance: none; width: 100%; height: 16px; background: none; margin: 0; cursor: pointer; }
.${C}-slider::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(90deg, var(--mj-accent) var(--fill, 0%), var(--mj-bg-3) var(--fill, 0%)); }
.${C}-slider::-moz-range-track { height: 4px; border-radius: 2px; background: linear-gradient(90deg, var(--mj-accent) var(--fill, 0%), var(--mj-bg-3) var(--fill, 0%)); }
.${C}-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; margin-top: -5px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.2), 0 1px 3px rgba(0,0,0,.25); }
.${C}-slider::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.2), 0 1px 3px rgba(0,0,0,.25); }
.${C}-tiers { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.${C}-tier-chip {
  display: flex; align-items: center; height: 26px; border-radius: 5px; background: var(--mj-input);
  border: 1px solid transparent; cursor: text; min-width: 0;
}
.${C}-tier-chip:focus-within { border-color: var(--mj-accent); background: var(--mj-bg); }
.${C}-tier-chip[data-current] { border-color: var(--mj-accent-soft-2); }
.${C}-tier-ico { display: inline-flex; width: 22px; justify-content: center; color: var(--mj-fg-3); flex: none; }
.${C}-tier-ico svg { width: 13px; height: 13px; }
.${C}-tier-chip input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: var(--mj-fg); font: inherit; padding: 0 4px 0 0; font-variant-numeric: tabular-nums; }
.${C}-tier-chip input::placeholder { color: var(--mj-fg-3); }
.${C}-tier-tag { margin-left: 4px; padding: 0 4px; border-radius: 3px; background: var(--mj-bg-2); color: var(--mj-fg-2); font-size: 9.5px; text-transform: capitalize; }
.${C}-tier-tag[data-tier="tablet"], .${C}-tier-tag[data-tier="desktop"] { background: var(--mj-override-soft); color: var(--mj-override); }

/* traits */
.${C}-traits { display: grid; gap: 2px; }

/* empty state */
.${C}-hint { padding: 16px; color: var(--mj-fg-2); line-height: 18px; }
.${C}-hint p { margin: 0 0 8px; }
.${C}-hint b { color: var(--mj-fg); font-weight: 600; }
.${C}-hint kbd {
  display: inline-block; min-width: 16px; padding: 0 4px; border-radius: 3px; background: var(--mj-bg-2);
  border: 1px solid var(--mj-line); font: 10px/14px var(--mj-font); text-align: center; color: var(--mj-fg);
}

/* ---------- shell panels ---------- */
.mjf-panel-host { position: absolute; top: 48px; bottom: 0; z-index: 3; background: var(--mj-bg); color: var(--mj-fg); font: 11px/16px var(--mj-font); }
.mjf-left { left: 0; width: var(--mjml-left-w, 240px); border-right: 1px solid var(--mj-line); display: flex; flex-direction: column; }
.mjf-right { right: 0; width: var(--mjml-views-w, 264px); border-left: 1px solid var(--mj-line); }
.mjf-tabs { display: flex; align-items: center; gap: 2px; height: 40px; padding: 0 8px; border-bottom: 1px solid var(--mj-line); flex: none; }
.mjf-tab {
  height: 28px; padding: 0 8px; border: 0; border-radius: 5px; background: none; color: var(--mj-fg-2);
  font: 600 11px/1 var(--mj-font); cursor: pointer;
}
.mjf-tab:hover { color: var(--mj-fg); background: var(--mj-hover); }
.mjf-tab[aria-selected="true"] { color: var(--mj-fg); background: var(--mj-active); }
.mjf-tabpanel { flex: 1; min-height: 0; overflow: auto; }
.mjf-tabpanel[hidden] { display: none; }
.mjf-search { position: sticky; top: 0; z-index: 1; padding: 10px 12px 6px; background: var(--mj-bg); }
.mjf-search .${C}-input { cursor: text; }
.mjf-layers-head { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px 4px 16px; font-weight: 600; }
.mjf-empty-search { padding: 16px; color: var(--mj-fg-3); text-align: center; }
`;
