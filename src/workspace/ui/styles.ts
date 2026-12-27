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
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: var(--mj-row-h, 28px); padding: 0 10px;
  border: var(--mj-border-w, 1px) solid var(--mj-line-2); border-radius: var(--mj-r-sm, 6px); background: var(--mj-bg-2); color: var(--mj-fg);
  font: 500 12px/1 var(--mj-font-ui, var(--mj-font)); cursor: pointer; white-space: nowrap;
  transition: background var(--mj-fast), border-color var(--mj-fast), opacity var(--mj-fast);
}
.${W}-btn:active:not(:disabled) { transform: translateY(1px); }
.${W}-btn:hover:not(:disabled) { background: var(--mj-bg-3); }
.${W}-btn:disabled { opacity: .45; cursor: default; }
.${W}-btn:focus-visible, .${W}-icon-btn:focus-visible, .${W}-menu-item:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.${W}-btn .${W}-ico svg { width: 14px; height: 14px; }
.${W}-btn-primary { background: var(--mj-accent); border-color: transparent; color: var(--mj-accent-fg); }
.${W}-btn-primary:hover:not(:disabled) { background: var(--mj-accent-2); }
.${W}-btn-danger { background: var(--mj-danger); border-color: transparent; color: var(--mj-accent-fg); }
.${W}-btn-danger:hover:not(:disabled) { filter: brightness(1.08); background: var(--mj-danger); }
.${W}-icon-btn {
  display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; flex: none;
  border: 0; border-radius: 6px; background: none; color: var(--mj-fg-2); cursor: pointer; transition: background var(--mj-fast), color var(--mj-fast);
}
.${W}-icon-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-icon-btn-sm { width: 22px; height: 22px; border-radius: 4px; }
.${W}-icon-btn-sm .${W}-ico svg { width: 14px; height: 14px; }
.${W}-input {
  width: 100%; height: 30px; padding: 0 9px; border: var(--mj-border-w, 1px) solid var(--mj-line-2); border-radius: var(--mj-r-sm, 6px);
  background: var(--mj-input); color: var(--mj-fg); font: 12px var(--mj-font-ui, var(--mj-font)); outline: none;
  transition: border-color var(--mj-fast), box-shadow var(--mj-fast);
}
.${W}-input:hover:not(:focus) { border-color: color-mix(in srgb, var(--mj-fg) 26%, transparent); }
.${W}-input:focus { border-color: var(--mj-accent); box-shadow: 0 0 0 1px var(--mj-accent); }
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
  background: rgba(10, 12, 13, .55); animation: mj-fade var(--mj-mid) ease-out;
}
.${W}-dialog {
  width: min(400px, 100%); max-height: calc(100vh - 32px); overflow: auto; padding: 18px 18px 14px;
  border-radius: var(--mj-r-lg, 12px); background: var(--mj-bg); color: var(--mj-fg); box-shadow: var(--mj-elevation-lg, var(--mj-shadow));
  font: 12px/1.5 var(--mj-font-ui, var(--mj-font)); animation: mj-rise .22s var(--mj-ease);
}
.${W}-dialog-wide { width: min(560px, 100%); }
.${W}-dialog.${W}-dialog-code { width: min(860px, 100%); }
.${W}-style-code { min-height: 420px; tab-size: 2; }
.${W}-style-status { font-family: var(--mj-mono); font-size: 12px; color: var(--mj-success, #2bb673); }
.${W}-style-status[data-error] { color: var(--mj-danger); }
.${W}-dialog-title { margin: 0 0 10px; font-size: 14px; font-weight: 600; }
.${W}-dialog-body p { margin: 0 0 8px; color: var(--mj-fg-2); }
.${W}-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
.${W}-changes { list-style: none; margin: 0; padding: 4px 0; max-height: 180px; overflow: auto; }
.${W}-changes li > label { display: flex; align-items: center; gap: 8px; height: 22px; color: var(--mj-fg-2); }
.${W}-changes input { margin: 0; flex: none; }
.${W}-changes li .${W}-dot + span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-change-kind { color: var(--mj-fg-3); }
.${W}-conflict { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; border-top: 1px solid var(--mj-line); }
.${W}-conflict-path { font-family: var(--mj-mono); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }


/* ---------- menus ---------- */
.${W}-menu {
  position: fixed; z-index: 1001; min-width: 200px; max-width: 320px; max-height: calc(100vh - 16px); overflow: auto; padding: 4px;
  border-radius: var(--mj-r-md, 9px); background: var(--mj-bg-2); color: var(--mj-fg); box-shadow: var(--mj-elevation-md, var(--mj-shadow)); font: 12px var(--mj-font-ui, var(--mj-font));
  animation: mj-pop var(--mj-mid) var(--mj-ease); transform-origin: var(--mj-origin, top left);
}
.${W}-menu-item {
  display: flex; align-items: center; gap: 6px; width: 100%; min-height: var(--mj-row-h, 28px); padding: 4px 10px 4px 4px;
  border: 0; border-radius: var(--mj-r-sm, 6px); background: none; text-align: left; cursor: pointer;
}
.${W}-menu-item > .${W}-ico { color: var(--mj-fg-2); }
.${W}-menu-item:hover:not(:disabled), .${W}-menu-item:focus-visible { background: color-mix(in srgb, var(--mj-accent) 20%, transparent); outline: none; }
.${W}-menu-item:disabled { opacity: .45; cursor: default; }
.${W}-menu-item.${W}-danger, .${W}-menu-item.${W}-danger > .${W}-ico { color: var(--mj-danger); }
.${W}-menu-item.${W}-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--mj-danger) 20%, transparent); }
.${W}-menu-check { width: 16px; display: inline-flex; justify-content: center; flex: none; }
/* On its way to an open submenu: the rows it crosses stay dark. */
.${W}-menu[data-aim] .${W}-menu-item:hover:not(:focus):not([aria-expanded="true"]) { background: none; }
.${W}-menu-check svg, .${W}-menu-item .${W}-ico svg { width: 14px; height: 14px; }
.${W}-menu-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-menu-hint { color: var(--mj-fg-3); font-size: 12px; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-menu-item:hover .${W}-menu-hint { color: var(--mj-fg-2); }
.${W}-menu-head { padding: 8px 10px 4px 26px; color: var(--mj-fg-3); font-size: 12px; font-weight: 500; }
.${W}-menu:focus, .${W}-menu:focus-visible { outline: none !important; }
.${W}-menu-item[aria-expanded="true"] { background: var(--mj-hover, var(--mj-bg-3)); }
.${W}-menu-item:focus .${W}-menu-hint { color: var(--mj-fg-2); }
.${W}-menu-item:focus:not(:disabled) { background: color-mix(in srgb, var(--mj-accent) 20%, transparent); outline: none; }
.${W}-menu-item.${W}-danger:focus:not(:disabled) { background: color-mix(in srgb, var(--mj-danger) 20%, transparent); }
.${W}-menu-check { color: var(--mj-accent); }
.${W}-menu-item .${W}-menu-more { margin-right: -4px; opacity: .6; }
.${W}-menu-item .${W}-menu-more svg { transform: rotate(-90deg); width: 12px; height: 12px; }
.${W}-menu-swatch { width: 14px; height: 14px; flex: none; border-radius: 50%; box-shadow: inset 0 0 0 1px var(--mj-line-2); }
.${W}-menu-plain .${W}-menu-item { padding-left: 10px; }
.${W}-menu-plain .${W}-menu-head { padding-left: 10px; }
.${W}-menu-title { display: flex; align-items: center; gap: 6px; min-height: 28px; padding: 3px 10px 5px; color: var(--mj-fg); }
.${W}-menu-title > .${W}-ico { color: var(--mj-fg-2); flex: none; }
.${W}-menu-title .${W}-ico svg { width: 14px; height: 14px; }
.${W}-menu-title-name { flex: none; max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.${W}-menu-title .${W}-menu-hint { flex: 1; min-width: 0; max-width: none; }
.${W}-menu-strip { display: flex; gap: 2px; padding: 0 4px 2px; }
.${W}-menu-strip .${W}-menu-tool { flex: 1; min-height: 30px; padding: 0; justify-content: center; }
.${W}-menu-tool .${W}-ico svg { width: 15px; height: 15px; }
.${W}-menu-tool .${W}-menu-label { position: absolute; width: 1px; height: 1px; flex: none; clip-path: inset(50%); }
.${W}-menu-sep { height: 1px; margin: 4px 6px; background: var(--mj-line); }

/* ---------- toasts ---------- */
.${W}-toasts { position: fixed; left: 50%; bottom: 40px; transform: translateX(-50%); z-index: 1002; display: grid; gap: 8px; justify-items: center; pointer-events: none; }
.${W}-toasts[data-place="top"] { top: 56px; bottom: auto; }
.${W}-toasts[data-place="left"] { left: 16px; bottom: 40px; transform: none; justify-items: start; }
.${W}-toasts[data-place="right"] { left: auto; right: 16px; bottom: 40px; transform: none; justify-items: end; }
.${W}-toast {
  position: relative; display: flex; align-items: center; gap: 9px; max-width: min(520px, calc(100vw - 32px)); min-height: 38px; padding: 8px 14px 8px 11px;
  border-radius: 10px; overflow: hidden; pointer-events: auto; background: var(--mj-bg-3); color: var(--mj-fg);
  font: 500 12.5px/18px var(--mj-font); box-shadow: var(--mj-shadow); animation: mj-rise .22s var(--mj-ease);
}
.${W}-toasts[data-place="top"] .${W}-toast { --mj-from: -8px; animation-name: mj-pop; }
.${W}-toast > .${W}-ico { color: var(--mj-accent); }
.${W}-toast-done > .${W}-ico { color: var(--mj-success); }
.${W}-toast-error > .${W}-ico { color: var(--mj-danger); }
.${W}-toast > span:not(.${W}-ico) { min-width: 0; overflow-wrap: anywhere; }
.${W}-toast-action {
  flex: none; height: 24px; margin: 0 -7px 0 5px; padding: 0 9px; border: 0; border-radius: 6px; background: var(--mj-accent-soft-2); color: var(--mj-fg);
  font: 600 12px/1 var(--mj-font); cursor: pointer; transition: background var(--mj-fast);
}
.${W}-toast-action:hover { background: color-mix(in srgb, var(--mj-accent) 46%, transparent); }
.${W}-toast-action:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
/* How long there is to press it; it waits while the pointer is on the message. */
.${W}-toast-time {
  position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: var(--mj-accent); opacity: .7; transform-origin: left;
  animation: mj-drain linear forwards;
}
.${W}-toast:is(:hover, :focus-within) .${W}-toast-time { animation-play-state: paused; }

/* ---------- home (page: home/HomePage.svelte) ---------- */
html.${W}-home-open .gjs-editor-cont { visibility: hidden; }
html.${W}-booting .gjs-editor-cont, html.${W}-booting .${W}-home { visibility: hidden; }

/* ---------- file switcher (dropdown from the top bar) ---------- */
.${W}-files-pop {
  position: fixed; z-index: 990; width: 320px; height: min(520px, calc(100vh - 72px)); display: flex; flex-direction: column;
  border-radius: 10px; background: var(--mj-bg); color: var(--mj-fg); font: 12px/16px var(--mj-font);
  box-shadow: 0 0 0 1px var(--mj-line-2, rgba(255,255,255,.1)), var(--mj-shadow); animation: mj-pop var(--mj-mid) var(--mj-ease); overflow: hidden;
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
/* New, beside the tree's filter. */
.${W}-tree-add { position: absolute; z-index: 1; top: 7px; right: 7px; width: 26px; height: 26px; }
.${W}-tree-add .${W}-ico svg { width: 15px; height: 15px; }

/* ---------- code view sidebar: Files › uses, Changes, Graph ---------- */
.${W}-uses { flex: none; max-height: 45%; overflow: auto; padding: 2px 0 6px; border-bottom: 1px solid var(--mj-line); }
.${W}-uses[hidden] { display: none; }
.${W}-uses-head {
  display: flex; align-items: center; gap: 4px; width: 100%; height: 26px; padding: 0 10px 0 6px; border: 0;
  background: none; color: var(--mj-fg-2); font: 600 12px var(--mj-font); cursor: pointer; text-align: left;
}
.${W}-uses-head:hover { color: var(--mj-fg); }
.${W}-uses-head .${W}-ico { display: inline-flex; }
.${W}-uses-head .${W}-ico svg { width: 13px; height: 13px; transition: transform .15s; }
.${W}-uses-closed .${W}-ico svg { transform: rotate(-90deg); }
.${W}-uses-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.${W}-uses-list { padding: 0 6px; }
.${W}-uses-row {
  display: flex; align-items: center; gap: 7px; width: 100%; min-width: 0; height: 24px; padding: 0 8px 0 10px; border: 0;
  border-radius: 5px; background: none; color: var(--mj-fg); font: 400 12px var(--mj-font); cursor: pointer; text-align: left; white-space: nowrap;
}
.${W}-uses-row:hover { background: var(--mj-hover); }
.${W}-uses-row.${W}-uses-on { background: var(--mj-active); font-weight: 600; }
.${W}-uses-row:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${W}-uses-row .${W}-ico { display: inline-flex; flex: none; color: var(--mj-fg-3); }
.${W}-uses-row .${W}-ico svg { width: 14px; height: 14px; }
.${W}-uses-row[data-kind="mail"] .${W}-ico { color: var(--mj-accent); }
.${W}-uses-row[data-kind="palette"] .${W}-ico { color: var(--mj-override); }
.${W}-uses-row[data-kind="code"] .${W}-ico { color: var(--mj-warn); }
.${W}-uses-name { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.${W}-uses-end { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; padding-left: 6px; flex: none; }
.${W}-uses-tag { padding: 1px 5px; border-radius: 4px; background: var(--mj-bg-2); color: var(--mj-fg-3); font-size: 11px; font-weight: 600; }
.${W}-uses-count { color: var(--mj-fg-3); font-size: 12px; font-variant-numeric: tabular-nums; }
.${W}-git { flex: none; width: 12px; text-align: center; font: 600 11px var(--mj-mono); }
.${W}-git-added { color: var(--mj-success); }
.${W}-git-modified { color: var(--mj-warn); }
.${W}-git-deleted { color: var(--mj-danger); }
.${W}-uses-name.${W}-git-deleted { text-decoration: line-through; }

.${W}-code-view { flex: 1; min-height: 0; overflow: hidden; }
.${W}-code-view[hidden] { display: none; }
.${W}-icon-btn:disabled { opacity: .35; cursor: default; }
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
.${W}-code-input { height: auto; min-height: 220px; padding: 8px; font: 12px/16px var(--mj-mono); resize: vertical; white-space: pre; }

/* ---------- top bar ---------- */
/* The wordmark and app menu at the left of the bar (file and branch too without the shell). */
.${W}-topleft { display: flex; align-items: center; gap: 2px; min-width: 0; max-width: 50%; margin-left: -1px; /* the wordmark where the pages' header has it */ }
.${W}-brand {
  display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 7px; border: 0;
  background: none; color: var(--mj-fg); font: 500 15.5px/1 var(--mj-font); letter-spacing: -.01em; cursor: pointer; white-space: nowrap;
}
.${W}-brand:hover { background: var(--mj-hover); }
.${W}-appmenu {
  display: inline-flex; align-items: center; justify-content: center; width: 22px; padding: 0; border: 0;
  background: none; color: var(--mj-fg-2); cursor: pointer; transition: background .12s, color .12s;
}
.${W}-appmenu:hover, .${W}-appmenu[aria-expanded="true"] { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-appmenu:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.${W}-appmenu .${W}-ico, .${W}-appmenu svg { width: 14px; height: 14px; }
.${W}-brandbar { display: flex; align-items: center; gap: 0; }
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
.${W}-crumb { display: flex; align-items: center; gap: 4px; height: 100%; margin-left: 2px; font: 500 12px var(--mj-font); color: var(--mj-fg); min-width: 0; }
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
  background: var(--mj-bg-2); color: var(--mj-fg-2); cursor: pointer; font: 500 12px var(--mj-font);
}
.${W}-branch:hover { background: var(--mj-bg-3); color: var(--mj-fg); }
.${W}-branch .${W}-ico svg { width: 13px; height: 13px; }
/* In the bottom status bar: branch, then the files you came from and the open file. */
.${W}-crumb-status { gap: 2px; margin: 0; height: auto; font: 500 12px var(--mj-font); color: var(--mj-fg-2); min-width: 0; }
.${W}-crumb-status .${W}-branch { flex: none; height: 24px; padding: 0 6px; gap: 5px; border-radius: 5px; background: none; color: var(--mj-fg-2); font: inherit; }
.${W}-crumb-status .${W}-branch:hover, .${W}-crumb-status .${W}-branch[aria-expanded="true"] { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-crumb-status .${W}-branch > span:not(.${W}-ico) { max-width: 120px; overflow: hidden; text-overflow: ellipsis; }
.${W}-crumb-status .${W}-crumb-file, .${W}-crumb-status .${W}-trail-step { height: 24px; padding: 0 6px; gap: 5px; border-radius: 5px; min-width: 0; }
.${W}-crumb-status .${W}-crumb-file { color: var(--mj-fg); }
.${W}-crumb-status .${W}-ico svg { width: 13px; height: 13px; }
.${W}-crumb-status .${W}-crumb-file .${W}-ico, .${W}-crumb-status .${W}-branch .${W}-ico { color: var(--mj-fg-3); }
/* No carets: the bar stays quiet (the tooltips say what a click does). */
.${W}-crumb-status .${W}-branch > .${W}-ico:last-child, .${W}-crumb-status .${W}-crumb-file > .${W}-ico:last-child { display: none; }
.${W}-crumb-status .${W}-trail { min-width: 0; }
/* Canvas | Code: which of the two fills the page. */
.${W}-mode { display: flex; align-items: center; gap: 2px; flex: none; margin-right: 12px; }
.${W}-mode[hidden] { display: none; }
.${W}-mode button { padding: 0 9px; border: 0; background: none; font: 500 12px/1 var(--mj-font); cursor: pointer; }
.${W}-mode button:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${W}-mode button:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.gjs-pn-options > .mah-search { margin-right: 4px; }
/* In the top bar's centre: the files you came from, then the open file. Compact, no caret. */
.${W}-crumb-center {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 1;
  height: auto; margin: 0; gap: 2px; max-width: min(520px, 100% - 1180px); font: 500 12px var(--mj-font); color: var(--mj-fg-2);
}
/* Clear of the bar's right half, where Search shrinks at these widths too. */
@media (max-width: 1400px) { .${W}-crumb-center { max-width: calc(100% - 1080px); } }
@media (max-width: 1180px) { .${W}-crumb-center { max-width: max(110px, 100% - 990px); } }
@media (max-width: 1020px) { .${W}-crumb-center { max-width: 120px; } .${W}-mode { margin-right: 4px; } .${W}-mode button { padding: 0 6px; } }
.${W}-crumb-center .${W}-crumb-file, .${W}-crumb-center .${W}-trail-step { padding: 0 7px; gap: 6px; min-width: 0; }
.${W}-crumb-center .${W}-crumb-file { flex: 0 1 auto; color: var(--mj-fg); }
.${W}-crumb-center .${W}-trail { flex: 0 1 auto; }
.${W}-crumb-center .${W}-trail-step { max-width: 140px; }
.${W}-crumb-center .${W}-ico svg { width: 14px; height: 14px; }
.${W}-crumb-center .${W}-crumb-file > .${W}-ico:last-child { display: none; }
.${W}-save {
  position: relative; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border: 0;
  color: var(--mj-fg-2); font: 500 12px/1 var(--mj-font); cursor: pointer; white-space: nowrap;
  transition: background .12s, color .12s;
}
.${W}-save:disabled { cursor: default; }
.${W}-save-dot { width: 13px; height: 13px; flex: none; display: grid; place-items: center; color: var(--mj-success); }
.${W}-save-dot > * { grid-area: 1 / 1; }
.${W}-save-dot svg { width: 13px; height: 13px; stroke-width: 2.4; }
.${W}-save-dot::before { content: ''; grid-area: 1 / 1; width: 6px; height: 6px; border-radius: 50%; background: var(--mj-accent); scale: 0; transition: scale var(--mj-mid) var(--mj-ease); }
/* Unsaved: softly tinted pill with accent dot — Export stays the one solid primary CTA. */
.${W}-save-dirty { background: var(--mj-accent-soft); color: var(--mj-fg); }
.${W}-save-dirty .${W}-save-dot::before { scale: 1; }
.${W}-save-dirty .${W}-save-dot > * { visibility: hidden; }
.${W}-save-dirty:hover { background: var(--mj-accent-soft-2); }
@media (max-width: 720px) {
  .${W}-save { width: 28px; padding: 0; justify-content: center; }
  .${W}-save-label { display: none; }
}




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
