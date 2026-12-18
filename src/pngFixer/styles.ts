/**
 * PNG fixer styles (mpf-*). Built on mahMail's `--mj-*` tokens, so the
 * Light and Dark themes follow. The checkerboard stays neutral grey/white in
 * both: it stands for "transparent", not for the theme.
 */
const STYLE_ATTR = 'data-mpf-css';

const CHECKER = 'conic-gradient(#e4e4e4 25%, #fff 0 50%, #e4e4e4 0 75%, #fff 0)';
const mix = (v: string, pct: number) => `color-mix(in srgb, var(${v}) ${pct}%, transparent)`;

const CSS = `
.mpf [hidden] { display: none !important; }
.mpf {
  position: fixed; inset: 0; z-index: 900;
  display: grid; grid-template-rows: 42px minmax(0, 1fr) 26px;
  background: var(--mj-bg); color: var(--mj-fg);
  font: 12px/1.35 var(--mj-font, Inter, ui-sans-serif, system-ui, sans-serif);
  -webkit-font-smoothing: antialiased;
  font-variant-numeric: tabular-nums;
}
.mpf *, .mpf *::before, .mpf *::after { box-sizing: border-box; }
.mpf svg { width: 14px; height: 14px; flex: none; }
:where(.mpf) button { font: inherit; color: inherit; }
.mpf :focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.mpf ::-webkit-scrollbar { width: 8px; height: 8px; }
.mpf ::-webkit-scrollbar-thumb { background: var(--mj-scroll); border-radius: 8px; border: 2px solid transparent; background-clip: padding-box; }
.mpf kbd { font: 500 10px/1 var(--mj-font, sans-serif); padding: 2px 4px; border-radius: 4px; background: var(--mj-bg-2); color: var(--mj-fg-2); box-shadow: inset 0 -1px 0 rgba(0, 0, 0, .2); }

/* ---------- top bar ---------- */
.mpf-top { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; padding: 0 10px 0 8px; border-bottom: 1px solid var(--mj-line); }
.mpf-top-l, .mpf-top-r { display: flex; align-items: center; gap: 4px; min-width: 0; }
.mpf-top-r { justify-content: flex-end; }
.mpf-slash { color: var(--mj-fg-3); opacity: .5; margin: 0 4px 0 2px; font-size: 13px; user-select: none; }
.mpf-page { font-weight: 600; letter-spacing: -.005em; white-space: nowrap; }
.mpf-title { display: flex; align-items: center; gap: 8px; min-width: 0; color: var(--mj-fg-2); white-space: nowrap; }
.mpf-title-name { color: var(--mj-fg); font-weight: 600; max-width: 300px; overflow: hidden; text-overflow: ellipsis; }
.mpf-dims { display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px; border-radius: 10px; background: var(--mj-bg-2); color: var(--mj-fg-2); font-size: 11px; }
.mpf-dims b { color: var(--mj-accent); font-weight: 600; }
.mpf-dims svg { width: 11px; height: 11px; color: var(--mj-fg-3); }
.mpf-sep { width: 1px; height: 15px; background: var(--mj-line-2); margin: 0 4px; flex: none; }

.mpf-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 28px; padding: 0 10px; border: 0; border-radius: 7px;
  background: transparent; color: var(--mj-fg-2); font-weight: 500; font-size: 12px;
  white-space: nowrap; cursor: pointer; transition: background .12s, color .12s;
}
.mpf-btn:hover:not(:disabled) { background: var(--mj-hover); color: var(--mj-fg); }
.mpf-btn:active:not(:disabled) { background: var(--mj-active); }
.mpf-btn:disabled { opacity: .36; cursor: default; }
.mpf-btn-sub { background: var(--mj-bg-2); color: var(--mj-fg); }
.mpf-btn-sub:hover:not(:disabled) { background: var(--mj-input-hover); }
.mpf-btn-pri { background: var(--mj-accent); color: var(--mj-accent-fg); font-weight: 600; }
.mpf-btn-pri:hover:not(:disabled) { background: var(--mj-accent-2); color: var(--mj-accent-fg); }
.mpf-btn.is-done { color: var(--mj-success); }
.mpf-btn.is-failed { color: var(--mj-danger); }
.mpf-icon { width: 28px; padding: 0; }

/* ---------- body ---------- */
.mpf-main { display: grid; grid-template-columns: 252px minmax(0, 1fr) 276px; min-height: 0; }
.mpf-side { display: flex; flex-direction: column; min-height: 0; background: var(--mj-bg); }
.mpf-src { border-right: 1px solid var(--mj-line); }
.mpf-set { border-left: 1px solid var(--mj-line); }
.mpf-side-h { display: flex; align-items: center; justify-content: space-between; height: 40px; padding: 0 8px 0 14px; flex: none; }
.mpf-side-h h2 { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: -.005em; display: flex; align-items: baseline; gap: 7px; }
.mpf-count { color: var(--mj-fg-3); font-weight: 500; font-size: 11px; }
.mpf-scope { font-size: 10.5px; color: var(--mj-fg-3); }

/* sources */
.mpf-list { flex: 1; overflow: auto; padding: 0 8px 8px; display: flex; flex-direction: column; gap: 2px; }
.mpf-item { position: relative; display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 10px; align-items: center; padding: 6px; border-radius: 9px; cursor: pointer; transition: background .12s, box-shadow .12s; outline: none; }
.mpf-item:hover { background: var(--mj-hover); }
.mpf-item:focus-visible { box-shadow: inset 0 0 0 2px var(--mj-accent); }
.mpf-item.is-on { background: var(--mj-accent-soft); box-shadow: inset 0 0 0 1px var(--mj-accent-soft-2); }
.mpf-thumb { width: 44px; height: 44px; border-radius: 7px; display: grid; place-items: center; overflow: hidden; background: var(--mj-bg-2); }
.mpf-thumb canvas { image-rendering: pixelated; border-radius: 1px; background: #fff ${CHECKER} 0 0 / 6px 6px; }
.mpf-item-name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: 22px; }
.mpf-item.is-on .mpf-item-name { font-weight: 600; }
.mpf-item-meta { display: flex; align-items: center; gap: 5px; margin-top: 3px; color: var(--mj-fg-3); font-size: 11px; white-space: nowrap; }
.mpf-item-meta svg { width: 10px; height: 10px; }
.mpf-item-meta .to { color: var(--mj-fg-2); }
.mpf-tag { display: inline-flex; align-items: center; height: 16px; padding: 0 5px; border-radius: 4px; font-size: 10px; font-weight: 600; margin-left: 2px; }
.mpf-tag-moved { background: var(--mj-override-soft); color: var(--mj-override); }
.mpf-tag-clip { background: ${mix('--mj-warn', 15)}; color: var(--mj-warn); }
.mpf-item-x { position: absolute; top: 7px; right: 6px; width: 20px; height: 20px; border: 0; border-radius: 5px; background: none; color: var(--mj-fg-3); display: grid; place-items: center; cursor: pointer; opacity: 0; transition: opacity .12s, background .12s; padding: 0; }
.mpf-item-x svg { width: 11px; height: 11px; }
.mpf-item:hover .mpf-item-x, .mpf-item:focus-within .mpf-item-x { opacity: 1; }
.mpf-item-x:hover { background: var(--mj-active); color: var(--mj-fg); }

.mpf-drop { margin: 0 8px 8px; flex: none; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px dashed var(--mj-line-2); border-radius: 9px; background: none; color: var(--mj-fg-3); font-size: 11px; line-height: 1.4; text-align: left; cursor: pointer; transition: border-color .15s, background .15s, color .15s; }
.mpf-drop:hover { border-color: var(--mj-fg-3); color: var(--mj-fg-2); }
.mpf-drop b { color: var(--mj-fg-2); font-weight: 600; display: block; }
.mpf-drop svg { width: 18px; height: 18px; color: var(--mj-fg-3); }
.mpf.is-dragover .mpf-drop { border-color: var(--mj-accent); background: var(--mj-accent-soft); color: var(--mj-accent); }

/* ---------- stage ---------- */
.mpf-stage { position: relative; overflow: hidden; outline: none; background-color: var(--mj-canvas); background-image: radial-gradient(var(--mj-dot) 1.2px, transparent 1.2px); background-size: 16px 16px; }
.mpf-world { position: absolute; left: 50%; top: 50%; }
.mpf-ghost { position: absolute; opacity: .22; image-rendering: pixelated; pointer-events: none; }
.mpf-frame { position: absolute; box-shadow: var(--mj-frame-shadow); background: #fff ${CHECKER} 0 0 / 16px 16px; }
.mpf-frame canvas { position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; }
.mpf-frame.is-smooth canvas { image-rendering: auto; }
.mpf-grid { position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .2s;
  background-image: linear-gradient(to right, rgba(30, 35, 38, .1) 1px, transparent 1px), linear-gradient(to bottom, rgba(30, 35, 38, .1) 1px, transparent 1px); }
.mpf.has-grid .mpf-grid { opacity: 1; }
.mpf-box { position: absolute; outline: 1px solid var(--mj-accent); outline-offset: -.5px; cursor: grab; touch-action: none; transform-origin: 50% 50%; }
.mpf.is-dragging .mpf-box { cursor: grabbing; }
.mpf-handle { position: absolute; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 2px; background: #fff; box-shadow: 0 0 0 1px var(--mj-accent), 0 1px 3px rgba(0, 0, 0, .35); touch-action: none; }
.mpf-handle::before { content: ''; position: absolute; inset: -6px; }
.mpf-handle:hover { background: var(--mj-accent); }
.mpf-knob { position: absolute; left: 50%; top: -28px; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px var(--mj-accent), 0 1px 3px rgba(0, 0, 0, .35); cursor: grab; touch-action: none; }
.mpf-knob::before { content: ''; position: absolute; left: 5.5px; top: 12px; width: 1px; height: 16px; background: var(--mj-accent); }
.mpf-knob::after { content: ''; position: absolute; inset: -7px; }
.mpf-knob:hover { background: var(--mj-accent); }
.mpf-sizetag { position: absolute; transform: translateX(-50%); padding: 2px 6px; border-radius: 4px; background: var(--mj-accent); color: var(--mj-accent-fg); font-size: 10.5px; font-weight: 600; white-space: nowrap; pointer-events: none; opacity: 0; transition: opacity .12s; }
.mpf.is-dragging .mpf-sizetag, .mpf-box:hover ~ .mpf-sizetag { opacity: 1; }
.mpf-guide { position: absolute; pointer-events: none; opacity: 0; transition: opacity .1s; }
.mpf-guide-v { width: 0; border-left: 1px solid var(--mj-measure); }
.mpf-guide-h { height: 0; border-top: 1px solid var(--mj-measure); }
.mpf-guide.is-on { opacity: 1; }
/* Dimension lines, as on a drawing. */
.mpf-dim { position: absolute; color: var(--mj-accent); font-size: 10.5px; font-weight: 600; pointer-events: none; display: flex; align-items: center; justify-content: center; border-color: ${mix('--mj-accent', 55)}; }
.mpf-dim::before { content: ''; position: absolute; background: currentColor; opacity: .55; }
.mpf-dim span { position: relative; padding: 0 6px; background: var(--mj-canvas); border-radius: 3px; }
.mpf-dim-w { height: 12px; border-left: 1px solid; border-right: 1px solid; }
.mpf-dim-w::before { left: 0; right: 0; top: 50%; height: 1px; }
.mpf-dim-h { width: 12px; border-top: 1px solid; border-bottom: 1px solid; }
.mpf-dim-h::before { top: 0; bottom: 0; left: 50%; width: 1px; }
.mpf-dim-h span { padding: 4px 0; writing-mode: vertical-rl; transform: rotate(180deg); }

.mpf-dock { position: absolute; right: 12px; bottom: 12px; display: flex; align-items: center; gap: 2px; padding: 3px; border-radius: 10px; background: var(--mj-bg-2); box-shadow: 0 6px 18px rgba(0, 0, 0, .3), 0 0 0 1px var(--mj-line); }
.mpf-dock .mpf-btn { height: 26px; width: 26px; padding: 0; }
.mpf-dock .mpf-btn[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.mpf-zoom { min-width: 46px; text-align: center; color: var(--mj-fg); font-weight: 500; }
.mpf-dock-sep { width: 1px; height: 14px; background: var(--mj-line-2); margin: 0 3px; }

.mpf-empty { position: absolute; inset: 28px; border-radius: 16px; border: 1.5px dashed var(--mj-line-2); display: grid; place-items: center; text-align: center; color: var(--mj-fg-3); transition: border-color .15s, background .15s; }
.mpf.is-dragover .mpf-empty { border-color: var(--mj-accent); background: var(--mj-accent-soft); }
.mpf-empty-art { width: 76px; height: 76px; margin: 0 auto 16px; border-radius: 18px; display: grid; place-items: center; background: #fff ${CHECKER} 0 0 / 12px 12px; box-shadow: var(--mj-frame-shadow); transform: rotate(-4deg); }
.mpf-empty-art svg { width: 32px; height: 32px; color: #3d484d; transform: rotate(4deg); }
.mpf-empty h3 { margin: 0 0 6px; color: var(--mj-fg); font-size: 15px; font-weight: 600; letter-spacing: -.01em; }
.mpf-empty p { margin: 0 0 16px; font-size: 12px; line-height: 1.5; }

/* ---------- settings ---------- */
.mpf-tabs { flex: none; display: grid; grid-template-columns: 1fr 1fr; gap: 2px; margin: 8px 12px 4px; padding: 2px; border-radius: 8px; background: var(--mj-input); }
.mpf-tabs button { height: 26px; border: 0; border-radius: 6px; background: transparent; color: var(--mj-fg-2); font-size: 12px; font-weight: 500; cursor: pointer; transition: background .12s, color .12s; }
.mpf-tabs button:hover { color: var(--mj-fg); }
.mpf-tabs button[aria-pressed="true"] { background: var(--mj-thumb); color: var(--mj-fg); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, .25); }
.mpf-set-body { flex: 1; overflow: auto; padding: 4px 14px 14px; }
.mpf-none { padding: 18px 2px; color: var(--mj-fg-3); font-size: 12px; line-height: 1.5; }
.mpf-sec { padding: 14px 0 16px; border-top: 1px solid var(--mj-line); }
.mpf-sec:first-child { border-top: 0; padding-top: 8px; }
.mpf-sec-h { display: flex; align-items: center; justify-content: space-between; height: 18px; margin-bottom: 10px; }
.mpf-sec-h h3 { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: -.005em; }
.mpf-row { display: flex; align-items: center; gap: 6px; }
.mpf-field { position: relative; flex: 1; min-width: 0; display: flex; align-items: center; height: 28px; border-radius: 7px; background: var(--mj-input); transition: background .12s, box-shadow .12s; }
.mpf-field:hover { background: var(--mj-input-hover); }
.mpf-field:focus-within { box-shadow: 0 0 0 1px var(--mj-accent), 0 0 0 4px var(--mj-accent-soft); }
.mpf-field label { display: flex; align-items: center; padding-left: 9px; width: 24px; flex: none; color: var(--mj-fg-3); font-size: 11px; font-weight: 500; cursor: ew-resize; user-select: none; touch-action: none; }
.mpf-field input:disabled { color: var(--mj-fg-3); }
.mpf-field input { flex: 1; min-width: 0; width: 100%; height: 100%; border: 0; background: none; color: var(--mj-fg); font: 500 12px var(--mj-font, inherit); font-variant-numeric: tabular-nums; padding: 0 6px 0 4px; outline: none; }
.mpf-field label svg { width: 12px; height: 12px; }
.mpf-field input::placeholder { color: var(--mj-fg-3); }
.mpf-field .mpf-unit { padding-right: 9px; color: var(--mj-fg-3); font-size: 11px; }
.mpf-field.is-moved input { color: var(--mj-override); }
.mpf-name input { font-family: var(--mj-mono); font-size: 11.5px; padding-left: 10px; }
.mpf-link { width: 28px; height: 28px; flex: none; border: 0; border-radius: 7px; display: grid; place-items: center; background: transparent; color: var(--mj-fg-3); cursor: pointer; transition: background .12s, color .12s; padding: 0; }
.mpf-link:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mpf-link[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }

.mpf-chips { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; margin-top: 8px; }
.mpf-chip { height: 24px; padding: 0; border: 0; border-radius: 6px; background: transparent; box-shadow: inset 0 0 0 1px var(--mj-line-2); color: var(--mj-fg-2); font-size: 11px; font-weight: 500; cursor: pointer; transition: background .12s, color .12s, box-shadow .12s; }
.mpf-chip:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mpf-chip[aria-pressed="true"] { background: var(--mj-accent-soft); box-shadow: inset 0 0 0 1px var(--mj-accent-soft-2); color: var(--mj-accent); }

.mpf-seg { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 2px; padding: 2px; border-radius: 8px; background: var(--mj-input); }
.mpf-seg button { height: 26px; border: 0; border-radius: 6px; background: transparent; color: var(--mj-fg-2); font-size: 11.5px; font-weight: 500; cursor: pointer; transition: background .12s, color .12s; }
.mpf-seg button:hover { color: var(--mj-fg); }
.mpf-seg button[aria-pressed="true"] { background: var(--mj-thumb); color: var(--mj-fg); font-weight: 600; box-shadow: 0 1px 2px rgba(0, 0, 0, .25); }

.mpf-tools { display: flex; align-items: center; gap: 2px; margin-top: 8px; }
.mpf-tool { display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 28px; min-width: 28px; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--mj-fg-2); font-size: 11.5px; font-weight: 500; cursor: pointer; transition: background .12s, color .12s; }
.mpf-tool:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mpf-tool[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-accent); }
.mpf-tool-text { padding: 0 8px; margin-left: 2px; background: var(--mj-input); color: var(--mj-fg); }
.mpf-tool-text:hover { background: var(--mj-input-hover); }
.mpf-tool svg { width: 15px; height: 15px; }
.mpf-tool-text svg { width: 13px; height: 13px; color: var(--mj-fg-3); }
.mpf-tools-sep { flex: 1; }
.mpf-pos { display: grid; grid-template-columns: auto 1fr; gap: 12px; align-items: stretch; }
.mpf-pad { position: relative; display: grid; grid-template: repeat(3, 26px) / repeat(3, 26px); padding: 3px; border-radius: 9px; background: var(--mj-input); }
.mpf-pad::before { content: ''; position: absolute; inset: 9px; border: 1px dashed var(--mj-line-2); border-radius: 4px; pointer-events: none; }
.mpf-pad button { position: relative; border: 0; border-radius: 6px; background: transparent; cursor: pointer; display: grid; place-items: center; padding: 0; transition: background .12s; }
.mpf-pad button::after { content: ''; width: 4px; height: 4px; border-radius: 50%; background: var(--mj-fg-3); opacity: .7; transition: width .15s cubic-bezier(.2, .8, .2, 1), height .15s cubic-bezier(.2, .8, .2, 1), background .15s, border-radius .15s; }
.mpf-pad button:hover { background: var(--mj-hover); }
.mpf-pad button:hover::after { opacity: 1; background: var(--mj-fg-2); }
.mpf-pad button[aria-pressed="true"]::after { width: 12px; height: 12px; border-radius: 3px; background: var(--mj-accent); opacity: 1; box-shadow: 0 0 0 3px var(--mj-accent-soft); }
.mpf.is-moved .mpf-pad button[aria-pressed="true"]::after { background: transparent; box-shadow: inset 0 0 0 1.5px var(--mj-accent); }
.mpf-xy { display: flex; flex-direction: column; gap: 6px; justify-content: center; }
.mpf-edited { display: flex; align-items: center; gap: 2px; margin-top: 2px; height: 30px; padding: 0 4px 0 10px; border-radius: 8px; background: var(--mj-override-soft); color: var(--mj-override); font-size: 11px; font-weight: 500; }
.mpf-edited > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mpf-edited-gap { flex: 1; }
.mpf-edited button { height: 22px; padding: 0 7px; border: 0; border-radius: 5px; background: none; color: var(--mj-override); font-size: 11px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap; }
.mpf-edited button:hover { background: var(--mj-override-soft); }
.mpf-edited svg { width: 12px; height: 12px; }

.mpf-switch { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 30px; cursor: pointer; }
.mpf-switch + .mpf-switch, .mpf-field + .mpf-switch { margin-top: 6px; }
.mpf-switch input { appearance: none; flex: none; width: 28px; height: 16px; margin: 0; border-radius: 8px; background: var(--mj-bg-3); position: relative; cursor: pointer; transition: background .15s; }
.mpf-switch input::after { content: ''; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: var(--mj-fg-2); transition: transform .18s cubic-bezier(.2, .8, .2, 1), background .15s; }
.mpf-switch input:checked { background: var(--mj-accent); }
.mpf-switch input:checked::after { transform: translateX(12px); background: var(--mj-accent-fg); }

.mpf-swatches { display: flex; gap: 6px; align-items: center; }
.mpf-sw { position: relative; width: 30px; height: 30px; border: 0; border-radius: 8px; padding: 0; cursor: pointer; box-shadow: inset 0 0 0 1px var(--mj-line-2); transition: box-shadow .12s, transform .12s; }
.mpf-sw:hover { transform: translateY(-1px); }
.mpf-sw[aria-pressed="true"] { box-shadow: 0 0 0 2px var(--mj-bg), 0 0 0 3.5px var(--mj-accent); }
.mpf-sw-clear { background: #fff ${CHECKER} 0 0 / 10px 10px; }
.mpf-sw-pick { background: conic-gradient(from 180deg, #e67e80, #dbbc7f, #a7c080, #83c092, #7fbbb3, #d699b6, #e67e80); overflow: hidden; }
.mpf-sw-pick input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; padding: 0; }
.mpf-sw-label { margin-left: auto; color: var(--mj-fg-3); font-size: 11px; }

/* ---------- status bar ---------- */
.mpf-status { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; padding: 0 12px; border-top: 1px solid var(--mj-line); color: var(--mj-fg-3); font-size: 11px; white-space: nowrap; }
.mpf-status-l { display: flex; align-items: center; gap: 5px; min-width: 0; overflow: hidden; }
.mpf-status-c { color: var(--mj-fg-2); display: flex; align-items: center; gap: 6px; }
.mpf-status-c b { color: var(--mj-fg); font-weight: 600; }
.mpf-status-c .is-warn { color: var(--mj-warn); }
.mpf-status-r { text-align: right; }

@media (max-width: 960px) {
  .mpf-main { grid-template-columns: 200px minmax(0, 1fr) 248px; }
  .mpf-status-l { display: none; }
}
`;

export function ensurePngFixerCss(): void {
  if (typeof document === 'undefined') return;
  if (document.head.querySelector(`style[${STYLE_ATTR}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = CSS;
  document.head.appendChild(style);
}
