/**
 * The file trees' filter, forgiving like every other search: several words, a
 * few letters, a slip. The tree itself (`@pierre/trees`) only knows what is
 * written exactly so in a path, and folds everything when nothing is. So it
 * gets only the files that fit, all in open folders, until the filter is
 * empty again (its mode must be `expand-matches`: that leaves folders open).
 */
import type { FileTree } from '@pierre/trees';
import { keep } from '../core/fuzzy';

type Tree = Pick<FileTree, 'resetPaths' | 'getSearchValue' | 'getExpandedPaths' | 'setExpandedPaths' | 'getSelectedPaths' | 'focusPath'>;

const leaf = (path: string) => path.replace(/\/$/, '').split('/').pop() || '';
/** `a/`, `a/b/` of `a/b/c.mah`. */
const foldersOf = (path: string) => {
  const parts = path.replace(/\/$/, '').split('/');
  return parts.slice(1).map((_, i) => `${parts.slice(0, i + 1).join('/')}/`);
};

/** The paths a filter leaves, with the folders they are in. */
export function matchingPaths(paths: readonly string[], query: string): string[] {
  const hits = keep(paths.slice(), query, (p) => ({ title: leaf(p), detail: p }));
  const all = new Set(hits.flatMap((p) => [...foldersOf(p), p]));
  // Folders not listed themselves are made by the paths in them.
  return paths.filter((p) => all.has(p));
}

/** `changed`: rows are back that weren't there (select the open one again). */
export function createTreeFilter(tree: () => Tree | null | undefined, changed: () => void) {
  let paths: readonly string[] = [];
  let open: readonly string[] = [];
  let narrowed = false;

  const narrow = (t: Tree, query: string) => {
    const left = matchingPaths(paths, query);
    narrowed = true;
    t.resetPaths(left, { initialExpandedPaths: [...new Set(left.flatMap(foldersOf))] });
    // Enter opens the first file.
    const first = left.find((p) => !p.endsWith('/'));
    if (first) t.focusPath(first);
  };

  return {
    /** The filter's text is another one (`onSearchChange`). */
    onSearchChange() {
      const t = tree();
      if (!t) return;
      const query = t.getSearchValue().trim();
      if (query) {
        // While filtering, these are the folders as they were before it.
        if (!narrowed) open = t.getExpandedPaths().slice();
        narrow(t, query);
      } else if (narrowed) {
        narrowed = false;
        // What was picked stays in sight.
        const back = [...new Set([...open, ...t.getSelectedPaths().flatMap(foldersOf)])];
        t.resetPaths(paths.slice(), { initialExpandedPaths: back });
        // resetPaths also opens the parents of an open folder: close those again.
        t.setExpandedPaths(back);
        changed();
      }
    },
    /** All the paths, as the tree's own `resetPaths`. */
    resetPaths(next: readonly string[], opts?: { initialExpandedPaths?: string[] }) {
      const t = tree();
      const query = t?.getSearchValue().trim();
      paths = next.slice();
      narrowed = false;
      if (t && query) {
        open = opts?.initialExpandedPaths ?? [];
        narrow(t, query);
      } else t?.resetPaths(next.slice(), opts);
    },
    /** The folders the user has open, whatever is filtered. */
    openPaths: (): readonly string[] => (narrowed ? open : tree()?.getExpandedPaths() ?? []),
    isNarrowed: () => narrowed,
  };
}
