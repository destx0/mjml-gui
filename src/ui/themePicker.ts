/**
 * Theme Picker modal + Settings appearance control.
 *
 * Works on every page in the SPA (Projects, Editor, Studio, PNG Fixer,
 * Compatibility Guide, Send Test). Brings together:
 *   - 8 Structural Looks (each pictured in its own tokens + optional suggested palette button)
 *   - 10 Switchable Icon Packs (with real sample icons rendered in each pack's style)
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
import { spaced } from './spacing/scale';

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
  display: flex; flex-direction: column; overflow: hidden;
  font: 12px/1.4 var(--mj-font-ui);
  animation: mj-rise .22s var(--mj-ease);
}
.mjtp-modal *, .mjtp-modal *::before, .mjtp-modal *::after { box-sizing: border-box; }
.mjtp-head { display: flex; align-items: center; gap: 10px; padding: 12px 14px 12px 18px; border-bottom: 1px solid var(--mj-line); }
.mjtp-title { margin: 0; font-size: 14px; color: var(--mj-fg); }
.mjtp-active-pill {
  display: inline-flex; align-items: center; gap: 6px; padding: 2px 8px; border-radius: var(--ds-round);
  background: var(--mj-accent-soft); color: var(--mj-fg); font-size: 12px; font-weight: 600;
}
.mjtp-spacer { flex: 1; }
.mjtp-close {
  display: inline-flex; align-items: center; justify-content: center; width: var(--ds-ctl); height: var(--ds-ctl); padding: 0; border: 0;
  border-radius: var(--ds-r-ctl); background: none; color: var(--mj-fg-2); cursor: pointer;
}
.mjtp-close:hover { background: var(--ds-row-hover); color: var(--mj-fg); }
.mjtp-close svg { width: 15px; height: 15px; }

.mjtp-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 18px; border-bottom: 1px solid var(--mj-line); }
.mjtp-search-wrap { position: relative; flex: 1; min-width: 180px; display: flex; align-items: center; }
.mjtp-search-ico { position: absolute; left: 9px; display: inline-flex; color: var(--mj-fg-3); pointer-events: none; }
.mjtp-search-ico svg { width: 14px; height: 14px; }
.mjtp-search { width: 100%; height: var(--ds-ctl); padding: 0 10px 0 30px; color: var(--mj-fg); font: 12px var(--mj-font-ui); }

.mjtp-seg { display: inline-flex; height: var(--ds-ctl); }
.mjtp-seg button { height: 100%; padding: 0 9px; font: 500 12px/1 var(--mj-font-ui); cursor: pointer; white-space: nowrap; }

.mjtp-body { flex: 1; min-height: 0; overflow: auto; padding: 12px 18px 16px; display: flex; flex-direction: column; gap: 16px; }
.mjtp-sec { display: flex; flex-direction: column; gap: 8px; }
.mjtp-sec[hidden] { display: none; }
.mjtp-sec-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: var(--ds-ctl-sm); }
.mjtp-suggest-btn { display: inline-flex; align-items: center; gap: 4px; height: var(--ds-ctl-sm); padding: 0 8px; font: 500 12px/1 var(--mj-font-ui); cursor: pointer; }
.mjtp-suggest-btn[hidden] { display: none; }

/* A card to choose: one paint for Looks, icon packs and palettes (data-ds="option"). */
.mjtp-looks { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.mjtp-icons { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.mjtp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-content: start; }
.mjtp-look-card, .mjtp-icon-card, .mjtp-card {
  display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 8px; text-align: left; font: 12px/16px var(--mj-font-ui); cursor: pointer;
}
.mjtp-meta { display: flex; align-items: center; gap: 6px; min-width: 0; }
.mjtp-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.mjtp-mode { flex: none; color: var(--mj-fg-2); font-size: 11px; }
.mjtp-check { flex: none; display: none; color: var(--mj-accent); }
[data-selected="true"] > .mjtp-meta > .mjtp-check { display: inline-flex; }
.mjtp-check svg { width: 14px; height: 14px; }

/* A Look's picture: a heading, a choice, a field and the main button, in that Look's own values (data-look-preview). */
.mjtp-look-pv {
  display: grid; grid-template-rows: 14px 13px; gap: 6px; padding: 7px; overflow: hidden; border-radius: var(--ds-r-in);
  background: var(--mj-bg); box-shadow: inset 0 0 0 var(--ds-line-w) var(--mj-line-2);
}
.mjtp-look-pv > span { display: flex; align-items: center; justify-content: space-between; gap: 5px; min-width: 0; }
.mjtp-look-aa { font: var(--ds-h-weight) 13px/14px var(--ds-h-font); letter-spacing: var(--ds-h-track); color: var(--mj-fg); }
.mjtp-look-seg { display: flex; gap: min(1px, var(--ds-seg-gap)); padding: min(1px, var(--ds-seg-pad)); border-radius: min(5px, var(--ds-r-ctl)); background: var(--ds-seg); box-shadow: var(--ds-seg-shadow); }
.mjtp-look-seg i { width: 15px; height: 11px; border-radius: min(4px, var(--ds-seg-r)); }
.mjtp-look-seg i + i { box-shadow: var(--ds-seg-rule); }
.mjtp-look-seg .is-on { background: var(--ds-sheen), var(--ds-seg-on); box-shadow: var(--ds-seg-on-shadow); }
.mjtp-look-in { flex: 1; height: 13px; border-radius: min(5px, var(--ds-r-ctl)); background: var(--ds-field); box-shadow: var(--ds-field-shadow); }
.mjtp-look-btn { width: 24px; height: 13px; border-radius: min(5px, var(--ds-r-ctl)); background: var(--ds-sheen), var(--ds-main); box-shadow: var(--ds-main-shadow); }

.mjtp-icon-row { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.mjtp-icon-row svg { width: 15px; height: 15px; flex: none; }
.mjtp-empty { grid-column: 1 / -1; padding: 20px 0; text-align: center; color: var(--mj-fg-2); }

.mjtp-preview { display: flex; align-items: stretch; height: 26px; border-radius: var(--ds-r-in); overflow: hidden; }
.mjtp-pv-canvas { flex: 1.3; display: flex; align-items: center; gap: 4px; padding: 0 7px; }
.mjtp-pv-panel { flex: 1.7; display: flex; align-items: center; justify-content: space-between; padding: 0 7px; }
.mjtp-pv-bar { height: 5px; width: 22px; border-radius: min(3px, var(--ds-r-in)); }
.mjtp-pv-accent { height: 7px; width: 18px; border-radius: min(3px, var(--ds-r-in)); }
.mjtp-pv-dots { display: inline-flex; gap: 3px; align-items: center; }
.mjtp-pv-dot { width: 6px; height: 6px; border-radius: 50%; }

.mjtp-foot {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 18px;
  border-top: 1px solid var(--mj-line); color: var(--mj-fg-2); font-size: 12px;
}
.mjtp-foot-actions { display: flex; gap: 8px; }
.mjtp-btn { display: inline-flex; align-items: center; justify-content: center; height: var(--ds-ctl); padding: 0 12px; font: 500 12px/1 var(--mj-font-ui); cursor: pointer; }
.mjtp-btn-primary { font-weight: 600; }

/* Settings inline row */
.mjtp-setting-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.mjtp-setting-info { display: flex; align-items: center; gap: 9px; min-width: 0; }
.mjtp-setting-swatches { display: inline-flex; gap: 2px; flex: none; }
.mjtp-setting-swatches i { display: inline-block; width: 12px; height: 12px; border-radius: var(--ds-r-in); box-shadow: inset 0 0 0 1px var(--mj-line-2); }
.mjtp-setting-name { font-weight: 600; color: var(--mj-fg); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

@media (max-width: 540px) {
  .mjtp-grid { grid-template-columns: 1fr; }
  .mjtp-looks, .mjtp-icons { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (prefers-reduced-motion: reduce) {
  .${BACKDROP_CLASS}, .mjtp-modal { animation: none; }
}
`;

export function ensureThemePickerStyles() {
  if (typeof document === 'undefined' || document.head.querySelector(`style[${STYLE_ATTR}]`)) return;
  const style = document.createElement('style');
  style.setAttribute(STYLE_ATTR, '');
  style.textContent = spaced(CSS);
  document.head.appendChild(style);
}

type FilterMode = 'all' | 'dark' | 'light';

let closeOpenPicker: (() => void) | null = null;

/** The name of a card, what it says beside it, and the check it shows once chosen. */
function cardMeta(name: string, aside?: HTMLElement): HTMLElement {
  const meta = document.createElement('span');
  meta.className = 'mjtp-meta';
  const text = document.createElement('span');
  text.className = 'mjtp-name';
  text.textContent = name;
  const check = document.createElement('span');
  check.className = 'mjtp-check';
  check.innerHTML = uiIcon('check');
  meta.append(text, ...(aside ? [aside] : []), check);
  return meta;
}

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
    search.placeholder = `Search ${themes.length} palettes, ${LOOKS.length} looks, ${ICON_PACKS.length} icon packs…`;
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
        card.dataset.ds = 'option';
        card.setAttribute('role', 'radio');
        card.dataset.lookId = l.id;
        card.title = `${l.name} — ${l.tagline}`;
        const isSel = l.id === committedLook;
        card.dataset.selected = String(isSel);
        card.setAttribute('aria-checked', String(isSel));

        const pv = document.createElement('span');
        pv.className = 'mjtp-look-pv';
        pv.dataset.lookPreview = l.id;
        pv.setAttribute('aria-hidden', 'true');
        pv.innerHTML =
          '<span><b class="mjtp-look-aa">Aa</b><span class="mjtp-look-seg"><i></i><i class="is-on"></i><i></i></span></span>' +
          '<span><i class="mjtp-look-in"></i><i class="mjtp-look-btn"></i></span>';

        card.append(pv, cardMeta(l.shortName));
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
        card.dataset.ds = 'option';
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

        card.append(row, cardMeta(p.name));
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
        card.dataset.ds = 'option';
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

        const mode = document.createElement('span');
        mode.className = 'mjtp-mode';
        mode.textContent = t.mode === 'dark' ? 'Dark' : 'Light';
        card.append(pv, cardMeta(t.name, mode));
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
