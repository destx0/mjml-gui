/**
 * Which folders of Studio's file tree are open, kept in this browser across
 * reloads: one list per opened folder (by name), '' for files added here.
 */
export const TREE_OPEN_KEY = 'mahmail.studio.tree';

type OpenState = Map<string, boolean>;

export function createTreeOpenState() {
  const scopes = new Map<string, OpenState>();
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(TREE_OPEN_KEY) || '{}');
    for (const [scope, dirs] of Object.entries(raw || {})) {
      if (!dirs || typeof dirs !== 'object') continue;
      scopes.set(scope, new Map(Object.entries(dirs).filter((e): e is [string, boolean] => typeof e[1] === 'boolean')));
    }
  } catch {
    // none kept
  }

  return {
    /** Undefined: this folder has not been shown before. */
    get: (scope: string, dir: string) => scopes.get(scope)?.get(dir),
    /** Folders not in `dirs` keep their state: the tree fills in steps while a folder loads. */
    record: (scope: string, dirs: string[], isOpen: (dir: string) => boolean) => {
      const state: OpenState = scopes.get(scope) ?? new Map();
      let changed = false;
      for (const dir of dirs) {
        const open = isOpen(dir);
        if (state.get(dir) === open) continue;
        state.set(dir, open);
        changed = true;
      }
      if (!changed) return;
      scopes.set(scope, state);
      try {
        globalThis.localStorage?.setItem(
          TREE_OPEN_KEY,
          JSON.stringify(Object.fromEntries(Array.from(scopes, ([s, m]) => [s, Object.fromEntries(m)]))),
        );
      } catch {
        // private mode: kept for this session only
      }
    },
  };
}
