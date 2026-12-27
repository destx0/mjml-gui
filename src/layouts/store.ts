/**
 * Persistence & store for saved layouts (`mahmail.layouts` in localStorage).
 *
 * Built-in presets are always present first and cannot be overwritten or
 * deleted. Saving over a built-in name creates a custom copy. Also tracks a
 * session-scoped override flag so applying a layout wins over `studio.json`
 * layout fields for the remainder of the session.
 */
import { BUILT_IN_LAYOUTS, isBuiltInLayout } from './builtIn';
import {
  type Layout,
  type LayoutPayload,
  freshLayoutId,
  importLayoutJson,
  validateLayout,
} from './model';

export const LAYOUTS_STORAGE_KEY = 'mahmail.layouts';

interface StoredLayouts {
  v: 1;
  active: string | null;
  custom: Layout[];
}

export interface DeletedLayoutSnapshot {
  layout: Layout;
  index: number;
  wasActive: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function loadStored(): StoredLayouts {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(LAYOUTS_STORAGE_KEY) || 'null');
    if (!isObj(raw) || raw.v !== 1 || !Array.isArray(raw.custom)) {
      return { v: 1, active: null, custom: [] };
    }
    const seen = new Set<string>(BUILT_IN_LAYOUTS.map((l) => l.id));
    const custom: Layout[] = [];
    for (const entry of raw.custom) {
      const valid = validateLayout(entry);
      if (!valid || valid.builtIn || seen.has(valid.id)) continue;
      seen.add(valid.id);
      custom.push({ ...valid, builtIn: undefined });
    }
    const active = typeof raw.active === 'string' && seen.has(raw.active) ? raw.active : null;
    return { v: 1, active, custom };
  } catch {
    return { v: 1, active: null, custom: [] };
  }
}

function saveStored(data: StoredLayouts): void {
  try {
    globalThis.localStorage?.setItem(LAYOUTS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // storage unavailable or quota exceeded
  }
}

let state: StoredLayouts = loadStored();
let sessionOverride = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch (err) {
      console.error('[mahMail] layout store listener error', err);
    }
  });
}

/** Reload from localStorage (used on cross-tab sync and tests). */
export function reloadLayoutsStore(): void {
  state = loadStored();
  emit();
}

/** Whether the user applied a saved layout this session (wins over `studio.json` layout fields). */
export const hasSessionLayoutOverride = (): boolean => sessionOverride;
export const markSessionLayoutOverride = (on = true): void => {
  sessionOverride = on;
};

export function listLayouts(): Layout[] {
  return [...BUILT_IN_LAYOUTS, ...state.custom];
}

export function listCustomLayouts(): Layout[] {
  return state.custom.slice();
}

export function getLayoutById(id: string): Layout | undefined {
  return BUILT_IN_LAYOUTS.find((l) => l.id === id) || state.custom.find((l) => l.id === id);
}

export function getActiveLayoutId(): string | null {
  return state.active;
}

export function setActiveLayoutId(id: string | null): void {
  if (id !== null && !getLayoutById(id)) return;
  if (state.active === id) return;
  state = { ...state, active: id };
  saveStored(state);
  emit();
}

function uniqueCopyName(baseName: string, existingNames: readonly string[]): string {
  const taken = new Set(existingNames.map((n) => n.toLowerCase()));
  if (!taken.has(baseName.toLowerCase())) return baseName;
  const copyBase = `${baseName} copy`;
  if (!taken.has(copyBase.toLowerCase())) return copyBase;
  for (let i = 2; ; i++) {
    const cand = `${baseName} (${i})`;
    if (!taken.has(cand.toLowerCase())) return cand;
  }
}

/**
 * Save a custom layout. If `overwriteId` names an existing custom layout,
 * updates it in place. If `overwriteId` (or `name`) hits a built-in layout,
 * creates a custom copy instead of mutating the built-in preset.
 */
export function saveCustomLayout(
  name: string,
  payload: LayoutPayload,
  opts: { overwriteId?: string } = {},
): { layout: Layout; createdCopy: boolean } {
  const cleanName = name.trim().slice(0, 64) || 'Custom layout';

  // Overwriting an existing custom layout explicitly.
  if (opts.overwriteId && !isBuiltInLayout(opts.overwriteId)) {
    const idx = state.custom.findIndex((l) => l.id === opts.overwriteId);
    if (idx >= 0) {
      const updated: Layout = {
        v: 1,
        id: state.custom[idx].id,
        name: cleanName,
        ...payload,
      };
      const custom = state.custom.slice();
      custom[idx] = updated;
      state = { ...state, active: updated.id, custom };
      saveStored(state);
      emit();
      return { layout: updated, createdCopy: false };
    }
  }

  const hitsBuiltIn =
    (opts.overwriteId && isBuiltInLayout(opts.overwriteId)) ||
    BUILT_IN_LAYOUTS.some((b) => b.name.toLowerCase() === cleanName.toLowerCase());

  const allIds = listLayouts().map((l) => l.id);
  const allNames = listLayouts().map((l) => l.name);
  const finalName = hitsBuiltIn ? uniqueCopyName(cleanName, allNames) : cleanName;
  const layout: Layout = {
    v: 1,
    id: freshLayoutId(allIds, 'custom'),
    name: finalName,
    ...payload,
  };
  state = { ...state, active: layout.id, custom: [...state.custom, layout] };
  saveStored(state);
  emit();
  return { layout, createdCopy: hitsBuiltIn };
}

export function renameCustomLayout(id: string, nextName: string): Layout | null {
  if (isBuiltInLayout(id)) return null;
  const clean = nextName.trim().slice(0, 64);
  if (!clean) return null;
  const idx = state.custom.findIndex((l) => l.id === id);
  if (idx < 0) return null;
  const updated: Layout = { ...state.custom[idx], name: clean };
  const custom = state.custom.slice();
  custom[idx] = updated;
  state = { ...state, custom };
  saveStored(state);
  emit();
  return updated;
}

export function deleteCustomLayout(id: string): DeletedLayoutSnapshot | null {
  if (isBuiltInLayout(id)) return null;
  const index = state.custom.findIndex((l) => l.id === id);
  if (index < 0) return null;
  const layout = state.custom[index];
  const wasActive = state.active === id;
  const custom = state.custom.filter((l) => l.id !== id);
  state = { ...state, active: wasActive ? null : state.active, custom };
  saveStored(state);
  emit();
  return { layout, index, wasActive };
}

export function restoreCustomLayout(snapshot: DeletedLayoutSnapshot): void {
  if (state.custom.some((l) => l.id === snapshot.layout.id)) return;
  const custom = state.custom.slice();
  custom.splice(Math.max(0, Math.min(snapshot.index, custom.length)), 0, snapshot.layout);
  state = { ...state, active: snapshot.wasActive ? snapshot.layout.id : state.active, custom };
  saveStored(state);
  emit();
}

export function importCustomLayout(jsonText: string): { layout: Layout } | { error: string } {
  const allIds = listLayouts().map((l) => l.id);
  const res = importLayoutJson(jsonText, allIds);
  if ('error' in res) return res;
  const existingNames = listLayouts().map((l) => l.name);
  const name = existingNames.some((n) => n.toLowerCase() === res.layout.name.toLowerCase())
    ? uniqueCopyName(res.layout.name, existingNames)
    : res.layout.name;
  const layout: Layout = { ...res.layout, name };
  state = { ...state, custom: [...state.custom, layout] };
  saveStored(state);
  emit();
  return { layout };
}

export function onLayoutsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Reset in-memory state (tests only). */
export function _resetLayoutsStoreForTests(): void {
  sessionOverride = false;
  state = loadStored();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === LAYOUTS_STORAGE_KEY) reloadLayoutsStore();
  });
}
