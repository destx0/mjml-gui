/**
 * Context menus, drop-zone overlays, and iframe-safe DOM reparenting
 * (`moveBefore`) shared by the Editor 3-dock workbench (`host.ts`).
 */
import type { UiIconName } from '../../icons';
import { type PopoverItem, popoverMenu } from '../popover';
import { DOCK_SIDES, type DockSide, RAIL_SIDES, type RailSide } from './model';
import { PANEL_DRAG_MIME, finishPanelDrag, getActiveDragPanel } from './railBar';

export const SIDE_LABELS: Record<DockSide, string> = { left: 'Left', right: 'Right', bottom: 'Bottom' };
export const SIDE_ICONS: Record<DockSide, UiIconName> = { left: 'panelLeft', right: 'panelRight', bottom: 'panelBottom' };
export const RAIL_LABELS: Record<RailSide, string> = { left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom' };
export const RAIL_ICONS: Record<RailSide, UiIconName> = { left: 'panelLeft', right: 'panelRight', top: 'panelTop', bottom: 'panelBottom' };

/** Reparent `child` into `parent` preserving live iframes & Monaco instances when supported. */
export function reparentPreserve(parent: HTMLElement, child: HTMLElement, before: Node | null = null): void {
  if (child.parentNode === parent) {
    if (before && child.nextSibling !== before) {
      if (typeof (parent as any).moveBefore === 'function') {
        try {
          (parent as any).moveBefore(child, before);
          return;
        } catch {
          // fall through
        }
      }
      parent.insertBefore(child, before);
    }
    return;
  }
  if (typeof (parent as any).moveBefore === 'function' && child.isConnected && parent.ownerDocument === child.ownerDocument) {
    try {
      (parent as any).moveBefore(child, before);
      return;
    } catch {
      // fall through to standard DOM reparenting
    }
  }
  parent.insertBefore(child, before);
}

export interface DockMenuActions {
  movePanel(side: DockSide): void;
  setRailSide(edge: RailSide): void;
  hidePanel(): void;
  /** The list of this dock's panels, to show, hide and reorder them. */
  showTabs(): void;
  resetLayout(): void;
}

export function openDockPanelMenu(
  anchor: HTMLElement | { x: number; y: number },
  info: { heading: string; side: DockSide; railSide: RailSide; canMove?: boolean },
  actions: DockMenuActions,
): void {
  const items: PopoverItem[] = [];
  if (info.canMove !== false) {
    items.push(
      { heading: info.heading },
      ...DOCK_SIDES.map(
        (target): PopoverItem => ({
          label: `Move to ${SIDE_LABELS[target]}`,
          icon: SIDE_ICONS[target],
          checked: info.side === target,
          run: () => actions.movePanel(target),
        }),
      ),
      'sep',
    );
  }
  items.push(
    { heading: `${SIDE_LABELS[info.side]} rail position` },
    ...RAIL_SIDES.map(
      (edge): PopoverItem => ({
        label: RAIL_LABELS[edge],
        icon: RAIL_ICONS[edge],
        checked: info.railSide === edge,
        run: () => actions.setRailSide(edge),
      }),
    ),
    'sep',
    { label: info.canMove === false ? 'Hide dock' : 'Hide panel', icon: 'close', run: () => actions.hidePanel() },
    { label: 'Show, hide and reorder…', icon: 'more', run: () => actions.showTabs() },
    { label: 'Reset layout', icon: 'reset', run: () => actions.resetLayout() },
  );
  popoverMenu(anchor, items);
}

/** Mount Left, Right, and Bottom drag-and-drop overlays onto `overlayHost`. */
export function createDropZones(overlayHost: HTMLElement, onDropPanel: (panelId: string, side: DockSide) => void): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'mj-dock-dropzones';
  wrap.setAttribute('aria-hidden', 'true');
  DOCK_SIDES.forEach((side) => {
    const zone = document.createElement('div');
    zone.className = `mj-dock-dropzone mj-dock-dropzone--${side}`;
    zone.dataset.dropSide = side;
    const pill = document.createElement('span');
    pill.className = 'mj-dock-dropzone-pill';
    pill.textContent = `Dock ${SIDE_LABELS[side]}`;
    zone.appendChild(pill);
    zone.addEventListener('dragover', (ev) => {
      const dragged = getActiveDragPanel()?.panelId || ev.dataTransfer?.getData(PANEL_DRAG_MIME);
      if (!dragged) return;
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      zone.classList.add('is-over');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
    zone.addEventListener('drop', (ev) => {
      zone.classList.remove('is-over');
      const dragged = getActiveDragPanel()?.panelId || ev.dataTransfer?.getData(PANEL_DRAG_MIME);
      finishPanelDrag();
      if (!dragged) return;
      ev.preventDefault();
      ev.stopPropagation();
      onDropPanel(dragged, side);
    });
    wrap.appendChild(zone);
  });
  overlayHost.appendChild(wrap);
  return wrap;
}
