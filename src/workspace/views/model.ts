/**
 * Pure multi-view & multi-workspace state machine.
 *
 * A workspace set holds an ordered list of open views (tabs), an active view
 * id, an optional color, and an optional default layout id. Pinned tabs always
 * stay grouped at the start of `views`. Every operation returns a new state
 * without mutating its input.
 */

export type ViewKind = 'email' | 'studio' | 'library' | 'compat' | 'png' | 'forensics' | 'final' | 'review' | 'checker' | 'send' | 'releases';

export type ViewMode = 'canvas' | 'code' | 'preview';

export interface ViewFileRef {
  kind: 'email' | 'component';
  name: string;
}

export type ViewTarget =
  | { kind: 'email'; root?: string; project: string; file?: ViewFileRef }
  | { kind: 'studio'; folder?: string; doc?: string; mode?: 'input' | 'output' | 'split' }
  | { kind: 'library'; root?: string; file?: { kind: 'component'; name: string } }
  | { kind: 'compat'; slug?: string; tab?: 'features' | 'email'; query?: string; url?: string }
  | { kind: 'png'; url?: string }
  | { kind: 'forensics'; url?: string }
  | { kind: 'final'; url?: string }
  | { kind: 'review'; url?: string }
  | { kind: 'checker'; url?: string }
  | { kind: 'send'; root?: string; project?: string; file?: string; fileKind?: 'component'; url?: string }
  | { kind: 'releases'; url?: string };

export interface View {
  id: string;
  target: ViewTarget;
  /** User-chosen custom title (overrides derived file/page name). */
  label?: string;
  pinned?: boolean;
  /** Remembered editor mode when returning to an email view. */
  mode?: ViewMode;
  /** Last activation timestamp (ms) for MRU ordering. */
  usedAt: number;
}

export type WorkspaceColor = 'accent' | 'blue' | 'green' | 'amber' | 'purple' | 'rose' | 'teal' | 'gray';

export const WORKSPACE_COLORS: readonly { id: WorkspaceColor; label: string; swatch: string }[] = [
  { id: 'accent', label: 'Accent', swatch: 'var(--mj-accent)' },
  { id: 'blue', label: 'Blue', swatch: '#4c8dff' },
  { id: 'green', label: 'Green', swatch: '#3db87a' },
  { id: 'amber', label: 'Amber', swatch: '#e5a03c' },
  { id: 'purple', label: 'Purple', swatch: '#9b72f2' },
  { id: 'rose', label: 'Rose', swatch: '#e85d75' },
  { id: 'teal', label: 'Teal', swatch: '#2eb5b0' },
  { id: 'gray', label: 'Slate', swatch: '#8b93a1' },
];

export interface WorkspaceSet {
  id: string;
  name: string;
  color?: WorkspaceColor;
  views: View[];
  active: string | null;
  /** Default saved layout id applied when entering this workspace. */
  layout?: string;
}

export interface ViewsState {
  v: 1;
  sets: WorkspaceSet[];
  current: string;
}

export interface ClosedViewSnapshot {
  setId: string;
  view: View;
  index: number;
  wasActive: boolean;
}

export interface DeletedWorkspaceSnapshot {
  set: WorkspaceSet;
  index: number;
  wasCurrent: boolean;
}

let seq = 0;
export function nextId(prefix = 'v'): string {
  seq = (seq + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}_${seq.toString(36)}`;
}

/** Stable deduplication key for a view target. */
export function targetKey(t: ViewTarget): string {
  switch (t.kind) {
    case 'email':
      return `email:${t.root || ''}:${t.project}:${t.file ? `${t.file.kind}/${t.file.name}` : ''}`;
    case 'studio':
      return `studio:${t.folder || ''}:${t.doc || ''}`;
    case 'library':
      return `library:${t.root || ''}:${t.file ? t.file.name : ''}`;
    case 'compat':
      return `compat:${t.tab || 'features'}`;
    case 'png':
      return 'png';
    case 'forensics':
      return 'forensics';
    case 'final':
      return 'final';
    case 'review':
      return 'review';
    case 'checker':
      return 'checker';
    case 'send':
      return `send:${t.project || ''}:${t.fileKind ? `${t.fileKind}/` : ''}${t.file || ''}${t.root ? `:${t.root}` : ''}`;
    case 'releases':
      return 'releases';
  }
}

/** Short base title of a view before disambiguation. */
export function baseViewLabel(view: View): string {
  if (view.label?.trim()) return view.label.trim();
  const t = view.target;
  switch (t.kind) {
    case 'email':
      return t.file?.name ? t.file.name.replace(/\.mah$/i, '') : t.project || 'Email';
    case 'studio':
      if (t.doc) return t.doc.split('/').pop() || t.doc;
      if (t.folder) return `Studio · ${t.folder}`;
      return 'Studio';
    case 'library':
      return t.file?.name ? t.file.name.replace(/\.mah$/i, '') : 'Library';
    case 'compat':
      return t.tab === 'email' ? 'This email · Compat' : 'Compatibility';
    case 'png':
      return 'PNG fixer';
    case 'forensics':
      return 'Email forensics';
    case 'final':
      return 'Final Touch';
    case 'review':
      return 'Review';
    case 'checker':
      return 'Email checker';
    case 'send':
      return t.file ? `Send · ${t.file.replace(/\.mah$/i, '')}` : 'Send test';
    case 'releases':
      return 'Release log';
  }
}

/** Project / folder context used to disambiguate tabs sharing the same base filename. */
export function viewContextName(view: View): string {
  const t = view.target;
  if (t.kind === 'email') return t.project;
  if (t.kind === 'studio') return t.folder || '';
  if (t.kind === 'library') return 'Library';
  if (t.kind === 'send') return t.project || '';
  return '';
}

/** Display title for a tab, disambiguated with project/folder name when siblings share a base title. */
export function displayViewLabel(view: View, siblings: readonly View[] = []): string {
  const base = baseViewLabel(view);
  if (view.label?.trim()) return base;
  const ctx = viewContextName(view);
  if (!ctx || siblings.length < 2) return base;
  const dup = siblings.some((other) => other.id !== view.id && !other.label?.trim() && baseViewLabel(other) === base);
  if (!dup) return base;
  return base === ctx ? base : `${base} · ${ctx}`;
}

/** Keeps pinned tabs first while preserving relative order inside each section. */
export function sortPinnedFirst(views: readonly View[]): View[] {
  const pinned: View[] = [];
  const rest: View[] = [];
  for (const v of views) (v.pinned ? pinned : rest).push(v);
  return [...pinned, ...rest];
}

export function activeSet(state: ViewsState): WorkspaceSet {
  return state.sets.find((s) => s.id === state.current) || state.sets[0];
}

export function activeView(state: ViewsState): View | null {
  const set = activeSet(state);
  if (!set || !set.views.length) return null;
  return set.views.find((v) => v.id === set.active) || set.views[0] || null;
}

export function findView(state: ViewsState, viewId: string): { set: WorkspaceSet; view: View; index: number } | null {
  for (const set of state.sets) {
    const index = set.views.findIndex((v) => v.id === viewId);
    if (index >= 0) return { set, view: set.views[index], index };
  }
  return null;
}

function replaceSet(state: ViewsState, setId: string, updater: (set: WorkspaceSet) => WorkspaceSet): ViewsState {
  let changed = false;
  const sets = state.sets.map((s) => {
    if (s.id !== setId) return s;
    const next = updater(s);
    if (next !== s) changed = true;
    return next;
  });
  return changed ? { ...state, sets } : state;
}

export function createInitialState(firstTarget?: ViewTarget, now = Date.now()): ViewsState {
  const setId = 'ws_default';
  const views: View[] = firstTarget ? [{ id: nextId('v'), target: firstTarget, usedAt: now }] : [];
  return {
    v: 1,
    sets: [{ id: setId, name: 'Workspace', color: 'accent', views, active: views[0]?.id ?? null }],
    current: setId,
  };
}

export interface OpenViewOptions {
  label?: string;
  mode?: ViewMode;
  pinned?: boolean;
  activate?: boolean;
  /** When true, always creates a new tab (e.g. second Studio instance) instead of deduplicating. */
  allowDuplicate?: boolean;
  /** Target workspace set id (defaults to `state.current`). */
  setId?: string;
  now?: number;
}

/** Open or focus a view in the active (or given) workspace set. */
export function openView(
  state: ViewsState,
  target: ViewTarget,
  opts: OpenViewOptions = {},
): { state: ViewsState; view: View; created: boolean } {
  const now = opts.now ?? Date.now();
  const targetSetId = opts.setId && state.sets.some((s) => s.id === opts.setId) ? opts.setId : state.current;
  const set = state.sets.find((s) => s.id === targetSetId) || activeSet(state);
  const key = targetKey(target);

  if (!opts.allowDuplicate) {
    const existing = set.views.find((v) => targetKey(v.target) === key);
    if (existing) {
      const updated: View = {
        ...existing,
        target,
        ...(opts.mode ? { mode: opts.mode } : {}),
        usedAt: opts.activate === false ? existing.usedAt : now,
      };
      const next = replaceSet(state, set.id, (s) => ({
        ...s,
        views: s.views.map((v) => (v.id === existing.id ? updated : v)),
        active: opts.activate === false ? s.active : existing.id,
      }));
      return {
        state: opts.activate === false ? next : { ...next, current: set.id },
        view: updated,
        created: false,
      };
    }
  }

  const view: View = {
    id: nextId('v'),
    target,
    ...(opts.label ? { label: opts.label } : {}),
    ...(opts.pinned ? { pinned: true } : {}),
    ...(opts.mode ? { mode: opts.mode } : {}),
    usedAt: now,
  };
  const next = replaceSet(state, set.id, (s) => {
    const views = sortPinnedFirst([...s.views, view]);
    return {
      ...s,
      views,
      active: opts.activate === false ? s.active ?? view.id : view.id,
    };
  });
  return {
    state: opts.activate === false ? next : { ...next, current: set.id },
    view,
    created: true,
  };
}

/** Activate a view by id (switches workspace set if the view lives in another set). */
export function activateView(state: ViewsState, viewId: string, now = Date.now()): ViewsState {
  const found = findView(state, viewId);
  if (!found) return state;
  const next = replaceSet(state, found.set.id, (s) => ({
    ...s,
    active: viewId,
    views: s.views.map((v) => (v.id === viewId ? { ...v, usedAt: now } : v)),
  }));
  return { ...next, current: found.set.id };
}

/** Update fields on a view without changing ordering (unless `pinned` changes). */
export function updateView(
  state: ViewsState,
  viewId: string,
  patch: Partial<Pick<View, 'target' | 'label' | 'mode' | 'pinned'>>,
): ViewsState {
  const found = findView(state, viewId);
  if (!found) return state;
  return replaceSet(state, found.set.id, (s) => {
    const views = s.views.map((v) => (v.id === viewId ? { ...v, ...patch } : v));
    return { ...s, views: patch.pinned !== undefined ? sortPinnedFirst(views) : views };
  });
}

/** Pick the best neighbour view to activate after closing the active view. */
function pickFallbackActive(remaining: readonly View[], closedIndex: number): string | null {
  if (!remaining.length) return null;
  // Prefer most recently used among remaining tabs; break ties by adjacent index.
  let best = remaining[Math.min(closedIndex, remaining.length - 1)];
  for (const v of remaining) {
    if (v.usedAt > best.usedAt) best = v;
  }
  return best.id;
}

/** Close a single view and return an undo snapshot. */
export function closeView(
  state: ViewsState,
  viewId: string,
  now = Date.now(),
): { state: ViewsState; closed: ClosedViewSnapshot | null } {
  const found = findView(state, viewId);
  if (!found) return { state, closed: null };
  const wasActive = found.set.active === viewId;
  const closed: ClosedViewSnapshot = {
    setId: found.set.id,
    view: found.view,
    index: found.index,
    wasActive,
  };
  const next = replaceSet(state, found.set.id, (s) => {
    const views = s.views.filter((v) => v.id !== viewId);
    const nextActive = wasActive ? pickFallbackActive(views, found.index) : s.active;
    return {
      ...s,
      views: nextActive ? views.map((v) => (v.id === nextActive ? { ...v, usedAt: now } : v)) : views,
      active: nextActive,
    };
  });
  return { state: next, closed };
}

/** Reopen a previously closed view snapshot. */
export function reopenClosedView(state: ViewsState, snapshot: ClosedViewSnapshot, now = Date.now()): ViewsState {
  const targetSet = state.sets.find((s) => s.id === snapshot.setId) || activeSet(state);
  if (!targetSet) return state;
  // Already exists (e.g. double-undo): just activate it.
  if (targetSet.views.some((v) => v.id === snapshot.view.id)) {
    return activateView(state, snapshot.view.id, now);
  }
  const restored: View = { ...snapshot.view, usedAt: now };
  const next = replaceSet(state, targetSet.id, (s) => {
    const views = s.views.slice();
    const at = Math.max(0, Math.min(snapshot.index, views.length));
    views.splice(at, 0, restored);
    return {
      ...s,
      views: sortPinnedFirst(views),
      active: restored.id,
    };
  });
  return { ...next, current: targetSet.id };
}

/** Close all unpinned views in the same workspace except `keepViewId`. */
export function closeOtherViews(
  state: ViewsState,
  keepViewId: string,
  now = Date.now(),
): { state: ViewsState; closed: ClosedViewSnapshot[] } {
  const found = findView(state, keepViewId);
  if (!found) return { state, closed: [] };
  const closed: ClosedViewSnapshot[] = [];
  const next = replaceSet(state, found.set.id, (s) => {
    const kept: View[] = [];
    s.views.forEach((v, index) => {
      if (v.id === keepViewId || v.pinned) kept.push(v);
      else closed.push({ setId: s.id, view: v, index, wasActive: s.active === v.id });
    });
    const activeStillKept = kept.some((v) => v.id === s.active);
    const nextActive = activeStillKept ? s.active : keepViewId;
    return {
      ...s,
      views: kept.map((v) => (v.id === nextActive ? { ...v, usedAt: now } : v)),
      active: nextActive,
    };
  });
  return { state: next, closed };
}

/** Close all unpinned views to the right of `fromViewId`. */
export function closeViewsToRight(
  state: ViewsState,
  fromViewId: string,
  now = Date.now(),
): { state: ViewsState; closed: ClosedViewSnapshot[] } {
  const found = findView(state, fromViewId);
  if (!found) return { state, closed: [] };
  const closed: ClosedViewSnapshot[] = [];
  const next = replaceSet(state, found.set.id, (s) => {
    const kept: View[] = [];
    s.views.forEach((v, index) => {
      if (index <= found.index || v.pinned) kept.push(v);
      else closed.push({ setId: s.id, view: v, index, wasActive: s.active === v.id });
    });
    const activeStillKept = kept.some((v) => v.id === s.active);
    const nextActive = activeStillKept ? s.active : fromViewId;
    return {
      ...s,
      views: kept.map((v) => (v.id === nextActive ? { ...v, usedAt: now } : v)),
      active: nextActive,
    };
  });
  return { state: next, closed };
}

/** Move `viewId` to `targetIndex` within its pinned or unpinned section. */
export function reorderViews(state: ViewsState, viewId: string, targetIndex: number): ViewsState {
  const found = findView(state, viewId);
  if (!found) return state;
  return replaceSet(state, found.set.id, (s) => {
    const pinnedCount = s.views.filter((v) => v.pinned).length;
    const isPinned = !!found.view.pinned;
    const lo = isPinned ? 0 : pinnedCount;
    const hi = isPinned ? Math.max(0, pinnedCount - 1) : Math.max(pinnedCount, s.views.length - 1);
    const clamped = Math.max(lo, Math.min(targetIndex, hi));
    if (clamped === found.index) return s;
    const views = s.views.slice();
    const [item] = views.splice(found.index, 1);
    views.splice(clamped, 0, item);
    return { ...s, views: sortPinnedFirst(views) };
  });
}

/** Pin or unpin a view; pinned views stay first. */
export function togglePinView(state: ViewsState, viewId: string): ViewsState {
  const found = findView(state, viewId);
  if (!found) return state;
  return updateView(state, viewId, { pinned: !found.view.pinned });
}

/** Give a view a custom label (empty string clears back to default). */
export function renameView(state: ViewsState, viewId: string, label: string | undefined): ViewsState {
  const trimmed = label?.trim();
  return updateView(state, viewId, { label: trimmed || undefined });
}

/** Move a view from its current workspace set to `targetSetId`. */
export function moveViewToSet(state: ViewsState, viewId: string, targetSetId: string, now = Date.now()): ViewsState {
  const found = findView(state, viewId);
  if (!found || found.set.id === targetSetId) return state;
  if (!state.sets.some((s) => s.id === targetSetId)) return state;

  const { state: afterClose } = closeView(state, viewId, now);
  const moved: View = { ...found.view, usedAt: now };
  const next = replaceSet(afterClose, targetSetId, (s) => {
    const key = targetKey(moved.target);
    // Two Studios are two places, each with its own files open: neither stands in for the other.
    const own = moved.target.kind === 'studio' && !moved.target.folder && !moved.target.doc;
    const existing = own ? undefined : s.views.find((v) => targetKey(v.target) === key);
    if (existing) {
      return { ...s, active: existing.id, views: s.views.map((v) => (v.id === existing.id ? { ...v, usedAt: now } : v)) };
    }
    return { ...s, views: sortPinnedFirst([...s.views, moved]), active: moved.id };
  });
  return next;
}

/** Open views ordered most-recently-used first. */
export function mruViews(state: ViewsState, opts: { allWorkspaces?: boolean } = {}): Array<{ view: View; set: WorkspaceSet }> {
  const sets = opts.allWorkspaces ? state.sets : [activeSet(state)].filter(Boolean);
  const out: Array<{ view: View; set: WorkspaceSet }> = [];
  for (const set of sets) {
    for (const view of set.views) out.push({ view, set });
  }
  return out.sort((a, b) => b.view.usedAt - a.view.usedAt);
}

/* ---------------- Workspace sets ---------------- */

export function createWorkspaceSet(
  state: ViewsState,
  name: string,
  opts: { color?: WorkspaceColor; layout?: string; views?: View[]; activate?: boolean } = {},
): { state: ViewsState; set: WorkspaceSet } {
  const cleanName = name.trim() || `Workspace ${state.sets.length + 1}`;
  const views = sortPinnedFirst(opts.views ?? []);
  const set: WorkspaceSet = {
    id: nextId('ws'),
    name: cleanName,
    color: opts.color ?? WORKSPACE_COLORS[state.sets.length % WORKSPACE_COLORS.length].id,
    views,
    active: views[0]?.id ?? null,
    ...(opts.layout ? { layout: opts.layout } : {}),
  };
  return {
    state: {
      ...state,
      sets: [...state.sets, set],
      current: opts.activate === false ? state.current : set.id,
    },
    set,
  };
}

export function duplicateWorkspaceSet(
  state: ViewsState,
  setId: string,
  now = Date.now(),
): { state: ViewsState; set: WorkspaceSet } | null {
  const src = state.sets.find((s) => s.id === setId);
  if (!src) return null;
  const views = src.views.map((v, i) => ({ ...v, id: nextId('v'), usedAt: now - i }));
  return createWorkspaceSet(state, `${src.name} copy`, {
    color: src.color,
    layout: src.layout,
    views,
    activate: true,
  });
}

export function switchWorkspaceSet(state: ViewsState, setId: string, now = Date.now()): ViewsState {
  const target = state.sets.find((s) => s.id === setId);
  if (!target) return state;
  const activeId = target.active && target.views.some((v) => v.id === target.active) ? target.active : target.views[0]?.id ?? null;
  const next = replaceSet(state, setId, (s) => ({
    ...s,
    active: activeId,
    views: activeId ? s.views.map((v) => (v.id === activeId ? { ...v, usedAt: now } : v)) : s.views,
  }));
  return { ...next, current: setId };
}

export function renameWorkspaceSet(state: ViewsState, setId: string, name: string): ViewsState {
  const clean = name.trim();
  if (!clean) return state;
  return replaceSet(state, setId, (s) => ({ ...s, name: clean }));
}

export function recolorWorkspaceSet(state: ViewsState, setId: string, color: WorkspaceColor | undefined): ViewsState {
  return replaceSet(state, setId, (s) => ({ ...s, color }));
}

export function setWorkspaceDefaultLayout(state: ViewsState, setId: string, layoutId: string | undefined): ViewsState {
  return replaceSet(state, setId, (s) => ({ ...s, layout: layoutId || undefined }));
}

/** Delete a workspace set (refuses if it's the last remaining workspace). */
export function deleteWorkspaceSet(
  state: ViewsState,
  setId: string,
): { state: ViewsState; deleted: DeletedWorkspaceSnapshot | null } {
  if (state.sets.length <= 1) return { state, deleted: null };
  const index = state.sets.findIndex((s) => s.id === setId);
  if (index < 0) return { state, deleted: null };
  const wasCurrent = state.current === setId;
  const deleted: DeletedWorkspaceSnapshot = { set: state.sets[index], index, wasCurrent };
  const sets = state.sets.filter((s) => s.id !== setId);
  const nextCurrent = wasCurrent ? sets[Math.min(index, sets.length - 1)].id : state.current;
  return { state: { ...state, sets, current: nextCurrent }, deleted };
}

export function restoreWorkspaceSet(state: ViewsState, snapshot: DeletedWorkspaceSnapshot): ViewsState {
  if (state.sets.some((s) => s.id === snapshot.set.id)) return { ...state, current: snapshot.set.id };
  const sets = state.sets.slice();
  sets.splice(Math.max(0, Math.min(snapshot.index, sets.length)), 0, snapshot.set);
  return { ...state, sets, current: snapshot.wasCurrent ? snapshot.set.id : state.current };
}

/* ---------------- Overflow partitioning ---------------- */

/**
 * Partition tab indices into visible and overflow sets given available width.
 * Guarantees the active tab is always visible when `activeIndex >= 0`.
 */
export function partitionOverflow(
  widths: readonly number[],
  availableWidth: number,
  activeIndex: number,
  moreButtonWidth = 68,
  gap = 2,
): { visible: number[]; overflow: number[] } {
  const n = widths.length;
  if (!n) return { visible: [], overflow: [] };
  const total = widths.reduce((sum, w) => sum + w, 0) + Math.max(0, n - 1) * gap;
  if (total <= availableWidth) {
    return { visible: Array.from({ length: n }, (_, i) => i), overflow: [] };
  }

  const budget = Math.max(0, availableWidth - moreButtonWidth - gap);
  const picked = new Set<number>();
  let used = 0;

  // Always reserve the active tab first so it never disappears into overflow.
  if (activeIndex >= 0 && activeIndex < n) {
    picked.add(activeIndex);
    used += widths[activeIndex];
  }

  for (let i = 0; i < n; i++) {
    if (picked.has(i)) continue;
    const cost = widths[i] + (picked.size > 0 ? gap : 0);
    if (used + cost <= budget) {
      picked.add(i);
      used += cost;
    }
  }

  // Ensure at least one tab is visible even in extreme narrow viewports.
  if (!picked.size) picked.add(0);

  const visible: number[] = [];
  const overflow: number[] = [];
  for (let i = 0; i < n; i++) {
    if (picked.has(i)) visible.push(i);
    else overflow.push(i);
  }
  return { visible, overflow };
}
