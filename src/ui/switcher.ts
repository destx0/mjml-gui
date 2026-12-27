/**
 * An Alt+Tab-like switcher: hold Space, tap Tab to move along the tiles, let
 * go of Space to switch. The place in use comes first and the next one is
 * already picked, so a quick Space+Tab flips between two without showing it.
 *
 * When rich `opts` (open views, workspaces, layouts) are passed, holding
 * Space+Tab (or opening via button / Command Palette with `immediate: true`)
 * reveals the upgraded Workspace & View Switcher with live fuzzy filtering,
 * Delete-to-close, Workspaces, and Layouts quick picker.
 * Esc cancels; a click picks.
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
  /** Open views (MRU order) shown in the middle list. */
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
/** A quicker press than this never sees the tiles. */
const SHOW_AFTER_MS = 130;

const CSS = `
.${CLS} { position: fixed; inset: 0; z-index: 10000; display: grid; place-items: center; animation: ${CLS}-in 70ms ease-out ${SHOW_AFTER_MS}ms both; }
.${CLS}.${CLS}-now { animation-delay: 0ms; background: rgb(0 0 0 / .24); }
.${CLS}-tiles { display: flex; gap: 6px; padding: 10px; border-radius: var(--ds-r-dialog); background: var(--ds-pop); box-shadow: var(--ds-pop-shadow); -webkit-backdrop-filter: var(--ds-pop-filter); backdrop-filter: var(--ds-pop-filter); }
.${CLS}-tile { display: grid; justify-items: center; align-content: center; gap: 14px; width: 132px; height: 116px; padding: 0; border: 0; border-radius: var(--ds-r-pop); background: none; color: var(--mj-fg-2); font: 500 13px/1 var(--mj-font-ui); cursor: pointer; }
.${CLS}-tile svg { width: 34px; height: 34px; stroke-width: 1.4; }
.${CLS}-tile[aria-selected="true"] { background: var(--ds-row-on); color: var(--ds-row-on-ink); box-shadow: var(--ds-row-on-shadow); }
.${CLS}-tile[aria-selected="true"] svg { color: var(--mj-accent); }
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
/** Space was let go of: switches to the picked tile (no-op when opened in immediate click/palette mode). */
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

/** Opens the switcher with the item after the first picked. */
export function openSwitcher(items: SwitcherItem[], onPick: (id: string) => void, opts?: SwitcherOptions) {
  if (current) return;
  ensureBaseCss();

  const hasRich = !!(opts && (opts.immediate || (opts.views && opts.views.length > 0) || (opts.layouts && opts.layouts.length > 0) || (opts.workspaces && opts.workspaces.length > 0)));
  if (!hasRich) {
    openSimpleSwitcher(items, onPick);
    return;
  }
  openRichSwitcher(items, onPick, opts!);
}

function openSimpleSwitcher(items: SwitcherItem[], onPick: (id: string) => void) {
  let at = 0;
  const root = el('div', { class: CLS, role: 'listbox', 'aria-label': 'Switch to' });
  const tiles = el('div', { class: `${CLS}-tiles`, role: 'presentation' });
  const options = items.map((item, i) => {
    const tile = el('div', { class: `${CLS}-tile`, role: 'option', html: uiIcon(item.icon) });
    tile.append(el('span', {}, item.label));
    tile.addEventListener('click', () => {
      at = i;
      current?.close(true);
    });
    tiles.append(tile);
    return tile;
  });
  root.append(tiles);
  root.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.target === root && current?.close();
  });

  const step = (by: number) => {
    at = (at + by + items.length) % items.length;
    options.forEach((o, i) => o.setAttribute('aria-selected', String(i === at)));
  };

  current = {
    isImmediate: false,
    step,
    close: (pick) => {
      current = null;
      root.remove();
      pick && at > 0 && onPick(items[at].id);
    },
    onKey: (e, repeat) => {
      if (e.key === 'Escape') current?.close();
      else if (e.key === 'Enter' || (isSpaceBar(e) && !repeat)) current?.close(true);
      else if (repeat) return;
      else if (e.key === 'Tab') step(e.shiftKey ? -1 : 1);
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') step(1);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') step(-1);
    },
  };
  step(1);
  (document.fullscreenElement || document.body).append(root);
}

/** A button of the foot. Its name is text: people name their workspaces and layouts. */
const pill = (icon: UiIconName, name: string, attrs: Record<string, string> = {}) =>
  el('button', { type: 'button', class: `${CLS}-pill`, ...attrs }, el('span', { class: `${CLS}-pill-ico`, html: uiIcon(icon) }), el('span', { class: `${CLS}-pill-name` }, name));

const MAX_LAYOUTS = 5;
/** The saved ones first, all of them; ours fill what is left of the row. */
export const layoutsToShow = (layouts: readonly SwitcherLayoutEntry[]): SwitcherLayoutEntry[] => {
  const saved = layouts.filter((l) => !l.builtIn);
  return [...saved, ...layouts.filter((l) => l.builtIn).slice(0, Math.max(0, MAX_LAYOUTS - saved.length))];
};

type Choice =
  | { kind: 'mode'; id: string; index: number }
  | { kind: 'view'; view: SwitcherViewEntry };

function openRichSwitcher(items: SwitcherItem[], onPick: (id: string) => void, opts: SwitcherOptions) {
  ensureViewsCss();
  const immediate = !!opts.immediate;
  let allViews = (opts.views ?? []).slice();
  let query = '';
  let choices: Choice[] = [];
  let at = 0;

  const root = el('div', {
    class: `${CLS}${immediate ? ` ${CLS}-now` : ''}`,
    role: 'dialog',
    'aria-label': 'Workspace and view switcher',
  });
  const panel = el('div', { class: `${CLS}-panel` });

  // Top row: modes of the current view (Canvas / Code / Preview).
  const modesRow = el('div', { class: `${CLS}-modes`, role: 'listbox', 'aria-label': 'View mode' });
  const modeEls = items.map((item, i) => {
    const btn = el('div', { class: `${CLS}-mode`, role: 'option', 'data-mode': item.id });
    const ico = el('span', { html: uiIcon(item.icon) });
    btn.append(ico, el('span', {}, item.label));
    btn.addEventListener('click', () => {
      const idx = choices.findIndex((c) => c.kind === 'mode' && c.id === item.id);
      if (idx >= 0) at = idx;
      current?.close(true);
    });
    modesRow.append(btn);
    return { item, i, el: btn };
  });
  if (items.length) panel.append(modesRow);

  // Middle: live fuzzy filter + MRU open views.
  const searchWrap = el('div', { class: `${CLS}-search` });
  const searchIco = el('span', { html: uiIcon('search') });
  const input = el('input', {
    type: 'text',
    class: `${CLS}-input`,
    placeholder: 'Type to filter open tabs…',
    'aria-label': 'Filter open tabs',
  }) as HTMLInputElement;
  const hint = el('span', { class: `${CLS}-hint` }, 'Del closes tab');
  searchWrap.append(searchIco, input, hint);

  const listEl = el('div', { class: `${CLS}-list`, role: 'listbox', 'aria-label': 'Open views' });
  if (allViews.length > 0 || opts.onPickView) {
    panel.append(searchWrap, listEl);
  }

  // Footer: New view, Workspaces, Layouts quick picker.
  const foot = el('div', { class: `${CLS}-foot` });
  const leftFoot = el('div', { class: `${CLS}-foot-group` });
  const rightFoot = el('div', { class: `${CLS}-foot-group` });

  if (opts.onNewView) {
    const newBtn = pill('plus', 'New view');
    newBtn.addEventListener('click', () => {
      current?.close(false);
      opts.onNewView?.();
    });
    leftFoot.append(newBtn);
  }

  if (opts.workspaces && opts.workspaces.length > 1 && opts.onPickWorkspace) {
    opts.workspaces.forEach((ws) => {
      const b = pill('folder', ws.name, { 'aria-pressed': String(ws.active), title: `Switch to workspace ${ws.name} (${ws.count} tabs)` });
      b.addEventListener('click', () => {
        current?.close(false);
        opts.onPickWorkspace?.(ws.id);
      });
      leftFoot.append(b);
    });
  }

  if (opts.layouts && opts.layouts.length > 0 && opts.onPickLayout) {
    layoutsToShow(opts.layouts).forEach((lay) => {
      const b = pill('layout', lay.name, { 'aria-pressed': String(!!lay.active), title: `Apply layout: ${lay.name}` });
      b.addEventListener('click', () => {
        current?.close(false);
        opts.onPickLayout?.(lay.id);
      });
      rightFoot.append(b);
    });
  }

  if (leftFoot.childElementCount || rightFoot.childElementCount) {
    foot.append(leftFoot, rightFoot);
    panel.append(foot);
  }

  root.append(panel);

  const rowEls = new Map<string, HTMLElement>();

  const paintSelection = () => {
    const activeChoice = choices[at];
    modeEls.forEach((m) => {
      const sel = activeChoice?.kind === 'mode' && activeChoice.id === m.item.id;
      m.el.setAttribute('aria-selected', String(sel));
    });
    rowEls.forEach((row, id) => {
      const sel = activeChoice?.kind === 'view' && activeChoice.view.id === id;
      row.setAttribute('aria-selected', String(sel));
      if (sel) row.scrollIntoView?.({ block: 'nearest' });
    });
  };

  const rebuild = (keepPick?: string) => {
    const filtered = query.trim()
      ? best(allViews, query, (v) => ({
          title: v.label,
          detail: v.detail || '',
          keywords: v.workspace || '',
        }))
      : allViews;

    const modeChoices: Choice[] = query.trim()
      ? []
      : items.map((item, index) => ({ kind: 'mode' as const, id: item.id, index }));
    const viewChoices: Choice[] = filtered.map((view) => ({ kind: 'view' as const, view }));
    choices = [...modeChoices, ...viewChoices];

    listEl.innerHTML = '';
    rowEls.clear();
    if (!filtered.length) {
      listEl.append(el('div', { class: `${CLS}-empty` }, query.trim() ? 'No matching open tabs' : 'No open tabs'));
    } else {
      filtered.forEach((v) => {
        const row = el('div', {
          class: `${CLS}-row`,
          role: 'option',
          'data-view-id': v.id,
          ...(v.dirty ? { 'data-dirty': 'true' } : {}),
        });
        row.append(
          el('span', { class: `${CLS}-row-ico`, html: uiIcon(v.icon) }),
          el('span', { class: `${CLS}-row-title` }, v.label),
        );
        if (v.detail) row.append(el('span', { class: `${CLS}-row-detail` }, v.detail));
        if (v.workspace) row.append(el('span', { class: `${CLS}-row-ws` }, v.workspace));
        if (opts.onCloseView) {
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
          const idx = choices.findIndex((c) => c.kind === 'view' && c.view.id === v.id);
          if (idx >= 0) at = idx;
          current?.close(true);
        });
        rowEls.set(v.id, row);
        listEl.append(row);
      });
    }

    if (!choices.length) {
      at = -1;
    } else if (keepPick) {
      const foundIdx = choices.findIndex((c) => (c.kind === 'view' ? c.view.id : c.id) === keepPick);
      at = foundIdx >= 0 ? foundIdx : 0;
    } else if (query.trim()) {
      at = 0;
    } else if (items.length > 1 && !immediate) {
      // Quick Space+Tab starts on the second mode tile (e.g. Code when in Canvas).
      at = 1;
    } else if (viewChoices.length > 0 && immediate) {
      // Immediate Workspace Switcher highlights the most recent other tab (or first).
      const otherIdx = viewChoices.findIndex((c) => c.kind === 'view' && !c.view.active);
      at = modeChoices.length + (otherIdx >= 0 ? otherIdx : 0);
    } else {
      at = Math.min(1, choices.length - 1);
    }
    paintSelection();
  };

  const closeHighlightedView = (explicitId?: string) => {
    const choice = choices[at];
    const targetId = explicitId ?? (choice?.kind === 'view' ? choice.view.id : undefined);
    if (!targetId || !opts.onCloseView) return;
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
    } else if (!immediate && e.target !== input) {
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
        if (picked.index > 0 || immediate) onPick(picked.id);
      } else {
        opts.onPickView?.(picked.view.id);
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
  if (immediate) {
    setTimeout(() => input.focus({ preventScroll: true }));
  }
}
