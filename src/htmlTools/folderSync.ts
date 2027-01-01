/**
 * Local folder syncing for the HTML & Emulator workspace via the browser's
 * File System Access API (`showDirectoryPicker`).
 *
 * Designed for 50–200+ template files:
 *  - Scans relative paths + `lastModified` + `size` lazily without reading
 *    file contents until a file is opened or checked on Sync.
 *  - Persists the `FileSystemDirectoryHandle` in IndexedDB so reloads can
 *    reconnect to the same folder with one click without re-picking it.
 *  - Supports two-way manual sync: Save (`⌘S`) writes back to disk; Sync
 *    rescans the folder for external (e.g. VS Code) edits and flags conflicts
 *    whenever a file has both disk edits and unsaved local buffer edits.
 */
import { isHtmlFile } from './store';
import { isImageFile } from './imageLibrary';
import { DERIVED_NAME } from './studioTree';
import { pref } from '../settings/preferences';

export interface FolderFileEntry {
  /** Stable id: `fs:<relativePath>`. */
  id: string;
  /** POSIX path relative to the opened folder, e.g. `campaigns/welcome.html`. */
  path: string;
  /** Basename, e.g. `welcome.html`. */
  name: string;
  /** Parent directory relative path, or `""` for root files. */
  dir: string;
  handle: FileSystemFileHandle;
  lastModified: number;
  size: number;
}

export interface FolderSyncDiff {
  added: FolderFileEntry[];
  removed: string[];
  /** Clean files changed externally on disk (safe to reload automatically). */
  updated: FolderFileEntry[];
  /** Files changed externally on disk that ALSO have unsaved local edits. */
  conflicts: FolderFileEntry[];
}

const SKIP_DIRS = ['node_modules', 'dist', 'dist-app', 'build', 'coverage', 'cases'];

/** Folders never listed: hidden ones, the ones above, and Settings' own (comma separated). */
export const skippedDirs = () => {
  const own = pref('studioSkipFolders').split(',').map((x) => x.trim()).filter(Boolean);
  return new RegExp(`^(?:\\..*|${[...SKIP_DIRS, ...own].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`, 'i');
};
export const isSkippedDir = (name: string) => skippedDirs().test(name);

const IDB_NAME = 'mahmail-html-workspace-fs';
const IDB_STORE = 'handles';
const FOLDER_KEY = 'lastFolder';

let idbPromise: Promise<IDBDatabase | null> | null = null;

function openFsDb(): Promise<IDBDatabase | null> {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

export const supportsFolderPicker = () =>
  typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function';

export async function saveFolderHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  const db = await openFsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadSavedFolderHandle(): Promise<FileSystemDirectoryHandle | null> {
  const db = await openFsDb();
  if (!db) return null;
  return new Promise<FileSystemDirectoryHandle | null>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(FOLDER_KEY);
      tx.oncomplete = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      tx.onerror = tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function clearSavedFolderHandle(): Promise<void> {
  const db = await openFsDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(FOLDER_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function queryFolderPermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite' = 'readwrite',
): Promise<'granted' | 'prompt' | 'denied'> {
  const fn = (handle as any).queryPermission;
  if (typeof fn !== 'function') return 'granted';
  try {
    return (await fn.call(handle, { mode })) || 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function requestFolderPermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite' = 'readwrite',
): Promise<boolean> {
  const cur = await queryFolderPermission(handle, mode);
  if (cur === 'granted') return true;
  const req = (handle as any).requestPermission;
  if (typeof req !== 'function') return true;
  try {
    return (await req.call(handle, { mode })) === 'granted';
  } catch {
    if (mode === 'readwrite') {
      try {
        return (await req.call(handle, { mode: 'read' })) === 'granted';
      } catch {
        return false;
      }
    }
    return false;
  }
}

export async function pickLocalFolder(): Promise<FileSystemDirectoryHandle | null> {
  if (!supportsFolderPicker()) return null;
  const picker = (window as any).showDirectoryPicker as (opts?: any) => Promise<FileSystemDirectoryHandle>;
  try {
    const handle = await picker({ id: 'mahmail-html-workspace', mode: 'readwrite' });
    await saveFolderHandle(handle);
    return handle;
  } catch (err: any) {
    if (err?.name === 'AbortError') return null;
    // Some browsers/mounts reject readwrite; try read-only before giving up.
    try {
      const handle = await picker({ id: 'mahmail-html-workspace', mode: 'read' });
      await saveFolderHandle(handle);
      return handle;
    } catch (err2: any) {
      if (err2?.name === 'AbortError') return null;
      throw err2;
    }
  }
}

export const folderFileId = (path: string) => `fs:${path}`;

/**
 * Recursively collect `.html` / `.htm` / `.vm` files under `root`.
 * Reads file metadata (`lastModified`, `size`) only — never file text.
 */
export async function scanFolder(
  root: FileSystemDirectoryHandle,
  opts: { maxDepth?: number; maxFiles?: number } = {},
): Promise<FolderFileEntry[]> {
  const maxDepth = opts.maxDepth ?? pref('studioMaxDepth');
  const maxFiles = opts.maxFiles ?? pref('studioMaxFiles');
  const entries: FolderFileEntry[] = [];

  async function walk(dir: FileSystemDirectoryHandle, prefix: string, depth: number) {
    if (depth > maxDepth || entries.length >= maxFiles) return;
    const subdirs: Array<{ name: string; handle: FileSystemDirectoryHandle }> = [];
    const files: Array<{ name: string; handle: FileSystemFileHandle }> = [];

    for await (const handle of (dir as any).values()) {
      if (!handle?.name) continue;
      if (handle.kind === 'directory') {
        if (isSkippedDir(handle.name)) continue;
        subdirs.push({ name: handle.name, handle });
      } else if (handle.kind === 'file' && handle.name.toLowerCase() !== DERIVED_NAME.toLowerCase() && isHtmlFile({ name: handle.name })) {
        files.push({ name: handle.name, handle });
      }
    }

    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    for (const f of files) {
      if (entries.length >= maxFiles) break;
      try {
        const meta = await f.handle.getFile();
        const path = prefix ? `${prefix}/${f.name}` : f.name;
        entries.push({
          id: folderFileId(path),
          path,
          name: f.name,
          dir: prefix,
          handle: f.handle,
          lastModified: meta.lastModified || 0,
          size: meta.size || 0,
        });
      } catch {
        // Unreadable entry — skip cleanly.
      }
    }

    subdirs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    for (const d of subdirs) {
      if (entries.length >= maxFiles) break;
      await walk(d.handle, prefix ? `${prefix}/${d.name}` : d.name, depth + 1);
    }
  }

  await walk(root, '', 0);
  return entries;
}

export async function readFolderFile(entry: FolderFileEntry): Promise<{ text: string; lastModified: number; size: number }> {
  const file = await entry.handle.getFile();
  const text = await file.text();
  return { text, lastModified: file.lastModified || 0, size: file.size || text.length };
}

export async function writeFolderFile(
  entry: FolderFileEntry,
  content: string,
): Promise<{ lastModified: number; size: number }> {
  const writable = await (entry.handle as any).createWritable();
  try {
    await writable.write(content);
  } catch (err) {
    await writable.abort?.().catch?.(() => {});
    throw err;
  }
  await writable.close();
  const file = await entry.handle.getFile();
  return { lastModified: file.lastModified || Date.now(), size: file.size || content.length };
}

/**
 * Compare a previous folder index against a fresh scan, separating clean
 * external updates from conflicts with unsaved Monaco edits.
 */
export function diffFolderScan(
  prev: readonly FolderFileEntry[],
  next: readonly FolderFileEntry[],
  dirtyIds: ReadonlySet<string>,
  knownMtimes?: ReadonlyMap<string, number>,
): FolderSyncDiff {
  const prevById = new Map(prev.map((e) => [e.id, e]));
  const nextById = new Map(next.map((e) => [e.id, e]));
  const added: FolderFileEntry[] = [];
  const updated: FolderFileEntry[] = [];
  const conflicts: FolderFileEntry[] = [];
  const removed: string[] = [];

  for (const entry of next) {
    const before = prevById.get(entry.id);
    if (!before) {
      added.push(entry);
      continue;
    }
    const baseMtime = knownMtimes?.get(entry.id) ?? before.lastModified;
    const changed = entry.lastModified !== baseMtime || entry.size !== before.size;
    if (changed) {
      if (dirtyIds.has(entry.id)) conflicts.push(entry);
      else updated.push(entry);
    }
  }

  for (const old of prev) {
    if (!nextById.has(old.id)) removed.push(old.id);
  }

  return { added, removed, updated, conflicts };
}

/**
 * Image files under `root` (for the image library): name, path and the file.
 * The same walk as `scanFolder` (no hidden folders, no node_modules…).
 */
export async function scanFolderImages(
  root: FileSystemDirectoryHandle,
  opts: { maxDepth?: number; maxFiles?: number } = {},
): Promise<Array<{ name: string; path: string; file: File }>> {
  const maxDepth = opts.maxDepth ?? 6;
  const maxFiles = opts.maxFiles ?? 500;
  const out: Array<{ name: string; path: string; file: File }> = [];
  async function walk(dir: FileSystemDirectoryHandle, prefix: string, depth: number) {
    if (depth > maxDepth || out.length >= maxFiles) return;
    for await (const handle of (dir as any).values()) {
      if (out.length >= maxFiles) return;
      if (!handle?.name) continue;
      const path = prefix ? `${prefix}/${handle.name}` : handle.name;
      if (handle.kind === 'directory') {
        if (!isSkippedDir(handle.name)) await walk(handle, path, depth + 1);
      } else if (handle.kind === 'file' && isImageFile({ name: handle.name })) {
        try {
          out.push({ name: handle.name, path, file: await handle.getFile() });
        } catch {
          // Unreadable entry — skip cleanly.
        }
      }
    }
  }
  await walk(root, '', 0);
  return out;
}
