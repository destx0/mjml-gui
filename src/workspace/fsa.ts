/**
 * File System Access helpers + a Node-style `fs.promises` adapter over a
 * `FileSystemDirectoryHandle`, so isomorphic-git can read and write the real
 * `.git` folder inside the user's workspace (or the browser's private
 * storage, OPFS, which has the same API).
 *
 * Paths are POSIX, relative to the root handle (`/a/b.txt` or `a/b.txt`).
 *
 * A folder of the app's own server (`daemonFs.ts`) has a shorter way for most
 * of it: one call each, and a rename that is one.
 */

import { diskOf } from './daemonFs';

export type DirHandle = FileSystemDirectoryHandle;
export type FileHandle = FileSystemFileHandle;

const fsError = (code: string, path: string, message = code) => Object.assign(new Error(`${message}: ${path}`), { code, path });

export const splitPath = (path: string) => path.split('/').filter((p) => p && p !== '.');
export const joinPath = (...parts: string[]) => `/${parts.flatMap(splitPath).join('/')}`;
export const dirname = (path: string) => joinPath(...splitPath(path).slice(0, -1));

const isNotFound = (err: any) => err?.name === 'NotFoundError' || err?.code === 'ENOENT';
const isTypeMismatch = (err: any) => err?.name === 'TypeMismatchError';

/** Walk to a directory; `create` makes missing ones. Throws ENOENT/ENOTDIR. */
export async function getDir(root: DirHandle, path: string, create = false): Promise<DirHandle> {
  let dir = root;
  for (const part of splitPath(path)) {
    try {
      dir = await dir.getDirectoryHandle(part, { create });
    } catch (err) {
      if (isTypeMismatch(err)) throw fsError('ENOTDIR', path);
      if (isNotFound(err)) throw fsError('ENOENT', path);
      throw err;
    }
  }
  return dir;
}

export async function getFile(root: DirHandle, path: string, create = false): Promise<FileHandle> {
  const parts = splitPath(path);
  const name = parts.pop();
  if (!name) throw fsError('EISDIR', path);
  const dir = await getDir(root, parts.join('/'), create);
  try {
    return await dir.getFileHandle(name, { create });
  } catch (err) {
    if (isTypeMismatch(err)) throw fsError('EISDIR', path);
    if (isNotFound(err)) throw fsError('ENOENT', path);
    throw err;
  }
}

export async function readText(root: DirHandle, path: string): Promise<string> {
  const disk = diskOf(root);
  if (disk) {
    const [file] = await disk.readTexts([path]);
    if (file.text !== undefined) return file.text;
    if (file.code !== 'ETOOBIG') throw fsError(file.code, path);
  }
  const file = await (await getFile(root, path)).getFile();
  return file.text();
}

export async function readTextOr(root: DirHandle, path: string, fallback: string | null = null): Promise<string | null> {
  try {
    return await readText(root, path);
  } catch (err: any) {
    if (err?.code === 'ENOENT') return fallback;
    throw err;
  }
}

export async function writeFile(root: DirHandle, path: string, data: string | Uint8Array | Blob): Promise<void> {
  const disk = diskOf(root);
  if (disk) return void (await disk.write(path, data as BodyInit));
  const handle = await getFile(root, path, true);
  const writable = await (handle as any).createWritable();
  try {
    await writable.write(data);
  } catch (err) {
    // close() would commit what was written so far: abort keeps the old file.
    await writable.abort?.().catch?.(() => {});
    throw err;
  }
  await writable.close();
}

/** A text and which version of the file it is; `rev` only where the app's server has the folder. */
export async function readVersion(root: DirHandle, path: string): Promise<{ text: string; rev?: string } | null> {
  const text = await readTextOr(root, path);
  return text === null ? null : { text, rev: diskOf(root)?.seenRev(path) };
}

/** Writes over the version `rev` (none given: whatever is there), or throws `ECONFLICT`. Gives the new one. */
export async function writeVersion(root: DirHandle, path: string, text: string, rev?: string): Promise<string | undefined> {
  const disk = diskOf(root);
  if (disk) return (await disk.write(path, text, rev)).rev;
  await writeFile(root, path, text);
  return undefined;
}

export async function exists(root: DirHandle, path: string): Promise<'file' | 'directory' | null> {
  const disk = diskOf(root);
  if (disk) return (await disk.stat([path]))[0]?.kind ?? null;
  const parts = splitPath(path);
  const name = parts.pop();
  if (!name) return 'directory';
  let dir: DirHandle;
  try {
    dir = await getDir(root, parts.join('/'));
  } catch {
    return null;
  }
  for (const kind of ['file', 'directory'] as const) {
    try {
      kind === 'file' ? await dir.getFileHandle(name) : await dir.getDirectoryHandle(name);
      return kind;
    } catch {
      // try the other kind
    }
  }
  return null;
}

/** `fn` for each item, a few at a time: every write costs a round trip in a synced folder. */
export async function eachFew<T>(items: Iterable<T>, fn: (item: T) => Promise<unknown>, atOnce = 8): Promise<void> {
  const queue = Array.from(items);
  const next = async (): Promise<void> => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item);
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, queue.length) }, next));
}

export interface Entry {
  name: string;
  kind: 'file' | 'directory';
}

export async function list(root: DirHandle, path = ''): Promise<Entry[]> {
  const disk = diskOf(root);
  if (disk) return (await disk.list(path)).sort((a, b) => a.name.localeCompare(b.name));
  const dir = await getDir(root, path);
  const out: Entry[] = [];
  for await (const handle of (dir as any).values()) out.push({ name: handle.name, kind: handle.kind });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function remove(root: DirHandle, path: string, recursive = false): Promise<void> {
  const parts = splitPath(path);
  const name = parts.pop();
  if (!name) throw fsError('EPERM', path, 'refusing to remove the root');
  const disk = diskOf(root);
  if (disk) return void (await disk.remove(path, recursive));
  const dir = await getDir(root, parts.join('/'));
  try {
    await dir.removeEntry(name, { recursive });
  } catch (err: any) {
    if (isNotFound(err)) throw fsError('ENOENT', path);
    if (err?.name === 'InvalidModificationError') throw fsError('ENOTEMPTY', path);
    throw err;
  }
}

/** Copy a file or folder (recursively) inside the same root. */
export async function copy(root: DirHandle, from: string, to: string): Promise<void> {
  const disk = diskOf(root);
  if (disk) return void (await disk.copy(from, to));
  const kind = await exists(root, from);
  if (!kind) throw fsError('ENOENT', from);
  if (kind === 'file') {
    const file = await (await getFile(root, from)).getFile();
    await writeFile(root, to, new Uint8Array(await file.arrayBuffer()));
    return;
  }
  await getDir(root, to, true);
  for (const entry of await list(root, from)) await copy(root, joinPath(from, entry.name), joinPath(to, entry.name));
}

/** Holds on to what is at `paths` now (files, whole folders); the result puts it back, for Undo after a delete. */
export async function keep(root: DirHandle, paths: string[]): Promise<() => Promise<void>> {
  const files: [string, Uint8Array][] = [];
  const read = async (path: string): Promise<void> => {
    const kind = await exists(root, path);
    if (kind === 'directory') for (const entry of await list(root, path)) await read(joinPath(path, entry.name));
    else if (kind) files.push([path, new Uint8Array(await (await (await getFile(root, path)).getFile()).arrayBuffer())]);
  };
  for (const path of paths) await read(path);
  return () => eachFew(files, ([path, bytes]) => writeFile(root, path, bytes));
}

/** Rename = copy + remove (portable across Chromium versions); in one step where the server does it. */
export async function rename(root: DirHandle, from: string, to: string): Promise<void> {
  if (joinPath(from) === joinPath(to)) return;
  const disk = diskOf(root);
  if (disk) return void (await disk.rename(from, to));
  if (await exists(root, to)) throw fsError('EEXIST', to);
  await copy(root, from, to);
  await remove(root, from, true);
}

/* ---------------------------------------------------------------------------
 * Node-style fs.promises for isomorphic-git
 * ------------------------------------------------------------------------- */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

class Stats {
  type: 'file' | 'dir';
  mode: number;
  size: number;
  ino = 0;
  mtimeMs: number;
  ctimeMs: number;
  uid = 1;
  gid = 1;
  dev = 1;
  constructor(type: 'file' | 'dir', size: number, mtimeMs: number) {
    this.type = type;
    this.mode = type === 'file' ? 0o100644 : 0o40000;
    this.size = size;
    this.mtimeMs = mtimeMs;
    this.ctimeMs = mtimeMs;
  }
  isFile() {
    return this.type === 'file';
  }
  isDirectory() {
    return this.type === 'dir';
  }
  isSymbolicLink() {
    return false;
  }
}

export function createGitFs(root: DirHandle, opts?: { ignoreEntry?: (dirPath: string, name: string) => boolean }) {
  const stat = async (path: string) => {
    const kind = await exists(root, path);
    if (!kind) throw fsError('ENOENT', path);
    if (kind === 'directory') return new Stats('dir', 0, 0);
    const file = await (await getFile(root, path)).getFile();
    return new Stats('file', file.size, file.lastModified);
  };

  const promises = {
    async readFile(path: string, opts?: { encoding?: string } | string) {
      const encoding = typeof opts === 'string' ? opts : opts?.encoding;
      const file = await (await getFile(root, path)).getFile();
      const bytes = new Uint8Array(await file.arrayBuffer());
      return encoding === 'utf8' ? decoder.decode(bytes) : bytes;
    },
    async writeFile(path: string, data: string | Uint8Array) {
      await writeFile(root, path, typeof data === 'string' ? encoder.encode(data) : data);
    },
    async unlink(path: string) {
      if ((await exists(root, path)) !== 'file') throw fsError('ENOENT', path);
      await remove(root, path);
    },
    async readdir(path: string) {
      if ((await exists(root, path)) === 'file') throw fsError('ENOTDIR', path);
      const norm = joinPath(path);
      return (await list(root, path))
        .map((e) => e.name)
        .filter((name) => !opts?.ignoreEntry?.(norm, name));
    },
    async mkdir(path: string) {
      const kind = await exists(root, path);
      if (kind) throw fsError('EEXIST', path);
      const parent = dirname(path);
      if (!(await exists(root, parent))) throw fsError('ENOENT', parent);
      await getDir(root, path, true);
    },
    async rmdir(path: string) {
      if ((await exists(root, path)) !== 'directory') throw fsError('ENOENT', path);
      await remove(root, path);
    },
    stat,
    lstat: stat,
    async readlink(path: string): Promise<string> {
      throw fsError('ENOENT', path, 'symlinks are not supported');
    },
    async symlink(_target: string, path: string) {
      throw fsError('EPERM', path, 'symlinks are not supported');
    },
    async chmod() {
      // modes aren't stored on this file system
    },
  };
  return { promises };
}
