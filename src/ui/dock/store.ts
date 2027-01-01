/**
 * A layout kept in this browser, one per surface (the editor, Studio) and
 * workspace: `mahmail.layout.v1.<surface>.<workspace|default>`. What is read
 * back is checked first; anything it can't make sense of is the default.
 */
import { DOCK_SIDES, type DockArea, type DockGroup, type DockState, RAIL_SIDES, type RailSide, findPanel, normalizeDock } from './model';

export type DockSurface = 'editor' | 'studio';
export const LAYOUT_PREFIX = 'mahmail.layout.v1';
export const layoutKey = (surface: DockSurface, workspace?: string | null): string => `${LAYOUT_PREFIX}.${surface}.${workspace || 'default'}`;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function readGroup(raw: unknown): DockGroup | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !Array.isArray(raw.tabs)) return null;
  const tabs = raw.tabs.filter((t): t is string => typeof t === 'string');
  if (!tabs.length) return null;
  return { id: raw.id, tabs, active: typeof raw.active === 'string' ? raw.active : null, share: typeof raw.share === 'number' && raw.share > 0 ? raw.share : 1 };
}
function readArea(raw: unknown): DockArea | null {
  if (!isObject(raw) || typeof raw.size !== 'number' || !Number.isFinite(raw.size) || typeof raw.open !== 'boolean' || !Array.isArray(raw.groups)) return null;
  if (!RAIL_SIDES.includes(raw.railSide as RailSide)) return null;
  return { size: raw.size, open: raw.open, railSide: raw.railSide as RailSide, groups: raw.groups.flatMap((g) => readGroup(g) ?? []) };
}

/** null: this isn't a layout. */
export function parseLayout(raw: unknown): DockState | null {
  if (!isObject(raw)) return null;
  const areas = DOCK_SIDES.map((side) => readArea(raw[side]));
  if (areas.some((a) => !a)) return null;
  const [left, right, bottom] = areas as DockArea[];
  return { left, right, bottom };
}

/** Panels that came since the layout was kept: where `fallback` has them, behind what is open there. */
function withNew(state: DockState, fallback: DockState, validIds: readonly string[]): DockState {
  let next = state;
  validIds.forEach((id) => {
    const at = findPanel(next, id) ? null : findPanel(fallback, id);
    if (!at) return;
    const area = next[at.side];
    const [first, ...rest] = area.groups;
    next = { ...next, [at.side]: { ...area, groups: first ? [{ ...first, tabs: [...first.tabs, id] }, ...rest] : [{ id: `new-${id}`, tabs: [id], active: id, share: 1 }] } };
  });
  return next;
}

let current: string | null = null;
/** The workspace on screen: docks changed from a page before the editor is there are its own. */
export const layoutWorkspace = () => current;
export const setLayoutWorkspace = (key: string | null) => void (current = key);

export interface LayoutContext {
  surface: DockSurface;
  workspace?: string | null;
  /** The panels there are. */
  validIds: readonly string[];
  viewportWidth: number;
}

/** To show in this window. Save what one changes, not this as it is: a narrow window makes it narrower. */
export function loadLayout(at: LayoutContext, fallback: DockState): DockState {
  let kept: DockState | null = null;
  try {
    kept = parseLayout(JSON.parse(globalThis.localStorage?.getItem(layoutKey(at.surface, at.workspace)) || 'null'));
  } catch {
    // broken, or no storage
  }
  return normalizeDock(kept ? withNew(kept, fallback, at.validIds) : fallback, at.validIds, at.viewportWidth);
}

export type LayoutStoreListener = (surface: DockSurface, workspace: string | null | undefined, state: DockState | null) => void;
const storeListeners = new Set<LayoutStoreListener>();

/** Subscribe to in-tab `saveLayout` / `clearLayout` calls (e.g. from Saved Layouts or Settings). */
export function onLayoutStored(fn: LayoutStoreListener): () => void {
  storeListeners.add(fn);
  return () => storeListeners.delete(fn);
}

export function saveLayout(surface: DockSurface, workspace: string | null | undefined, state: DockState): void {
  try {
    globalThis.localStorage?.setItem(layoutKey(surface, workspace), JSON.stringify(state));
  } catch {
    // private mode, or full: this session only
  }
  storeListeners.forEach((fn) => fn(surface, workspace, state));
}

export function clearLayout(surface: DockSurface, workspace?: string | null): void {
  try {
    globalThis.localStorage?.removeItem(layoutKey(surface, workspace));
  } catch {
    // nothing kept
  }
  storeListeners.forEach((fn) => fn(surface, workspace, null));
}
