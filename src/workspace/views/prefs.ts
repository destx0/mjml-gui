/**
 * View & layout preferences stored in browser localStorage (`mahmail.views.prefs`).
 * Kept isolated from `src/settings/` so multi-view settings work cleanly without
 * modifying core settings files.
 */

export const VIEWS_PREFS_KEY = 'mahmail.views.prefs';

export interface ViewsPrefs {
  /** Restore open tabs & workspaces from the previous session on launch. */
  restoreOnStart: boolean;
  /** Show views from all workspaces inside the Space+Tab Workspace Switcher. */
  switcherAllWorkspaces: boolean;
  /** Confirm before closing 5+ tabs at once ("Close others" / "Close to right"). */
  confirmCloseMany: boolean;
  /** Remember per-tab Canvas/Code/Preview mode. */
  rememberTabMode: boolean;
}

export const DEFAULT_VIEWS_PREFS: ViewsPrefs = {
  restoreOnStart: true,
  switcherAllWorkspaces: true,
  confirmCloseMany: true,
  rememberTabMode: true,
};

type Listener = (prefs: ViewsPrefs) => void;
const listeners = new Set<Listener>();

export function readViewsPrefs(): ViewsPrefs {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(VIEWS_PREFS_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_VIEWS_PREFS };
    return {
      restoreOnStart: typeof raw.restoreOnStart === 'boolean' ? raw.restoreOnStart : DEFAULT_VIEWS_PREFS.restoreOnStart,
      switcherAllWorkspaces:
        typeof raw.switcherAllWorkspaces === 'boolean' ? raw.switcherAllWorkspaces : DEFAULT_VIEWS_PREFS.switcherAllWorkspaces,
      confirmCloseMany: typeof raw.confirmCloseMany === 'boolean' ? raw.confirmCloseMany : DEFAULT_VIEWS_PREFS.confirmCloseMany,
      rememberTabMode: typeof raw.rememberTabMode === 'boolean' ? raw.rememberTabMode : DEFAULT_VIEWS_PREFS.rememberTabMode,
    };
  } catch {
    return { ...DEFAULT_VIEWS_PREFS };
  }
}

export function writeViewsPrefs(patch: Partial<ViewsPrefs>): ViewsPrefs {
  const next: ViewsPrefs = { ...readViewsPrefs(), ...patch };
  try {
    globalThis.localStorage?.setItem(VIEWS_PREFS_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable
  }
  listeners.forEach((fn) => fn(next));
  return next;
}

/** Storage was written by something else (it is read each time): tells everyone. */
export const reloadViewsPrefs = () => listeners.forEach((fn) => fn(readViewsPrefs()));

export function onViewsPrefs(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
