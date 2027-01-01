/**
 * The file trees (the project's files, Studio's): what is in one, which
 * folders are open, and what each key does. `FileTree.svelte` draws it.
 *
 * A tree is a list of paths in the order they are shown; folders end with "/"
 * and needn't be listed themselves. One row is `selected` (what is open beside
 * the tree) and one is `focused` (where the keys are).
 *
 * The filter is as forgiving as every other search. While it is on, only what
 * fits is there, in folders that are all open; the folders as they were come
 * back after it.
 */
import { keep } from '../../core/fuzzy';
import type { UiIconName } from '../../icons';

export type TreeStatus = 'added' | 'modified' | 'deleted';

/** A word at the end of a row: a count, what is wrong with it. */
export interface TreeMark {
  text?: string;
  /** In place of words: a drawing (see `svg` below). */
  svg?: string;
  title: string;
  tone?: 'warn' | 'danger';
}

/** How a row looks. */
export interface TreeLook {
  /** One of the app's icons… */
  icon?: UiIconName;
  /** …or a drawing of its own: what goes in an SVG of 16 by 16. */
  svg?: string;
  /** The icon's colour, in the packs without colours of their own. */
  color?: string;
  mark?: TreeMark | null;
  /** In the accent: the file that is open. */
  active?: boolean;
  /** In bold. */
  strong?: boolean;
  /** Paler than the rest. */
  dim?: boolean;
  /** The folder is a file as well: its name opens that, its chevron the folder. */
  opens?: boolean;
}

export interface TreeOptions {
  label: string;
  searchLabel: string;
  look: (path: string) => TreeLook;
  /** A file was picked. */
  onPick: (path: string) => void;
  /** Shows the menu of a row; `done` when it is gone again. False: it has none. */
  onMenu?: (path: string, anchor: { left: number; right: number; top: number; bottom: number }, done: () => void) => boolean;
  /** Folders were opened or closed. */
  onFolders?: () => void;
  rename?: {
    can: (path: string) => boolean;
    /** `to`: the whole new path. */
    run: (path: string, to: string) => void;
    refuse: (why: string) => void;
  };
  /** Files leave the room a folder's chevron takes: all icons in one column. */
  lane?: boolean;
}

interface Node {
  path: string;
  name: string;
  folder: boolean;
  parent: Node | null;
  children: Node[];
}

export interface TreeRow {
  path: string;
  name: string;
  folder: boolean;
  level: number;
  open: boolean;
  /** Its place among its own, from 1. */
  place: number;
  of: number;
}

/** `a/`, `a/b/` of `a/b/c.mah`. */
export const foldersOf = (path: string): string[] => {
  const parts = path.replace(/\/$/, '').split('/');
  return parts.slice(1).map((_, i) => `${parts.slice(0, i + 1).join('/')}/`);
};
const leaf = (path: string) => path.replace(/\/$/, '').split('/').pop() || '';

/** The paths a filter leaves, with the folders they are in. */
export function matchingPaths(paths: readonly string[], query: string): string[] {
  const hits = keep(paths.slice(), query, (p) => ({ title: leaf(p), detail: p }));
  const all = new Set(hits.flatMap((p) => [...foldersOf(p), p]));
  // Folders not listed themselves are made by the paths in them.
  return paths.filter((p) => all.has(p));
}

function grow(paths: readonly string[]): Map<string, Node> {
  const nodes = new Map<string, Node>();
  const root: Node[] = [];
  const add = (path: string): Node => {
    const had = nodes.get(path);
    if (had) return had;
    const up = foldersOf(path).pop();
    const parent = up ? add(up) : null;
    const node: Node = { path, name: leaf(path), folder: path.endsWith('/'), parent, children: [] };
    nodes.set(path, node);
    (parent ? parent.children : root).push(node);
    return node;
  };
  paths.forEach(add);
  nodes.set('', { path: '', name: '', folder: true, parent: null, children: root });
  return nodes;
}

const TYPED_MS = 700;

export class FileTreeModel {
  readonly opts: TreeOptions;
  #paths = $state.raw<readonly string[]>([]);
  #open = $state.raw<ReadonlySet<string>>(new Set());
  /** Folders closed by hand while the filter is on. */
  #folded = $state.raw<ReadonlySet<string>>(new Set());
  #query = $state('');
  #status = $state.raw<ReadonlyMap<string, TreeStatus>>(new Map());
  #painted = $state(0);
  selected = $state<string | null>(null);
  focused = $state<string | null>(null);
  renaming = $state<string | null>(null);
  /** The row whose menu is open. */
  menuOf = $state<string | null>(null);
  /** A row to bring into view: a new object each time. */
  wanted = $state.raw<{ path: string } | null>(null);

  #filtered = $derived(this.#query.trim());
  #nodes = $derived(grow(this.#filtered ? matchingPaths(this.#paths, this.#filtered) : this.#paths));
  rows: readonly TreeRow[] = $derived.by(() => {
    const out: TreeRow[] = [];
    const walk = (list: Node[], level: number) =>
      list.forEach((n, i) => {
        const open = n.folder && this.isOpen(n.path);
        out.push({ path: n.path, name: n.name, folder: n.folder, level, open, place: i + 1, of: list.length });
        if (open) walk(n.children, level + 1);
      });
    walk(this.#nodes.get('')!.children, 1);
    return out;
  });
  /** Folders with something changed in them. */
  #touched = $derived(new Set([...this.#status.keys()].flatMap(foldersOf)));

  #typed = '';
  #typedAt = 0;

  constructor(opts: TreeOptions) {
    this.opts = opts;
  }

  /* ---------- what is in it ---------- */

  /** All the paths, in order; `open`: the folders that are (else as they are). */
  setPaths(paths: readonly string[], open?: Iterable<string>) {
    this.#paths = paths.slice();
    if (open) this.#open = new Set(open);
    if (this.focused && !this.#nodes.has(this.focused)) this.focused = null;
    if (this.renaming && !this.#nodes.has(this.renaming)) this.renaming = null;
  }
  has(path: string) {
    return this.#nodes.has(path) && path !== '';
  }
  /** The looks of the rows may be different ones. */
  repaint() {
    this.#painted++;
  }
  look(path: string): TreeLook {
    void this.#painted;
    return this.opts.look(path);
  }
  setStatus(status: ReadonlyMap<string, TreeStatus>) {
    this.#status = status;
  }
  statusOf(path: string): TreeStatus | 'inside' | undefined {
    return this.#status.get(path) ?? (this.#touched.has(path) ? 'inside' : undefined);
  }

  /* ---------- folders ---------- */

  isOpen(path: string): boolean {
    return this.#filtered ? !this.#folded.has(path) : this.#open.has(path);
  }
  /** The folders the user has open, whatever is filtered. */
  openFolders(): string[] {
    return [...this.#open];
  }
  setOpen(path: string, open: boolean) {
    if (this.isOpen(path) === open) return;
    const flip = (set: ReadonlySet<string>, on: boolean) => {
      const next = new Set(set);
      if (on) next.add(path);
      else next.delete(path);
      return next;
    };
    if (this.#filtered) this.#folded = flip(this.#folded, !open);
    else {
      this.#open = flip(this.#open, open);
      this.opts.onFolders?.();
    }
  }
  toggle(path: string) {
    this.setOpen(path, !this.isOpen(path));
  }

  /* ---------- the filter ---------- */

  get query() {
    return this.#query;
  }
  set query(text: string) {
    const was = this.#filtered;
    this.#query = text;
    if (this.#filtered === was) return;
    this.#folded = new Set();
    // Enter opens the first file.
    if (this.#filtered) this.focus(this.rows.find((r) => !r.folder)?.path ?? this.rows[0]?.path ?? null);
    else {
      // What was picked stays in sight.
      if (this.selected) {
        this.#open = new Set([...this.#open, ...foldersOf(this.selected)]);
        this.focus(this.selected);
      }
      this.opts.onFolders?.();
    }
  }

  /* ---------- rows ---------- */

  /** Marks a row as the open one. Nothing else happens. */
  select(path: string | null) {
    const next = path && this.has(path) ? path : null;
    if (next && next !== this.selected) this.focus(next);
    this.selected = next;
  }
  focus(path: string | null) {
    this.focused = path;
    if (path) this.wanted = { path };
  }
  /** As a click on its name. */
  pick(path: string) {
    const node = this.#nodes.get(path);
    if (!node) return;
    this.focused = path;
    if (node.folder && !(this.look(path).opens && this.selected !== path)) return this.toggle(path);
    this.selected = path;
    this.opts.onPick(path);
  }
  openMenu(path: string, anchor: { left: number; right: number; top: number; bottom: number }): boolean {
    this.focused = path;
    this.menuOf = path;
    const shown = !!this.opts.onMenu?.(path, anchor, () => (this.menuOf = null));
    if (!shown) this.menuOf = null;
    return shown;
  }

  /* ---------- another name ---------- */

  /** False: this one can't be renamed here. */
  startRenaming(path: string): boolean {
    if (!this.has(path) || !this.opts.rename?.can(path)) return false;
    this.focus(path);
    this.renaming = path;
    return true;
  }
  finishRenaming(name: string | null) {
    const path = this.renaming;
    this.renaming = null;
    const next = name?.trim();
    if (!path || !next || next === leaf(path)) return;
    const to = `${foldersOf(path).pop() ?? ''}${next}`;
    if (this.#paths.some((p) => p !== path && p.replace(/\/$/, '').toLowerCase() === to.toLowerCase())) return this.opts.rename!.refuse(`There is already a “${next}” here.`);
    this.opts.rename!.run(path, to);
  }

  /* ---------- keys ---------- */

  /** What `key` does in the list (`page`: rows in view). False: nothing. */
  press(key: string, page = 10): boolean {
    const { rows } = this;
    if (!rows.length) return false;
    const at = rows.findIndex((r) => r.path === this.focused);
    const row = rows[at];
    const go = (i: number) => {
      this.focus(rows[Math.max(0, Math.min(rows.length - 1, i))].path);
      return true;
    };
    switch (key) {
      case 'ArrowDown':
        return go(at + 1);
      case 'ArrowUp':
        return go(at < 0 ? rows.length - 1 : at - 1);
      case 'PageDown':
        return go(at + page);
      case 'PageUp':
        return go(at - page);
      case 'Home':
        return go(0);
      case 'End':
        return go(rows.length - 1);
      case 'ArrowRight':
        if (!row?.folder) return false;
        if (!row.open) this.setOpen(row.path, true);
        else if (rows[at + 1]?.level > row.level) go(at + 1);
        return true;
      case 'ArrowLeft': {
        if (!row) return false;
        if (row.open) this.setOpen(row.path, false);
        else {
          const up = foldersOf(row.path).pop();
          if (up) this.focus(up);
        }
        return true;
      }
      case 'Enter':
      case ' ':
        if (!row) return false;
        this.pick(row.path);
        return true;
      case 'F2':
        return !!row && this.startRenaming(row.path);
    }
    return false;
  }

  /** Letters go to the next row that starts with them. */
  type(letter: string, now = Date.now()): boolean {
    const again = now - this.#typedAt < TYPED_MS;
    this.#typedAt = now;
    this.#typed = again ? this.#typed + letter.toLowerCase() : letter.toLowerCase();
    // The same letter over and over goes from one to the next.
    const same = [...this.#typed].every((c) => c === this.#typed[0]);
    const word = same ? this.#typed[0] : this.#typed;
    const { rows } = this;
    const at = rows.findIndex((r) => r.path === this.focused);
    for (let i = 0; i < rows.length; i++) {
      const row = rows[(at + (same ? 1 : 0) + i + rows.length) % rows.length];
      if (row.name.toLowerCase().startsWith(word)) {
        this.focus(row.path);
        return true;
      }
    }
    return false;
  }
}
