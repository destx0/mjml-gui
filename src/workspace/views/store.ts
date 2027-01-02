/**
 * Persistence & reactive store for multi-view / multi-workspace state.
 *
 * - Stored in `localStorage` under `mahmail.views`.
 * - Validates schema strictly on load; corrupt payloads are backed up to
 *   `mahmail.views.broken` and replaced with a clean initial state.
 * - Migrates smoothly from the current URL on first run.
 * - Syncs workspace sets & views across browser tabs via the `storage` event
 *   while preserving this browser tab's own active workspace & active view.
 */
import {
  ClosedViewSnapshot,
  WORKSPACE_COLORS,
  View,
  ViewMode,
  ViewTarget,
  ViewsState,
  WorkspaceColor,
  WorkspaceSet,
  activeSet,
  createInitialState,
  findView,
  reopenClosedView,
  sortPinnedFirst,
} from './model';

export const VIEWS_STORAGE_KEY = 'mahmail.views';
export const VIEWS_BROKEN_KEY = 'mahmail.views.broken';
const MAX_CLOSED_UNDO = 20;

const VALID_COLORS = new Set<string>(WORKSPACE_COLORS.map((c) => c.id));
const VALID_MODES = new Set<string>(['canvas', 'code', 'preview']);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const optStr = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);

function parseTarget(raw: unknown): ViewTarget | null {
  if (!isObj(raw) || typeof raw.kind !== 'string') return null;
  switch (raw.kind) {
    case 'email': {
      if (typeof raw.project !== 'string' || !raw.project) return null;
      let file: { kind: 'email' | 'component'; name: string } | undefined;
      if (isObj(raw.file) && (raw.file.kind === 'email' || raw.file.kind === 'component') && typeof raw.file.name === 'string' && raw.file.name) {
        file = { kind: raw.file.kind, name: raw.file.name };
      }
      return { kind: 'email', root: optStr(raw.root), project: raw.project, ...(file ? { file } : {}) };
    }
    case 'studio': {
      const mode = raw.mode === 'input' || raw.mode === 'output' || raw.mode === 'split' ? raw.mode : undefined;
      return { kind: 'studio', folder: optStr(raw.folder), doc: optStr(raw.doc), ...(mode ? { mode } : {}) };
    }
    case 'library': {
      let file: { kind: 'component'; name: string } | undefined;
      if (isObj(raw.file) && raw.file.kind === 'component' && typeof raw.file.name === 'string' && raw.file.name) {
        file = { kind: 'component', name: raw.file.name };
      }
      return { kind: 'library', root: optStr(raw.root), ...(file ? { file } : {}) };
    }
    case 'compat': {
      const tab = raw.tab === 'email' ? 'email' : raw.tab === 'features' ? 'features' : undefined;
      return { kind: 'compat', slug: optStr(raw.slug), tab, query: optStr(raw.query), url: optStr(raw.url) };
    }
    case 'png':
      return { kind: 'png', url: optStr(raw.url) };
    case 'forensics':
      return { kind: 'forensics', url: optStr(raw.url) };
    case 'final':
      return { kind: 'final', url: optStr(raw.url) };
    case 'review':
      return { kind: 'review', url: optStr(raw.url) };
    case 'checker':
      return { kind: 'checker', url: optStr(raw.url) };
    case 'send':
      return {
        kind: 'send',
        root: optStr(raw.root),
        project: optStr(raw.project),
        file: optStr(raw.file),
        ...(raw.fileKind === 'component' ? { fileKind: 'component' as const } : {}),
        url: optStr(raw.url),
      };
    case 'releases':
      return { kind: 'releases', url: optStr(raw.url) };
    default:
      return null;
  }
}

function parseView(raw: unknown): View | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !raw.id) return null;
  const target = parseTarget(raw.target);
  if (!target) return null;
  const mode = typeof raw.mode === 'string' && VALID_MODES.has(raw.mode) ? (raw.mode as ViewMode) : undefined;
  return {
    id: raw.id,
    target,
    ...(typeof raw.label === 'string' && raw.label.trim() ? { label: raw.label.trim() } : {}),
    ...(raw.pinned === true ? { pinned: true } : {}),
    ...(mode ? { mode } : {}),
    usedAt: typeof raw.usedAt === 'number' && Number.isFinite(raw.usedAt) ? raw.usedAt : 0,
  };
}

function parseSet(raw: unknown): WorkspaceSet | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || !raw.id || typeof raw.name !== 'string' || !Array.isArray(raw.views)) {
    return null;
  }
  const seenIds = new Set<string>();
  const views = sortPinnedFirst(
    raw.views.flatMap((v) => {
      const parsed = parseView(v);
      if (!parsed || seenIds.has(parsed.id)) return [];
      seenIds.add(parsed.id);
      return [parsed];
    }),
  );
  const active = typeof raw.active === 'string' && views.some((v) => v.id === raw.active) ? raw.active : views[0]?.id ?? null;
  const color = typeof raw.color === 'string' && VALID_COLORS.has(raw.color) ? (raw.color as WorkspaceColor) : undefined;
  return {
    id: raw.id,
    name: raw.name.trim() || 'Workspace',
    ...(color ? { color } : {}),
    views,
    active,
    ...(typeof raw.layout === 'string' && raw.layout ? { layout: raw.layout } : {}),
  };
}

/** Validate and normalize a raw parsed JSON value into a `ViewsState` (or null if invalid). */
export function parseViewsState(raw: unknown): ViewsState | null {
  if (!isObj(raw) || raw.v !== 1 || !Array.isArray(raw.sets) || !raw.sets.length) return null;
  const seenSets = new Set<string>();
  const sets = raw.sets.flatMap((s) => {
    const parsed = parseSet(s);
    if (!parsed || seenSets.has(parsed.id)) return [];
    seenSets.add(parsed.id);
    return [parsed];
  });
  if (!sets.length) return null;
  const current = typeof raw.current === 'string' && sets.some((s) => s.id === raw.current) ? raw.current : sets[0].id;
  return { v: 1, sets, current };
}

export interface LoadViewsResult {
  state: ViewsState;
  recovered: boolean;
  migrated: boolean;
}

/**
 * Load persisted views from `localStorage`. On corrupt JSON/schema, moves the
 * broken value to `mahmail.views.broken` and creates a fresh state from `fallbackTarget`.
 */
export function loadViewsState(fallbackTarget?: ViewTarget, now = Date.now()): LoadViewsResult {
  let rawText: string | null = null;
  try {
    rawText = globalThis.localStorage?.getItem(VIEWS_STORAGE_KEY) ?? null;
  } catch {
    return { state: createInitialState(fallbackTarget, now), recovered: false, migrated: true };
  }
  if (!rawText) {
    return { state: createInitialState(fallbackTarget, now), recovered: false, migrated: true };
  }
  try {
    const parsed = parseViewsState(JSON.parse(rawText));
    if (parsed) return { state: parsed, recovered: false, migrated: false };
  } catch {
    // fall through to corrupt-data recovery
  }
  // Corrupt data: quarantine it so the user/developer can inspect or recover if needed.
  try {
    globalThis.localStorage?.setItem(VIEWS_BROKEN_KEY, rawText);
    globalThis.localStorage?.removeItem(VIEWS_STORAGE_KEY);
  } catch {
    // ignore storage quota errors
  }
  return { state: createInitialState(fallbackTarget, now), recovered: true, migrated: true };
}

export function saveViewsState(state: ViewsState): void {
  try {
    globalThis.localStorage?.setItem(VIEWS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // private mode or quota exceeded
  }
}

/**
 * Merge a remote state update (from another browser tab's `storage` event)
 * while keeping this tab's current workspace and active view if they still exist.
 */
export function mergeCrossTabState(local: ViewsState, incoming: ViewsState): ViewsState {
  const localCurrent = incoming.sets.some((s) => s.id === local.current) ? local.current : incoming.current;
  const sets = incoming.sets.map((inSet) => {
    const prev = local.sets.find((s) => s.id === inSet.id);
    if (!prev || !prev.active) return inSet;
    const stillHere = inSet.views.some((v) => v.id === prev.active);
    return stillHere ? { ...inSet, active: prev.active } : inSet;
  });
  return { v: 1, sets, current: localCurrent };
}

/**
 * What storage has now, around the tab on screen: it stays, as itself, as the
 * same page there, or added to it. `kept` null: only that tab is left.
 */
export function aroundOpenView(local: ViewsState, kept: ViewsState | null): ViewsState {
  const open = activeSet(local)?.views.find((v) => v.id === activeSet(local).active);
  if (!kept) {
    const fresh = createInitialState();
    return open ? { ...fresh, sets: [{ ...fresh.sets[0], views: [open], active: open.id }] } : fresh;
  }
  if (!open) return kept;
  const target = JSON.stringify(open.target);
  const home = kept.sets.find((s) => s.views.some((v) => v.id === open.id)) ?? kept.sets.find((s) => s.views.some((v) => JSON.stringify(v.target) === target)) ?? activeSet(kept);
  const same = home.views.find((v) => v.id === open.id) ?? home.views.find((v) => JSON.stringify(v.target) === target);
  const views = same ? home.views : sortPinnedFirst([...home.views, open]);
  return { ...kept, current: home.id, sets: kept.sets.map((s) => (s.id === home.id ? { ...s, views, active: (same ?? open).id } : s)) };
}

const reloaders = new Set<() => void>();
/** Storage was written by something else (a settings file, a reset): the tabs follow it. */
export const reloadViewsStores = () => reloaders.forEach((fn) => fn());

export interface ViewsStore {
  get(): ViewsState;
  set(next: ViewsState, opts?: { persist?: boolean }): void;
  update(fn: (state: ViewsState) => ViewsState, opts?: { persist?: boolean }): ViewsState;
  subscribe(fn: (state: ViewsState) => void): () => void;
  pushClosed(snapshots: ClosedViewSnapshot | readonly ClosedViewSnapshot[]): void;
  popClosed(): ClosedViewSnapshot | null;
  reopenLast(now?: number): ClosedViewSnapshot | null;
  canReopen(): boolean;
  /** Whether the store recovered from corrupt storage on boot. */
  readonly recovered: boolean;
  destroy(): void;
}

export function createViewsStore(opts: { initial?: ViewsState; fallbackTarget?: ViewTarget; persist?: boolean; onReload?: (state: ViewsState) => void } = {}): ViewsStore {
  const persistByDefault = opts.persist !== false;
  const loaded = opts.initial
    ? { state: opts.initial, recovered: false, migrated: false }
    : loadViewsState(opts.fallbackTarget);

  let state: ViewsState = loaded.state;
  const listeners = new Set<(s: ViewsState) => void>();
  const closedStack: ClosedViewSnapshot[] = [];

  const notify = () => {
    listeners.forEach((fn) => {
      try {
        fn(state);
      } catch (err) {
        console.error('[mahMail] views subscriber error', err);
      }
    });
  };

  const set = (next: ViewsState, setOpts?: { persist?: boolean }) => {
    if (next === state) return;
    state = next;
    if (setOpts?.persist ?? persistByDefault) saveViewsState(state);
    notify();
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key !== VIEWS_STORAGE_KEY || !e.newValue) return;
    try {
      const incoming = parseViewsState(JSON.parse(e.newValue));
      if (!incoming) return;
      state = mergeCrossTabState(state, incoming);
      notify();
    } catch {
      // ignore invalid cross-tab payload
    }
  };

  if (typeof window !== 'undefined' && persistByDefault) {
    window.addEventListener('storage', onStorage);
  }
  const reload = () => {
    let kept: ViewsState | null = null;
    try {
      kept = parseViewsState(JSON.parse(globalThis.localStorage?.getItem(VIEWS_STORAGE_KEY) || 'null'));
    } catch {
      // broken: as if there were none
    }
    state = aroundOpenView(state, kept);
    notify();
    opts.onReload?.(state);
  };
  if (persistByDefault) reloaders.add(reload);

  return {
    get: () => state,
    set,
    update: (fn, uOpts) => {
      const next = fn(state);
      set(next, uOpts);
      return next;
    },
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    pushClosed: (snapshots) => {
      const list = Array.isArray(snapshots) ? snapshots : [snapshots];
      for (const snap of list) {
        closedStack.push(snap);
        if (closedStack.length > MAX_CLOSED_UNDO) closedStack.shift();
      }
    },
    popClosed: () => closedStack.pop() ?? null,
    reopenLast: (now = Date.now()) => {
      while (closedStack.length) {
        const snap = closedStack.pop()!;
        if (!findView(state, snap.view.id)) {
          set(reopenClosedView(state, snap, now));
          return snap;
        }
      }
      return null;
    },
    canReopen: () => closedStack.length > 0,
    recovered: loaded.recovered,
    destroy: () => {
      reloaders.delete(reload);
      if (typeof window !== 'undefined' && persistByDefault) {
        window.removeEventListener('storage', onStorage);
      }
      listeners.clear();
    },
  };
}

/** Ensure the active set has valid `active` pointing to an existing view. */
export function ensureActiveIntegrity(state: ViewsState): ViewsState {
  const cur = activeSet(state);
  if (!cur) return createInitialState();
  if (cur.active && cur.views.some((v) => v.id === cur.active)) return state;
  const fallback = cur.views[0]?.id ?? null;
  if (fallback === cur.active) return state;
  return {
    ...state,
    sets: state.sets.map((s) => (s.id === cur.id ? { ...s, active: fallback } : s)),
  };
}
