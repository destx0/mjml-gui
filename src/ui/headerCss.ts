/**
 * The header, the same on every page and in every Look: the editor's top
 * bar (two GrapesJS panels) and the pages' own (`kit/AppHeader.svelte`,
 * `.mah-header`). Both are drawn from the `--mj-bar-*` tokens below; a Look
 * says its values, and only what tokens can't say has rules of its own.
 *
 *   bar      its ground, the line under it, its shadow
 *   tool     what does something: undo, Save, +, a page's actions, close
 *   on       what is open or pressed: a tab, Canvas | Code | Preview, a tool
 *   field    Search (Ctrl+P), and a page's own search
 *   track    what Canvas | Code | Preview lies in
 *
 * Part of the Looks' stylesheet (looks.ts), so it is there before the page is.
 */

/** Both headers. The editor's right half is a panel of its own, on top of the first. */
const BAR = ':is(.gjs-pn-commands, .gjs-pn-options, .mah-header)';
const TOOL = ':is(.mjws-save, .gjs-pn-btn, .mah-vstrip-btn, .mah-vstrip-ws, [data-slot="button"], [data-slot="popover-trigger"])';
/** The one solid button of a page. */
const MAIN = ':is(.mjml-export-btn, .bg-primary, [data-variant="default"])';
const FIELD = ':is(.mah-search, [data-slot="input"])';
const TAB = ':is(.mah-vtab, .mjws-mode > button)';
/** Those with words in them. */
const NAMED = ':is(.mah-vtab:not(.mah-vtab-pinned), .mjws-mode > button)';
const TAB_ON = ':is(.mah-vtab[aria-selected="true"], .mjws-mode > button[aria-checked="true"])';
/** Studio's Inboxes button too: it is down while they are there. */
const TOOL_ON = ':is([aria-pressed="true"], .gjs-pn-active, [data-clients][aria-expanded="true"])';
/** The mark that slides behind the chosen mode (feel.ts). */
const MODE_MARK = '.mjws-mode:has(> [aria-checked="true"])::before';

/** What wears `--mj-bar-on`. */
export const BAR_ON = `${BAR} ${TAB_ON}, ${BAR} ${TOOL}${TOOL_ON}`;

const at = (look?: string) => `html[data-mjml-theme]${look ? `[data-mah-look="${look}"]` : ''} ${BAR}`;

export const HEADER_CSS = `
/* ==================== The header, in every Look ==================== */
html[data-mjml-theme] {
  --mj-bar-w: var(--mj-border-w, 1px);
  --mj-bar-bg: var(--mj-bg);
  --mj-bar-line: var(--mj-line-2);
  --mj-bar-shadow: none;
  --mj-bar-h: 28px;
  --mj-bar-r: var(--ds-r-ctl);
  --mj-bar-tool: transparent;
  --mj-bar-tool-hover: var(--mj-hover);
  --mj-bar-tool-shadow: none;
  --mj-bar-tool-press: none;
  --mj-bar-on: var(--mj-active);
  --mj-bar-on-shadow: inset 0 0 0 1px var(--mj-line-2);
  --mj-bar-on-ink: var(--mj-fg);
  --mj-bar-on-ico: var(--mj-accent);
  --mj-bar-field: var(--mj-bg-2);
  --mj-bar-field-shadow: inset 0 0 0 1px var(--mj-line);
  --mj-bar-track: transparent;
  --mj-bar-track-shadow: none;
  --mj-bar-track-pad: 0px;
}
html[data-mah-look="glass"][data-mjml-theme] {
  --mj-bar-bg: linear-gradient(180deg, color-mix(in srgb, #ffffff 5%, transparent), transparent), var(--mj-glass-bg);
  --mj-bar-line: var(--mj-glass-rim);
  --mj-bar-shadow: var(--mj-glass-spec), 0 6px 18px -12px rgb(0 0 0 / 0.5);
  --mj-bar-r: var(--ds-r-ctl);
  --mj-bar-tool: color-mix(in srgb, var(--mj-fg) 5%, transparent);
  --mj-bar-tool-hover: color-mix(in srgb, var(--mj-fg) 11%, transparent);
  --mj-bar-tool-shadow: var(--mj-glass-spec);
  --mj-bar-on: color-mix(in srgb, var(--mj-fg) 13%, transparent);
  --mj-bar-on-shadow: var(--mj-glass-spec), inset 0 0 0 1px var(--mj-line-2), 0 1px 4px rgb(0 0 0 / 0.16);
  --mj-bar-field: color-mix(in srgb, var(--mj-fg) 6%, transparent);
  --mj-bar-field-shadow: var(--mj-glass-spec), inset 0 0 0 1px var(--mj-line-2);
  --mj-bar-track: color-mix(in srgb, var(--mj-fg) 5%, transparent);
  --mj-bar-track-shadow: inset 0 0 0 1px var(--mj-line);
  --mj-bar-track-pad: 2px;
}
html[data-mah-look="tactile"][data-mjml-theme] {
  --mj-bar-bg: linear-gradient(180deg, color-mix(in srgb, #ffffff 5%, transparent), rgb(0 0 0 / 0.03)), var(--mj-bg);
  --mj-bar-shadow: 0 1px 0 rgb(0 0 0 / 0.16);
  --mj-bar-sheen: linear-gradient(180deg, color-mix(in srgb, #ffffff 7%, transparent), rgb(0 0 0 / 0.05));
  --mj-bar-tool: var(--mj-bar-sheen), var(--mj-bg);
  --mj-bar-tool-hover: var(--mj-bar-sheen), var(--mj-bg-2);
  --mj-bar-tool-shadow: var(--mj-tactile-raise);
  --mj-bar-tool-press: var(--mj-tactile-press);
  --mj-bar-on: var(--mj-bar-sheen), var(--mj-bg-2);
  --mj-bar-on-shadow: var(--mj-tactile-raise);
  --mj-bar-field: color-mix(in srgb, #000000 7%, var(--mj-bg));
  --mj-bar-field-shadow: var(--mj-tactile-well);
  --mj-bar-track: var(--mj-bar-field);
  --mj-bar-track-shadow: var(--mj-tactile-well);
  --mj-bar-track-pad: 2px;
}
html[data-mjml-theme="light"][data-mah-look="tactile"] { --mj-bar-field: color-mix(in srgb, #000000 3%, var(--mj-bg)); }
html[data-mah-look="swiss"][data-mjml-theme] {
  --mj-bar-w: 2px;
  --mj-bar-on: transparent;
  --mj-bar-on-shadow: inset 0 -2px 0 var(--mj-accent);
  --mj-bar-field: transparent;
  --mj-bar-field-shadow: inset 0 0 0 1.5px var(--mj-line-2);
}
html[data-mah-look="terminal"][data-mjml-theme] {
  --mj-bar-h: 24px;
  --mj-bar-on: transparent;
  --mj-bar-on-shadow: none;
  --mj-bar-field: transparent;
  --mj-bar-field-shadow: inset 0 0 0 1px var(--mj-line-2);
}
html[data-mah-look="blender"][data-mjml-theme] {
  --mj-bar-h: 24px;
  --mj-bar-bg: color-mix(in srgb, #000000 14%, var(--mj-bg));
  --mj-bar-on: var(--mj-accent);
  --mj-bar-on-shadow: var(--ds-main-shadow);
  --mj-bar-on-ink: var(--mj-accent-fg);
  --mj-bar-on-ico: var(--mj-accent-fg);
  --mj-bar-field: var(--ds-field);
  --mj-bar-field-shadow: var(--ds-field-shadow);
  --mj-bar-track: var(--ds-btn);
  --mj-bar-track-shadow: var(--mj-dcc-edge);
}
html[data-mjml-theme="light"][data-mah-look="blender"] { --mj-bar-bg: color-mix(in srgb, #000000 4%, var(--mj-bg)); }
html[data-mah-look="linear"][data-mjml-theme] {
  --mj-bar-on: var(--ds-row-on);
  --mj-bar-on-shadow: none;
  --mj-bar-on-ico: var(--mj-fg);
  --mj-bar-tool-hover: var(--ds-row-hover);
  --mj-bar-field: var(--ds-field);
  --mj-bar-field-shadow: var(--ds-field-shadow);
}
html[data-mah-look="paper"][data-mjml-theme] {
  --mj-bar-on: var(--ds-btn);
  --mj-bar-on-shadow: var(--ds-btn-shadow);
  --mj-bar-field: var(--ds-field);
  --mj-bar-field-shadow: var(--ds-field-shadow);
  --mj-bar-track: var(--mj-bg-2);
  --mj-bar-track-pad: 2px;
}

/* The bar itself. */
${at().replace('.gjs-pn-options, ', '')} {
  box-sizing: border-box;
  height: var(--mj-topbar-h, 44px);
  background: var(--mj-bar-bg);
  border-bottom: var(--mj-bar-w) solid var(--mj-bar-line);
  box-shadow: var(--mj-bar-shadow);
}
html[data-mjml-theme] .gjs-pn-options { box-sizing: border-box; border-bottom: var(--mj-bar-w) solid transparent; }
html[data-mah-look="glass"][data-mjml-theme] :is(.gjs-pn-commands, .mah-header) {
  -webkit-backdrop-filter: blur(14px) saturate(1.25);
  backdrop-filter: blur(14px) saturate(1.25);
}

/* Everything in it: one height, one corner, the theme's letters. */
${at()} :is(button, a, .gjs-pn-btn):not(.mah-vtab-close, .mjws-mode > button),
${at()} :is(.mah-vtab, .mah-search, [data-slot="input"]) { border-radius: var(--mj-bar-r); }
${at()} :is(${TOOL}, ${FIELD}, .mjws-brand, .mjws-appmenu, .mjws-crumb-file, .mjws-trail-step) { box-sizing: border-box; height: var(--mj-bar-h); }
${at()} :is(${TOOL}, .mah-search, .mah-vtab, .mjws-mode > button) { font-family: var(--mj-font-ui); }
${at()} ${TOOL} { min-width: var(--mj-bar-h); min-height: 0; }
${at()} :is(${TOOL}, ${FIELD}) { font-size: 12px; }
${at()} .gjs-pn-btn:not(.mjml-export-btn) { width: var(--mj-bar-h); }

/* Tools. */
${at()} ${TOOL}:not(${MAIN}, .mjws-save-dirty, ${TOOL_ON}) { background: var(--mj-bar-tool); color: var(--mj-fg-2); }
${at()} ${TOOL}:not(${MAIN}, .mjws-save-dirty, ${TOOL_ON}):is(:hover, [aria-expanded="true"]) { background: var(--mj-bar-tool-hover); color: var(--mj-fg); }
${at()} ${TOOL}:not(${MAIN}) { border-color: transparent; background-clip: border-box; box-shadow: var(--mj-bar-tool-shadow); }
${at()} ${TOOL}:not(${MAIN}):active { box-shadow: var(--mj-bar-tool-press); }
${at()} ${TOOL}${TOOL_ON}:not(${MAIN}) { background: var(--mj-bar-on); color: var(--mj-bar-on-ink); box-shadow: var(--mj-bar-on-shadow); }
/* The main button is solid all the time, also while what it opened is there. */
${at()} ${TOOL}${MAIN} { border-color: transparent; background: var(--ds-sheen), var(--ds-main); color: var(--mj-accent-fg); box-shadow: var(--ds-main-shadow); }
${at()} ${TOOL}${MAIN}:is(:hover, [aria-expanded="true"], .gjs-pn-active) { background: var(--ds-sheen), var(--ds-main-hover); }
${at()} ${TOOL}${MAIN}:active { box-shadow: var(--ds-btn-press); }

/* Tabs, and Canvas | Code | Preview. */
${at()} ${TAB} { box-sizing: border-box; height: var(--mj-bar-h); border: 0; color: var(--mj-fg-2); }
${at()} ${TAB}:hover { color: var(--mj-fg); }
${at()} ${TAB_ON} { color: var(--mj-bar-on-ink); --mj-fg-3: var(--mj-bar-on-ink); }
${at()} .mah-vtab[aria-selected="true"] .mah-vtab-ico { color: var(--mj-bar-on-ico); }
${at()} .mah-vtab[aria-selected="true"] { background: var(--mj-bar-on); box-shadow: var(--mj-bar-on-shadow); }
${at()} .mjws-mode { padding: var(--mj-bar-track-pad); border-radius: var(--mj-bar-r); background: var(--mj-bar-track); box-shadow: var(--mj-bar-track-shadow); }
${at()} .mjws-mode > button { height: calc(var(--mj-bar-h) - 2 * var(--mj-bar-track-pad)); border-radius: var(--mj-bar-r); }
${at()} ${MODE_MARK} { border-radius: var(--mj-bar-r); background: var(--mj-bar-on); box-shadow: var(--mj-bar-on-shadow); }

/* A narrow window: the editor's bar in two rows. The tabs and Search above, what is done with the email under them. */
html[data-mjml-theme] { --mj-bar-row: var(--mj-topbar-h, 44px); }
@media (max-width: 800px) {
  html[data-mjml-theme] .gjs-editor-cont { --mj-topbar-h: calc(2 * var(--mj-bar-row)); }
  html[data-mjml-theme] .gjs-editor-cont .gjs-pn-panel.gjs-pn-commands { align-items: flex-start; }
  html[data-mjml-theme] .gjs-editor-cont .gjs-pn-panel.gjs-pn-commands > .mjws-topleft { height: var(--mj-bar-row); align-items: center; }
  html[data-mjml-theme] .gjs-editor-cont .gjs-pn-panel.gjs-pn-commands > :is(.mah-vstrip-in-topbar, .mjws-crumb-center) { top: calc(var(--mj-bar-row) / 2); }
  html[data-mjml-theme] .gjs-editor-cont .gjs-pn-panel.gjs-pn-options { top: var(--mj-bar-row); left: 0; right: 0; width: auto; height: var(--mj-bar-row); }
  html[data-mjml-theme] .gjs-editor-cont .gjs-pn-panel.gjs-pn-options > .mjws-mode { margin-right: auto; }
  html[data-mjml-theme] .gjs-editor-cont .gjs-pn-panel.gjs-pn-options > .mah-search { position: absolute; right: 8px; bottom: calc(100% + (var(--mj-bar-row) - var(--mj-bar-h)) / 2); margin: 0; }
}
@media (max-width: 440px) {
  html[data-mjml-theme] .gjs-editor-cont .gjs-pn-panel.gjs-pn-options .mjml-export-btn > span { display: none; }
  html[data-mjml-theme] .gjs-editor-cont .gjs-pn-panel.gjs-pn-options .mjml-export-btn { padding: 0 7px; }
}

/* Search. */
${at()} ${FIELD} { border-color: transparent; background: var(--mj-bar-field); color: var(--mj-fg-2); }
${at()} ${FIELD} { box-shadow: var(--mj-bar-field-shadow); }
${at()} .mah-search:hover { background: var(--mj-bar-tool-hover); color: var(--mj-fg); }
${at()} [data-slot="input"] { color: var(--mj-fg); }
/* Its keys: read, not only seen. */
${at()} .mah-search kbd { color: var(--mj-fg-2); }

/* Tactile: what is pressed goes down. */
html[data-mah-look="tactile"][data-mjml-theme] ${BAR} ${TOOL}${TOOL_ON}:not(${MAIN}) { box-shadow: var(--mj-tactile-press); }
html[data-mah-look="tactile"][data-mjml-theme] ${BAR} .mah-search:active { box-shadow: var(--mj-tactile-press); }

/* Swiss: a tab is as tall as the bar, so the line under the open one lies on the bar's own. */
${at('swiss')} :is(.mah-vstrip, .mah-vstrip-list, .mah-vtab, .mjws-mode, .mjws-mode > button) { height: calc(var(--mj-bar-row) - var(--mj-bar-w)); }
${at('swiss')} ${TAB_ON} { font-weight: 700; }
${at('swiss')} .mjws-mode > button[aria-checked="true"] { box-shadow: var(--mj-bar-on-shadow); }
${at('swiss')} .mjws-mode::before { display: none; }

/* Terminal: the open one in brackets; the others keep their room. */
${at('terminal')} ${TAB} { padding-inline: 4px; }
${at('terminal')} ${NAMED}::before { content: '['; }
${at('terminal')} ${NAMED}::after { content: ']'; }
${at('terminal')} ${NAMED}::before, ${at('terminal')} ${NAMED}::after { flex: none; color: var(--mj-accent); font-weight: 700; visibility: hidden; }
${at('terminal')} ${TAB_ON}::before, ${at('terminal')} ${TAB_ON}::after { visibility: visible; }
${at('terminal')} .mah-vtab-pinned[aria-selected="true"] { box-shadow: inset 0 0 0 1px var(--mj-line-2); }
${at('terminal')} ${TOOL}${TOOL_ON}:not(${MAIN}) { box-shadow: inset 0 0 0 1px var(--mj-line-2); }
${at('terminal')} .mjws-mode::before { display: none; }
`;
