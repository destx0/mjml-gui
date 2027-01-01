/** A file tree for the vanilla panels: the model, drawn in an element of theirs. */
import { flushSync } from 'svelte';
import { mountComponent } from '../kit/mount';
import FileTree from './FileTree.svelte';
import { FileTreeModel, type TreeOptions } from './model.svelte';

export { FileTreeModel, foldersOf, matchingPaths, type TreeLook, type TreeMark, type TreeStatus } from './model.svelte';

/** `host` becomes a column: the filter, and the list under it. */
export function mountFileTree(host: HTMLElement, opts: TreeOptions) {
  const tree = new FileTreeModel(opts);
  const { exports, destroy } = mountComponent(FileTree, { tree }, host) as unknown as { exports: { focusList: () => void; focusSearch: () => void }; destroy: () => void };
  return {
    tree,
    destroy,
    /** The keys go to the list, at the row that is open. */
    focus: () => (flushSync(), exports.focusList()),
    openSearch: () => exports.focusSearch(),
  };
}
export type MountedFileTree = ReturnType<typeof mountFileTree>;
