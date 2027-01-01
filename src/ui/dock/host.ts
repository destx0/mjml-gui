/**
 * VS Code-style 3-dock workbench host (Left, Right, Bottom) around the
 * immovable center Canvas, each with a unified 4-edge Blender-style icon rail,
 * drag-and-drop reparenting (`moveBefore`), context menus, presets, and
 * browser persistence (`src/ui/dock/store.ts`).
 */
import type { Editor } from 'grapesjs';
import { hasAppMenu } from '../../core/contextMenu';
import { type UiIconName, onIconPackChange, uiIcon } from '../../icons';
import { getLayout } from '../layout';
import { ensureDockStyles } from './dockCss';
import { SIDE_LABELS, createDropZones, openDockPanelMenu, reparentPreserve } from './dockMenus';
import {
  CENTER_MIN,
  DOCK_SIDES,
  type DockSide,
  type DockState,
  RAIL_SIDES,
  SIZE_LIMITS,
  activateTab,
  collapseSide,
  findPanel,
  mergeGroups,
  movePanel as movePanelInState,
  normalizeDock,
  openSide,
  resizeSide,
  setRailSide as setRailSideInState,
} from './model';
import { presetState } from './presets';
import { PANEL_DRAG_MIME, type RailBar, type RailBarItem, createRailBar, finishPanelDrag, getActiveDragPanel } from './railBar';
import { clearLayout, layoutKey, onLayoutStored, parseLayout, saveLayout } from './store';
import {
  type DockHost,
  type DockHostOptions,
  EDITOR_BOTTOM_DEFAULT_HEIGHT,
  EDITOR_LEFT_DEFAULT_WIDTH,
  EDITOR_RIGHT_DEFAULT_WIDTH,
  type PanelDef,
  type RegisteredPanel,
  createDefaultEditorDockState,
} from './types';
import { createVisibility } from './visibility';

const PANEL_ALIASES: Record<string, string> = {
  outline: 'layers',
  // The same list of versions: one panel, by either name.
  graph: 'history',
};

const hosts = new WeakMap<Editor, DockHost>();
let latestHost: DockHost | null = null;

export const getDockHost = (editor: Editor | null | undefined): DockHost | null => (editor ? hosts.get(editor) ?? null : latestHost);
export const getActiveDockHost = (): DockHost | null => latestHost;

export { reparentPreserve };
export * from './types';

interface SlotDom {
  side: DockSide;
  slotEl: HTMLElement;
  rail: RailBar;
  bodyEl: HTMLElement;
  /** The open panel's own tools, before the dock's. */
  actsEl: HTMLElement;
  moreBtn: HTMLButtonElement;
  hideBtn: HTMLButtonElement;
  panelsEl: HTMLElement;
}

/** Narrower than this, a dock lies over the canvas (`.mjf-left`, `.mjf-right` in inspector/css/shell.ts). */
export const PHONE = 600;

export function createDockHost(opts: DockHostOptions): DockHost {
  ensureDockStyles();
  const { editor, containers } = opts;
  let workspaceKey: string | null = opts.workspaceKey ?? null;
  let hasStoredLayout = false;
  let saving = false;
  let destroyed = false;

  const panels = new Map<string, RegisteredPanel>();
  const listeners = new Set<(display: DockState, saved: DockState) => void>();
  const transientOpen: Partial<Record<DockSide, boolean>> = {};
  /** A phone has no room beside the canvas: the dock asked for lies over it, one at a time. */
  let over: DockSide | null = null;
  const phone = () => viewportWidth() < PHONE;
  const railActions: Array<{ btn: HTMLElement; panelId: string }> = [];
  let visibleNow = new Set<string>();
  const visibility = createVisibility();

  const viewportWidth = () => {
    const root = getLayout(editor).root;
    const w = root.clientWidth || root.getBoundingClientRect?.().width || 0;
    return w > 0 ? w : (globalThis.innerWidth || 1600);
  };

  const resolveId = (id: string): string => (panels.has(id) ? id : PANEL_ALIASES[id] && panels.has(PANEL_ALIASES[id]) ? PANEL_ALIASES[id] : id);

  const loadRawStored = (): DockState | null => {
    try {
      const raw = globalThis.localStorage?.getItem(layoutKey('editor', workspaceKey));
      return raw ? parseLayout(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  };

  const initSaved = (): DockState => {
    const stored = loadRawStored();
    hasStoredLayout = !!stored;
    return stored ? mergeGroups(stored) : visibility.arranged(createDefaultEditorDockState());
  };

  let savedState: DockState = initSaved();
  let displayState: DockState = savedState;

  /** `next` as this editor shows it: a rail per dock, and every panel somewhere. */
  const adopt = (next: DockState) => {
    DOCK_SIDES.forEach((s) => delete transientOpen[s]);
    savedState = mergeGroups(next);
    panels.forEach((p) => ensurePanelInSaved(p));
  };

  const persist = () => {
    hasStoredLayout = true;
    saving = true;
    try {
      saveLayout('editor', workspaceKey, savedState);
    } finally {
      saving = false;
    }
  };

  const activeInSide = (state: DockState, side: DockSide): string | null => {
    const area = state[side];
    for (const g of area.groups) {
      if (g.active && panels.has(g.active)) return g.active;
      const first = g.tabs.find((t) => panels.has(t));
      if (first) return first;
    }
    return null;
  };

  const orderedTabsForSide = (state: DockState, side: DockSide): string[] => {
    const seen = new Set<string>();
    const ids: string[] = [];
    state[side].groups.forEach((g) => {
      g.tabs.forEach((id) => {
        if (panels.has(id) && !seen.has(id)) {
          seen.add(id);
          ids.push(id);
        }
      });
    });
    return ids;
  };

  /** The panels their rails show: not those hidden, unless opened by name. A dock is never left with an empty rail. */
  const onRails = (state: DockState): string[] =>
    DOCK_SIDES.flatMap((side) => {
      const ids = orderedTabsForSide(state, side).filter((id) => !panels.get(id)!.absent);
      const on = ids.filter((id) => visibility.isShown(id));
      return on.length ? on : ids.slice(0, 1);
    });

  const computeDisplay = (): DockState => {
    const validIds = onRails(savedState);
    // Apply transient open/close overrides (e.g. laptop auto-hide) without mutating savedState.
    let working: DockState = {
      left: { ...savedState.left, open: transientOpen.left ?? savedState.left.open },
      right: { ...savedState.right, open: transientOpen.right ?? savedState.right.open },
      bottom: { ...savedState.bottom, open: transientOpen.bottom ?? savedState.bottom.open },
    };
    if (phone()) DOCK_SIDES.forEach((s) => (working[s] = { ...working[s], open: s === over }));
    if (!validIds.length) return working;
    // Normalize for registered panels + viewport width (>= CENTER_MIN = 320px).
    const vw = phone() ? 1600 : viewportWidth();
    const hadAnyOpen = DOCK_SIDES.some((s) => working[s].open && working[s].groups.some((g) => g.tabs.some((t) => validIds.includes(t))));
    working = normalizeDock(working, validIds, vw);
    // Keep intentionally closed docks closed even if all registered panels were on closed docks.
    if (!hadAnyOpen) {
      DOCK_SIDES.forEach((s) => {
        if (working[s].open) working = collapseSide(working, s);
      });
    }
    return working;
  };

  /** A place on the rail, among all the panels of that dock: some are hidden, or not there yet. */
  const savedIndex = (side: DockSide, id: string, at?: number): number | undefined => {
    const next = at === undefined ? undefined : orderedTabsForSide(displayState, side).filter((x) => x !== id)[at];
    const all = (savedState[side].groups[0]?.tabs ?? []).filter((x) => x !== id);
    return next === undefined ? undefined : all.indexOf(next);
  };

  const openPanelMenu = (panelId: string, anchor: HTMLElement | { x: number; y: number }) => {
    const id = resolveId(panelId);
    const panel = panels.get(id);
    const at = findPanel(savedState, id);
    const side: DockSide = at?.side ?? panel?.home ?? 'right';
    openDockPanelMenu(
      anchor,
      { heading: panel ? panel.label : `${SIDE_LABELS[side]} dock`, side, railSide: savedState[side].railSide },
      {
        movePanel: (target) => host.movePanel(id, target),
        setRailSide: (edge) => host.setRailSide(side, edge),
        hidePanel: () => host.hidePanel(id),
        showTabs: () => host.openTabs(side, anchor instanceof HTMLElement ? anchor : undefined),
        resetLayout: () => host.resetLayout(),
      },
    );
  };

  const openSideMenu = (side: DockSide, anchor: HTMLElement | { x: number; y: number }) => {
    const active = activeInSide(displayState, side);
    if (active) return openPanelMenu(active, anchor);
    openDockPanelMenu(
      anchor,
      { heading: `${SIDE_LABELS[side]} dock`, side, railSide: savedState[side].railSide, canMove: false },
      {
        movePanel: () => {},
        setRailSide: (edge) => host.setRailSide(side, edge),
        hidePanel: () => host.setSideOpen(side, false),
        showTabs: () => host.openTabs(side),
        resetLayout: () => host.resetLayout(),
      },
    );
  };

  const makeSlot = (side: DockSide, container: HTMLElement): SlotDom => {
    const slotEl = document.createElement('div');
    slotEl.className = `mj-dock-slot mj-dock-slot--${side}`;
    slotEl.dataset.dockSide = side;
    slotEl.dataset.railSide = savedState[side].railSide;

    const rail = createRailBar({
      side,
      label: `${SIDE_LABELS[side]} dock panels`,
      edge: savedState[side].railSide,
      onSelect: (id) => {
        const curActive = activeInSide(displayState, side);
        const isOpen = displayState[side].open;
        if (isOpen && curActive === id && side !== 'right') {
          host.setSideOpen(side, false);
        } else {
          host.activatePanel(id);
        }
      },
      onReorder: (id, toIndex) => host.reorderPanel(side, id, toIndex),
      onDropFromOutside: (id, toIndex) => host.movePanel(id, side, toIndex),
      onContextMenu: (item, ev) => {
        // The app's right-click menu knows more about each panel, and has these rows too.
        if (hasAppMenu()) return;
        ev.preventDefault();
        ev.stopPropagation();
        const at = { x: ev.clientX, y: ev.clientY };
        if (item) openPanelMenu(item.id, at);
        else openSideMenu(side, at);
      },
    });

    // The rail's far end: the open panel's own tool, the dock's menu, close.
    const actsEl = document.createElement('div');
    actsEl.className = 'mj-dock-rail-acts';
    const railTool = (icon: UiIconName, title: string, label: string, onClick: (btn: HTMLElement) => void): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mj-dock-rail-tool';
      btn.title = title;
      btn.setAttribute('aria-label', label);
      btn.innerHTML = uiIcon(icon);
      btn.addEventListener('click', () => onClick(btn));
      return btn;
    };
    const name = SIDE_LABELS[side].toLowerCase();
    const moreBtn = railTool('more', 'Move this panel, or the icons to another edge', `${SIDE_LABELS[side]} dock options`, (btn) => openSideMenu(side, btn));
    moreBtn.setAttribute('aria-haspopup', 'menu');
    const hideBtn = railTool('close', `Hide ${name} dock`, `Hide ${name} dock`, () => host.setSideOpen(side, false));
    rail.tail.append(actsEl, moreBtn, hideBtn);

    const bodyEl = document.createElement('div');
    bodyEl.className = 'mj-dock-body';

    const panelsEl = document.createElement('div');
    panelsEl.className = 'mj-dock-panels';

    bodyEl.append(panelsEl);
    slotEl.append(rail.el, bodyEl);

    // Allow dropping a dragged panel directly onto an open dock slot.
    slotEl.addEventListener('dragover', (ev) => {
      const dragged = getActiveDragPanel()?.panelId || ev.dataTransfer?.getData(PANEL_DRAG_MIME);
      if (!dragged) return;
      ev.preventDefault();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      // On the rail the mark between two icons says where.
      slotEl.toggleAttribute('data-drop-over', !rail.el.contains(ev.target as Node));
    });
    slotEl.addEventListener('dragleave', (ev) => !slotEl.contains(ev.relatedTarget as Node | null) && slotEl.removeAttribute('data-drop-over'));
    slotEl.addEventListener('drop', (ev) => {
      slotEl.removeAttribute('data-drop-over');
      const dragged = getActiveDragPanel()?.panelId || ev.dataTransfer?.getData(PANEL_DRAG_MIME);
      if (!dragged) return;
      if (rail.el.contains(ev.target as Node)) return;
      ev.preventDefault();
      ev.stopPropagation();
      finishPanelDrag();
      if (host.getPanelSide(dragged) !== side) host.movePanel(dragged, side);
    });

    // Left container may also hold codeWrap; insert the dock slot at the start.
    if (side === 'left' && container.firstChild) container.insertBefore(slotEl, container.firstChild);
    else container.appendChild(slotEl);

    return { side, slotEl, rail, bodyEl, actsEl, moreBtn, hideBtn, panelsEl };
  };

  const slots: Record<DockSide, SlotDom> = {
    left: makeSlot('left', containers.left),
    right: makeSlot('right', containers.right),
    bottom: makeSlot('bottom', containers.bottom),
  };

  const dropZonesEl = createDropZones(containers.overlayHost, (id, side) => host.movePanel(id, side));

  const offIcons = onIconPackChange(() => {
    DOCK_SIDES.forEach((s) => {
      slots[s].moreBtn.innerHTML = uiIcon('more');
      slots[s].hideBtn.innerHTML = uiIcon('close');
    });
  });

  const render = () => {
    if (destroyed) return;
    displayState = computeDisplay();
    const nextVisible = new Set<string>();

    DOCK_SIDES.forEach((side) => {
      const slot = slots[side];
      const area = displayState[side];
      const tabIds = orderedTabsForSide(displayState, side);
      const active = area.open ? activeInSide(displayState, side) : null;
      const showSlot = area.open && tabIds.length > 0;

      slot.slotEl.hidden = !showSlot;
      slot.slotEl.dataset.railSide = area.railSide;
      // An open dock takes the drop itself: a zone over it would cover its rail.
      dropZonesEl.querySelector<HTMLElement>(`[data-drop-side="${side}"]`)!.hidden = showSlot;
      slot.rail.setEdge(area.railSide);

      const railItems: RailBarItem[] = tabIds.map((id) => {
        const p = panels.get(id)!;
        return { id: p.id, label: p.label, icon: p.icon, title: p.title || p.label, shortcut: p.shortcut, badge: p.badge };
      });
      slot.rail.setItems(railItems);
      slot.rail.setActive(active);

      // Reparent every panel belonging to this side using moveBefore() where supported.
      tabIds.forEach((id) => {
        const p = panels.get(id)!;
        reparentPreserve(slot.panelsEl, p.paneEl);
        const on = showSlot && id === active;
        p.paneEl.hidden = !on;
        if (on) {
          p.el.hidden = false;
          nextVisible.add(id);
        }
      });

      // A panel's own tools stand on the rail it is on, while it is open.
      railActions.forEach(({ btn, panelId }) => {
        if ((findPanel(displayState, panelId)?.side ?? 'right') !== side) return;
        if (btn.parentNode !== slot.actsEl) reparentPreserve(slot.actsEl, btn);
        btn.hidden = panelId !== active;
      });
    });

    // Fire onHide for panels leaving visibility and onShow for panels entering visibility.
    visibleNow.forEach((id) => {
      if (!nextVisible.has(id)) panels.get(id)?.onHide?.();
    });
    nextVisible.forEach((id) => {
      if (!visibleNow.has(id)) panels.get(id)?.onShow?.();
    });
    visibleNow = nextVisible;

    opts.onRender?.(displayState, savedState);
    listeners.forEach((fn) => fn(displayState, savedState));
  };

  const ensurePanelInSaved = (def: PanelDef) => {
    if (findPanel(savedState, def.id)) return;
    const side = def.home;
    const area = savedState[side];
    const [first, ...rest] = area.groups;
    if (!first) {
      savedState = {
        ...savedState,
        [side]: { ...area, groups: [{ id: `g-${def.id}`, tabs: [def.id], active: def.id, share: 1 }] },
      };
      return;
    }
    const tabs = first.tabs.slice();
    if (!hasStoredLayout && typeof def.order === 'number') {
      const idx = tabs.findIndex((id) => {
        const existing = panels.get(id);
        return existing && typeof existing.order === 'number' && existing.order > def.order!;
      });
      if (idx >= 0) tabs.splice(idx, 0, def.id);
      else tabs.push(def.id);
    } else {
      tabs.push(def.id);
    }
    savedState = {
      ...savedState,
      [side]: { ...area, groups: [{ ...first, tabs, active: first.active ?? def.id }, ...rest] },
    };
  };

  const onWindowResize = () => render();
  globalThis.addEventListener?.('resize', onWindowResize);

  // React to external `saveLayout('editor', ...)` calls (e.g. Saved Layouts or Settings).
  const offStore = onLayoutStored((surface, ws, next) => {
    if (saving || surface !== 'editor' || (ws || 'default') !== (workspaceKey || 'default')) return;
    hasStoredLayout = !!next;
    adopt(next ?? createDefaultEditorDockState());
    render();
  });

  const offVisibility = visibility.onChange((order) => {
    if (order) savedState = order(savedState);
    if (order && hasStoredLayout) persist();
    render();
  });

  const host: DockHost = {
    registerPanel(def) {
      const existing = panels.get(def.id);
      if (existing) {
        existing.label = def.label;
        existing.icon = def.icon;
        existing.title = def.title;
        existing.shortcut = def.shortcut;
        existing.onShow = def.onShow;
        existing.onHide = def.onHide;
        existing.followsSelection = def.followsSelection;
        existing.paneEl.setAttribute('aria-label', def.label);
        if (existing.el !== def.el) {
          existing.el = def.el;
          existing.paneEl.innerHTML = '';
          existing.paneEl.appendChild(def.el);
        }
        render();
        return () => host.unregisterPanel(def.id);
      }
      const paneEl = document.createElement('div');
      paneEl.className = 'mj-dock-pane';
      paneEl.dataset.dockPanel = def.id;
      paneEl.setAttribute('role', 'tabpanel');
      paneEl.setAttribute('aria-label', def.label);
      paneEl.hidden = true;
      paneEl.appendChild(def.el);
      const entry: RegisteredPanel = { ...def, paneEl, badge: null };
      panels.set(def.id, entry);
      ensurePanelInSaved(def);
      render();
      return () => host.unregisterPanel(def.id);
    },

    unregisterPanel(id) {
      const p = panels.get(id);
      if (!p) return;
      if (visibleNow.has(id)) {
        p.onHide?.();
        visibleNow.delete(id);
      }
      p.paneEl.remove();
      panels.delete(id);
      render();
    },

    hasPanel: (id) => panels.has(resolveId(id)),
    getPanel: (id) => panels.get(resolveId(id)),
    getPanels: () => Array.from(panels.values()),
    getState: () => savedState,
    getDisplayState: () => displayState,
    captureState: () => savedState,

    movePanel(panelId, side, insertIndex) {
      const id = resolveId(panelId);
      if (!panels.has(id)) return;
      visibility.reveal(id);
      savedState = movePanelInState(savedState, id, side, 0, savedIndex(side, id, insertIndex));
      delete transientOpen[side];
      persist();
      render();
      getLayout(editor).refresh();
    },

    reorderPanel(side, panelId, toIndex) {
      const id = resolveId(panelId);
      const at = findPanel(savedState, id);
      if (!at || at.side !== side) return;
      savedState = movePanelInState(savedState, id, side, at.group, savedIndex(side, id, toIndex));
      persist();
      render();
    },

    activatePanel(panelId) {
      const id = resolveId(panelId);
      const at = findPanel(savedState, id);
      if (!at || !panels.has(id)) return;
      visibility.reveal(id);
      savedState = activateTab(savedState, id);
      delete transientOpen[at.side];
      if (phone()) over = at.side;
      // If the viewport is narrow and both left & right would overflow, transiently close the opposite side.
      if (at.side === 'left' || at.side === 'right') {
        const other: DockSide = at.side === 'left' ? 'right' : 'left';
        const vw = viewportWidth();
        if (savedState[other].open && savedState[at.side].size + savedState[other].size > vw - CENTER_MIN) {
          transientOpen[other] = false;
        }
      }
      persist();
      render();
      getLayout(editor).refresh();
    },

    togglePanel(panelId) {
      const id = resolveId(panelId);
      const at = findPanel(savedState, id);
      if (!at || !panels.has(id)) return;
      if (visibleNow.has(id)) host.setSideOpen(at.side, false);
      else host.activatePanel(id);
    },

    isPanelVisible: (panelId) => visibleNow.has(resolveId(panelId)),
    getPanelSide: (panelId) => findPanel(savedState, resolveId(panelId))?.side ?? null,
    getActivePanel: (side) => activeInSide(displayState, side),

    followsSelection(side = 'right') {
      const active = activeInSide(displayState, side);
      if (!active) return false;
      return active === 'design' || !!panels.get(active)?.followsSelection;
    },

    setSideOpen(side, open, transient = false) {
      if (phone()) {
        // Nothing to keep: in a wider window the docks are as they were.
        over = open ? side : over === side ? null : over;
        render();
        getLayout(editor).refresh();
        return;
      }
      if (transient) {
        transientOpen[side] = open;
        render();
        return;
      }
      delete transientOpen[side];
      const next = open ? openSide(savedState, side) : collapseSide(savedState, side);
      if (next === savedState) {
        // Still clear any transient auto-hide if user explicitly clicks reopen.
        if (displayState[side].open !== open) {
          if (open && side !== 'bottom') {
            const other: DockSide = side === 'left' ? 'right' : 'left';
            if (viewportWidth() - savedState[side].size - savedState[other].size < CENTER_MIN) transientOpen[other] = false;
          }
          render();
          getLayout(editor).refresh();
        }
        return;
      }
      savedState = next;
      // On narrow viewports, explicitly opening one side yields the opposite side transiently.
      if (open && (side === 'left' || side === 'right')) {
        const other: DockSide = side === 'left' ? 'right' : 'left';
        if (savedState[other].open && savedState[side].size + savedState[other].size > viewportWidth() - CENTER_MIN) {
          transientOpen[other] = false;
        }
      }
      persist();
      render();
      // Beside the open code only its width inside changes: Monaco measures again.
      getLayout(editor).refresh();
    },

    isSideOpen: (side) => displayState[side].open && orderedTabsForSide(displayState, side).length > 0,
    isAutoHidden: (side) => savedState[side].open && !displayState[side].open && orderedTabsForSide(savedState, side).length > 0,

    setSideSize(side, px, doPersist = true) {
      const clamped = resizeSide(savedState, side, px, side === 'bottom' ? undefined : viewportWidth());
      savedState = clamped;
      if (doPersist) persist();
      render();
    },

    syncSideSize(side, px, doPersist = true) {
      const size = px === null ? host.getDefaultSize(side) : px;
      savedState = resizeSide(savedState, side, size, side === 'bottom' ? undefined : viewportWidth());
      if (doPersist) persist();
      displayState = computeDisplay();
      listeners.forEach((fn) => fn(displayState, savedState));
    },

    getSideSize: (side) => displayState[side].size,
    getDefaultSize: (side) => (side === 'right' ? EDITOR_RIGHT_DEFAULT_WIDTH : side === 'left' ? EDITOR_LEFT_DEFAULT_WIDTH : EDITOR_BOTTOM_DEFAULT_HEIGHT),

    setRailSide(side, railSide) {
      if (!RAIL_SIDES.includes(railSide)) return;
      savedState = setRailSideInState(savedState, side, railSide);
      persist();
      render();
    },

    getRailSide: (side) => savedState[side].railSide,

    setBadge(panelId, badge) {
      const id = resolveId(panelId);
      const p = panels.get(id);
      if (!p) return;
      const text = badge === null || badge === 0 || badge === '' ? null : String(badge);
      p.badge = text;
      const at = findPanel(displayState, id);
      if (at) slots[at.side].rail.setBadge(id, text);
    },

    addRailAction(btn, panelId) {
      railActions.push({ btn, panelId });
      render();
    },

    applyPreset(id) {
      // The same layout by another name: hidden panels come back too.
      if (id === 'default') return host.resetLayout();
      adopt(presetState('editor', id));
      persist();
      render();
      getLayout(editor).refresh();
    },

    applyState(state, doPersist = true) {
      adopt(state);
      if (doPersist) persist();
      render();
      getLayout(editor).refresh();
    },

    resetLayout() {
      visibility.reset();
      adopt(createDefaultEditorDockState());
      hasStoredLayout = false;
      saving = true;
      try {
        clearLayout('editor', workspaceKey);
      } finally {
        saving = false;
      }
      render();
      getLayout(editor).refresh();
    },

    setWorkspaceKey(key) {
      if (key === workspaceKey) return;
      workspaceKey = key;
      const own = loadRawStored();
      if (own) {
        hasStoredLayout = true;
        adopt(own);
        render();
      } else if (hasStoredLayout) {
        // A new workspace starts as the one it was made in.
        persist();
      }
    },

    getWorkspaceKey: () => workspaceKey,
    getSlotEl: (side) => slots[side].slotEl,
    getRailEl: (side) => slots[side].rail.el,
    openPanelMenu,
    hasStoredLayout: () => hasStoredLayout,

    hidePanel(panelId) {
      const id = resolveId(panelId);
      const side = findPanel(displayState, id)?.side;
      if (!side) return;
      // The last one on a rail: its dock closes, and has it when it opens again.
      if (orderedTabsForSide(displayState, side).length < 2) return host.setSideOpen(side, false);
      visibility.hide(id);
    },
    isPanelHidden: (panelId) => !visibility.isShown(resolveId(panelId)),

    setPanelAvailable(panelId, on) {
      const p = panels.get(resolveId(panelId));
      if (!p || !!p.absent === !on) return;
      p.absent = !on;
      render();
    },

    openTabs(side, anchor) {
      if (!host.isSideOpen(side)) host.setSideOpen(side, true);
      const ids = orderedTabsForSide(savedState, side).filter((id) => !panels.get(id)!.absent);
      if (!ids.length) return;
      visibility.openMenu(anchor ?? slots[side].moreBtn, {
        side,
        tabs: ids.map((id) => ({ id, label: panels.get(id)!.label })),
        active: activeInSide(displayState, side) ?? '',
        go: host.activatePanel,
      });
    },

    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    refresh: render,

    destroy() {
      destroyed = true;
      offStore();
      offIcons();
      offVisibility();
      visibility.destroy();
      globalThis.removeEventListener?.('resize', onWindowResize);
      DOCK_SIDES.forEach((s) => {
        slots[s].rail.destroy();
        slots[s].slotEl.remove();
      });
      dropZonesEl.remove();
      finishPanelDrag();
      hosts.delete(editor);
      if (latestHost === host) latestHost = null;
      listeners.clear();
    },
  };

  hosts.set(editor, host);
  latestHost = host;
  (editor as any).dockHost = host;
  render();
  return host;
}

export { CENTER_MIN, SIZE_LIMITS };
