/**
 * Unified 4-Edge Blender-Style Icon Rail (`left | right | top | bottom`).
 *
 * Mirrors the recessed-to-surface Blender rail design in `src/inspector/rail.ts`
 * and Studio's `Drawer.svelte`:
 * - 32 px icon strip seamlessly joined to the active panel surface
 * - Vertical orientation (`ArrowUp/Down/Home/End`) on `left`/`right`,
 *   horizontal (`ArrowLeft/Right/Home/End`) on `top`/`bottom`
 * - Live icon-pack reactivity via `onIconPackChange`
 * - Drag-to-reorder within the rail AND cross-dock drag-and-drop
 * - Right-click context menu callback for move/rail-edge/hide/reset
 * - Its far end (`tail`): the open panel's own tool, the dock's menu, and close.
 *   The icons scroll when there are many; the tail always stays in reach
 */
import { type UiIconName, onIconPackChange, uiIcon } from '../../icons';
import { railLabel } from '../railLabels';
import { ensureDockStyles } from './dockCss';
import type { DockSide, RailSide } from './model';

export const PANEL_DRAG_MIME = 'application/x-mahmail-panel';

/** Shared in-page drag state so synthetic tests and cross-rail drops always know the dragged id. */
let activeDrag: { panelId: string; fromSide: DockSide } | null = null;
export const getActiveDragPanel = () => activeDrag;
/** It landed. The icon that was dragged is drawn anew by then, and an element that is gone never hears `dragend`. */
export function finishPanelDrag(): void {
  activeDrag = null;
  document.documentElement.classList.remove('mjml-dock-dragging');
}

const isRow = (edge: RailSide) => edge === 'top' || edge === 'bottom';

export interface RailBarItem {
  id: string;
  label: string;
  icon: UiIconName;
  title?: string;
  shortcut?: string;
  badge?: string | null;
}

export interface RailBarOptions {
  side: DockSide;
  label: string;
  edge: RailSide;
  onSelect: (id: string) => void;
  onReorder?: (panelId: string, toIndex: number) => void;
  onDropFromOutside?: (panelId: string, toIndex: number) => void;
  /** `item`: null between the icons, and on the tail. */
  onContextMenu?: (item: RailBarItem | null, ev: MouseEvent) => void;
  onDragChange?: (dragging: boolean) => void;
}

export interface RailBar {
  el: HTMLElement;
  /** The rail's far end, for what is about the dock and not one of its tabs. */
  tail: HTMLElement;
  setItems(items: RailBarItem[]): void;
  setActive(id: string | null): void;
  setEdge(edge: RailSide): void;
  getEdge(): RailSide;
  setBadge(id: string, badge: string | null): void;
  destroy(): void;
}

const tooltipOf = (item: RailBarItem): string => {
  const base = item.title || item.label;
  return item.shortcut ? `${base} (${item.shortcut})` : base;
};

export function createRailBar(opts: RailBarOptions): RailBar {
  ensureDockStyles();
  const el = document.createElement('div');
  el.className = 'mj-dock-rail';
  el.setAttribute('role', 'toolbar');
  el.setAttribute('aria-label', opts.label);
  el.dataset.dockSide = opts.side;
  const tabsEl = document.createElement('div');
  tabsEl.className = 'mj-dock-rail-tabs';
  tabsEl.setAttribute('role', 'tablist');
  tabsEl.setAttribute('aria-label', opts.label);
  const tail = document.createElement('div');
  tail.className = 'mj-dock-rail-tail';
  el.append(tabsEl, tail);

  let edge: RailSide = opts.edge;
  let activeId: string | null = null;
  let items: RailBarItem[] = [];
  const badges = new Map<string, string>();

  const buttons = () => Array.from(tabsEl.children) as HTMLButtonElement[];

  const clearDropIndicators = () => {
    buttons().forEach((b) => {
      b.removeAttribute('data-drop-before');
      b.removeAttribute('data-drop-after');
    });
  };

  const applyActive = () => {
    const list = buttons();
    list.forEach((btn, idx) => {
      const on = btn.dataset.panel === activeId;
      btn.setAttribute('aria-selected', String(on));
      btn.tabIndex = on || (!activeId && idx === 0) ? 0 : -1;
    });
  };

  const setEdge = (next: RailSide) => {
    edge = next;
    el.dataset.edge = next;
    [el, tabsEl].forEach((x) => x.setAttribute('aria-orientation', isRow(next) ? 'horizontal' : 'vertical'));
  };

  const paintIcons = () => {
    const byId = new Map(items.map((it) => [it.id, it]));
    buttons().forEach((btn) => {
      const item = byId.get(btn.dataset.panel || '');
      if (!item) return;
      const badge = btn.querySelector('.mj-dock-rail-badge');
      const badgeText = badge?.textContent || '';
      btn.innerHTML = `${uiIcon(item.icon)}${railLabel(item.label)}<span class="mj-dock-rail-badge" aria-hidden="true"></span>`;
      const nextBadge = btn.querySelector('.mj-dock-rail-badge');
      if (nextBadge && badgeText) nextBadge.textContent = badgeText;
    });
  };

  const offIcons = onIconPackChange(paintIcons);

  // Keyboard navigation: Up/Down on vertical edges, Left/Right on horizontal edges, Home/End on all.
  const onKeyDown = (e: KeyboardEvent) => {
    const list = buttons();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0 || !list.length) return;
    const prevKey = isRow(edge) ? 'ArrowLeft' : 'ArrowUp';
    const nextKey = isRow(edge) ? 'ArrowRight' : 'ArrowDown';
    const to = { [prevKey]: at - 1, [nextKey]: at + 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    const target = list[(to + list.length) % list.length];
    target.focus();
    const id = target.dataset.panel;
    if (id && id !== activeId) opts.onSelect(id);
  };
  tabsEl.addEventListener('keydown', onKeyDown);

  const dropSlotOf = (ev: DragEvent): { btn: HTMLButtonElement | null; after: boolean; index: number } => {
    const list = buttons();
    const targetBtn = (ev.target as Element | null)?.closest<HTMLButtonElement>('.mj-dock-rail-btn') ?? null;
    if (targetBtn && targetBtn.parentElement === tabsEl) {
      const rect = targetBtn.getBoundingClientRect();
      const idx = list.indexOf(targetBtn);
      const mid = isRow(edge) ? rect.left + rect.width / 2 : rect.top + rect.height / 2;
      const pos = isRow(edge) ? ev.clientX : ev.clientY;
      const after = rect.width > 0 || rect.height > 0 ? pos >= mid : false;
      return { btn: targetBtn, after, index: after ? idx + 1 : idx };
    }
    return { btn: null, after: true, index: list.length };
  };

  const onDragOver = (ev: DragEvent) => {
    const dragged = activeDrag?.panelId || ev.dataTransfer?.getData(PANEL_DRAG_MIME);
    if (!dragged) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
    clearDropIndicators();
    const { btn, after } = dropSlotOf(ev);
    if (btn && btn.dataset.panel !== dragged) {
      btn.setAttribute(after ? 'data-drop-after' : 'data-drop-before', 'true');
    }
  };

  const onDragLeave = (ev: DragEvent) => {
    if (!el.contains(ev.relatedTarget as Node | null)) clearDropIndicators();
  };

  const onDrop = (ev: DragEvent) => {
    const dragged = activeDrag?.panelId || ev.dataTransfer?.getData(PANEL_DRAG_MIME);
    clearDropIndicators();
    if (!dragged) return;
    ev.preventDefault();
    ev.stopPropagation();
    const { index } = dropSlotOf(ev);
    finishPanelDrag();
    const sameSide = items.some((it) => it.id === dragged);
    if (sameSide) {
      const fromIndex = items.findIndex((it) => it.id === dragged);
      const adjusted = fromIndex >= 0 && fromIndex < index ? index - 1 : index;
      opts.onReorder?.(dragged, Math.max(0, Math.min(adjusted, items.length - 1)));
    } else {
      opts.onDropFromOutside?.(dragged, index);
    }
  };

  el.addEventListener('contextmenu', (ev) => {
    const id = (ev.target as Element).closest<HTMLElement>('.mj-dock-rail-btn')?.dataset.panel;
    opts.onContextMenu?.(items.find((it) => it.id === id) ?? null, ev);
  });
  el.addEventListener('dragover', onDragOver);
  el.addEventListener('dragleave', onDragLeave);
  el.addEventListener('drop', onDrop);

  const endDrag = (btn?: HTMLElement) => {
    btn?.removeAttribute('data-dragging');
    clearDropIndicators();
    if (!activeDrag) return;
    finishPanelDrag();
    opts.onDragChange?.(false);
  };

  const sameList = (a: RailBarItem[], b: RailBarItem[]) =>
    a.length === b.length &&
    a.every((x, i) => x.id === b[i].id && x.label === b[i].label && x.icon === b[i].icon && x.title === b[i].title && x.shortcut === b[i].shortcut);

  const setItems = (next: RailBarItem[]) => {
    if (sameList(items, next)) {
      next.forEach((item) => {
        if (item.badge !== undefined) {
          const text = item.badge ?? '';
          if (text) badges.set(item.id, text);
          else badges.delete(item.id);
          const btn = buttons().find((b) => b.dataset.panel === item.id);
          const span = btn?.querySelector('.mj-dock-rail-badge');
          if (span && span.textContent !== text) span.textContent = text;
        }
      });
      el.hidden = next.length === 0;
      applyActive();
      return;
    }
    const focusedId = (document.activeElement as HTMLElement | null)?.closest<HTMLButtonElement>('.mj-dock-rail-btn')?.dataset.panel;
    const hadFocus = !!focusedId && el.contains(document.activeElement);
    items = next.slice();
    tabsEl.innerHTML = '';
    items.forEach((item) => {
      const badge = item.badge !== undefined ? (item.badge ?? '') : (badges.get(item.id) ?? '');
      if (item.badge !== undefined) {
        if (item.badge) badges.set(item.id, item.badge);
        else badges.delete(item.id);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.className = 'mj-dock-rail-btn';
      btn.dataset.panel = item.id;
      btn.setAttribute('aria-label', item.label);
      btn.setAttribute('aria-selected', 'false');
      btn.title = tooltipOf(item);
      btn.draggable = true;
      btn.innerHTML = `${uiIcon(item.icon)}${railLabel(item.label)}<span class="mj-dock-rail-badge" aria-hidden="true"></span>`;
      const badgeEl = btn.querySelector('.mj-dock-rail-badge');
      if (badgeEl && badge) badgeEl.textContent = badge;

      btn.addEventListener('click', () => opts.onSelect(item.id));
      btn.addEventListener('dragstart', (ev) => {
        activeDrag = { panelId: item.id, fromSide: opts.side };
        btn.setAttribute('data-dragging', 'true');
        document.documentElement.classList.add('mjml-dock-dragging');
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = 'move';
          try {
            ev.dataTransfer.setData(PANEL_DRAG_MIME, item.id);
            ev.dataTransfer.setData('text/plain', item.id);
          } catch {
            // synthetic DragEvent without writable dataTransfer
          }
        }
        opts.onDragChange?.(true);
      });
      btn.addEventListener('dragend', () => endDrag(btn));
      tabsEl.appendChild(btn);
    });
    el.hidden = items.length === 0;
    applyActive();
    if (hadFocus && focusedId) {
      buttons().find((b) => b.dataset.panel === focusedId)?.focus();
    }
  };

  setEdge(edge);

  return {
    el,
    tail,
    setItems,
    setActive(id: string | null) {
      activeId = id;
      applyActive();
    },
    setEdge,
    getEdge: () => edge,
    setBadge(id: string, badge: string | null) {
      if (badge) badges.set(id, badge);
      else badges.delete(id);
      const btn = buttons().find((b) => b.dataset.panel === id);
      const span = btn?.querySelector('.mj-dock-rail-badge');
      if (span) span.textContent = badge || '';
    },
    destroy() {
      endDrag();
      offIcons();
      el.removeEventListener('dragover', onDragOver);
      el.removeEventListener('dragleave', onDragLeave);
      el.removeEventListener('drop', onDrop);
    },
  };
}
