/**
 * Theme Picker modal + Settings appearance control.
 *
 * Works on every page in the SPA (Projects, Editor, Studio, PNG Fixer,
 * Compatibility Guide, Send Test). Brings together:
 *   - 5 Structural Looks (with rich visual mini-previews + optional suggested palette button)
 *   - 4 Switchable Icon Packs (with real sample icons rendered in each pack's style)
 *   - 28 Omarchy Color Palettes (with Dark/Light filter, keyboard nav, live hover preview)
 * All three filter live via fuzzy search; Esc/backdrop reverts uncommitted previews.
 */
import { best } from '../core/fuzzy';
import {
  ICON_PACKS,
  type IconPackId,
  type IconPackInfo,
  applyIconPack,
  currentIconPack,
  uiIcon,
} from '../icons';
import { leave } from './feel';
import { LOOKS, type LookId, type LookInfo, applyLook, currentLook } from './looks';
import { ResolvedThemeTokens, applyTheme, currentThemeId, currentThemeInfo, listThemes } from './theme';
import { themeWords } from './themeWords';

const STYLE_ATTR = 'data-mjml-theme-picker-css';
const BACKDROP_CLASS = 'mjtp-backdrop';

const CSS = `
.${BACKDROP_CLASS} {
  position: fixed; inset: 0; z-index: 2000;
  display: grid; place-items: center; padding: 20px;
  background: rgba(8, 10, 12, 0.56);
  animation: mj-fade .12s ease-out;
}
.mjtp-modal {
  width: min(660px, 100%); max-height: min(680px, calc(100vh - 40px));
  display: flex; flex-direction: column;
  border-radius: var(--mj-r-lg, 12px); overflow: hidden;
  background: var(--mj-bg); color: var(--mj-fg);
  border: var(--mj-border-w, 1px) solid var(--mj-line-2);
  box-shadow: var(--mj-elevation-lg, var(--mj-shadow));
  font: 12px/1.4 var(--mj-font-ui, var(--mj-font));
  animation: mj-rise .22s var(--mj-ease);
}
.mjtp-modal *, .mjtp-modal *::before, .mjtp-modal *::after { box-sizing: border-box; }
.mjtp-head {
  display: flex; align-items: center; gap: 10px;
  padding: 13px 14px 11px 18px;
  border-bottom: 1px solid var(--mj-line);
}
.mjtp-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--mj-fg); }
.mjtp-active-pill {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 2px 8px; border-radius: 999px;
  background: var(--mj-accent-soft); color: var(--mj-fg);
  font-size: 12px; font-weight: 600;
}
.mjtp-spacer { flex: 1; }
.mjtp-close {
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; padding: 0; border: 0; border-radius: var(--mj-r-sm, 6px);
  background: none; color: var(--mj-fg-2); cursor: pointer;
}
.mjtp-close:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjtp-close svg { width: 15px; height: 15px; }

.mjtp-controls {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 10px 18px;
  border-bottom: 1px solid var(--mj-line);
  background: var(--mj-bg);
}
.mjtp-search-wrap {
  position: relative; flex: 1; min-width: 180px;
  display: flex; align-items: center;
}
.mjtp-search-ico {
  position: absolute; left: 9px; display: inline-flex; color: var(--mj-fg-3); pointer-events: none;
}
.mjtp-search-ico svg { width: 14px; height: 14px; }
.mjtp-search {
  width: 100%; height: 30px; padding: 0 10px 0 30px;
  border: 1px solid var(--mj-line-2); border-radius: var(--mj-r-sm, 7px);
  background: var(--mj-input); color: var(--mj-fg);
  font: 12px var(--mj-font-ui, var(--mj-font)); outline: none;
}
.mjtp-search::placeholder { color: var(--mj-fg-3); }
.mjtp-search:focus { border-color: var(--mj-accent); box-shadow: 0 0 0 1px var(--mj-accent); }

.mjtp-seg {
  display: inline-flex; padding: 2px; gap: 2px; border-radius: var(--mj-r-sm, 7px);
  background: var(--mj-bg-2); border: 1px solid var(--mj-line);
}
.mjtp-seg button {
  height: 24px; padding: 0 9px; border: 0; border-radius: var(--mj-r-xs, 5px);
  background: none; color: var(--mj-fg-2); font: 500 12px/1 var(--mj-font-ui, var(--mj-font));
  cursor: pointer; white-space: nowrap;
}
.mjtp-seg button:hover { color: var(--mj-fg); }
.mjtp-seg button[aria-pressed="true"] {
  background: var(--mj-accent); color: var(--mj-accent-fg); font-weight: 600;
}

.mjtp-body {
  flex: 1; min-height: 0; overflow: auto;
  padding: 12px 18px 16px;
  display: flex; flex-direction: column; gap: 14px;
  scrollbar-width: thin; scrollbar-color: var(--mj-scroll) transparent;
}
.mjtp-sec { display: flex; flex-direction: column; gap: 7px; }
.mjtp-sec[hidden] { display: none; }
.mjtp-sec-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
}
.mjtp-sec-label {
  font-size: 11px; font-weight: 600; color: var(--mj-fg-3); letter-spacing: 0.03em; text-transform: uppercase;
}
.mjtp-suggest-btn {
  display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px;
  border-radius: var(--mj-r-xs, 5px); border: 1px solid var(--mj-line-2);
  background: var(--mj-bg-2); color: var(--mj-fg-2); font: 500 11px/1 var(--mj-font-ui, var(--mj-font));
  cursor: pointer;
}
.mjtp-suggest-btn:hover { border-color: var(--mj-accent); color: var(--mj-fg); }
.mjtp-suggest-btn[hidden] { display: none; }

/* Look selector strip */
.mjtp-looks {
  display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 7px;
}
.mjtp-look-card {
  display: flex; flex-direction: column; gap: 5px;
  padding: 7px; border-radius: var(--mj-r-md, 8px); text-align: left; cursor: pointer;
  background: var(--mj-bg-2); color: var(--mj-fg);
  border: 1.5px solid var(--mj-line); transition: border-color .1s, background .1s;
}
.mjtp-look-card:hover, .mjtp-look-card:focus-visible { border-color: var(--mj-accent); outline: none; }
.mjtp-look-card[data-selected="true"] { border-color: var(--mj-accent); box-shadow: 0 0 0 1px var(--mj-accent-soft-2); }
.mjtp-look-pv {
  position: relative; height: 34px; width: 100%; overflow: hidden;
  background: var(--mj-canvas); border: 1px solid var(--mj-line-2);
  display: flex; flex-direction: column; padding: 4px; gap: 3px;
}
.mjtp-look-pv-bar { display: flex; align-items: center; gap: 3px; }
.mjtp-look-pv-tab { font-size: 8px; line-height: 1; padding: 2px 4px; color: var(--mj-fg); background: var(--mj-active); }
.mjtp-look-pv-body { flex: 1; display: flex; gap: 3px; align-items: center; }
.mjtp-look-pv-in { flex: 1; height: 9px; background: var(--mj-bg-2); border: 1px solid var(--mj-line-2); }
.mjtp-look-pv-btn { width: 16px; height: 9px; background: var(--mj-accent); }
/* Per-look miniature visual traits */
.mjtp-look-pv[data-pv="classic"] { border-radius: 5px; }
.mjtp-look-pv[data-pv="classic"] :is(.mjtp-look-pv-tab, .mjtp-look-pv-in, .mjtp-look-pv-btn) { border-radius: 3px; }
.mjtp-look-pv[data-pv="glass"] { border-radius: 9px; box-shadow: inset 0 1px 0 rgba(255,255,255,.22); background: color-mix(in srgb, var(--mj-bg-2) 78%, var(--mj-accent) 12%); }
.mjtp-look-pv[data-pv="glass"] :is(.mjtp-look-pv-tab, .mjtp-look-pv-in, .mjtp-look-pv-btn) { border-radius: 6px; }
.mjtp-look-pv[data-pv="tactile"] { border-radius: 7px; }
.mjtp-look-pv[data-pv="tactile"] .mjtp-look-pv-in { border-radius: 4px; box-shadow: inset 0 1px 2px rgba(0,0,0,.35); }
.mjtp-look-pv[data-pv="tactile"] .mjtp-look-pv-btn { border-radius: 4px; box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 1px 2px rgba(0,0,0,.35); }
.mjtp-look-pv[data-pv="swiss"] { border-radius: 0; border-width: 1.5px; border-color: var(--mj-fg-3); }
.mjtp-look-pv[data-pv="swiss"] :is(.mjtp-look-pv-tab, .mjtp-look-pv-in, .mjtp-look-pv-btn) { border-radius: 0; }
.mjtp-look-pv[data-pv="swiss"] .mjtp-look-pv-tab { background: transparent; border-bottom: 2px solid var(--mj-accent); padding: 1px 2px; font-weight: 700; }
.mjtp-look-pv[data-pv="terminal"] { border-radius: 1px; font-family: var(--mj-mono); }
.mjtp-look-pv[data-pv="terminal"] :is(.mjtp-look-pv-in, .mjtp-look-pv-btn) { border-radius: 1px; }
.mjtp-look-pv[data-pv="terminal"] .mjtp-look-pv-tab { background: transparent; color: var(--mj-accent); padding: 0; font-weight: 700; }
.mjtp-look-name { font-size: 11px; font-weight: 600; color: var(--mj-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Icon pack selector strip */
.mjtp-icons {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px;
}
.mjtp-icon-card {
  display: flex; flex-direction: column; gap: 6px;
  padding: 8px 9px; border-radius: var(--mj-r-md, 8px); text-align: left; cursor: pointer;
  background: var(--mj-bg-2); color: var(--mj-fg);
  border: 1.5px solid var(--mj-line); transition: border-color .1s, background .1s;
}
.mjtp-icon-card:hover, .mjtp-icon-card:focus-visible { border-color: var(--mj-accent); outline: none; }
.mjtp-icon-card[data-selected="true"] { border-color: var(--mj-accent); box-shadow: 0 0 0 1px var(--mj-accent-soft-2); }
.mjtp-icon-row { display: flex; align-items: center; justify-content: space-between; gap: 4px; color: var(--mj-fg); }
.mjtp-icon-row svg { width: 15px; height: 15px; flex: none; }
.mjtp-icon-meta { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.mjtp-icon-name { font-size: 11.5px; font-weight: 600; color: var(--mj-fg); }

.mjtp-grid {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px; align-content: start;
}
.mjtp-empty {
  grid-column: 1 / -1; padding: 20px 0; text-align: center; color: var(--mj-fg-3);
}

.mjtp-card {
  position: relative; display: flex; flex-direction: column; gap: 8px;
  padding: 10px 11px; border-radius: var(--mj-r-md, 9px); text-align: left; cursor: pointer;
  background: var(--mj-bg-2); color: var(--mj-fg);
  border: 1.5px solid var(--mj-line);
  transition: border-color .1s, background .1s, transform .1s;
}
.mjtp-card:hover, .mjtp-card:focus-visible {
  border-color: var(--mj-accent); background: var(--mj-input-hover); outline: none;
}
.mjtp-card[data-selected="true"] {
  border-color: var(--mj-accent);
  box-shadow: 0 0 0 1px var(--mj-accent-soft-2);
}

.mjtp-preview {
  display: flex; align-items: stretch; height: 26px; border-radius: var(--mj-r-xs, 5px); overflow: hidden;
  border: 1px solid rgba(128, 128, 128, 0.22);
}
.mjtp-pv-canvas { flex: 1.3; display: flex; align-items: center; gap: 4px; padding: 0 7px; }
.mjtp-pv-panel { flex: 1.7; display: flex; align-items: center; justify-content: space-between; padding: 0 7px; }
.mjtp-pv-bar { height: 5px; width: 22px; border-radius: 3px; }
.mjtp-pv-accent { height: 7px; width: 18px; border-radius: 3px; }
.mjtp-pv-dots { display: inline-flex; gap: 3px; align-items: center; }
.mjtp-pv-dot { width: 6px; height: 6px; border-radius: 50%; }

.mjtp-meta { display: flex; align-items: center; gap: 6px; min-width: 0; }
.mjtp-name {
  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 12px; font-weight: 600; color: var(--mj-fg);
}
.mjtp-mode {
  flex: none; padding: 1px 6px; border-radius: var(--mj-r-xs, 4px);
  background: var(--mj-bg); color: var(--mj-fg-3);
  border: 1px solid var(--mj-line);
  font-size: 11px; font-weight: 500;
}
.mjtp-check {
  flex: none; display: inline-flex; color: var(--mj-accent);
}
.mjtp-check svg { width: 14px; height: 14px; }

.mjtp-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 18px;
  border-top: 1px solid var(--mj-line);
  background: var(--mj-bg); color: var(--mj-fg-3); font-size: 12px;
}
.mjtp-foot-actions { display: flex; gap: 8px; }
.mjtp-btn {
  display: inline-flex; align-items: center; justify-content: center;
  height: 28px; padding: 0 12px; border-radius: var(--mj-r-sm, 6px); cursor: pointer;
  border: 1px solid var(--mj-line-2); background: var(--mj-bg-2); color: var(--mj-fg);
  font: 500 12px/1 var(--mj-font-ui, var(--mj-font));
}
.mjtp-btn:hover { background: var(--mj-bg-3); }
.mjtp-btn-primary {
  background: var(--mj-accent); border-color: transparent; color: var(--mj-accent-fg); font-weight: 600;
}
.mjtp-btn-primary:hover { background: var(--mj-accent-2); }

/* Settings inline row */
.mjtp-setting-row {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 10px; border-radius: var(--mj-r-sm, 7px);
  background: var(--mj-bg-2); border: 1px solid var(--mj-line-2);
}
.mjtp-setting-info { display: flex; align-items: center; gap: 9px; min-width: 0; }
.mjtp-setting-swatches { display: inline-flex; gap: 2px; flex: none; }
.mjtp-setting-swatches i {
  display: inline-block; width: 10px; height: 10px; border-radius: 3px;
  box-shadow: inset 0 0 0 1px rgba(128, 128, 128, 0.28);
}
.mjtp-setting-name { font-weight: 600; color: var(--mj-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

@media (max-width: 540px) {
  .mjtp-grid { grid-template-columns: 1fr; }
  .mjtp-looks { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mjtp-icons { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (prefers-reduced-motion: reduce) {
  .${BACKDROP_CLASS}, .mjtp-modal, .mjtp-card, .mjtp-look-card, .mjtp-icon-card { animation: none; transition: none; }
}
`;

export function ensureThemePickerStyles() {
  if (typeof document === 'undefined' || document.head.querySelector(`style[${STYLE_ATTR}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = CSS;
  document.head.appendChild(style);
}

type FilterMode = 'all' | 'dark' | 'light';

let closeOpenPicker: (() => void) | null = null;

function fixedPreviewIcon(name: IconPackInfo['sample'][number], pack: IconPackId): string {
  return uiIcon(name, '', pack).replace('<svg ', '<svg data-pack-preview="" ');
}

/**
 * Open the interactive Theme Picker modal (Look + Icon Pack + Color Palette).
 * Hovering or arrowing through cards live-previews across the whole app;
 * clicking/Enter commits and persists, while Cancel/Esc reverts uncommitted previews.
 */
export function openThemePicker(): Promise<string | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  ensureThemePickerStyles();
  closeOpenPicker?.();

  const themes = listThemes();
  const initialId = currentThemeId();
  let committedLook: LookId = currentLook();
  let committedPack: IconPackId = currentIconPack();
  let selectedId = initialId;
  let filterMode: FilterMode = 'all';
  let query = '';
  let committed = false;

  const darkCount = themes.filter((t) => t.mode === 'dark').length;
  const lightCount = themes.length - darkCount;

  return new Promise<string | null>((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = BACKDROP_CLASS;

    const modal = document.createElement('div');
    modal.className = 'mjtp-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Choose theme, look, and icon pack');

    // Header
    const head = document.createElement('div');
    head.className = 'mjtp-head';
    const title = document.createElement('h2');
    title.className = 'mjtp-title';
    title.textContent = 'Appearance';
    const pill = document.createElement('span');
    pill.className = 'mjtp-active-pill';
    pill.textContent = currentThemeInfo().name;
    const spacer = document.createElement('div');
    spacer.className = 'mjtp-spacer';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'mjtp-close';
    closeBtn.setAttribute('aria-label', 'Close theme picker');
    closeBtn.innerHTML = uiIcon('close');
    head.append(title, pill, spacer, closeBtn);

    // Search + polarity filter
    const controls = document.createElement('div');
    controls.className = 'mjtp-controls';
    const searchWrap = document.createElement('div');
    searchWrap.className = 'mjtp-search-wrap';
    const searchIco = document.createElement('span');
    searchIco.className = 'mjtp-search-ico';
    searchIco.innerHTML = uiIcon('search');
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'mjtp-search';
    search.placeholder = `Search ${themes.length} palettes, 5 looks, 4 icon packs…`;
    search.setAttribute('aria-label', 'Search themes, looks, and icon packs');
    searchWrap.append(searchIco, search);

    const seg = document.createElement('div');
    seg.className = 'mjtp-seg';
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'Filter by appearance');
    const filters: Array<{ id: FilterMode; label: string }> = [
      { id: 'all', label: `All (${themes.length})` },
      { id: 'dark', label: `Dark (${darkCount})` },
      { id: 'light', label: `Light (${lightCount})` },
    ];
    const filterBtns = filters.map((f) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = f.label;
      b.setAttribute('aria-pressed', String(f.id === filterMode));
      b.addEventListener('click', () => {
        filterMode = f.id;
        filterBtns.forEach((btn, idx) => btn.setAttribute('aria-pressed', String(filters[idx].id === filterMode)));
        renderAll();
      });
      seg.append(b);
      return b;
    });
    controls.append(searchWrap, seg);

    const body = document.createElement('div');
    body.className = 'mjtp-body';

    // Look section
    const lookSec = document.createElement('div');
    lookSec.className = 'mjtp-sec';
    const lookHead = document.createElement('div');
    lookHead.className = 'mjtp-sec-head';
    const lookLabel = document.createElement('span');
    lookLabel.className = 'mjtp-sec-label';
    lookLabel.textContent = 'Look';
    const suggestBtn = document.createElement('button');
    suggestBtn.type = 'button';
    suggestBtn.className = 'mjtp-suggest-btn';
    lookHead.append(lookLabel, suggestBtn);
    const lookGrid = document.createElement('div');
    lookGrid.className = 'mjtp-looks';
    lookGrid.setAttribute('role', 'radiogroup');
    lookGrid.setAttribute('aria-label', 'Structural look');
    lookSec.append(lookHead, lookGrid);

    // Icon pack section
    const iconSec = document.createElement('div');
    iconSec.className = 'mjtp-sec';
    const iconHead = document.createElement('div');
    iconHead.className = 'mjtp-sec-head';
    const iconLabel = document.createElement('span');
    iconLabel.className = 'mjtp-sec-label';
    iconLabel.textContent = 'Icon pack';
    iconHead.append(iconLabel);
    const iconGrid = document.createElement('div');
    iconGrid.className = 'mjtp-icons';
    iconGrid.setAttribute('role', 'radiogroup');
    iconGrid.setAttribute('aria-label', 'Icon pack');
    iconSec.append(iconHead, iconGrid);

    // Palette section
    const paletteSec = document.createElement('div');
    paletteSec.className = 'mjtp-sec';
    const paletteHead = document.createElement('div');
    paletteHead.className = 'mjtp-sec-head';
    const paletteLabel = document.createElement('span');
    paletteLabel.className = 'mjtp-sec-label';
    paletteLabel.textContent = 'Color palette';
    paletteHead.append(paletteLabel);
    const grid = document.createElement('div');
    grid.className = 'mjtp-grid';
    grid.setAttribute('role', 'listbox');
    grid.setAttribute('aria-label', 'Themes');
    paletteSec.append(paletteHead, grid);

    body.append(lookSec, iconSec, paletteSec);

    // Footer
    const foot = document.createElement('div');
    foot.className = 'mjtp-foot';
    const hint = document.createElement('span');
    hint.textContent = 'Hover to preview · Click or Enter to apply';
    const actions = document.createElement('div');
    actions.className = 'mjtp-foot-actions';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'mjtp-btn';
    cancelBtn.textContent = 'Cancel';
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'mjtp-btn mjtp-btn-primary';
    doneBtn.textContent = 'Apply';
    actions.append(cancelBtn, doneBtn);
    foot.append(hint, actions);

    modal.append(head, controls, body, foot);
    backdrop.append(modal);

    const paintSuggest = () => {
      const info = LOOKS.find((l) => l.id === committedLook);
      if (!info || info.suggestedPalette === selectedId) {
        suggestBtn.hidden = true;
        return;
      }
      suggestBtn.hidden = false;
      suggestBtn.textContent = `Suggested palette: ${info.suggestedPaletteName}`;
      suggestBtn.onclick = () => {
        const target = themes.find((t) => t.id === info.suggestedPalette);
        if (target) preview(target);
        paintSuggest();
      };
    };

    const preview = (t: ResolvedThemeTokens) => {
      selectedId = t.id;
      applyTheme(t.id, false);
      pill.textContent = t.name;
      grid.querySelectorAll<HTMLButtonElement>('.mjtp-card').forEach((card) => {
        const isSel = card.dataset.themeId === selectedId;
        card.dataset.selected = String(isSel);
        card.setAttribute('aria-selected', String(isSel));
      });
      paintSuggest();
    };

    const commit = (id: string) => {
      committed = true;
      applyTheme(id, true);
      close(id);
    };

    const filtered = () =>
      best(
        themes.filter((t) => filterMode === 'all' || t.mode === filterMode),
        query,
        (t) => ({ title: t.name, keywords: themeWords(t) }),
      );

    const filteredLooks = (): LookInfo[] =>
      query.trim() ? best([...LOOKS], query, (l) => ({ title: l.name, keywords: `${l.id} ${l.tagline} ${l.keywords}` })) : [...LOOKS];

    const filteredIcons = (): IconPackInfo[] =>
      query.trim() ? best([...ICON_PACKS], query, (p) => ({ title: p.name, keywords: `${p.id} ${p.tagline} ${p.keywords}` })) : [...ICON_PACKS];

    function renderLooks() {
      lookGrid.innerHTML = '';
      const list = filteredLooks();
      lookSec.hidden = list.length === 0;
      list.forEach((l) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'mjtp-look-card';
        card.setAttribute('role', 'radio');
        card.dataset.lookId = l.id;
        card.title = `${l.name} — ${l.tagline}`;
        const isSel = l.id === committedLook;
        card.dataset.selected = String(isSel);
        card.setAttribute('aria-checked', String(isSel));

        const pv = document.createElement('span');
        pv.className = 'mjtp-look-pv';
        pv.dataset.pv = l.id;
        pv.setAttribute('aria-hidden', 'true');
        pv.innerHTML =
          `<span class="mjtp-look-pv-bar"><span class="mjtp-look-pv-tab">${l.id === 'terminal' ? '[Tab]' : 'Tab'}</span></span>` +
          `<span class="mjtp-look-pv-body"><span class="mjtp-look-pv-in"></span><span class="mjtp-look-pv-btn"></span></span>`;

        const nm = document.createElement('span');
        nm.className = 'mjtp-look-name';
        nm.textContent = l.shortName;

        card.append(pv, nm);
        card.addEventListener('pointerenter', () => applyLook(l.id, false));
        card.addEventListener('focus', () => applyLook(l.id, false));
        card.addEventListener('click', () => {
          committedLook = applyLook(l.id, true);
          renderLooks();
          paintSuggest();
        });
        lookGrid.append(card);
      });
      paintSuggest();
    }

    lookGrid.addEventListener('pointerleave', () => applyLook(committedLook, false));

    function renderIconPacks() {
      iconGrid.innerHTML = '';
      const list = filteredIcons();
      iconSec.hidden = list.length === 0;
      list.forEach((p) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'mjtp-icon-card';
        card.setAttribute('role', 'radio');
        card.dataset.packId = p.id;
        card.title = `${p.name} — ${p.tagline}`;
        const isSel = p.id === committedPack;
        card.dataset.selected = String(isSel);
        card.setAttribute('aria-checked', String(isSel));

        const row = document.createElement('span');
        row.className = 'mjtp-icon-row';
        row.setAttribute('aria-hidden', 'true');
        row.innerHTML = p.sample.slice(0, 5).map((name) => fixedPreviewIcon(name, p.id)).join('');

        const meta = document.createElement('span');
        meta.className = 'mjtp-icon-meta';
        const nm = document.createElement('span');
        nm.className = 'mjtp-icon-name';
        nm.textContent = p.name;
        meta.append(nm);

        card.append(row, meta);
        card.addEventListener('pointerenter', () => applyIconPack(p.id, false));
        card.addEventListener('focus', () => applyIconPack(p.id, false));
        card.addEventListener('click', () => {
          committedPack = applyIconPack(p.id, true);
          renderIconPacks();
        });
        iconGrid.append(card);
      });
    }

    iconGrid.addEventListener('pointerleave', () => applyIconPack(committedPack, false));

    function renderCards() {
      grid.innerHTML = '';
      const list = filtered();
      if (!list.length) {
        const hasOther = !lookSec.hidden || !iconSec.hidden;
        paletteSec.hidden = hasOther;
        if (!hasOther) {
          const empty = document.createElement('div');
          empty.className = 'mjtp-empty';
          empty.textContent = `No themes match “${query.trim()}”.`;
          grid.append(empty);
        }
        return;
      }
      paletteSec.hidden = false;
      list.forEach((t) => {
        const [canvas, bg, surface, fg, accent, danger, warn, success] = t.swatches;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'mjtp-card';
        card.setAttribute('role', 'option');
        card.dataset.themeId = t.id;
        const isSel = t.id === selectedId;
        card.dataset.selected = String(isSel);
        card.setAttribute('aria-selected', String(isSel));

        const pv = document.createElement('div');
        pv.className = 'mjtp-preview';
        pv.setAttribute('aria-hidden', 'true');
        const pvCanvas = document.createElement('span');
        pvCanvas.className = 'mjtp-pv-canvas';
        pvCanvas.style.background = canvas;
        const pvBar = document.createElement('span');
        pvBar.className = 'mjtp-pv-bar';
        pvBar.style.background = fg;
        pvBar.style.opacity = '0.72';
        pvCanvas.append(pvBar);

        const pvPanel = document.createElement('span');
        pvPanel.className = 'mjtp-pv-panel';
        pvPanel.style.background = surface || bg;
        const pvAccent = document.createElement('span');
        pvAccent.className = 'mjtp-pv-accent';
        pvAccent.style.background = accent;
        const pvDots = document.createElement('span');
        pvDots.className = 'mjtp-pv-dots';
        [danger, warn, success].forEach((c) => {
          const d = document.createElement('i');
          d.className = 'mjtp-pv-dot';
          d.style.background = c;
          pvDots.append(d);
        });
        pvPanel.append(pvAccent, pvDots);
        pv.append(pvCanvas, pvPanel);

        const meta = document.createElement('div');
        meta.className = 'mjtp-meta';
        const name = document.createElement('span');
        name.className = 'mjtp-name';
        name.textContent = t.name;
        const mode = document.createElement('span');
        mode.className = 'mjtp-mode';
        mode.textContent = t.mode === 'dark' ? 'Dark' : 'Light';
        meta.append(name, mode);
        if (t.id === initialId) {
          const chk = document.createElement('span');
          chk.className = 'mjtp-check';
          chk.title = 'Current theme';
          chk.innerHTML = uiIcon('check');
          meta.append(chk);
        }

        card.append(pv, meta);
        card.addEventListener('pointerenter', () => preview(t));
        card.addEventListener('focus', () => preview(t));
        card.addEventListener('click', () => commit(t.id));
        grid.append(card);
      });
    }

    function renderAll() {
      renderLooks();
      renderIconPacks();
      renderCards();
    }

    search.addEventListener('input', () => {
      query = search.value;
      renderAll();
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close(null);
        return;
      }
      if (e.key === 'Enter' && document.activeElement === search) {
        e.preventDefault();
        const list = filtered();
        const pick = list.find((t) => t.id === selectedId) ?? list[0];
        if (pick) commit(pick.id);
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const cards = Array.from(grid.querySelectorAll<HTMLButtonElement>('.mjtp-card'));
        if (!cards.length) return;
        const activeInSearch = document.activeElement === search;
        if (activeInSearch && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
        e.preventDefault();
        const cols = window.innerWidth <= 540 ? 1 : 2;
        const curIdx = cards.findIndex((c) => c.dataset.themeId === selectedId);
        let nextIdx = curIdx < 0 ? 0 : curIdx;
        if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % cards.length;
        else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + cards.length) % cards.length;
        else if (e.key === 'ArrowDown') nextIdx = curIdx < 0 ? 0 : Math.min(cards.length - 1, curIdx + cols);
        else if (e.key === 'ArrowUp') nextIdx = curIdx < 0 ? 0 : Math.max(0, curIdx - cols);
        const target = cards[nextIdx];
        if (target) {
          target.focus();
          target.scrollIntoView?.({ block: 'nearest' });
        }
      }
    };

    let closed = false;
    function close(result: string | null) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey, true);
      leave(backdrop, {});
      closeOpenPicker = null;
      applyLook(committedLook, false);
      applyIconPack(committedPack, false);
      if (!committed) applyTheme(initialId, false);
      resolve(result);
    }

    closeOpenPicker = () => close(null);
    closeBtn.addEventListener('click', () => close(null));
    cancelBtn.addEventListener('click', () => close(null));
    doneBtn.addEventListener('click', () => commit(selectedId));
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) close(null);
    });
    document.addEventListener('keydown', onKey, true);

    renderAll();
    document.body.append(backdrop);
    setTimeout(() => search.focus());
  });
}

/**
 * Compact Appearance / Theme row for the Workspace Settings dialog.
 * Clicking "Choose theme…" opens the live-preview Theme Picker directly.
 */
export function themeSettingsField(): HTMLElement {
  ensureThemePickerStyles();
  const row = document.createElement('div');
  row.className = 'mjtp-setting-row';

  const info = document.createElement('div');
  info.className = 'mjtp-setting-info';
  const swatchesEl = document.createElement('span');
  swatchesEl.className = 'mjtp-setting-swatches';
  const nameEl = document.createElement('span');
  nameEl.className = 'mjtp-setting-name';
  info.append(swatchesEl, nameEl);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mjtp-btn';
  btn.textContent = 'Choose theme…';

  const paint = () => {
    const t = currentThemeInfo();
    nameEl.textContent = `${t.name} (${t.mode === 'dark' ? 'Dark' : 'Light'})`;
    swatchesEl.innerHTML = '';
    [t.swatches[0], t.swatches[2], t.swatches[4], t.swatches[7]].forEach((color) => {
      const dot = document.createElement('i');
      dot.style.background = color;
      swatchesEl.append(dot);
    });
  };

  btn.addEventListener('click', () => {
    void openThemePicker().then(() => paint());
  });

  paint();
  row.append(info, btn);
  return row;
}
