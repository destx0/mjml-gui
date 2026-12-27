/**
 * Which panels are off their rails, and the list to show, hide and reorder
 * them. Kept under the name the right panel's tabs always had, so what was
 * hidden or moved before the docks came stays so.
 */
import { openTabsMenu, provideTabs } from '../tabs';
import { type TabInfo, inOrder, tabStore } from '../tabs/tabOrder';
import { DOCK_SIDES, type DockSide, type DockState } from './model';
import { createDefaultEditorDockState } from './types';

const BAR = 'right';

const sorted = (state: DockState, side: DockSide, sort: (ids: string[]) => string[]): DockState => ({
  ...state,
  [side]: { ...state[side], groups: state[side].groups.map((g) => ({ ...g, tabs: sort(g.tabs) })) },
});

export interface TabsMenuOf {
  side: DockSide;
  tabs: TabInfo[];
  active: string;
  go: (id: string) => void;
}

export interface Visibility {
  isShown(id: string): boolean;
  hide(id: string): void;
  /** Opened by name: on its rail until another one is. */
  reveal(id: string): void;
  reset(): void;
  /** The docks as the tabs were ordered before there were docks. */
  arranged(state: DockState): DockState;
  openMenu(anchor: HTMLElement, of: TabsMenuOf): void;
  /** With `order` when the list put them in another one: gives the state with it. */
  onChange(fn: (order?: (state: DockState) => DockState) => void): () => void;
  destroy(): void;
}

export function createVisibility(): Visibility {
  const store = tabStore(BAR);
  const left = tabStore('left');
  // The left bar's own hidden ones: one list for every dock now, as panels go from one to another.
  const old = left.get();
  if (old.hidden.length) {
    store.set({ hidden: [...new Set([...store.get().hidden, ...old.hidden])] });
    left.set({ hidden: [] });
  }

  const listeners = new Set<(order?: (state: DockState) => DockState) => void>();
  let revealed: string | null = null;
  let listed: DockSide | null = null;
  let offTabs = () => {};
  /** Written here, not in the list. */
  let quiet = false;
  let order = store.get().order;
  const write = (patch: Partial<{ order: string[]; hidden: string[] }>) => {
    quiet = true;
    store.set(patch);
    quiet = false;
    order = store.get().order;
  };

  const offStore = store.subscribe((now) => {
    if (quiet) return;
    const moved = now.order.join() !== order.join();
    order = now.order;
    const side = listed;
    if (!moved || !side) return listeners.forEach((fn) => fn());
    // Reset in the list: as they come by themselves.
    const to = now.order.length ? now : { order: DOCK_SIDES.flatMap((s) => createDefaultEditorDockState()[s].groups.flatMap((g) => g.tabs)), hidden: [] };
    listeners.forEach((fn) => fn((state) => sorted(state, side, (ids) => inOrder(to, ids))));
  });

  return {
    isShown: (id) => id === revealed || !store.get().hidden.includes(id),
    hide(id) {
      if (revealed === id) revealed = null;
      write({ hidden: [...store.get().hidden.filter((x) => x !== id), id] });
      listeners.forEach((fn) => fn());
    },
    reveal: (id) => void (revealed = store.get().hidden.includes(id) ? id : null),
    reset() {
      revealed = null;
      write({ order: [], hidden: [] });
    },
    arranged: (state) => {
      const was = left.get();
      return sorted(sorted(state, 'left', (ids) => inOrder(was, ids)), 'right', (ids) => inOrder(store.get(), ids));
    },
    openMenu(anchor, { side, tabs, active, go }) {
      // The docks keep the order; the list starts from it.
      write({ order: [] });
      listed = side;
      offTabs();
      offTabs = provideTabs(BAR, { tabs: () => tabs, active: () => active, go });
      openTabsMenu(BAR, anchor);
    },
    onChange(fn) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    destroy() {
      offTabs();
      offStore();
      listeners.clear();
    },
  };
}
