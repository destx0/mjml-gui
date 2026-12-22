/** Workspace UI styles (home, pages, top bar, history, dialogs…), on the editor tokens. */
const W = 'mjws';

export const WORKSPACE_CSS = `
.${W}-ico { display: inline-flex; flex: none; }
.${W}-ico svg { width: 16px; height: 16px; }
/* Resets at zero specificity, so component rules always win. */
:where([class^="${W}-"], [class^="${W}-"] *, [class^="${W}-"] *::before, [class^="${W}-"] *::after) { box-sizing: border-box; }
:where([class^="${W}-"] button, [class^="${W}-"] input, [class^="${W}-"] select):not(:where(.ui, .ui *)) { font: inherit; color: inherit; }
[class*="${W}-"] [hidden], [class*="${W}-"][hidden] { display: none !important; }

/* ---------- buttons, inputs ---------- */
.${W}-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 28px; padding: 0 10px;
  border: 1px solid var(--mj-line-2); border-radius: 6px; background: var(--mj-bg-2); color: var(--mj-fg);
  font: 500 11px/1 var(--mj-font); cursor: pointer; white-space: nowrap;
}
.${W}-btn:hover:not(:disabled) { background: var(--mj-bg-3); }
.${W}-btn:disabled { opacity: .45; cursor: default; }
.${W}-btn:focus-visible, .${W}-icon-btn:focus-visible, .${W}-menu-item:focus-visible, .${W}-card:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.${W}-btn .${W}-ico svg { width: 14px; height: 14px; }
.${W}-btn-primary { background: var(--mj-accent); border-color: transparent; color: var(--mj-accent-fg); }
.${W}-btn-primary:hover:not(:disabled) { background: var(--mj-accent-2); }
.${W}-btn-danger { background: var(--mj-danger); border-color: transparent; color: var(--mj-accent-fg); }
.${W}-btn-danger:hover:not(:disabled) { filter: brightness(1.08); background: var(--mj-danger); }
.${W}-btn-quiet { background: none; border-color: transparent; color: var(--mj-fg-2); }
.${W}-btn-quiet:hover:not(:disabled) { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-btn-lg { height: 36px; padding: 0 16px; font-size: 12.5px; border-radius: 8px; }
.${W}-icon-btn {
  display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; flex: none;
  border: 0; border-radius: 6px; background: none; color: var(--mj-fg-2); cursor: pointer;
}
.${W}-icon-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-icon-btn-sm { width: 22px; height: 22px; border-radius: 4px; }
.${W}-icon-btn-sm .${W}-ico svg { width: 14px; height: 14px; }
.${W}-input, .${W}-select {
  width: 100%; height: 30px; padding: 0 9px; border: 1px solid var(--mj-line-2); border-radius: 6px;
  background: var(--mj-input); color: var(--mj-fg); font: 12px var(--mj-font); outline: none;
}
.${W}-select { width: auto; height: 28px; padding-right: 6px; cursor: pointer; }
.${W}-input:focus, .${W}-select:focus { border-color: var(--mj-accent); box-shadow: 0 0 0 1px var(--mj-accent); }
.${W}-label { display: block; color: var(--mj-fg-2); font-weight: 500; margin: 0 0 5px; }
.${W}-hint { color: var(--mj-fg-3); margin: 6px 0 0; line-height: 1.5; }
.${W}-form, .${W}-field { display: grid; gap: 2px; }
.${W}-form > .${W}-label:not(:first-child) { margin-top: 10px; }
.${W}-settings-head { margin: 18px 0 2px; padding-top: 14px; border-top: 1px solid var(--mj-line); font-size: 12px; font-weight: 600; color: var(--mj-fg); }
.${W}-seg { display: inline-flex; padding: 2px; gap: 2px; border-radius: 7px; background: var(--mj-bg-3); }
.${W}-seg button { border: 0; background: none; height: 24px; padding: 0 10px; border-radius: 5px; color: var(--mj-fg-2); cursor: pointer; font-weight: 500; }
.${W}-seg button[aria-checked="true"] { background: var(--mj-thumb, var(--mj-bg)); color: var(--mj-fg); box-shadow: 0 1px 2px rgba(0,0,0,.2); }

/* change marks: added / modified / deleted */
.${W}-dot { width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--mj-warn); }
.${W}-dot-added { background: var(--mj-success, #2bb673); }
.${W}-dot-deleted { background: var(--mj-danger); }

/* ---------- dialogs ---------- */
.${W}-backdrop {
  position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 16px;
  background: rgba(10, 12, 13, .55); animation: ${W}-fade .12s ease-out;
}
.${W}-dialog {
  width: min(400px, 100%); max-height: calc(100vh - 32px); overflow: auto; padding: 18px 18px 14px;
  border-radius: 12px; background: var(--mj-bg); color: var(--mj-fg); box-shadow: var(--mj-shadow);
  font: 12px/1.5 var(--mj-font); animation: ${W}-rise .14s ease-out;
}
.${W}-dialog-wide { width: min(560px, 100%); }
.${W}-dialog.${W}-dialog-code { width: min(860px, 100%); }
.${W}-style-code { min-height: 420px; tab-size: 2; }
.${W}-style-status { font-family: var(--mj-mono); font-size: 11px; color: var(--mj-success, #2bb673); }
.${W}-style-status[data-error] { color: var(--mj-danger); }
.${W}-dialog-title { margin: 0 0 10px; font-size: 14px; font-weight: 600; }
.${W}-dialog-body p { margin: 0 0 8px; color: var(--mj-fg-2); }
.${W}-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
.${W}-changes { list-style: none; margin: 0; padding: 4px 0; max-height: 180px; overflow: auto; }
.${W}-changes li { display: flex; align-items: center; gap: 8px; height: 22px; color: var(--mj-fg-2); }
.${W}-changes li > span:nth-child(2) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-change-kind { color: var(--mj-fg-3); }
.${W}-conflict { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; border-top: 1px solid var(--mj-line); }
.${W}-conflict-path { font-family: var(--mj-mono); font-size: 11px; overflow: hidden; text-overflow: ellipsis; }

@keyframes ${W}-fade { from { opacity: 0; } }
@keyframes ${W}-rise { from { opacity: 0; transform: translateY(6px) scale(.99); } }
@media (prefers-reduced-motion: reduce) { .${W}-backdrop, .${W}-dialog, .${W}-toast { animation: none; } }

/* ---------- menus ---------- */
.${W}-menu {
  position: fixed; z-index: 1001; min-width: 200px; max-width: 320px; max-height: 70vh; overflow: auto; padding: 4px;
  border-radius: 9px; background: var(--mj-bg-2); color: var(--mj-fg); box-shadow: var(--mj-shadow); font: 12px var(--mj-font);
}
.${W}-menu-item {
  display: flex; align-items: center; gap: 6px; width: 100%; min-height: 28px; padding: 4px 10px 4px 4px;
  border: 0; border-radius: 6px; background: none; text-align: left; cursor: pointer;
}
.${W}-menu-item:hover:not(:disabled), .${W}-menu-item:focus-visible { background: var(--mj-accent); color: var(--mj-accent-fg); outline: none; }
.${W}-menu-item:disabled { opacity: .45; cursor: default; }
.${W}-menu-item.${W}-danger { color: var(--mj-danger); }
.${W}-menu-item.${W}-danger:hover { background: var(--mj-danger); color: var(--mj-accent-fg); }
.${W}-menu-check { width: 16px; display: inline-flex; justify-content: center; flex: none; }
.${W}-menu-check svg, .${W}-menu-item .${W}-ico svg { width: 14px; height: 14px; }
.${W}-menu-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-menu-hint { color: var(--mj-fg-3); font-size: 11px; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-menu-item:hover .${W}-menu-hint { color: inherit; opacity: .75; }
.${W}-menu-head { padding: 8px 10px 4px 26px; color: var(--mj-fg-3); font-size: 11px; font-weight: 500; }
.${W}-menu-sep { height: 1px; margin: 4px 6px; background: var(--mj-line); }

/* ---------- toasts ---------- */
.${W}-toasts { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: 1002; display: grid; gap: 8px; justify-items: center; pointer-events: none; }
.${W}-toasts[data-place="top"] { top: 56px; bottom: auto; }
.${W}-toasts[data-place="left"] { left: 16px; bottom: 40px; transform: none; justify-items: start; }
.${W}-toasts[data-place="right"] { left: auto; right: 16px; bottom: 40px; transform: none; justify-items: end; }
.${W}-toast {
  display: flex; align-items: center; gap: 12px; padding: 9px 14px; border-radius: 9px; pointer-events: auto;
  background: var(--mj-fg); color: var(--mj-bg); font: 500 12px var(--mj-font); box-shadow: var(--mj-shadow); animation: ${W}-rise .16s ease-out;
}
.${W}-toast-error { background: var(--mj-danger); color: #fff; }
.${W}-toast-action { border: 0; background: none; padding: 0; color: inherit; font-weight: 700; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }

/* ---------- home: welcome + projects ---------- */
html.${W}-home-open .gjs-editor-cont { visibility: hidden; }
html.${W}-booting .gjs-editor-cont, html.${W}-booting .${W}-home { visibility: hidden; }
.${W}-home {
  position: fixed; inset: 0; z-index: 900; overflow: auto; background: var(--mj-canvas); color: var(--mj-fg);
  font: 12px/1.5 var(--mj-font); -webkit-font-smoothing: antialiased;
}
.${W}-home-head {
  position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 12px;
  height: 44px; padding: 0 16px; background: var(--mj-bg); border-bottom: 1px solid var(--mj-line);
}
.${W}-home-right { display: flex; align-items: center; gap: 8px; min-width: 0; }
.${W}-home-brand { display: flex; align-items: center; gap: 8px; font-weight: 500; font-size: 17px; letter-spacing: -.01em; }
.${W}-home-brand .${W}-ico { color: var(--mj-accent); }
.${W}-home-folder {
  display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 0; border-radius: 6px;
  background: none; color: var(--mj-fg-2); cursor: pointer; font-weight: 500;
}
.${W}-home-folder:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-welcome { max-width: 560px; margin: 0 auto; padding: 14vh 24px 48px; }
.${W}-welcome h1 { margin: 0 0 12px; font-size: 28px; line-height: 1.15; font-weight: 600; letter-spacing: -.01em; }
.${W}-lead { margin: 0 0 28px; font-size: 14px; line-height: 1.6; color: var(--mj-fg-2); max-width: 60ch; text-wrap: pretty; }
.${W}-welcome-actions { display: flex; flex-wrap: wrap; gap: 10px; }
.${W}-projects { max-width: 1180px; margin: 0 auto; padding: 32px 24px 64px; }
.${W}-projects-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
.${W}-projects-top h1 { margin: 0; font-size: 20px; font-weight: 600; }
.${W}-grid { display: grid; grid-template-columns: repeat(auto-fill, 240px); gap: 24px 20px; }
.${W}-empty { grid-column: 1 / -1; padding: 32px 0; color: var(--mj-fg-2); }
.${W}-empty p { margin: 0; }
.${W}-card {
  position: relative; display: block; width: 240px; padding: 0; border: 0; background: none; text-align: left;
  color: inherit; cursor: pointer; border-radius: 10px;
}
.${W}-thumb {
  position: relative; width: 240px; height: 180px; overflow: hidden; border-radius: 10px;
  background: var(--mj-bg); box-shadow: 0 0 0 1px var(--mj-line-2); transition: box-shadow .12s;
}
.${W}-card:hover .${W}-thumb { box-shadow: 0 0 0 2px var(--mj-accent); }
.${W}-thumb-frame {
  position: absolute; left: 0; top: 0; width: 600px; height: 450px; border: 0; background: #fff;
  transform: scale(.4); transform-origin: 0 0; pointer-events: none;
}
.${W}-thumb-lib { display: grid; place-items: center; background: var(--mj-bg-2); color: var(--mj-accent); }
.${W}-thumb-new { display: grid; place-items: center; background: none; color: var(--mj-fg-3); box-shadow: inset 0 0 0 1px var(--mj-line-2); }
.${W}-thumb-new .${W}-ico svg { width: 28px; height: 28px; stroke-width: 1.4; }
.${W}-card-new:hover .${W}-thumb-new { color: var(--mj-accent); background: var(--mj-accent-soft); }
.${W}-thumb-lib .${W}-ico svg { width: 40px; height: 40px; stroke-width: 1.2; }
.${W}-card-meta { padding: 10px 2px 0; }
.${W}-card-name { font-weight: 600; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-right: 28px; }
.${W}-card-sub { color: var(--mj-fg-3); margin-top: 1px; }
.${W}-card-more { position: absolute; right: 0; top: 186px; opacity: 0; }
.${W}-card:hover .${W}-card-more, .${W}-card-more:focus-visible { opacity: 1; }
@media (max-width: 560px) {
  .${W}-grid { grid-template-columns: 1fr; }
  .${W}-card, .${W}-thumb { width: 100%; }
}

/* ---------- file switcher (dropdown from the top bar) ---------- */
.${W}-files-pop {
  position: fixed; z-index: 990; width: 320px; height: min(520px, calc(100vh - 72px)); display: flex; flex-direction: column;
  border-radius: 10px; background: var(--mj-bg); color: var(--mj-fg); font: 11px/16px var(--mj-font);
  box-shadow: 0 0 0 1px var(--mj-line-2, rgba(255,255,255,.1)), var(--mj-shadow); animation: ${W}-rise .12s ease-out; overflow: hidden;
}
.${W}-files-pop[hidden] { display: none; }
.${W}-pages { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.${W}-pages-head { display: flex; align-items: center; gap: 2px; height: 40px; padding: 0 8px; border-bottom: 1px solid var(--mj-line); flex: none; }
.${W}-pages-title {
  display: flex; align-items: center; gap: 2px; min-width: 0; height: 28px; padding: 0 6px; border: 0; border-radius: 6px;
  background: none; font-weight: 600; cursor: pointer;
}
.${W}-pages-title:hover { background: var(--mj-hover); }
.${W}-pages-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-pages-title .${W}-ico { color: var(--mj-fg-3); }

/* ---------- @pierre/trees workspace file explorer ---------- */
.${W}-tree-wrap {
  flex: 1; min-height: 0; display: flex; flex-direction: column;
  background: var(--mj-bg); color: var(--mj-fg);
}
.${W}-tree-wrap.${W}-pages-drop { outline: 2px dashed var(--mj-accent); outline-offset: -4px; }
.${W}-tree-bar {
  flex: none; display: flex; align-items: center; gap: 2px; height: 30px; padding: 0 6px 0 10px;
  border-bottom: 1px solid var(--mj-line);
}
.${W}-tree-heading { flex: 1; font-size: 11.5px; font-weight: 600; color: var(--mj-fg); }

/* ---------- code view sidebar: Files › uses, Changes, Graph ---------- */
.${W}-uses { flex: none; max-height: 45%; overflow: auto; padding: 2px 0 6px; border-bottom: 1px solid var(--mj-line); }
.${W}-uses[hidden] { display: none; }
.${W}-uses-head {
  display: flex; align-items: center; gap: 4px; width: 100%; height: 26px; padding: 0 10px 0 6px; border: 0;
  background: none; color: var(--mj-fg-2); font: 600 11px var(--mj-font); cursor: pointer; text-align: left;
}
.${W}-uses-head:hover { color: var(--mj-fg); }
.${W}-uses-head .${W}-ico { display: inline-flex; }
.${W}-uses-head .${W}-ico svg { width: 13px; height: 13px; transition: transform .15s; }
.${W}-uses-closed .${W}-ico svg { transform: rotate(-90deg); }
.${W}-uses-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-uses-list { padding: 0 6px; }
.${W}-uses-row, .${W}-change-main {
  display: flex; align-items: center; gap: 7px; width: 100%; min-width: 0; height: 24px; padding: 0 8px 0 10px; border: 0;
  border-radius: 5px; background: none; color: var(--mj-fg); font: 400 11.5px var(--mj-font); cursor: pointer; text-align: left; white-space: nowrap;
}
.${W}-uses-row:hover { background: var(--mj-hover); }
.${W}-uses-row.${W}-uses-on { background: var(--mj-active); font-weight: 600; }
.${W}-uses-row:focus-visible, .${W}-change-main:focus-visible, .${W}-change-act:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${W}-uses-row .${W}-ico, .${W}-change-main .${W}-ico { display: inline-flex; flex: none; color: var(--mj-fg-3); }
.${W}-uses-row .${W}-ico svg, .${W}-change-main .${W}-ico svg { width: 14px; height: 14px; }
.${W}-uses-row[data-kind="mail"] .${W}-ico { color: var(--mj-accent); }
.${W}-uses-row[data-kind="palette"] .${W}-ico { color: var(--mj-override); }
.${W}-uses-row[data-kind="code"] .${W}-ico { color: var(--mj-warn); }
.${W}-uses-name { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.${W}-uses-end { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; padding-left: 6px; flex: none; }
.${W}-uses-tag { padding: 1px 5px; border-radius: 4px; background: var(--mj-bg-2); color: var(--mj-fg-3); font-size: 10px; font-weight: 600; }
.${W}-uses-count { color: var(--mj-fg-3); font-size: 11px; font-variant-numeric: tabular-nums; }
.${W}-git { flex: none; width: 12px; text-align: center; font: 600 10.5px var(--mj-mono); }
.${W}-git-added { color: var(--mj-success); }
.${W}-git-modified { color: var(--mj-warn); }
.${W}-git-deleted { color: var(--mj-danger); }
.${W}-uses-name.${W}-git-deleted, .${W}-change-row .${W}-git-deleted + * { text-decoration: line-through; }

.${W}-changes-view { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: auto; }
.${W}-changes-view[hidden] { display: none; }
.${W}-changes-view .${W}-tree-heading { flex: none; }
.${W}-changes-count { margin: 0 auto 0 6px; color: var(--mj-fg-3); font-weight: 600; font-variant-numeric: tabular-nums; }
.${W}-icon-btn:disabled { opacity: .35; cursor: default; }
.${W}-commit { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px 10px; }
.${W}-commit-msg {
  min-height: 44px; resize: vertical; padding: 6px 8px; border: 1px solid var(--mj-line-2); border-radius: 6px;
  background: var(--mj-input); color: var(--mj-fg); font: 12px/1.4 var(--mj-font); outline: none;
}
.${W}-commit-msg::placeholder { color: var(--mj-fg-3); }
.${W}-commit-msg:focus { border-color: var(--mj-accent); box-shadow: 0 0 0 1px var(--mj-accent); }
.${W}-commit-btn { justify-content: center; height: 28px; }
.${W}-commit-btn:disabled { opacity: .45; cursor: default; }
.${W}-changes-list { padding: 0 6px 8px; }
.${W}-change-row { display: flex; align-items: center; gap: 2px; padding-right: 8px; border-radius: 5px; }
.${W}-change-row:hover { background: var(--mj-hover); }
.${W}-change-main { flex: 1; background: none !important; }
.${W}-change-dir { color: var(--mj-fg-3); font-size: 11px; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.${W}-change-acts { display: none; gap: 2px; flex: none; }
.${W}-change-row:hover .${W}-change-acts, .${W}-change-row:focus-within .${W}-change-acts { display: inline-flex; }
.${W}-change-act {
  display: inline-grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 4px;
  background: none; color: var(--mj-fg-2); cursor: pointer;
}
.${W}-change-act[hidden] { display: none; }
.${W}-change-act:hover { background: var(--mj-active); color: var(--mj-fg); }
.${W}-change-act .${W}-ico { display: inline-flex; }
.${W}-change-act .${W}-ico svg { width: 13px; height: 13px; }
.${W}-changes-empty { margin: 4px 0; padding: 0 10px; color: var(--mj-fg-3); }
.${W}-code-graph { flex: 1; min-height: 0; overflow: auto; }
.${W}-code-graph[hidden] { display: none; }
.${W}-tree-wrap[hidden] { display: none; }
.${W}-tree-host {
  flex: 1; min-height: 0; position: relative; overflow: hidden;
  --trees-bg-override: var(--mj-bg);
  --trees-bg-muted-override: var(--mj-hover);
  --trees-fg-override: var(--mj-fg);
  --trees-fg-muted-override: var(--mj-fg-2);
  --trees-accent-override: var(--mj-accent);
  --trees-border-color-override: var(--mj-line);
  --trees-selected-bg-override: var(--mj-active);
  --trees-selected-fg-override: var(--mj-fg);
  --trees-selected-focused-border-color-override: var(--mj-accent);
  --trees-focus-ring-color-override: var(--mj-accent);
  --trees-input-bg-override: var(--mj-input);
  --trees-search-bg-override: var(--mj-input);
  --trees-search-fg-override: var(--mj-fg);
  --trees-scrollbar-thumb-override: var(--mj-scroll);
  --trees-indent-guide-bg-override: var(--mj-line);
  --trees-font-family-override: var(--mj-font);
  --trees-font-size-override: 11.5px;
  --trees-git-added-color-override: var(--mj-success);
  --trees-git-modified-color-override: var(--mj-warn);
  --trees-git-deleted-color-override: var(--mj-danger);
  --trees-status-added-override: var(--mj-success);
  --trees-status-modified-override: var(--mj-warn);
  --trees-status-deleted-override: var(--mj-danger);
}
.${W}-tree-host > file-tree-container {
  display: block; width: 100%; height: 100%;
}

/* Import: drop files on the tree; pasted .mah */
.${W}-pages-drop { box-shadow: inset 0 0 0 2px var(--mj-accent); background: var(--mj-accent-soft); }
.${W}-code-input { height: auto; min-height: 220px; padding: 8px; font: 11px/16px var(--mj-mono); resize: vertical; white-space: pre; }

/* ---------- top bar ---------- */
/* The wordmark and app menu at the left of the bar (file and branch too without the shell). */
.${W}-topleft { display: flex; align-items: center; gap: 2px; min-width: 0; max-width: 50%; margin-left: -4px; }
.${W}-brand {
  display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 7px; border: 0; border-radius: 6px;
  background: none; color: var(--mj-fg); font: 500 15.5px/1 var(--mj-font); letter-spacing: -.01em; cursor: pointer; white-space: nowrap;
}
.${W}-brand:hover { background: var(--mj-hover); }
.${W}-appmenu {
  display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 26px; padding: 0; border: 0; border-radius: 6px;
  background: none; color: var(--mj-fg-3); cursor: pointer; transition: background .12s, color .12s;
}
.${W}-appmenu:hover, .${W}-appmenu[aria-expanded="true"] { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-appmenu:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${W}-appmenu .${W}-ico, .${W}-appmenu svg { width: 14px; height: 14px; }
.${W}-home-brand .${W}-appmenu { margin-left: -4px; }
.${W}-brandbar { display: flex; align-items: center; gap: 0; }
.${W}-home-brand .${W}-appmenu .${W}-ico { color: inherit; }
.${W}-wordmark { display: inline-flex; align-items: baseline; line-height: 1; white-space: nowrap; user-select: none; }
.${W}-wm-mah {
  font-family: 'Bodoni Moda', Georgia, serif; font-style: italic; font-weight: 600; font-size: 1.15em;
  color: var(--mj-fg-2); margin-right: .06em;
}
.${W}-wm-mail {
  font-family: 'Space Grotesk', var(--mj-font); font-weight: 700; letter-spacing: -.035em; color: var(--mj-fg);
}
.${W}-wm-i { position: relative; display: inline-block; letter-spacing: 0; margin-right: -.035em; }
.${W}-wm-i::after {
  content: ''; position: absolute; left: 50%; bottom: .745em; width: .136em; height: .136em;
  border-radius: .015em; background: var(--mj-danger); transform: translateX(-50%);
}
.${W}-crumb { display: flex; align-items: center; gap: 4px; height: 100%; margin-left: 2px; font: 500 11.5px var(--mj-font); color: var(--mj-fg); min-width: 0; }
.${W}-crumb[hidden] { display: none; }
.${W}-slash { color: var(--mj-fg-3); font-size: 13px; opacity: .5; margin: 0 2px; user-select: none; }
.${W}-crumb-file {
  display: inline-flex; align-items: center; gap: 6px; max-width: 240px; height: 28px; padding: 0 6px 0 8px; border: 0; border-radius: 6px;
  background: none; color: var(--mj-fg); font: inherit; cursor: pointer;
}
.${W}-crumb-file:hover, .${W}-crumb-file[aria-expanded="true"] { background: var(--mj-hover); }
.${W}-crumb-file:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${W}-crumb-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-crumb-file .${W}-ico { color: var(--mj-fg-3); display: inline-flex; }
.${W}-crumb-file .${W}-ico svg { width: 14px; height: 14px; }
.${W}-trail { display: flex; align-items: center; gap: 2px; min-width: 0; }
.${W}-trail[hidden] { display: none; }
.${W}-trail-step {
  display: inline-flex; align-items: center; gap: 6px; max-width: 160px; height: 28px; padding: 0 6px; border: 0; border-radius: 6px;
  background: none; color: var(--mj-fg-2); font: inherit; cursor: pointer; min-width: 0;
}
.${W}-trail-step:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-trail-step:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${W}-trail-step .${W}-ico { color: var(--mj-fg-3); display: inline-flex; }
.${W}-trail-step .${W}-ico svg { width: 14px; height: 14px; }
.${W}-trail-sep { color: var(--mj-fg-3); user-select: none; padding: 0 1px; }
.${W}-branch {
  display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 5px 0 7px; border: 0; border-radius: 6px;
  background: var(--mj-bg-2); color: var(--mj-fg-2); cursor: pointer; font: 500 11px var(--mj-font);
}
.${W}-branch:hover { background: var(--mj-bg-3); color: var(--mj-fg); }
.${W}-branch .${W}-ico svg { width: 13px; height: 13px; }
/* In the bottom status bar: branch, then the files you came from and the open file. */
.${W}-crumb-status { gap: 2px; margin: 0; height: auto; font: 500 11px var(--mj-font); color: var(--mj-fg-2); min-width: 0; }
.${W}-crumb-status .${W}-branch { flex: none; height: 22px; padding: 0 6px; gap: 5px; border-radius: 5px; background: none; color: var(--mj-fg-2); font: inherit; }
.${W}-crumb-status .${W}-branch:hover, .${W}-crumb-status .${W}-branch[aria-expanded="true"] { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-crumb-status .${W}-branch > span:not(.${W}-ico) { max-width: 120px; overflow: hidden; text-overflow: ellipsis; }
.${W}-crumb-status .${W}-crumb-file, .${W}-crumb-status .${W}-trail-step { height: 22px; padding: 0 6px; gap: 5px; border-radius: 5px; min-width: 0; }
.${W}-crumb-status .${W}-crumb-file { color: var(--mj-fg); }
.${W}-crumb-status .${W}-ico svg { width: 13px; height: 13px; }
.${W}-crumb-status .${W}-crumb-file .${W}-ico, .${W}-crumb-status .${W}-branch .${W}-ico { color: var(--mj-fg-3); }
/* No carets: the bar stays quiet (the tooltips say what a click does). */
.${W}-crumb-status .${W}-branch > .${W}-ico:last-child, .${W}-crumb-status .${W}-crumb-file > .${W}-ico:last-child { display: none; }
.${W}-crumb-status .${W}-trail { min-width: 0; }
/* Canvas | Code: which of the two fills the page. */
.${W}-mode { display: flex; align-items: center; gap: 2px; flex: none; margin-right: 12px; }
.${W}-mode[hidden] { display: none; }
.${W}-mode button { height: 28px; padding: 0 9px; border: 0; border-radius: 6px; background: none; color: var(--mj-fg-3); font: 500 12px/1 var(--mj-font); cursor: pointer; }
.${W}-mode button:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-mode button[aria-checked="true"] { background: var(--mj-active); color: var(--mj-fg); }
.${W}-mode button:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
/* In the top bar's centre: the files you came from, then the open file. Compact, no caret. */
.${W}-crumb-center {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 1;
  height: auto; margin: 0; gap: 2px; max-width: min(520px, 100% - 1030px); font: 500 12px var(--mj-font); color: var(--mj-fg-2);
}
/* Clear of the bar's right half, where Search shrinks at these widths too. */
@media (max-width: 1180px) { .${W}-crumb-center { max-width: calc(100% - 930px); } }
@media (max-width: 1020px) { .${W}-crumb-center { max-width: 120px; } .${W}-mode { margin-right: 4px; } .${W}-mode button { padding: 0 6px; } }
.${W}-crumb-center .${W}-crumb-file, .${W}-crumb-center .${W}-trail-step { height: 26px; padding: 0 7px; gap: 6px; border-radius: 6px; min-width: 0; }
.${W}-crumb-center .${W}-crumb-file { flex: 0 1 auto; color: var(--mj-fg); }
.${W}-crumb-center .${W}-trail { flex: 0 1 auto; }
.${W}-crumb-center .${W}-trail-step { max-width: 140px; }
.${W}-crumb-center .${W}-ico svg { width: 14px; height: 14px; }
.${W}-crumb-center .${W}-crumb-file > .${W}-ico:last-child { display: none; }
.${W}-save {
  position: relative; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border: 0; border-radius: 6px;
  background: transparent; color: var(--mj-fg-3); font: 500 11px/1 var(--mj-font); cursor: pointer; white-space: nowrap;
  transition: background .12s, color .12s;
}
.${W}-save:disabled { cursor: default; }
.${W}-save-dot { width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--mj-success); opacity: .75; }
/* Unsaved: softly tinted pill with accent dot — Export stays the one solid primary CTA. */
.${W}-save-dirty { background: var(--mj-accent-soft); color: var(--mj-fg); }
.${W}-save-dirty .${W}-save-dot { background: var(--mj-accent); opacity: 1; }
.${W}-save-dirty:hover { background: var(--mj-accent-soft-2); }
@media (max-width: 720px) {
  .${W}-save { width: 28px; padding: 0; justify-content: center; }
  .${W}-save-label { display: none; }
}


/* ---------- right panel: History tab (Git Graph) ---------- */
.${W}-history { flex: 1; min-height: 0; overflow: auto; font: 11px/16px var(--mj-font); padding-bottom: 32px; }
.${W}-hist-bar {
  position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 8px 10px 8px 12px; background: var(--mj-bg); border-bottom: 1px solid var(--mj-line);
}
.${W}-hist-branch { display: inline-flex; align-items: center; gap: 5px; min-width: 0; color: var(--mj-fg); font-weight: 600; }
.${W}-hist-branch span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-hist-branch svg { width: 13px; height: 13px; color: var(--mj-accent); }
.${W}-hist-scope button { height: 21px; padding: 0 7px; font-size: 10.5px; }
.${W}-hist-note { margin: 4px 0 0; color: var(--mj-fg-3); line-height: 1.5; }

.${W}-graph-list { list-style: none; margin: 0; padding: 4px 0; }
.${W}-gnode { position: relative; }
.${W}-gnode-row {
  display: flex; align-items: stretch; width: 100%; padding: 0 10px 0 6px; border: 0;
  background: none; text-align: left; cursor: pointer; color: inherit;
}
.${W}-gnode-row:hover { background: var(--mj-hover); }
.${W}-gnode-open > .${W}-gnode-row { background: var(--mj-active); }
.${W}-graph-rail {
  position: relative; flex: none; display: flex; flex-direction: column; align-items: flex-start;
  overflow: visible;
}
.${W}-graph-svg { display: block; flex: none; }
.${W}-graph-cont { display: block; flex: 1; min-height: 0; }
.${W}-graph-rail-cont { align-self: stretch; }
.${W}-gnode-body { flex: 1; min-width: 0; padding: 7px 0 7px 4px; display: grid; gap: 2px; }
.${W}-gnode-head { display: flex; align-items: center; gap: 5px; min-width: 0; flex-wrap: wrap; }
.${W}-gnode-refs { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.${W}-ref-pill {
  display: inline-flex; align-items: center; height: 16px; padding: 0 5px; border-radius: 4px;
  background: var(--mj-bg-3); color: var(--mj-fg-2); font: 600 10px/1 var(--mj-font);
  border: 1px solid var(--mj-line-2); white-space: nowrap;
}
.${W}-ref-pill-cur {
  background: color-mix(in srgb, var(--ref-color, var(--mj-accent)) 22%, transparent);
  border-color: color-mix(in srgb, var(--ref-color, var(--mj-accent)) 55%, transparent);
  color: var(--mj-fg);
}
.${W}-gnode-msg {
  color: var(--mj-fg); font-weight: 500; min-width: 0; overflow: hidden; text-overflow: ellipsis;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
}
.${W}-gnode-msg-wip { color: var(--mj-warn); }
.${W}-gnode-count {
  display: inline-flex; align-items: center; justify-content: center; min-width: 16px; height: 16px;
  padding: 0 5px; border-radius: 999px; background: color-mix(in srgb, var(--mj-warn) 22%, transparent);
  color: var(--mj-warn); font: 600 10px/1 var(--mj-font);
}
.${W}-gnode-meta { color: var(--mj-fg-3); font-size: 10.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.${W}-gnode-sha { font-family: var(--mj-mono); font-size: 10px; color: var(--mj-fg-2); }

.${W}-gnode-drawer { display: flex; align-items: stretch; padding: 0 10px 0 6px; }
.${W}-gnode-drawer-inner { flex: 1; min-width: 0; padding: 4px 0 10px 4px; display: grid; gap: 6px; }
.${W}-gnode-actions { display: flex; flex-wrap: wrap; gap: 5px; }
.${W}-gnode-actions .${W}-btn { height: 24px; padding: 0 8px; font-size: 10.5px; }

.${W}-diff-files { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; max-height: 180px; overflow: auto; }
.${W}-diff-file-btn {
  display: flex; align-items: center; gap: 6px; width: 100%; height: 24px; padding: 0 6px;
  border: 0; border-radius: 5px; background: none; color: var(--mj-fg-2); text-align: left; cursor: pointer;
}
.${W}-diff-file-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-diff-file-active, .${W}-diff-file-active:hover { background: var(--mj-active); color: var(--mj-fg); font-weight: 500; }
.${W}-diff-file-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--mj-mono); font-size: 10.5px; }
.${W}-diff-badge {
  flex: none; width: 14px; text-align: center; font: 700 10px/1 var(--mj-mono);
}
.${W}-diff-badge-added { color: var(--mj-success); }
.${W}-diff-badge-modified { color: var(--mj-warn); }
.${W}-diff-badge-deleted { color: var(--mj-danger); }

/* ---------- overlays: preview + @pierre/diffs ---------- */
.${W}-overlay { position: fixed; inset: 0; z-index: 950; display: flex; flex-direction: column; background: var(--mj-canvas); color: var(--mj-fg); font: 12px/1.5 var(--mj-font); }
.${W}-overlay-bar { display: flex; align-items: center; gap: 12px; height: 44px; padding: 0 8px 0 16px; background: var(--mj-bg); border-bottom: 1px solid var(--mj-line); flex: none; }
.${W}-overlay-title { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 10px; overflow: hidden; white-space: nowrap; }
.${W}-overlay-title b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.${W}-overlay-title span { color: var(--mj-fg-3); }
.${W}-overlay-tools { display: flex; align-items: center; gap: 8px; }
.${W}-overlay-body { flex: 1; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }
.${W}-diff-shell { flex: 1; min-height: 0; display: flex; }
.${W}-diff-nav {
  flex: none; width: 240px; overflow: auto; padding: 10px 8px; background: var(--mj-bg);
  border-right: 1px solid var(--mj-line); display: flex; flex-direction: column; gap: 6px;
}
.${W}-diff-nav .${W}-diff-files { max-height: none; }
.${W}-diff-nav-head { padding: 0 6px 4px; font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--mj-fg-3); }
.${W}-diff-pane { flex: 1; min-width: 0; min-height: 0; overflow: auto; padding: 14px 16px; }
.${W}-pierre-diff { border-radius: 8px; overflow: hidden; border: 1px solid var(--mj-line-2); }
.${W}-diff-empty { padding: 28px; text-align: center; color: var(--mj-fg-3); margin: 0; }
.${W}-preview-single { display: flex; justify-content: center; padding: 24px; min-height: 100%; overflow: auto; flex: 1; }
.${W}-preview-frame { width: 100%; max-width: 680px; height: calc(100vh - 96px); border: 0; border-radius: 4px; background: #fff; box-shadow: var(--mj-frame-shadow, 0 0 0 1px rgba(0,0,0,.1)); }
.${W}-compare { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding: 0; height: 100%; }
.${W}-compare-side { margin: 0; display: flex; flex-direction: column; min-width: 0; }
.${W}-compare-side figcaption { padding: 0 2px 8px; color: var(--mj-fg-2); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-compare-side .${W}-preview-frame { flex: 1; max-width: none; height: auto; }
@media (max-width: 760px) {
  .${W}-compare { grid-template-columns: 1fr; }
  .${W}-diff-shell { flex-direction: column; }
  .${W}-diff-nav { width: auto; max-height: 160px; border-right: 0; border-bottom: 1px solid var(--mj-line); }
}

/* Insert: hide a category with no blocks (e.g. Components before you make one). */
.gjs-block-category:not(:has(.gjs-block)) { display: none; }

/* ---------- Design panel: presets ---------- */
.mjf-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.mjf-chip {
  display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 2px 0 7px; border-radius: 6px;
  background: var(--mj-accent-soft); color: var(--mj-fg); font-weight: 500;
}
.mjf-chip-ico, .mjf-chip-ico svg { width: 12px !important; height: 12px !important; color: var(--mj-accent); display: inline-flex; }
.mjf-chip-missing { background: var(--mj-bg-3); color: var(--mj-fg-3); text-decoration: line-through; }
.mjf-chip-x { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border: 0; border-radius: 4px; background: none; color: var(--mj-fg-2); cursor: pointer; padding: 0; }
.mjf-chip-x:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjf-chip-x svg { width: 12px !important; height: 12px !important; }
.mjf-preset-actions { display: flex; gap: 10px; }
.mjf-preset-actions .mjf-link { margin-left: 0; }
.mjf-preset-empty { color: var(--mj-fg-3); line-height: 1.45; }
.mjf-preset-row { display: flex; align-items: center; gap: 8px; height: 28px; margin: 0 -8px 0 0; }
.mjf-preset-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mjf-preset-count { color: var(--mj-fg-3); }
.mjf-preset-row .mjf-icon-btn { opacity: 0; }
.mjf-preset-row:hover .mjf-icon-btn, .mjf-preset-row .mjf-icon-btn:focus-visible { opacity: 1; }
`;

export function ensureWorkspaceStyles(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined) {
  if (!doc || doc.getElementById('mjws-styles')) return;
  const style = doc.createElement('style');
  style.id = 'mjws-styles';
  style.textContent = WORKSPACE_CSS;
  doc.head.appendChild(style);
}
