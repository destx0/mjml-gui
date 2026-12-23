/**
 * Pure path & metadata mapping between a mahMail workspace project (+ shared
 * library) and `@pierre/trees` canonical paths. Kept DOM-free so tests can
 * verify every path, git status, override badge and sort order directly.
 */
import type { FileStatus } from '../git';
import type { OpenFile } from '../session';

export type TreeScope = 'project' | 'library';

export type RootFolderKind = 'emails' | 'components' | 'styles' | 'library' | 'library/styles' | 'library/components';

export type TreeEntry =
  | { kind: 'email'; name: string; path: string; scope: 'project' }
  | { kind: 'component'; name: string; path: string; scope: TreeScope }
  | { kind: 'stylesheet'; stylePath: string; path: string; scope: TreeScope }
  | { kind: 'folder'; folder: RootFolderKind | 'subfolder'; path: string; scope: TreeScope };

export interface WorkspaceTreeSnapshot {
  isLibrary: boolean;
  emails: string[];
  components: string[];
  styles: string[];
  libraryComponents: string[];
  libraryStyles: string[];
  changes: FileStatus[];
  libraryChanges?: FileStatus[];
  emailPath: (name: string) => string;
  componentPath: (name: string) => string;
}

export interface WorkspaceTreeGitEntry {
  path: string;
  status: 'added' | 'modified' | 'deleted';
}

export interface WorkspaceTreeData {
  paths: string[];
  entries: Map<string, TreeEntry>;
  gitStatus: WorkspaceTreeGitEntry[];
  /** Project `styles/…` paths that override a shared library stylesheet of the same relative path. */
  overriddenStylePaths: Set<string>;
  initialExpandedPaths: string[];
}

export const LIBRARY_PREFIX = 'library/';

const ROOT_ORDER: Record<string, number> = {
  emails: 0,
  components: 1,
  styles: 2,
  library: 3,
};

const LIBRARY_SUB_ORDER: Record<string, number> = {
  styles: 0,
  components: 1,
};

const normalizeDir = (p: string) => (p.endsWith('/') ? p : `${p}/`);
const stripSlash = (p: string) => (p.endsWith('/') ? p.slice(0, -1) : p);

/** Build canonical paths, lookup entries, git statuses and override sets for `@pierre/trees`. */
export function buildWorkspaceTreeData(snap: WorkspaceTreeSnapshot): WorkspaceTreeData {
  const paths = new Set<string>();
  const entries = new Map<string, TreeEntry>();
  const overriddenStylePaths = new Set<string>();

  const registerFolder = (dirPath: string, folder: RootFolderKind | 'subfolder', scope: TreeScope) => {
    const canon = normalizeDir(dirPath);
    paths.add(canon);
    entries.set(canon, { kind: 'folder', folder, path: canon, scope });
    entries.set(stripSlash(canon), { kind: 'folder', folder, path: canon, scope });
  };

  const registerIntermediateDirs = (filePath: string, rootPrefix: string, scope: TreeScope) => {
    const parts = filePath.split('/');
    parts.pop();
    let cur = '';
    for (const seg of parts) {
      cur = cur ? `${cur}/${seg}` : seg;
      const canon = `${cur}/`;
      if (!entries.has(canon) && cur.length >= rootPrefix.length) {
        registerFolder(canon, 'subfolder', scope);
      }
    }
  };

  if (!snap.isLibrary) {
    registerFolder('emails/', 'emails', 'project');
    for (const name of snap.emails) {
      const path = snap.emailPath(name);
      paths.add(path);
      entries.set(path, { kind: 'email', name, path, scope: 'project' });
    }
  }

  registerFolder('components/', 'components', snap.isLibrary ? 'library' : 'project');
  for (const name of snap.components) {
    const path = snap.componentPath(name);
    paths.add(path);
    entries.set(path, { kind: 'component', name, path, scope: snap.isLibrary ? 'library' : 'project' });
  }

  registerFolder('styles/', 'styles', snap.isLibrary ? 'library' : 'project');
  const libStyleSet = new Set(snap.libraryStyles);
  for (const stylePath of snap.styles) {
    paths.add(stylePath);
    registerIntermediateDirs(stylePath, 'styles', snap.isLibrary ? 'library' : 'project');
    entries.set(stylePath, { kind: 'stylesheet', stylePath, path: stylePath, scope: snap.isLibrary ? 'library' : 'project' });
    if (!snap.isLibrary && libStyleSet.has(stylePath)) {
      overriddenStylePaths.add(stylePath);
    }
  }

  if (!snap.isLibrary) {
    registerFolder('library/', 'library', 'library');
    registerFolder('library/styles/', 'library/styles', 'library');
    for (const stylePath of snap.libraryStyles) {
      const path = `${LIBRARY_PREFIX}${stylePath}`;
      paths.add(path);
      registerIntermediateDirs(path, 'library/styles', 'library');
      entries.set(path, { kind: 'stylesheet', stylePath, path, scope: 'library' });
    }
    if (snap.libraryComponents.length) {
      registerFolder('library/components/', 'library/components', 'library');
      for (const name of snap.libraryComponents) {
        const path = `${LIBRARY_PREFIX}${snap.componentPath(name)}`;
        paths.add(path);
        entries.set(path, { kind: 'component', name, path, scope: 'library' });
      }
    }
  }

  const gitStatus: WorkspaceTreeGitEntry[] = [];
  for (const c of snap.changes) {
    if (c.state !== 'unmodified' && entries.has(c.path)) gitStatus.push({ path: c.path, status: c.state });
  }
  if (!snap.isLibrary && snap.libraryChanges) {
    for (const c of snap.libraryChanges) {
      const p = `${LIBRARY_PREFIX}${c.path}`;
      if (c.state !== 'unmodified' && entries.has(p)) gitStatus.push({ path: p, status: c.state });
    }
  }

  const initialExpandedPaths = snap.isLibrary
    ? ['components', 'styles']
    : ['emails', 'styles'];

  return {
    paths: Array.from(paths),
    entries,
    gitStatus,
    overriddenStylePaths,
    initialExpandedPaths,
  };
}

/** Custom comparator: keeps emails → components → styles → library at root, natural order inside. */
export function compareWorkspaceTreeEntries(
  left: { basename: string; depth: number; isDirectory: boolean; path: string; segments: readonly string[] },
  right: { basename: string; depth: number; isDirectory: boolean; path: string; segments: readonly string[] },
): number {
  // Whole paths are compared (`emails/Welcome.mah` with `styles/`): the first part that differs decides.
  const [l, r] = [left.segments, right.segments];
  let i = 0;
  while (i < l.length && i < r.length && l[i] === r[i]) i++;
  if (i === l.length || i === r.length) return l.length - r.length;
  const order = i === 0 ? ROOT_ORDER : i === 1 && l[0] === 'library' ? LIBRARY_SUB_ORDER : null;
  const placed = order ? (order[l[i]] ?? 99) - (order[r[i]] ?? 99) : 0;
  if (placed) return placed;
  const isFolder = (e: typeof left) => e.isDirectory || i < e.segments.length - 1;
  if (isFolder(left) !== isFolder(right)) return isFolder(left) ? -1 : 1;
  return l[i].localeCompare(r[i], undefined, { numeric: true, sensitivity: 'base' });
}

/** Canonical tree path of the active editor file or open Monaco stylesheet. */
export function activeTreePath(opts: {
  isLibrary: boolean;
  file: OpenFile | null;
  emailPath: (name: string) => string;
  componentPath: (name: string) => string;
  openStylesheet: { path: string; scope: TreeScope } | null;
}): string | null {
  if (opts.openStylesheet) {
    const { path, scope } = opts.openStylesheet;
    if (scope === 'library' && !opts.isLibrary && !path.startsWith(LIBRARY_PREFIX)) {
      return `${LIBRARY_PREFIX}${path}`;
    }
    return path;
  }
  if (!opts.file) return null;
  return opts.file.kind === 'email' ? opts.emailPath(opts.file.name) : opts.componentPath(opts.file.name);
}

/** Whether a tree path may be renamed inline. */
export function canRenameTreePath(path: string, isFolder: boolean, entries: Map<string, TreeEntry>, projectIsLibrary: boolean): boolean {
  if (isFolder) return false;
  const entry = entries.get(path);
  if (!entry || entry.kind === 'folder') return false;
  // Don't rename shared library components directly from inside another project.
  if (entry.kind === 'component' && entry.scope === 'library' && !projectIsLibrary) return false;
  return true;
}

/** Extract the new filename/path fragment after an inline rename in `@pierre/trees`. */
export function renameTargetName(entry: TreeEntry, destinationPath: string): string {
  const leaf = destinationPath.slice(destinationPath.lastIndexOf('/') + 1).trim();
  if (entry.kind === 'stylesheet') {
    // Strip `library/` prefix if present, returning a path under `styles/` or a leaf.
    const clean = destinationPath.startsWith(LIBRARY_PREFIX) ? destinationPath.slice(LIBRARY_PREFIX.length) : destinationPath;
    return clean.startsWith('styles/') ? clean : leaf;
  }
  return leaf;
}
