/**
 * Where panels are: a dock on the left, the right and the bottom, each with
 * groups of tabs (one above the other at the sides, side by side at the
 * bottom) and a rail of icons on one of its edges. Pure: every operation gives
 * the next state and leaves the one it got alone; what draws it is elsewhere.
 */
export type DockSide = 'left' | 'right' | 'bottom';
export type RailSide = 'left' | 'right' | 'top' | 'bottom';
export const DOCK_SIDES: readonly DockSide[] = ['left', 'right', 'bottom'];
export const RAIL_SIDES: readonly RailSide[] = ['left', 'right', 'top', 'bottom'];

export interface DockGroup {
  id: string;
  tabs: string[];
  /** The tab on screen; null: folded. */
  active: string | null;
  /** Its part of the dock's length; those of one dock add up to 1. */
  share: number;
}
export interface DockArea {
  /** Wide (left, right) or high (bottom), px. */
  size: number;
  open: boolean;
  railSide: RailSide;
  groups: DockGroup[];
}
export type DockState = Record<DockSide, DockArea>;

/** What a layout starts from: panels by dock, a group each; with a list, tabs of one group. */
export type DockSpec = Partial<Record<DockSide, Partial<Omit<DockArea, 'groups'>> & { groups?: (string | string[])[] }>>;

/** What is between the docks never gets narrower. */
export const CENTER_MIN = 320;
export const SIZE_LIMITS: Record<DockSide, { min: number; max: number; usual: number }> = {
  left: { min: 180, max: 900, usual: 280 },
  right: { min: 180, max: 900, usual: 300 },
  bottom: { min: 120, max: 900, usual: 240 },
};
const RAILS: Record<DockSide, RailSide> = { left: 'left', right: 'right', bottom: 'top' };
const MIN_SHARE = 0.1;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(lo, hi), Math.max(lo, n));
const limited = (side: DockSide, size: number) => Math.round(clamp(Number.isFinite(size) ? size : SIZE_LIMITS[side].usual, SIZE_LIMITS[side].min, SIZE_LIMITS[side].max));

/** An id no group of the state has. */
function freeId(state: DockState): string {
  const taken = new Set(DOCK_SIDES.flatMap((s) => state[s].groups.map((g) => g.id)));
  for (let i = 1; ; i++) if (!taken.has(`g${i}`)) return `g${i}`;
}

/** Shares as given, brought to 1 together; none under a tenth where there is room for that. */
function even(groups: DockGroup[]): DockGroup[] {
  if (!groups.length) return groups;
  const floor = Math.min(MIN_SHARE, 1 / groups.length);
  const raw = groups.map((g) => (Number.isFinite(g.share) && g.share > 0 ? g.share : 1 / groups.length));
  const sum = raw.reduce((a, b) => a + b, 0);
  const lifted = raw.map((n) => Math.max(floor, n / sum));
  // What the small ones took comes from those with more than the least.
  const over = lifted.reduce((a, b) => a + b, 0) - 1;
  const spare = lifted.reduce((a, n) => a + n - floor, 0);
  return groups.map((g, i) => ({ ...g, share: spare > 0 ? lifted[i] - (over * (lifted[i] - floor)) / spare : lifted[i] }));
}

const withArea = (state: DockState, side: DockSide, next: Partial<DockArea>): DockState => ({ ...state, [side]: { ...state[side], ...next } });

export function createDockState(spec: DockSpec = {}): DockState {
  const seen = new Set<string>();
  let n = 0;
  const area = (side: DockSide): DockArea => {
    const s = spec[side] ?? {};
    const groups = (s.groups ?? [])
      .map((g) => (Array.isArray(g) ? g : [g]).filter((id) => !seen.has(id) && seen.add(id)))
      .filter((tabs) => tabs.length)
      .map((tabs): DockGroup => ({ id: `g${++n}`, tabs, active: tabs[0], share: 1 }));
    return { size: limited(side, s.size ?? SIZE_LIMITS[side].usual), open: !!groups.length && s.open !== false, railSide: s.railSide ?? RAILS[side], groups: even(groups) };
  };
  return { left: area('left'), right: area('right'), bottom: area('bottom') };
}

export interface PanelPlace {
  side: DockSide;
  group: number;
  index: number;
}
export function findPanel(state: DockState, panelId: string): PanelPlace | null {
  for (const side of DOCK_SIDES) {
    const group = state[side].groups.findIndex((g) => g.tabs.includes(panelId));
    if (group >= 0) return { side, group, index: state[side].groups[group].tabs.indexOf(panelId) };
  }
  return null;
}

/** The panels on screen now: the active tab of every group in an open dock. */
export const visiblePanels = (state: DockState): string[] => DOCK_SIDES.flatMap((s) => (state[s].open ? state[s].groups.flatMap((g) => g.active ?? []) : []));

/** Out of its group; an empty group goes, and an empty dock closes. The one beside it takes its place. */
function without(state: DockState, panelId: string): DockState {
  const at = findPanel(state, panelId);
  if (!at) return state;
  const area = state[at.side];
  const groups = area.groups.flatMap((g, i): DockGroup[] => {
    if (i !== at.group) return [g];
    const tabs = g.tabs.filter((t) => t !== panelId);
    return tabs.length ? [{ ...g, tabs, active: g.active === panelId ? tabs[Math.min(at.index, tabs.length - 1)] : g.active }] : [];
  });
  return withArea(state, at.side, { groups: even(groups), open: area.open && groups.length > 0 });
}

/**
 * Puts a panel in a group of `side` (the first; `groupIndex` as the groups are
 * now) and shows it. `insertIndex`: among the other tabs there; the end
 * without it. A group past the last one is a new one.
 */
export function movePanel(state: DockState, panelId: string, targetSide: DockSide, groupIndex = 0, insertIndex?: number): DockState {
  const goal = state[targetSide].groups[groupIndex];
  const base = without(state, panelId);
  const { groups } = base[targetSide];
  // By its id: taking the panel out may have moved the groups along.
  const at = goal ? groups.findIndex((g) => g.id === goal.id) : -1;
  // It was alone in the very group it goes to: it stays.
  if (goal && at < 0) return activateTab(state, panelId);
  if (at < 0) {
    const id = freeId(base);
    return withArea(base, targetSide, { open: true, groups: even([...groups, { id, tabs: [panelId], active: panelId, share: 1 / (groups.length + 1) }]) });
  }
  const tabs = groups[at].tabs.slice();
  tabs.splice(clamp(insertIndex ?? tabs.length, 0, tabs.length), 0, panelId);
  return withArea(base, targetSide, { open: true, groups: groups.map((g, i) => (i === at ? { ...g, tabs, active: panelId } : g)) });
}

/** A group of its own for it, at the end of `targetSide`: it takes half of the last one there. */
export function splitPanel(state: DockState, panelId: string, targetSide: DockSide): DockState {
  const from = findPanel(state, panelId);
  // Alone in the last group there already: nothing to split.
  if (from?.side === targetSide && from.group === state[targetSide].groups.length - 1 && state[targetSide].groups[from.group].tabs.length === 1) return activateTab(state, panelId);
  const base = without(state, panelId);
  const { groups } = base[targetSide];
  const last = groups[groups.length - 1];
  const half = last ? last.share / 2 : 1;
  const next = [...groups.slice(0, -1), ...(last ? [{ ...last, share: half }] : []), { id: freeId(base), tabs: [panelId], active: panelId, share: half }];
  return withArea(base, targetSide, { open: true, groups: even(next) });
}

export const collapseSide = (state: DockState, side: DockSide): DockState => (state[side].open ? withArea(state, side, { open: false }) : state);
/** An empty dock has nothing to open. */
export const openSide = (state: DockState, side: DockSide): DockState => (state[side].open || !state[side].groups.length ? state : withArea(state, side, { open: true }));

/** Within its limits, and with `viewportWidth` never into the center. */
export function resizeSide(state: DockState, side: DockSide, size: number, viewportWidth?: number): DockState {
  const next = withArea(state, side, { size: limited(side, size) });
  if (side === 'bottom' || !viewportWidth) return next;
  const other = side === 'left' ? 'right' : 'left';
  const room = viewportWidth - CENTER_MIN - (state[other].open ? state[other].size : 0);
  return withArea(next, side, { size: Math.max(SIZE_LIMITS[side].min, Math.min(next[side].size, room)) });
}

export const setRailSide = (state: DockState, side: DockSide, railSide: RailSide): DockState => (state[side].railSide === railSide ? state : withArea(state, side, { railSide }));

/** One group per dock, for what shows a single rail at each: the first one's tab stays in front. */
export function mergeGroups(state: DockState): DockState {
  let next = state;
  DOCK_SIDES.forEach((side) => {
    const [first, ...rest] = state[side].groups;
    if (rest.length) next = withArea(next, side, { groups: [{ ...first, tabs: [...first.tabs, ...rest.flatMap((g) => g.tabs)], share: 1 }] });
  });
  return next;
}

/** Shows a panel, and the dock it is in. */
export function activateTab(state: DockState, panelId: string): DockState {
  const at = findPanel(state, panelId);
  if (!at) return state;
  return withArea(state, at.side, { open: true, groups: state[at.side].groups.map((g, i) => (i === at.group ? { ...g, active: panelId } : g)) });
}

/** As the layout starts, in new objects. */
export const resetDock = (spec: DockSpec = {}): DockState => createDockState(spec);

/** The docks in a window this wide: those at the sides give way, both alike, until the center has its room; without enough, the right one closes, then the left. */
function fitted(state: DockState, viewportWidth: number): DockState {
  let next = state;
  const wide = (s: 'left' | 'right') => (next[s].open ? next[s].size : 0);
  const over = () => wide('left') + wide('right') - (viewportWidth - CENTER_MIN);
  const spare = (s: 'left' | 'right') => (next[s].open ? next[s].size - SIZE_LIMITS[s].min : 0);
  const all = spare('left') + spare('right');
  const much = over();
  if (much > 0 && all > 0) {
    const give = Math.min(1, much / all);
    const [l, r] = [spare('left'), spare('right')].map((n) => Math.ceil(n * give));
    next = withArea(withArea(next, 'left', { size: next.left.size - l }), 'right', { size: next.right.size - r });
  }
  for (const side of ['right', 'left'] as const) if (over() > 0) next = collapseSide(next, side);
  return next;
}

/**
 * A state that can be shown: only panels there are, each once; no empty
 * groups; an active tab in every group (the last one seen, else the first);
 * sizes in their limits and the center at least `CENTER_MIN` wide. When
 * something showed before and nothing would now, a dock with panels opens.
 */
export function normalizeDock(state: DockState, validIds: readonly string[], viewportWidth: number): DockState {
  const valid = new Set(validIds);
  const seen = new Set<string>();
  const ids = new Set<string>();
  const shown = DOCK_SIDES.some((s) => state[s].open);
  let next = state;
  DOCK_SIDES.forEach((side) => {
    const area = state[side];
    const groups = area.groups.flatMap((g): DockGroup[] => {
      const tabs = g.tabs.filter((t) => valid.has(t) && !seen.has(t) && seen.add(t));
      if (!tabs.length) return [];
      let id = g.id;
      for (let i = 1; !id || ids.has(id); i++) id = `${g.id || 'g'}-${i}`;
      ids.add(id);
      // The neighbour of an active tab that is gone.
      const was = g.active === null ? 0 : g.tabs.indexOf(g.active);
      const near = g.tabs.slice(0, Math.max(0, was)).reverse().find((t) => tabs.includes(t));
      return [{ ...g, id, tabs, active: g.active !== null && tabs.includes(g.active) ? g.active : near ?? tabs[0] }];
    });
    next = withArea(next, side, { size: limited(side, area.size), railSide: RAIL_SIDES.includes(area.railSide) ? area.railSide : RAILS[side], groups: even(groups), open: area.open && groups.length > 0 });
  });
  if (shown && !DOCK_SIDES.some((s) => next[s].open)) {
    const side = DOCK_SIDES.find((s) => next[s].groups.length);
    if (side) next = openSide(next, side);
  }
  return Number.isFinite(viewportWidth) && viewportWidth > 0 ? fitted(next, viewportWidth) : next;
}
