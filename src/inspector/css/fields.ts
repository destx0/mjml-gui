/** The fields: numbers, texts, choices, switches, colors, and values joined into one block. */
import { CLS } from '../fields/base';

const NUM = `.${CLS}-panel .${CLS}-num`;

export const FIELDS_CSS = `
/* ---------- one field ---------- */
.${CLS}-input {
  position: relative; display: flex; align-items: center; height: var(--mjf-field, 26px); min-width: 0; box-sizing: border-box;
  border: 0; border-radius: var(--mjf-r, 4px); background: var(--mj-input); cursor: text; transition: background-color var(--mj-fast, .12s);
}
.${CLS}-input:hover { background: var(--mj-input-hover, var(--mj-input)); }
.${CLS}-input:focus-within { background: var(--mj-bg); box-shadow: inset 0 0 0 1px var(--mj-accent); }
.${CLS}-input input, .${CLS}-input select {
  flex: 1; min-width: 0; height: 100%; padding: 0 7px; border: 0; outline: 0; background: none;
  color: var(--mj-fg); font: inherit; font-variant-numeric: tabular-nums;
}
.${CLS}-input :is(input, textarea)::placeholder { color: var(--mj-fg-3); opacity: 1; }
.${CLS}-input select { appearance: none; -webkit-appearance: none; cursor: pointer; padding-right: 22px; text-overflow: ellipsis; }
.${CLS}-input select option { color: initial; background: initial; }
.${CLS}-chev { position: absolute; right: 5px; top: 50%; translate: 0 -50%; display: inline-flex; color: var(--mj-fg-3); pointer-events: none; }
.${CLS}-chev svg { width: 14px; height: 14px; }
.${CLS}-mono { font-family: var(--mj-mono) !important; font-size: 11px !important; }
.${CLS}-lab { display: inline-flex; align-items: center; justify-content: center; flex: none; min-width: 24px; height: 100%; color: var(--mj-fg-3); }
.${CLS}-lab svg { width: 14px; height: 14px; }
.${CLS}-lab:empty { display: none; }
.${CLS}-lab + input { padding-left: 0; }
.${CLS}-unit { flex: none; padding-right: 6px; color: var(--mj-fg-2); }
.${CLS}-row2 > .${CLS}-full, .${CLS}-sec-body > .${CLS}-full { grid-column: 1 / -1; }
/* Looks like a one-line input and grows as the text wraps (no resize grip). */
.${CLS}-area { height: auto; min-height: var(--mjf-field, 26px); align-items: stretch; }
.${CLS}-area textarea {
  flex: 1; min-width: 0; box-sizing: border-box; min-height: 24px; max-height: 96px; padding: 4px 7px; border: 0; outline: 0;
  background: none; resize: none; field-sizing: content; overflow-y: auto; color: var(--mj-fg); font: inherit; line-height: 16px;
}
.${CLS}-area:has(.${CLS}-count:not(:empty)) textarea { padding-bottom: 16px; }
.${CLS}-count { position: absolute; right: 16px; bottom: 4px; color: var(--mj-fg-3); font-size: 11px; line-height: 12px; font-variant-numeric: tabular-nums; cursor: default; }
.${CLS}-count:empty { display: none; }
.${CLS}-count[data-over] { color: var(--mj-warn); }

/* ---------- numbers ---------- */
.${CLS}-num { cursor: ew-resize; touch-action: pan-y; }
.${CLS}-num:focus-within { cursor: text; }
.${CLS}-num:not(:focus-within) input { cursor: inherit; }
.${CLS}-step { display: none; }
/* In the panel: the number in the middle, arrows at its sides where there is room. */
${NUM} { container: mjf-num / inline-size; justify-content: center; gap: 2px; }
${NUM} input { flex: 0 1 auto; field-sizing: content; min-width: 1ch; max-width: 100%; padding: 0; text-align: center; }
@supports not (field-sizing: content) { ${NUM} input { flex: 1; } }
${NUM}:focus-within { justify-content: flex-start; }
${NUM}:focus-within input { flex: 1; padding: 0 7px; text-align: left; }
${NUM} .${CLS}-unit { padding: 0; }
${NUM}:focus-within .${CLS}-unit { padding-right: 7px; }
${NUM} .${CLS}-lab { position: absolute; left: 7px; min-width: 0; color: var(--mj-fg-2); pointer-events: none; }
/* Said only where there is more than one of them. */
.${CLS}-panel :is(.${CLS}-row2, .${CLS}-stack) > .${CLS}-num:has(> .${CLS}-lab:not(:empty)) { padding-left: 24px; }
.${CLS}-panel :is(.${CLS}-row, .mah-field-wrap) > .${CLS}-num > .${CLS}-lab,
.${CLS}-panel .${CLS}-row2 > .${CLS}-num:only-of-type > .${CLS}-lab,
.${CLS}-panel .${CLS}-radius:not([data-four]) .${CLS}-lab { display: none; }
.${CLS}-panel .${CLS}-row2 > .${CLS}-num.${CLS}-num:only-of-type, .${CLS}-panel .${CLS}-radius:not([data-four]) > .${CLS}-stack > .${CLS}-num.${CLS}-num { padding-left: 0; }
@container mjf-num (min-width: 96px) {
  .${CLS}-panel .${CLS}-step {
    position: absolute; top: 0; bottom: 0; display: grid; place-items: center; width: 24px; padding-bottom: 1px; color: var(--mj-fg-2);
    opacity: 0; cursor: pointer; transition: opacity var(--mj-fast, .12s);
  }
  .${CLS}-panel .${CLS}-step[data-by="-1"] { left: 0; }
  .${CLS}-panel .${CLS}-step[data-by="1"] { right: 0; }
  .${CLS}-panel .${CLS}-stack:not(.${CLS}-border) .${CLS}-lab:not(:empty) + .${CLS}-step { left: 40px; }
  .${CLS}-panel .${CLS}-radius:not([data-four]) .${CLS}-lab + .${CLS}-step { left: 0 !important; }
  .${CLS}-panel .${CLS}-num:hover > .${CLS}-step { opacity: 1; }
  .${CLS}-panel .${CLS}-num > .${CLS}-step:hover { color: var(--mj-fg); }
  .${CLS}-panel .${CLS}-num:focus-within > .${CLS}-step, .${CLS}-panel .${CLS}-num[data-overridden] > .${CLS}-step[data-by="1"] { display: none; }
}
html.mjf-scrubbing, html.mjf-scrubbing * { cursor: ew-resize !important; user-select: none !important; }
html.mjf-scrubbing iframe { pointer-events: none !important; }

/* ---------- where a value comes from ---------- */
.${CLS}-reset {
  display: none; flex: none; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0;
  border: 0; border-radius: var(--mjf-r, 4px); background: none; color: var(--mj-override) !important; cursor: pointer;
}
.${CLS}-reset svg { width: 12px; height: 12px; }
.${CLS}-reset:hover { background: var(--mj-override-soft); }
[data-overridden] > .${CLS}-reset { display: inline-flex; }
.${CLS}-num > .${CLS}-reset { position: absolute; right: 0; top: 0; }
.${CLS}-select > .${CLS}-reset { margin-right: 18px; }
/* Joined values: it shows where the pointer is. */
.${CLS}-stack .${CLS}-num:not(:hover) > .${CLS}-reset { display: none; }
/* An override reads in the value itself. */
.${CLS}-input[data-overridden] :is(input, select, .${CLS}-unit) { color: var(--mj-override); }
.${CLS}-input[data-inherited] input::placeholder, .${CLS}-select[data-inherited] select { color: var(--mj-fg-2); }
/* Several blocks that differ. */
.${CLS}-input[data-mixed] input::placeholder, .${CLS}-select[data-mixed] select { color: var(--mj-fg-2); font-style: italic; }
.${CLS}-input[data-mixed] .${CLS}-unit { display: none; }

/* ---------- a few choices ---------- */
.${CLS}-seg { display: flex; height: var(--mjf-field, 26px); min-width: 0; border-radius: var(--mjf-r, 4px); background: var(--mj-input); overflow: clip; }
.${CLS}-seg-btn {
  flex: 1; display: inline-flex; align-items: center; justify-content: center; height: 100%; min-width: 24px; padding: 0 4px;
  border: 0; border-radius: 0; background: none; color: var(--mj-fg-2) !important; cursor: pointer; white-space: nowrap;
}
.${CLS}-seg-btn + .${CLS}-seg-btn { box-shadow: -1px 0 0 var(--mj-bg); }
.${CLS}-seg-btn svg { width: 14px; height: 14px; }
.${CLS}-seg-btn:hover { color: var(--mj-fg) !important; background: var(--mj-hover); }
.${CLS}-seg-btn[aria-checked="true"] { background: var(--mj-thumb, var(--mj-bg)); color: var(--mj-fg) !important; }
.${CLS}-seg-btn[aria-checked="mixed"] { color: var(--mj-fg) !important; background: color-mix(in srgb, var(--mj-thumb, var(--mj-bg)) 50%, transparent); }
.${CLS}-seg-btn:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${CLS}-seg[data-overridden] .${CLS}-seg-btn[aria-checked="true"] { color: var(--mj-override) !important; }

/* ---------- colors ---------- */
.${CLS}-swatch {
  position: relative; flex: none; width: 14px; height: 14px; margin-left: 7px; border-radius: 3px; overflow: hidden; cursor: pointer;
  background: linear-gradient(var(--sw, transparent), var(--sw, transparent)), repeating-conic-gradient(#d9d9d9 0 25%, #fff 0 50%) 0 0 / 8px 8px;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.12);
}
.${CLS}-swatch input { position: absolute; inset: -4px; width: calc(100% + 8px); height: calc(100% + 8px); opacity: 0; cursor: pointer; border: 0; padding: 0; }
.${CLS}-color > input[type="text"] { padding: 0 6px; }
.${CLS}-color-lab { color: var(--mj-fg-3); padding-right: 6px; }
:is(.${CLS}-clear, .${CLS}-brand) { display: none; flex: none; width: 24px; height: 24px; border: 0; background: none; color: var(--mj-fg-3); cursor: pointer; padding: 0; border-radius: var(--mjf-r, 4px); align-items: center; justify-content: center; }
:is(.${CLS}-clear, .${CLS}-brand) svg { width: 14px; height: 14px; }
.${CLS}-color:hover :is(.${CLS}-clear, .${CLS}-brand), .${CLS}-color:focus-within .${CLS}-brand { display: inline-flex; }
.${CLS}-color:is([data-empty], [data-overridden]) .${CLS}-clear { display: none !important; }
:is(.${CLS}-clear, .${CLS}-brand):hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}-brand-pop {
  position: fixed; z-index: 1000; display: flex; flex-wrap: wrap; gap: 6px; width: 180px; padding: 8px; box-sizing: border-box;
  background: var(--mj-bg-1, var(--mj-bg)); border-radius: var(--mj-r-md, 8px); box-shadow: var(--mj-elevation-md, 0 6px 24px rgba(0,0,0,.35)), 0 0 0 1px var(--mj-line, rgba(255,255,255,.08));
  animation: mj-pop var(--mj-mid) var(--mj-ease); transform-origin: top right;
}
.${CLS}-font-pop { max-height: 320px; transform-origin: top; }
.${CLS}-font-pop .mah-tok-item { font-size: 13px; padding: 5px 8px; }
.${CLS}-brand-chip {
  width: 22px; height: 22px; border: 0; padding: 0; border-radius: 5px; cursor: pointer; transition: scale var(--mj-fast) var(--mj-ease);
  background: linear-gradient(var(--sw), var(--sw)), repeating-conic-gradient(#d9d9d9 0 25%, #fff 0 50%) 0 0 / 8px 8px;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.15);
}
.${CLS}-brand-chip:hover { scale: 1.15; }
.${CLS}-brand-chip[aria-pressed="true"] { box-shadow: inset 0 0 0 1px rgba(0,0,0,.15), 0 0 0 2px var(--mj-accent); }
.${CLS}-recent { display: flex; flex-wrap: wrap; gap: 6px; padding: 3px 3px 5px; }
.${CLS}-recent .${CLS}-brand-chip { width: 18px; height: 18px; }
.${CLS}-brand-empty { color: var(--mj-fg-3); font-size: 12px; }

/* ---------- a switch ---------- */
.${CLS}-toggle { position: relative; display: flex; align-items: flex-start; gap: 7px; min-height: var(--mjf-field, 26px); min-width: 0; cursor: pointer; }
.${CLS}-toggle-lab { padding: 4px 0; min-width: 0; }
.${CLS}-toggle input { position: absolute; opacity: 0; pointer-events: none; }
.${CLS}-switch { position: relative; width: 26px; height: 14px; margin-top: 5px; border-radius: 7px; background: var(--mj-bg-3); transition: background .15s; flex: none; }
.${CLS}-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 10px; height: 10px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform .15s; }
.${CLS}-toggle input:checked + .${CLS}-switch { background: var(--mj-accent); }
.${CLS}-toggle input:checked + .${CLS}-switch::after { transform: translateX(12px); }
.${CLS}-toggle input:indeterminate + .${CLS}-switch::after { transform: translateX(6px); }
.${CLS}-toggle input:focus-visible + .${CLS}-switch { outline: 2px solid var(--mj-accent); outline-offset: 2px; }

/* ---------- values joined into one block ---------- */
.${CLS}-stack { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; align-self: start; min-width: 0; border-radius: var(--mjf-r); overflow: clip; }
.${CLS}-stack .${CLS}-input { border-radius: 0; }
.${CLS}-box { display: grid; grid-template-columns: minmax(0, 1fr) 24px; gap: 2px; align-items: start; }
.${CLS}-stack .${CLS}-lab:not(:has(svg)) { justify-content: flex-start; }
.${CLS}-panel .${CLS}-box[data-four]:not(.${CLS}-radius) > .${CLS}-stack > .${CLS}-num.${CLS}-num { padding-left: 44px; }
.${CLS}-radius[data-four] > .${CLS}-stack { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.${CLS}-tools { display: grid; align-content: start; gap: 1px; }
.${CLS}-tools > .${CLS}-icon-btn { width: 24px; height: 24px; }
/* Joined is the usual way: it says so. */
.${CLS}-tools > .${CLS}-box-mode[aria-pressed="false"] { color: var(--mj-accent); }
.${CLS}-tools > .${CLS}-box-mode[aria-pressed="true"] { background: none; color: var(--mj-fg-2); }
.${CLS}-sided { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--mjf-gap, 2px); }
.${CLS}-sided > [hidden] { display: none; }
.${CLS}-border > .${CLS}-row2 { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1px; }
.${CLS}-border[data-side] > .${CLS}-row2 { grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); }
.${CLS}-panel .${CLS}-border[data-side] > .${CLS}-row2 > .${CLS}-num.${CLS}-num { padding-left: 42px; }
.${CLS}-panel .${CLS}-border[data-side] > .${CLS}-row2 > .${CLS}-num > .${CLS}-lab { display: inline-flex; }

/* ---------- buttons ---------- */
.${CLS}-btn {
  height: var(--mjf-field, 26px); padding: 0 10px; border: 0; border-radius: var(--mjf-r, 4px); background: var(--mj-bg-2); color: var(--mj-fg);
  cursor: pointer; font-weight: 500; white-space: nowrap;
}
.${CLS}-btn:has(> svg) { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding-left: 8px; }
.${CLS}-btn > svg { width: 14px; height: 14px; flex: none; }
.${CLS}-btn:hover { background: var(--mj-bg-3); }
.${CLS}-btn[hidden] { display: none; }
.${CLS}-row > .${CLS}-btn { justify-self: stretch; min-width: 0; overflow: hidden; }
`;
