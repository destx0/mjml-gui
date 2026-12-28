/**
 * Minimal vertical Space+Tab switcher (Arc / VS Code Ctrl+Tab style):
 * hold Space, tap Tab to step down the list, let go of Space to switch.
 * A quick Space+Tab (< 130ms) flips between two modes without flashing the UI.
 *
 * When open views are provided, modes sit above a thin hairline divider and
 * MRU open tabs sit below. Start typing at any time to filter open tabs;
 * Delete closes the highlighted tab; Esc cancels; a click picks.
 */
import { el } from '../core/dom';
import { best } from '../core/fuzzy';
import { uiIcon, type UiIconName } from '../icons';
import { ensureViewsCss } from './views/viewsCss';

export interface SwitcherItem {
  id: string;
  label: string;
  icon: UiIconName;
}

export interface SwitcherViewEntry {
  id: string;
  label: string;
  detail?: string;
  icon: UiIconName;
  workspace?: string;
  workspaceColor?: string;
  active?: boolean;
  pinned?: boolean;
  dirty?: boolean;
  /** A place that can't be closed (the projects page). */
  fixed?: boolean;
}

export interface SwitcherWorkspaceEntry {
  id: string;
  name: string;
  color?: string;
  active: boolean;
  count: number;
}

export interface SwitcherLayoutEntry {
  id: string;
  name: string;
  builtIn?: boolean;
  active?: boolean;
}

export interface SwitcherOptions {
  /** Show immediately without the 130ms quick-flip delay (button / palette). */
  immediate?: boolean;
  /** Open views (MRU order). */
  views?: SwitcherViewEntry[];
  onPickView?: (viewId: string) => void;
  onCloseView?: (viewId: string) => void;
  onNewView?: () => void;
  workspaces?: SwitcherWorkspaceEntry[];
  onPickWorkspace?: (setId: string) => void;
  layouts?: SwitcherLayoutEntry[];
  onPickLayout?: (layoutId: string) => void;
}

const CLS = 'mah-switcher';
/** A quicker press than this never shows the switcher. */
const SHOW_AFTER_MS = 130;

const CSS = `
.${CLS} { position: fixed; inset: 0; z-index: 10000; display: grid; place-items: center; animation: ${CLS}-in 70ms ease-out ${SHOW_AFTER_MS}ms both; }
.${CLS}.${CLS}-now { animation-delay: 0ms; background: rgb(0 0 0 / .2); }
@keyframes ${CLS}-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .${CLS} { animation-duration: 1ms; } }
`;

interface ActiveSwitcher {
  step: (by: number) => void;
  close: (pick?: boolean) => void;
  onKey: (e: KeyboardEvent, repeat: boolean) => void;
  isImmediate: boolean;
}

let current: ActiveSwitcher | null = null;

export const isSwitcherOpen = () => !!current;
/** Space was let go of: switches to the picked item (no-op when opened in immediate click/palette mode). */
export const releaseSwitcher = () => {
  if (current && !current.isImmediate) current.close(true);
};
export const cancelSwitcher = () => current?.close();

/** A key while it is open. The palette's listeners send them: the focus stays where it was. */
export function switcherKey(e: KeyboardEvent, repeat = e.repeat) {
  if (!current) return;
  current.onKey(e, repeat);
}
const isSpaceBar = (e: KeyboardEvent) => e.key === ' ' || (e.code === 'Space' && e.key === 'Process');

function ensureBaseCss() {
  if (!document.querySelector(`style[data-${CLS}]`)) {
    const style = el('style', { [`data-${CLS}`]: '' });
    style.textContent = CSS;
    document.head.append(style);
  }
}

const MAX_LAYOUTS = 5;
/** The saved ones first, all of them; ours fill what is left of the row. */
export const layoutsToShow = (layouts: readonly SwitcherLayoutEntry[]): SwitcherLayoutEntry[] => {
  const saved = layouts.filter((l) => !l.builtIn);
  return [...saved, ...layouts.filter((l) => l.builtIn).slice(0, Math.max(0, MAX_LAYOUTS - saved.length))];
};

type Choice =
  | { kind: 'mode'; item: SwitcherItem; index: number }
  | { kind: 'view'; view: SwitcherViewEntry };

/** Opens the minimal vertical switcher with the next item pre-selected. */
export function openSwitcher(items: SwitcherItem[], onPick: (id: string) => void, opts?: SwitcherOptions) {
  if (current) return;
  ensureBaseCss();
  ensureViewsCss();

  const immediate = !!opts?.immediate;
  let allViews = (opts?.views ?? []).slice();
  const hasViews = allViews.length > 0 || !!opts?.onPickView;
  let query = '';
  let choices: Choice[] = [];
  let at = 0;

  const root = el('div', {
    class: `${CLS}${immediate ? ` ${CLS}-now` : ''}`,
    role: 'dialog',
    'aria-label': 'Switch view',
  });
  const panel = el('div', { class: `${CLS}-panel` });

  // Quiet filter strip: stays hidden until the user starts typing.
  const filterBar = el('div', { class: `${CLS}-filter`, hidden: '' });
  const filterIco = el('span', { class: `${CLS}-filter-ico`, html: uiIcon('search') });
  const input = el('input', {
    type: 'text',
    class: `${CLS}-input`,
    placeholder: 'Filter…',
    'aria-label': 'Filter open tabs',
  }) as HTMLInputElement;
  filterBar.append(filterIco, input);

  const listEl = el('div', { class: `${CLS}-list`, role: 'listbox', 'aria-label': 'Switch to' });
  if (hasViews) panel.append(filterBar);
  panel.append(listEl);
  root.append(panel);

  const rowEls: HTMLElement[] = [];

  const paintSelection = () => {
    rowEls.forEach((row, i) => {
      const sel = i === at;
      row.setAttribute('aria-selected', String(sel));
      if (sel) row.scrollIntoView?.({ block: 'nearest' });
    });
  };

  const syncFilterVisibility = () => {
    if (!hasViews) return;
    const show = query.length > 0;
    filterBar.hidden = !show;
  };

  const rebuild = (keepPick?: string) => {
    syncFilterVisibility();
    const trimmed = query.trim();
    const filtered = trimmed
      ? best(allViews, trimmed, (v) => ({
          title: v.label,
          detail: v.detail || '',
          keywords: v.workspace || '',
        }))
      : allViews;

    const modeChoices: Choice[] = trimmed
      ? []
      : items.map((item, index) => ({ kind: 'mode' as const, item, index }));
    const viewChoices: Choice[] = filtered.map((view) => ({ kind: 'view' as const, view }));
    choices = [...modeChoices, ...viewChoices];

    listEl.innerHTML = '';
    rowEls.length = 0;

    if (!choices.length) {
      listEl.append(el('div', { class: `${CLS}-empty` }, trimmed ? 'No matching tabs' : 'No open tabs'));
      at = -1;
      return;
    }

    modeChoices.forEach((choice) => {
      if (choice.kind !== 'mode') return;
      const idx = rowEls.length;
      const row = el('div', {
        class: `${CLS}-row`,
        role: 'option',
        'data-mode': choice.item.id,
      });
      row.append(
        el('span', { class: `${CLS}-row-ico`, html: uiIcon(choice.item.icon) }),
        el('span', { class: `${CLS}-row-title` }, choice.item.label),
      );
      row.addEventListener('click', () => {
        at = idx;
        current?.close(true);
      });
      rowEls.push(row);
      listEl.append(row);
    });

    if (modeChoices.length > 0 && viewChoices.length > 0) {
      listEl.append(el('div', { class: `${CLS}-div`, role: 'separator' }));
    }

    viewChoices.forEach((choice) => {
      if (choice.kind !== 'view') return;
      const v = choice.view;
      const idx = rowEls.length;
      const row = el('div', {
        class: `${CLS}-row`,
        role: 'option',
        'data-view-id': v.id,
        ...(v.active ? { 'data-active': 'true' } : {}),
        ...(v.dirty ? { 'data-dirty': 'true' } : {}),
      });
      row.append(
        el('span', { class: `${CLS}-row-ico`, html: uiIcon(v.icon) }),
        el('span', { class: `${CLS}-row-title` }, v.label),
      );
      if (v.dirty) {
        row.append(el('span', { class: `${CLS}-row-dirty`, title: 'Unsaved changes', 'aria-label': 'Unsaved changes' }));
      }
      const sub = v.workspace || v.detail;
      if (sub) {
        row.append(el('span', { class: `${CLS}-row-sub` }, sub));
      }
      if (opts?.onCloseView && !v.fixed) {
        const del = el('button', {
          type: 'button',
          class: `${CLS}-row-del`,
          title: 'Close tab (Delete)',
          'aria-label': `Close ${v.label}`,
          html: uiIcon('close'),
        });
        del.addEventListener('click', (ev) => {
          ev.stopPropagation();
          closeHighlightedView(v.id);
        });
        row.append(del);
      }
      row.addEventListener('click', () => {
        at = idx;
        current?.close(true);
      });
      rowEls.push(row);
      listEl.append(row);
    });

    if (keepPick) {
      const foundIdx = choices.findIndex((c) => (c.kind === 'view' ? c.view.id : c.item.id) === keepPick);
      at = foundIdx >= 0 ? foundIdx : 0;
    } else if (trimmed) {
      at = 0;
    } else if (items.length > 1 && !immediate) {
      // Quick Space+Tab starts on the second mode (e.g. Code when in Canvas).
      at = 1;
    } else if (viewChoices.length > 0 && immediate) {
      // Immediate Workspace Switcher highlights the most recent other tab (or first).
      const otherIdx = viewChoices.findIndex((c) => c.kind === 'view' && !c.view.active);
      at = modeChoices.length + (otherIdx >= 0 ? otherIdx : 0);
    } else {
      // Past the place one is at; when none of them is (Settings), the first is where one came from.
      const first = choices[0];
      at = first.kind === 'view' && !first.view.active ? 0 : Math.min(1, choices.length - 1);
    }
    paintSelection();
  };

  const closeHighlightedView = (explicitId?: string) => {
    const choice = choices[at];
    const targetId = explicitId ?? (choice?.kind === 'view' ? choice.view.id : undefined);
    if (!targetId || !opts?.onCloseView || allViews.some((v) => v.id === targetId && v.fixed)) return;
    opts.onCloseView(targetId);
    allViews = allViews.filter((v) => v.id !== targetId);
    const prevAt = at;
    rebuild();
    if (choices.length) {
      at = Math.max(0, Math.min(prevAt, choices.length - 1));
      paintSelection();
    }
  };

  const step = (by: number) => {
    if (!choices.length) return;
    at = (at + by + choices.length) % choices.length;
    paintSelection();
  };

  input.addEventListener('input', () => {
    query = input.value;
    rebuild();
  });

  root.addEventListener('mousedown', (e) => {
    if (e.target === root) {
      e.preventDefault();
      current?.close(false);
    } else if (e.target !== input) {
      // Keep focus put when opened via Space+Tab hold.
      e.preventDefault();
    }
  });

  current = {
    isImmediate: immediate,
    step,
    close: (pick) => {
      const picked = pick && at >= 0 ? choices[at] : undefined;
      current = null;
      root.remove();
      if (!picked) return;
      if (picked.kind === 'mode') {
        if (picked.index > 0 || immediate) onPick(picked.item.id);
      } else {
        // Picking the one on screen stays there.
        if (!picked.view.active || immediate) opts?.onPickView?.(picked.view.id);
      }
    },
    onKey: (e, repeat) => {
      if (e.key === 'Escape') {
        current?.close(false);
        return;
      }
      if (e.key === 'Enter') {
        current?.close(true);
        return;
      }
      if (!immediate && isSpaceBar(e) && !repeat && !query) {
        current?.close(true);
        return;
      }
      if (e.key === 'Delete' && (!immediate || document.activeElement !== input || input.selectionStart === input.value.length)) {
        closeHighlightedView();
        return;
      }
      if (e.key === 'Backspace' && document.activeElement !== input) {
        if (query.length) {
          query = query.slice(0, -1);
          input.value = query;
          rebuild();
        }
        return;
      }
      if (repeat && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (e.key === 'Tab') step(e.shiftKey ? -1 : 1);
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') step(-1);
      else if (
        hasViews &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.length === 1 &&
        document.activeElement !== input &&
        (immediate || e.key !== ' ')
      ) {
        query += e.key;
        input.value = query;
        rebuild();
      }
    },
  };

  rebuild();
  (document.fullscreenElement || document.body).append(root);
}
