/** Design panel + shell panels CSS (Figma-like, theme tokens from ui/theme.ts). */
const C = 'mjf';

export const INSPECTOR_CSS = `
.${C}-panel {
  position: absolute; inset: 0; display: flex; flex-direction: column;
  font: 12px/16px var(--mj-font); color: var(--mj-fg); background: var(--mj-bg); user-select: none;
}
.${C}-panel *, .${C}-panel *::before, .${C}-panel *::after { box-sizing: border-box; }
.${C}-panel button { font: inherit; color: inherit; }
.${C}-panel svg { width: 16px; height: 16px; flex: none; }
.${C}-scroll { position: relative; flex: 1; overflow-y: auto; overflow-x: hidden; padding-bottom: 32px; }

/* ---------- header ---------- */
.${C}-head {
  display: grid; grid-template-columns: 1fr auto; align-items: center; row-gap: 0;
  padding: 6px 8px 6px 16px; border-bottom: 1px solid var(--mj-line);
}
.${C}-head-title { display: flex; align-items: center; gap: 8px; min-width: 0; font-weight: 600; font-size: 12px; }
.${C}-head-ico { display: inline-flex; color: var(--mj-accent); }
.${C}-head-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${C}-head-type { grid-column: 1 / -1; color: var(--mj-fg-3); padding-left: 24px; }
.${C}-head-type .${C}-head-parent { text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); text-underline-offset: 3px; }
.${C}-head-actions { display: flex; gap: 2px; }
.${C}-icon-btn {
  display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0;
  border: 0; border-radius: 5px; background: none; color: var(--mj-fg-2); cursor: pointer;
}
.${C}-icon-btn:hover:not(:disabled) { background: var(--mj-hover); color: var(--mj-fg); }
.${C}-icon-btn:disabled { opacity: 0.3; cursor: default; }
.${C}-icon-btn[aria-pressed="true"] { background: var(--mj-active); color: var(--mj-fg); }

/* ---------- devices ---------- */
.${C}-head-sub { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; min-width: 0; height: 26px; }
.${C}-head-sub .${C}-head-type { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${C}-devices { display: flex; align-items: center; flex: none; margin-left: auto; }
.${C}-devices .${C}-seg { border-radius: 6px; }
.${C}-devices .${C}-seg-btn { gap: 3px; flex: none; width: 32px; height: 22px; padding: 0; font-weight: 500; }
.${C}-devices .${C}-seg-btn svg { width: 14px; height: 14px; }
.${C}-devices .${C}-seg-btn:not([aria-checked="true"]):hover { background: var(--mj-hover); }
.${C}-devices-count { color: var(--mj-override); font-variant-numeric: tabular-nums; }
.${C}-devices-count:empty { display: none; }
.${C}-devices-warn { display: inline-flex; padding: 0 3px; color: var(--mj-override); cursor: default; }
.${C}-devices-warn svg { width: 14px !important; height: 14px !important; }
.${C}-devices-clear { width: 24px; height: 24px; margin-right: 4px; color: var(--mj-override); }
.${C}-devices-clear svg { width: 14px; height: 14px; }
.${C}-devices-clear[hidden] { display: none; }
.${C}-devs { display: inline-flex; flex: none; margin-left: 3px; color: var(--mj-override); vertical-align: middle; }
.${C}-row-lab:has(> .${C}-devs) { white-space: normal; line-height: 14px; }
.${C}-devs svg { width: 12px !important; height: 12px !important; }
.${C}-dev { display: inline-flex; align-items: center; justify-content: center; width: 15px; height: 14px; padding: 0; border: 0; border-radius: 3px; background: none; color: inherit !important; cursor: pointer; }
.${C}-dev:hover { background: var(--mj-override-soft); }
.${C}-sec-collapsible[data-open] > .${C}-sec-head .${C}-devs-in { display: none; }
.${C}-row { border-radius: 5px; transition: background-color .25s; }
.${C}-row[data-shown] { background: color-mix(in srgb, var(--mj-accent) 24%, transparent); scroll-margin-block: 72px; transition-duration: 0s; }
.${C}-link { border: 0; background: none; padding: 0; margin-left: 6px; color: var(--mj-accent); cursor: pointer; font-weight: 500; }
.${C}-link:hover { text-decoration: underline; }
.mah-part-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin: 8px 12px 0; }
.${C}-link.mah-part-prop { padding: 1px 6px; border-radius: 4px; background: var(--mj-bg-3); font: 500 11.5px/16px var(--mj-mono); }
.${C}-head-parent { margin-left: 0; color: var(--mj-fg-2); font-weight: inherit; }
.${C}-head-parent:hover { color: var(--mj-accent); }

/* ---------- sections ---------- */
.${C}-sec { border-bottom: 1px solid var(--mj-line); padding: 12px 0 10px; }
.${C}-sec-head { display: flex; align-items: center; justify-content: space-between; padding: 0 12px 0 16px; height: 24px; margin-bottom: 4px; }
.${C}-sec-title { display: flex; align-items: center; gap: 6px; font-weight: 600; }
.${C}-sec-title svg { width: 14px; height: 14px; color: var(--mj-fg-3); }
.${C}-sec-body { display: grid; gap: 6px; padding: 0 12px 0 16px; }
.${C}-sec-collapsible .${C}-sec-head { cursor: pointer; margin-bottom: 0; }
.${C}-sec-collapsible .${C}-sec-body { display: none; margin-top: 6px; }
.${C}-sec-collapsible[data-open] .${C}-sec-body { display: grid; }
.${C}-chev.${C}-sec-chev { position: static; margin-left: auto; color: var(--mj-fg-3); transform: rotate(-90deg); transition: transform .12s; display: inline-flex; }
.${C}-sec-collapsible[data-open] .${C}-chev.${C}-sec-chev { transform: none; }
.${C}-sec-more { border: 0 !important; padding: 0 !important; margin: 2px 0 0; }
.${C}-sec-more > .${C}-sec-head, .${C}-sec-more > .${C}-sec-body { padding-left: 0; padding-right: 0; }
.${C}-sec-more > .${C}-sec-head { color: var(--mj-fg-2); }
.${C}-sec-more > .${C}-sec-head:hover { color: var(--mj-fg); }
.${C}-sec-more .${C}-sec-title { font-weight: 500; }
.${C}-sec-count { color: var(--mj-accent); font-variant-numeric: tabular-nums; }
.${C}-sec-card { background: linear-gradient(var(--mj-accent-soft), transparent 64px); }
.${C}-sec-card .${C}-sec-title svg { color: var(--mj-accent); }

.${C}-row { display: grid; grid-template-columns: 76px minmax(0, 1fr); align-items: center; gap: 8px; min-height: 28px; }
.${C}-row[hidden] { display: none; }
.${C}-row-lab { color: var(--mj-fg-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.${C}-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; min-width: 0; }
.${C}-row2[data-top] { grid-template-columns: 1fr; }
.${C}-row2 > [hidden] { display: none; }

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
.${C}-area { position: relative; min-height: 28px; }
/* Looks like a one-line input and grows as the text wraps (no resize grip). */
.${C}-area textarea {
  flex: 1; min-width: 0; box-sizing: border-box; min-height: 26px; max-height: 96px; padding: 5px 6px; border: 0; outline: 0;
  background: none; resize: none; field-sizing: content; overflow-y: auto;
  color: var(--mj-fg); font: inherit; line-height: 16px;
}
.${C}-area textarea::placeholder { color: var(--mj-fg-3); }
.${C}-area:has(.${C}-count:not(:empty)) textarea { padding-bottom: 16px; }
.${C}-row:has(> .${C}-area) { align-items: start; }
.${C}-row:has(> .${C}-area) > .${C}-row-lab { padding-top: 6px; }
.${C}-count { position: absolute; right: 16px; bottom: 4px; color: var(--mj-fg-3); font-size: 11px; line-height: 12px; font-variant-numeric: tabular-nums; cursor: default; }
.${C}-count:empty { display: none; }
.${C}-count[data-over] { color: var(--mj-warn); }
.${C}-mono { font-family: var(--mj-mono) !important; font-size: 11px !important; }
.${C}-lab {
  display: inline-flex; align-items: center; justify-content: center; flex: none; width: 24px; height: 100%;
  color: var(--mj-fg-3); cursor: ew-resize; font-weight: 500;
}
.${C}-lab svg { width: 14px; height: 14px; }
.${C}-lab-static { cursor: default; }
.${C}-row-drag { cursor: ew-resize; user-select: none; touch-action: none; }
.${C}-row-drag:hover { color: var(--mj-fg); }
.${C}-lab:empty { display: none; }
.${C}-lab + input { padding-left: 0; }
.${C}-unit { flex: none; padding-right: 6px; color: var(--mj-fg-3); font-size: 11px; }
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
/* Several blocks that differ. */
.${C}-input[data-mixed] input::placeholder, .${C}-select[data-mixed] select { color: var(--mj-fg-2); font-style: italic; }
.${C}-input[data-mixed] .${C}-unit { display: none; }
.${C}-input[data-mixed].${C}-num input { padding-right: 2px; }

/* segmented */
.${C}-seg { display: flex; gap: 1px; padding: 2px; border-radius: 5px; background: var(--mj-input); min-width: 0; align-items: center; }
.${C}-seg-btn {
  flex: 1; display: inline-flex; align-items: center; justify-content: center; height: 24px; min-width: 24px; padding: 0 4px;
  border: 0; border-radius: 4px; background: none; color: var(--mj-fg-2); cursor: pointer; white-space: nowrap;
}
.${C}-seg-btn svg { width: 15px; height: 15px; }
.${C}-seg-btn:hover { color: var(--mj-fg); }
.${C}-seg-btn[aria-checked="true"] { background: var(--mj-thumb, var(--mj-bg)); color: var(--mj-fg); box-shadow: 0 0 0 1px var(--mj-line), 0 1px 1px rgba(0,0,0,.12); }
.${C}-seg-btn[aria-checked="mixed"] { color: var(--mj-fg); background: color-mix(in srgb, var(--mj-thumb, var(--mj-bg)) 50%, transparent); }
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
.${C}-brand { display: none; width: 22px; height: 22px; border: 0; background: none; color: var(--mj-fg-3); cursor: pointer; padding: 0; border-radius: 4px; align-items: center; justify-content: center; }
.${C}-brand svg { width: 14px; height: 14px; }
.${C}-color:hover .${C}-brand, .${C}-color:focus-within .${C}-brand { display: inline-flex; }
.${C}-brand:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${C}-brand-pop {
  position: fixed; z-index: 1000; display: flex; flex-wrap: wrap; gap: 6px; width: 180px; padding: 8px; box-sizing: border-box;
  background: var(--mj-bg-1, var(--mj-bg)); border-radius: 8px; box-shadow: 0 6px 24px rgba(0,0,0,.35), 0 0 0 1px var(--mj-line, rgba(255,255,255,.08));
  animation: mj-pop var(--mj-mid) var(--mj-ease); transform-origin: top right;
}
.${C}-font-pop { max-height: 320px; transform-origin: top; }
.${C}-font-pop .mah-tok-item { font-size: 13px; padding: 5px 8px; }
.${C}-brand-chip, .${C}-brand-add { width: 22px; height: 22px; border: 0; padding: 0; border-radius: 5px; cursor: pointer; transition: scale var(--mj-fast) var(--mj-ease); }
.${C}-brand-chip:hover { scale: 1.15; }
.${C}-brand-chip {
  background: linear-gradient(var(--sw), var(--sw)), repeating-conic-gradient(#d9d9d9 0 25%, #fff 0 50%) 0 0 / 8px 8px;
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.15);
}
.${C}-brand-chip[aria-pressed="true"] { box-shadow: inset 0 0 0 1px rgba(0,0,0,.15), 0 0 0 2px var(--mj-accent); }
.${C}-brand-add { display: inline-flex; align-items: center; justify-content: center; background: var(--mj-bg-2); color: var(--mj-fg-2); }
.${C}-brand-add svg { width: 14px; height: 14px; }
.${C}-recent { display: flex; flex-wrap: wrap; gap: 6px; padding: 3px 3px 5px; }
.${C}-recent .${C}-brand-chip { width: 18px; height: 18px; }
.${C}-brand-empty { color: var(--mj-fg-3); font-size: 12px; }

/* toggle */
.${C}-toggle { position: relative; display: flex; align-items: center; gap: 8px; height: 28px; cursor: pointer; }
.${C}-toggle input { position: absolute; opacity: 0; pointer-events: none; }
.${C}-switch { position: relative; width: 28px; height: 16px; border-radius: 8px; background: var(--mj-bg-3); transition: background .15s; flex: none; }
.${C}-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.25); transition: transform .15s; }
.${C}-toggle input:checked + .${C}-switch { background: var(--mj-accent); }
.${C}-toggle input:checked + .${C}-switch::after { transform: translateX(12px); }
.${C}-toggle input:indeterminate + .${C}-switch::after { transform: translateX(6px); }
.${C}-toggle input:focus-visible + .${C}-switch { outline: 2px solid var(--mj-accent); outline-offset: 2px; }

/* box (padding) */
.${C}-box { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px; align-items: start; }
.${C}-box-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.${C}-box-mode { width: 28px; height: 28px; }
/* Two fields and a button on a line: room for the numbers, px goes without saying. */
.${C}-box-grid .${C}-unit[data-unit="px"] { display: none; }
.${C}-radius:not([data-four]) .${C}-box-grid { grid-template-columns: 1fr; }

/* border */
.${C}-border { display: grid; gap: 6px; position: relative; }
.${C}-sided { display: grid; gap: 8px; }
.${C}-side { display: grid; gap: 4px; }
.${C}-side[hidden], .${C}-sided > [hidden] { display: none; }
.${C}-side-lab { font-size: 11px; line-height: 12px; color: var(--mj-fg-2); }
.${C}-vis .${C}-seg-btn span { display: none; }
.${C}-vis .${C}-seg-btn[aria-checked="false"] { color: var(--mj-fg-3, var(--mj-fg-2)); opacity: .55; }
.${C}-border > .${C}-reset { position: absolute; right: -2px; top: -22px; }

/* image */
.${C}-img { display: flex; align-items: center; gap: 8px; }
.${C}-thumb {
  flex: none; width: 32px; height: 32px; border: 0; padding: 0; border-radius: 4px; cursor: pointer;
  background: var(--mj-bg-2) center / contain no-repeat; box-shadow: inset 0 0 0 1px var(--mj-line);
}
.${C}-thumb-lg { width: 56px; height: 40px; border-radius: 5px; }
.${C}-src { display: grid; gap: 4px; min-width: 0; }
.${C}-defaults { display: grid; gap: 6px; padding-top: 6px; border-top: 1px solid var(--mj-line); }
.${C}-defaults-title { font-size: 12px; font-weight: 600; color: var(--mj-fg-2); cursor: default; }
.${C}-mjfont-list { display: grid; gap: 2px; }
.${C}-mjfont { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; color: var(--mj-fg); }
.${C}-mjfont:empty { display: none; }
.${C}-src-note { display: none; align-items: center; gap: 6px; color: var(--mj-fg-3); font-size: 12px; line-height: 16px; cursor: default; }
.${C}-src-note[data-level] { display: flex; }
.${C}-src-note svg { flex: none; width: 13px; height: 13px; }
.${C}-src-note[data-level="warn"] { color: var(--mj-fg-2); }
.${C}-src-note[data-level="warn"] svg { color: var(--mj-override); }
.${C}-thumb:hover { box-shadow: inset 0 0 0 2px var(--mj-accent); }
.${C}-btn {
  height: 28px; padding: 0 10px; border: 0; border-radius: 5px; background: var(--mj-bg-2); color: var(--mj-fg);
  cursor: pointer; font-weight: 500; white-space: nowrap;
}
.${C}-btn:has(> svg) { display: inline-flex; align-items: center; justify-content: center; gap: 6px; }
.${C}-btn > svg { width: 14px; height: 14px; flex: none; }
.${C}-btn:hover { background: var(--mj-bg-3); }
.${C}-btn-icon { display: inline-flex; align-items: center; gap: 6px; justify-self: start; padding-left: 8px; }
.${C}-btn-icon svg { width: 14px; height: 14px; }
.${C}-several { display: flex; flex-wrap: wrap; gap: 6px; }
.${C}-new { display: flex; flex-wrap: wrap; gap: 6px; }
.${C}-btn[hidden] { display: none; }

/* traits */
.${C}-traits { display: grid; gap: 2px; }


/* ---------- text styles ---------- */
.${C}-select[data-inherited] select, .${C}-ts-pick[data-empty] .${C}-ts-name { color: var(--mj-fg-2); }
.${C}-ts-pick { cursor: pointer; padding: 0 22px 0 6px; text-align: left; color: var(--mj-fg); }
.${C}-ts-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 26px; }
.${C}-ts-list { gap: 0; }
.${C}-ts-row {
  display: flex; align-items: center; gap: 8px; min-height: 30px; margin: 0 -6px; padding: 3px 6px;
  border: 0; border-radius: 5px; background: none; text-align: left; cursor: pointer;
}
.${C}-ts-row:hover { background: var(--mj-hover); }
.${C}-ts-sample { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.3; color: var(--mj-fg) !important; }
.${C}-ts-meta { flex: none; color: var(--mj-fg-3); }
.${C}-ts-sub { padding: 8px 0 2px; color: var(--mj-fg-3); font-weight: 500; }
.${C}-ts-editor { display: grid; gap: 8px; font: 12px/16px var(--mj-font); color: var(--mj-fg); user-select: none; }
.${C}-ts-editor *, .${C}-ts-editor *::before, .${C}-ts-editor *::after { box-sizing: border-box; }
.${C}-ts-editor button { font: inherit; }
.${C}-ts-editor svg { width: 16px; height: 16px; flex: none; }
.${C}-ts-fixed-name { font-family: var(--mj-mono); font-size: 12px; color: var(--mj-fg-2); cursor: default; }
.${C}-ts-tabs { margin: 4px 0; }
.${C}-ts-tabs .${C}-seg-btn { gap: 6px; height: 28px; }
.${C}-ts-tabs .${C}-seg-btn[data-value="tablet"][aria-checked="true"], .${C}-ts-tabs .${C}-seg-btn[data-value="desktop"][aria-checked="true"] { color: var(--mj-override); }
.${C}-ts-fields { display: grid; gap: 6px; }
.${C}-ts-preview {
  margin-top: 6px; padding: 16px; border-radius: 6px; background: #fff; color: #222; overflow: hidden;
  box-shadow: inset 0 0 0 1px var(--mj-line);
}
.${C}-ts-preview-text { overflow-wrap: anywhere; user-select: text; }
.${C}-ts-preview-meta { margin-top: 10px; color: #8a8a8a; font: 11px/14px var(--mj-font); }

/* ---------- shell panels ---------- */
.mjf-panel-host { position: absolute; top: 44px; bottom: var(--mjml-status-h, 0px); z-index: 3; background: var(--mj-bg); color: var(--mj-fg); font: 12px/16px var(--mj-font); }
.mjf-left { left: 0; width: var(--mjml-left-w, 240px); border-right: 1px solid var(--mj-line); display: flex; flex-direction: column; }
.mjf-right { right: 0; width: var(--mjml-views-w, 284px); border-left: 1px solid var(--mj-line); display: flex; flex-direction: column; }
.mjf-panel-host[hidden], .mjml-left-resize[hidden], .mjf-right-off > .mjml-views-resize { display: none; }
.mjf-design-host { position: relative; flex: 1; min-height: 0; }
.mjf-design-host[hidden] { display: none; }
/* ---------- status bar: full width, split along the panes above it ---------- */
/* (+1px: the panels' widths exclude their border, so the hairlines line up.) */
.mjf-has-status { --mjml-status-h: 28px; }
.mjf-status {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 31; height: var(--mjml-status-h, 28px); box-sizing: border-box;
  display: flex; align-items: stretch; min-width: 0;
  background: var(--mj-bg); color: var(--mj-fg-2); border-top: 1px solid var(--mj-line);
  font: 500 12px/1 var(--mj-font); white-space: nowrap; user-select: none;
}
.mjf-status-pane { display: flex; align-items: center; gap: 2px; min-width: 0; box-sizing: border-box; padding: 0 6px; overflow: hidden; }
.mjf-status-pane-l { flex: none; width: calc(var(--mjml-left-w, 240px) + 1px); border-right: 1px solid var(--mj-line); }
.mjf-status-canvas { flex: 1; justify-content: center; }
.mjf-status-lenses { flex: none; width: calc(var(--mjml-views-w, 284px) + 1px); border-left: 1px solid var(--mj-line); }
.mjf-status-slot { display: flex; align-items: center; gap: 2px; min-width: 0; height: 100%; }
/* Clients and dark sit right after the viewport, behind a hairline. */
.mjf-status-lens:not(:empty)::before { content: ''; flex: none; width: 1px; height: 14px; margin: 0 6px 0 4px; background: var(--mj-line-2, var(--mj-line)); }
.mjf-status-lens .mjd-lenses { flex: none; }
.mjf-status-lens .mjd-grow { display: none; }
/* A side panel hidden: its status pane keeps only what it holds, no hairline. */
.mjf-status:not(.mjf-status-code-on):not(.mjf-status-full) > .mjf-status-pane-l { width: auto; max-width: 45%; border-right: 0; }
.mjf-status-right-off > .mjf-status-lenses { width: auto; border-left: 0; }
/* Show/hide the code sidebar and the Design panel: the bar's two ends. */
.mjf-status-toggle {
  flex: none; display: inline-grid; place-items: center; width: 24px; height: 22px; padding: 0; border: 0; border-radius: 5px;
  background: none; color: var(--mj-fg-3); cursor: pointer;
}
.mjf-status-toggle svg { width: 14px; height: 14px; }
.mjf-status-toggle:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjf-status-toggle[aria-pressed="true"] { color: var(--mj-fg); }
.mjf-status-toggle:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mjf-status-left, .mjf-status-code { display: flex; align-items: center; gap: 2px; min-width: 0; height: 100%; }
.mjf-status-code { margin-right: 2px; }
.mjf-status-left { flex: 0 1 auto; overflow: hidden; }
.mjf-status-code { flex: 0 0 auto; }
/* Files, Changes, Graph next to the sidebar toggle, then a hairline before branch and file. */
.mjf-status-views { flex: none; display: flex; align-items: center; height: 100%; }
.mjf-status-views:has(.mjml-dock-activity:not([hidden]))::after { content: ''; flex: none; width: 1px; height: 14px; margin: 0 4px 0 6px; background: var(--mj-line-2, var(--mj-line)); }
.mjf-status-spacer { flex: 1; min-width: 6px; }
/* Code full screen: the left pane's status takes the whole bar. */
.mjf-status-full > .mjf-status-pane-l { flex: 1; width: auto; border: 0; }
.mjf-status-full > .mjf-status-canvas { display: none; }
/* …but the code view's status stays at its right end. */
.mjf-status-full > .mjf-status-lenses { width: auto; border-left: 0; }
.mjf-status-full > .mjf-status-lenses > .mjf-status-toggle { display: none; }
/* The code view's status row, hosted in the bar. */
.mjf-status .mjml-dock-status { height: 100%; padding: 0; gap: 4px; border: 0; background: none; min-width: 0; }
.mjf-status .mjml-dock-status > .mjml-dock-spacer, .mjf-status .mjml-dock-status .is-synced { display: none; }
.mjf-status .mjml-dock-act { height: 22px; padding: 0 5px; gap: 4px; }
.mjf-status .mjml-dock-act-label { display: none; }
.mjf-status .mjml-dock-act-badge { min-width: 0; height: auto; padding: 0; background: none; font-size: 11px; font-weight: 600; }
.mjf-status .mjml-dock-act:has(.mjml-dock-act-badge:not([hidden])) .mjml-dock-act-ico { margin-right: -1px; }
.mjf-status .mjml-dock-problems { padding: 0 6px; height: 22px; gap: 8px; }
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
.mjf-code-bar .mjml-dock-tab { height: 24px; padding: 0 8px; border: 0; border-radius: 5px; color: var(--mj-fg-3); font-weight: 500; opacity: 1; }
.mjf-code-bar .mjml-dock-tab:hover { color: var(--mj-fg); background: var(--mj-hover); }
.mjf-code-bar .mjml-dock-tab.is-active { color: var(--mj-fg); background: var(--mj-bg-2); }
.mjf-code-bar .mjml-dock-style-tab { height: 24px; border: 0; border-radius: 5px; min-width: 0; }
.mjf-code-bar .mjml-dock-style-tab.is-active { background: var(--mj-bg-2); }
.mjf-code-bar .mjml-dock-style-tab .mjml-dock-tab { background: none; padding: 0 4px 0 8px; }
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
.mjf-tabs-act { flex: none; display: grid; place-items: center; width: 24px; height: 28px; padding: 0; border: 0; border-radius: 5px; background: none; color: var(--mj-fg-2); cursor: pointer; }
.mjf-tabs-act svg { width: 15px; height: 15px; }
.mjf-tabs-act:hover { color: var(--mj-fg); background: var(--mj-hover); }
.mjf-tabs-act[aria-pressed="true"] { color: var(--mj-accent); background: var(--mj-active); }
.mjf-tab {
  flex: none; height: 28px; padding: 0 3px; border: 0; border-radius: 5px; background: none; color: var(--mj-fg-2);
  font: 600 11.3px/1 var(--mj-font); white-space: nowrap; cursor: pointer;
}
.mjf-tab:hover { color: var(--mj-fg); background: var(--mj-hover); }
.mjf-tab[aria-selected="true"] { color: var(--mj-fg); background: var(--mj-active); }
.mjf-tabpanel { flex: 1; min-height: 0; overflow: auto; }
.mjf-tabpanel[hidden] { display: none; }
.mah-insp { position: relative; overflow: hidden; }
.mah-insp > iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: var(--mj-bg); }
.mjf-search { position: sticky; top: 0; z-index: 1; padding: 10px 12px 6px; background: var(--mj-bg); }
.mjf-search .${C}-input { cursor: text; }
.mjf-empty-search { padding: 16px; color: var(--mj-fg-3); text-align: center; }
`;
