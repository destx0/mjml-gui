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
 *
 * Where the app's own server opens folders (`daemonFs.ts`) the same handles
 * come from it: a scan is one call, a file has a rev, and nothing asks for
 * permission.
 */
import { DaemonError, daemon } from '../core/daemon';
import { daemonDir, fileOnDisk, revive } from '../workspace/daemonFs';
import { canPickFolder, pickFolder } from '../workspace/ui/folderPicker';
import { isHtmlFile } from './store';
import { IMAGE_ENDINGS, type LibImage, isImageFile } from './imageLibrary';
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
  /** What the server says it is now; the browser's own files have none. */
  rev?: string;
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

const skippedNames = () => [...SKIP_DIRS, ...pref('studioSkipFolders').split(',').map((x) => x.trim()).filter(Boolean)];
/** Folders never listed: hidden ones, the ones above, and Settings' own (comma separated). */
export const skippedDirs = () => {
  return new RegExp(`^(?:\\..*|${skippedNames().map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`, 'i');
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

export const supportsFolderPicker = canPickFolder;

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
      tx.oncomplete = () => resolve(revive(req.result as FileSystemDirectoryHandle) || null);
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
  const ask = (mode: 'read' | 'readwrite') => pickFolder({ id: 'mahmail-html-workspace', mode, title: 'Open a folder of emails' });
  let handle: FileSystemDirectoryHandle | null;
  try {
    handle = await ask('readwrite');
  } catch (err) {
    if (daemon()) throw err;
    // Some browsers/mounts reject readwrite; try read-only before giving up.
    handle = await ask('read');
  }
  if (handle) await saveFolderHandle(handle);
  return handle;
}

export const folderFileId = (path: string) => `fs:${path}`;

/** A folder's files before its folders, each by name: the order `scanFolder` walks in. */
function inTreeOrder(a: string, b: string): number {
  const [x, y] = [a.split('/'), b.split('/')];
  let i = 0;
  while (i < x.length - 1 && i < y.length - 1 && x[i] === y[i]) i++;
  const [fileA, fileB] = [i === x.length - 1, i === y.length - 1];
  return fileA !== fileB ? (fileA ? -1 : 1) : x[i].localeCompare(y[i], undefined, { numeric: true, sensitivity: 'base' });
}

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
  const own = daemonDir(root);
  if (own) {
    const found = await own.disk.scan('', { ext: ['.html', '.htm', '.vm'], skip: skippedNames(), depth: maxDepth, max: maxFiles });
    return found
      .map((f) => ({ ...f, name: f.path.slice(f.path.lastIndexOf('/') + 1) }))
      .filter((f) => f.name.toLowerCase() !== DERIVED_NAME.toLowerCase() && isHtmlFile({ name: f.name }))
      .sort((a, b) => inTreeOrder(a.path, b.path))
      .map((f) => ({ id: folderFileId(f.path), path: f.path, name: f.name, dir: f.path.slice(0, Math.max(0, f.path.lastIndexOf('/'))), handle: own.file(f.path), lastModified: f.mtime, size: f.size, rev: f.rev }));
  }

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

/** What a file was when it was read. */
export interface FileRead {
  text: string;
  lastModified: number;
  size: number;
  rev?: string;
}

export async function readFolderFile(entry: FolderFileEntry): Promise<FileRead> {
  const own = fileOnDisk(entry.handle);
  if (own) {
    const { blob, mtime, rev } = await own.disk.read(own.path);
    return { text: await blob.text(), lastModified: mtime, size: blob.size, rev };
  }
  const file = await entry.handle.getFile();
  const text = await file.text();
  return { text, lastModified: file.lastModified || 0, size: file.size || text.length };
}

/**
 * Writes a file unless someone else changed it since it was read (`was`):
 * then nothing is written, and the result is null. A file saved again with
 * the same text isn't changed.
 */
export async function writeFolderFile(entry: FolderFileEntry, content: string, was?: { text: string | null; lastModified: number; rev?: string }): Promise<{ lastModified: number; size: number; rev?: string } | null> {
  const own = fileOnDisk(entry.handle);
  if (own) {
    for (let expected = was?.rev; ; ) {
      try {
        const done = await own.disk.write(own.path, content, expected);
        return { lastModified: done.mtime, size: done.size, rev: done.rev };
      } catch (err) {
        if (!(err instanceof DaemonError) || err.code !== 'ECONFLICT' || !was) throw err;
        // Gone: writing it again is what saving means. Else it counts only when its text is another.
        if (!err.current) {
          expected = 'none';
          continue;
        }
        const now = await readFolderFile(entry);
        if (now.text !== was.text || now.rev === expected) return null;
        expected = now.rev;
      }
    }
  }
  if (was) {
    const onDisk = await entry.handle.getFile();
    if (onDisk.lastModified !== was.lastModified && (await onDisk.text()) !== was.text) return null;
  }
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

/** An image of the folder: the browser's own file, or where the server has it. */
export interface FolderImage {
  name: string;
  path: string;
  file?: File;
  onDisk?: LibImage['onDisk'];
}

/**
 * Image files under `root` (for the image library): name, path and the file.
 * The same walk as `scanFolder` (no hidden folders, no node_modules…).
 */
export async function scanFolderImages(
  root: FileSystemDirectoryHandle,
  opts: { maxDepth?: number; maxFiles?: number } = {},
): Promise<FolderImage[]> {
  const maxDepth = opts.maxDepth ?? 6;
  const maxFiles = opts.maxFiles ?? 500;
  const own = daemonDir(root);
  if (own) {
    const { disk } = own;
    const found = await disk.scan('', { ext: IMAGE_ENDINGS, skip: skippedNames(), depth: maxDepth, max: maxFiles });
    return found.map((f) => ({ name: f.path.slice(f.path.lastIndexOf('/') + 1), path: f.path, onDisk: { url: disk.url(f.path, f.rev), size: f.size, rev: f.rev, load: async () => (await disk.read(f.path)).blob } }));
  }
  const out: FolderImage[] = [];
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
