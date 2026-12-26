/** Which tabs a panel shows, and in what order: remembered on this computer. */
import { type PrefStore, createPrefStore } from '../../core/storage';

export type TabBarId = 'right' | 'left' | 'studio';
export interface SavedTabs {
  /** Those moved, in order; others keep their place. */
  order: string[];
  hidden: string[];
}
export interface TabInfo {
  id: string;
  label: string;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const make = (id: TabBarId): PrefStore<SavedTabs> => createPrefStore<SavedTabs>(`mahmail.tabs.${id}`, () => ({ order: [], hidden: [] }), (raw) => ({ order: strings(raw.order), hidden: strings(raw.hidden) }));
const stores: Record<TabBarId, PrefStore<SavedTabs>> = { right: make('right'), left: make('left'), studio: make('studio') };
export const tabStore = (id: TabBarId): PrefStore<SavedTabs> => stores[id];

/** `ids` as they were put. One it hasn't seen yet stays after the one it comes after by itself. */
export function inOrder(saved: SavedTabs, ids: string[]): string[] {
  const out = saved.order.filter((id, i, all) => ids.includes(id) && all.indexOf(id) === i);
  if (!out.length) return ids.slice();
  ids.forEach((id, i) => {
    if (out.includes(id)) return;
    const before = ids.slice(0, i).reverse().find((x) => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, id);
  });
  return out;
}

/** `id` at `index` among the others. */
export function moveTab(saved: SavedTabs, ids: string[], id: string, index: number): SavedTabs {
  const rest = inOrder(saved, ids).filter((x) => x !== id);
  rest.splice(Math.max(0, Math.min(rest.length, index)), 0, id);
  // Those of another project (no versions there) keep their place in the list.
  return { ...saved, order: [...rest, ...saved.order.filter((x) => !ids.includes(x))] };
}

export const showTab = (saved: SavedTabs, id: string, on: boolean): SavedTabs => ({ ...saved, hidden: [...saved.hidden.filter((x) => x !== id), ...(on ? [] : [id])] });
