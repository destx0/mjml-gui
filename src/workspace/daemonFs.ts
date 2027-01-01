/**
 * Folders and files the app's own server opens (tools/daemon), as the
 * browser's own handles are: whoever works with a `FileSystemDirectoryHandle`
 * works with these too. They hold only names, so IndexedDB keeps them (see
 * `revive`), and there is no permission to ask for again.
 *
 * `disk` is the short way for what a handle needs many calls for; the helpers
 * in `fsa.ts` take it.
 */
import { type ChangedBy, DaemonError, daemon, daemonFetch, daemonJson, onDaemonNews } from '../core/daemon';

export interface DiskStat {
  kind: 'file' | 'directory';
  size: number;
  mtime: number;
  /** What the file was when it was read: a write can say which version it replaces. */
  rev: string;
}
export type DiskFile = Omit<DiskStat, 'kind'> & { path: string };
export type DiskText = { path: string; text: string; rev: string; mtime: number; size: number } | { path: string; code: string; text?: undefined };
export interface ScanOptions {
  /** Endings, with their dot. */
  ext?: string[];
  /** Folders left out, by name (hidden ones always are). */
  skip?: string[];
  depth?: number;
  max?: number;
}

const clean = (path: string) => path.split('/').filter((p) => p && p !== '.').join('/');
const below = (dir: string, path: string) => clean(`${dir}/${path}`);

/**
 * The rev each file had when this page last read it, and when it last wrote
 * it: a save can say what it was made from, and a page knows its own writes.
 */
const revs = { seen: new Map<string, string>(), own: new Map<string, string>() };
const note = (map: Map<string, string>, key: string, rev: string) => {
  map.delete(key);
  map.set(key, rev);
  if (map.size > 4000) map.delete(map.keys().next().value!);
};

/** A folder's files, by path. */
export class FolderDisk {
  constructor(
    readonly ws: string,
    readonly top: string,
  ) {}
  #url = (action: string, query = '') => `/api/ws/${this.ws}/${action}${query}`;
  #at = (path: string) => below(this.top, path);
  #key = (path: string) => `${this.ws}:${this.#at(path)}`;
  seenRev = (path: string) => revs.seen.get(this.#key(path));
  ownRev = (path: string) => revs.own.get(this.#key(path));
  #own = (path: string) => (this.top ? path.slice(this.top.length + 1) : path);

  /** Where the page (an `<img>`) gets the file; with its rev the browser keeps it. */
  url(path: string, rev = ''): string {
    return `${location.origin}${this.#url('file', `?path=${encodeURIComponent(this.#at(path)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}${rev ? `&v=${rev}` : ''}`)}`;
  }
  async stat(paths: string[]): Promise<(DiskStat | null)[]> {
    if (!paths.length) return [];
    return (await daemonJson(this.#url('stat'), { paths: paths.map(this.#at) })).entries;
  }
  async list(path: string): Promise<{ name: string; kind: 'file' | 'directory' }[]> {
    return (await daemonJson(this.#url('list'), { path: this.#at(path) })).entries;
  }
  async scan(path: string, opts: ScanOptions = {}): Promise<DiskFile[]> {
    const { files } = await daemonJson<{ files: DiskFile[] }>(this.#url('scan'), { ...opts, path: this.#at(path) });
    return files.map((f) => ({ ...f, path: this.#own(f.path) }));
  }
  async read(path: string): Promise<{ blob: Blob; rev: string; mtime: number }> {
    const res = await daemonFetch(this.#url('file', `?path=${encodeURIComponent(this.#at(path))}`), { cache: 'no-store' });
    return { blob: await res.blob(), rev: res.headers.get('x-mahmail-rev') ?? '', mtime: Number(res.headers.get('x-mahmail-mtime')) || 0 };
  }
  async readTexts(paths: string[]): Promise<DiskText[]> {
    const out: DiskText[] = [];
    for (let i = 0; i < paths.length; i += 500) {
      const { files } = await daemonJson<{ files: DiskText[] }>(this.#url('read'), { paths: paths.slice(i, i + 500).map(this.#at) });
      for (const f of files) {
        if (f.text !== undefined) note(revs.seen, `${this.ws}:${f.path}`, f.rev);
        out.push({ ...f, path: this.#own(f.path) });
      }
    }
    return out;
  }
  /** `expected`: the rev it was read at (`none`: it mustn't be there). Throws `ECONFLICT` when it isn't any more. */
  async write(path: string, data: BodyInit, expected?: string): Promise<DiskStat> {
    const query = `?path=${encodeURIComponent(this.#at(path))}${expected === undefined ? '' : `&expected=${encodeURIComponent(expected)}`}`;
    // Bytes: a Blob would bring its own type along.
    const made: DiskStat = await (await daemonFetch(this.#url('file', query), { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: data })).json();
    note(revs.seen, this.#key(path), made.rev);
    note(revs.own, this.#key(path), made.rev);
    return made;
  }
  mkdir = (path: string) => daemonJson(this.#url('mkdir'), { path: this.#at(path) });
  rename = (from: string, to: string) => daemonJson(this.#url('rename'), { from: this.#at(from), to: this.#at(to) });
  copy = (from: string, to: string) => daemonJson(this.#url('copy'), { from: this.#at(from), to: this.#at(to) });
  remove = (path: string, recursive = false) => daemonJson(this.#url('remove'), { path: this.#at(path), recursive });
}

const named = (name: string, path: string) => Object.assign(new Error(`${name}: ${path}`), { name });

abstract class DaemonHandle {
  readonly daemon = true;
  constructor(
    readonly ws: string,
    /** From the top of the opened folder. */
    readonly path: string,
    readonly name: string,
    /** Where the opened folder is on this computer. */
    readonly root: string,
  ) {}
  async queryPermission() {
    return 'granted' as const;
  }
  async requestPermission() {
    return 'granted' as const;
  }
  async isSameEntry(other: unknown) {
    const o = other as DaemonHandle;
    return !!o?.daemon && o.ws === this.ws && o.path === this.path;
  }
  /** Its full path on this computer. */
  get absPath() {
    return this.path ? `${this.root.replace(/[\\/]$/, '')}/${this.path}` : this.root;
  }
}

export class DaemonFile extends DaemonHandle {
  readonly kind = 'file' as const;
  async getFile(): Promise<File> {
    const { blob, mtime } = await new FolderDisk(this.ws, '').read(this.path);
    return new File([blob], this.name, { type: blob.type === 'application/octet-stream' ? '' : blob.type, lastModified: mtime });
  }
  async createWritable() {
    const parts: BlobPart[] = [];
    return {
      write: async (data: BlobPart) => void parts.push(data),
      abort: async () => void (parts.length = 0),
      close: async () => void (await new FolderDisk(this.ws, '').write(this.path, new Blob(parts))),
    };
  }
}

export class DaemonDir extends DaemonHandle {
  readonly kind = 'directory' as const;
  get disk() {
    return new FolderDisk(this.ws, this.path);
  }
  async #child(name: string, kind: 'file' | 'directory', create: boolean, make: () => Promise<unknown>) {
    if (!name || /[\\/]/.test(name) || name === '..' || name === '.') throw new TypeError('Name is not allowed.');
    const [there] = await this.disk.stat([name]);
    if (there && there.kind !== kind) throw named('TypeMismatchError', name);
    if (!there && !create) throw named('NotFoundError', name);
    if (!there) await make();
    return below(this.path, name);
  }
  async getDirectoryHandle(name: string, { create = false } = {}) {
    return new DaemonDir(this.ws, await this.#child(name, 'directory', create, () => this.disk.mkdir(name)), name, this.root);
  }
  async getFileHandle(name: string, { create = false } = {}) {
    const empty = () =>
      this.disk.write(name, '', 'none').catch((err) => {
        // Someone made it just now: that one, then.
        if (err?.code !== 'ECONFLICT') throw err;
      });
    return new DaemonFile(this.ws, await this.#child(name, 'file', create, empty), name, this.root);
  }
  async removeEntry(name: string, { recursive = false } = {}) {
    try {
      await this.disk.remove(name, recursive);
    } catch (err) {
      if ((err as DaemonError).code === 'ENOTEMPTY') throw named('InvalidModificationError', name);
      throw err;
    }
  }
  async *values() {
    for (const e of await this.disk.list('')) yield e.kind === 'file' ? new DaemonFile(this.ws, below(this.path, e.name), e.name, this.root) : new DaemonDir(this.ws, below(this.path, e.name), e.name, this.root);
  }
  async *entries() {
    for await (const handle of this.values()) yield [handle.name, handle] as const;
  }
  [Symbol.asyncIterator]() {
    return this.entries();
  }
  /** A file in it that is known to be there. */
  file(path: string): FileSystemFileHandle {
    return new DaemonFile(this.ws, below(this.path, path), path.slice(path.lastIndexOf('/') + 1), this.root) as unknown as FileSystemFileHandle;
  }
}

/** The short way to a folder of this server; null for the browser's own. */
export const diskOf = (root: FileSystemDirectoryHandle | null | undefined): FolderDisk | null => (root instanceof DaemonDir ? root.disk : null);
export const daemonDir = (root: FileSystemDirectoryHandle | null | undefined): DaemonDir | null => (root instanceof DaemonDir ? root : null);

/** A file of this server, by the folder it is in; null for the browser's own. */
export const fileOnDisk = (handle: FileSystemFileHandle): { disk: FolderDisk; path: string } | null =>
  (handle as unknown) instanceof DaemonFile ? { disk: new FolderDisk((handle as unknown as DaemonFile).ws, ''), path: (handle as unknown as DaemonFile).path } : null;

/** A handle as IndexedDB gives it back: one of this server's is only its names there. Null: its server isn't here. */
export function revive<T extends FileSystemDirectoryHandle | null | undefined>(handle: T): T | null {
  const h = handle as unknown as DaemonDir | null | undefined;
  if (!h?.daemon) return handle;
  if (!daemon()) return null;
  return (handle instanceof DaemonDir ? handle : new DaemonDir(h.ws, h.path, h.name, h.root)) as unknown as T;
}

/** Opens a folder by its full path. */
export async function openDaemonFolder(path: string): Promise<FileSystemDirectoryHandle> {
  const ws = await daemonJson<{ id: string; name: string; path: string }>('/api/daemon/open', { path });
  return new DaemonDir(ws.id, '', ws.name, ws.path) as unknown as FileSystemDirectoryHandle;
}

export interface FolderChange {
  /** What changed, from this folder; empty: it may be anything. */
  paths: string[];
  /** Git's own state changed, not files. */
  git: boolean;
  /** Who did it, when that is known: another tab, another program. */
  by?: ChangedBy;
}

/**
 * Tells when something in `root` changes that this page didn't do itself.
 * Nothing for the browser's own folders: those are looked at on focus.
 */
export function onFolderChange(root: FileSystemDirectoryHandle | null, pageId: string, fn: (change: FolderChange) => void): () => void {
  const dir = daemonDir(root);
  if (!dir) return () => undefined;
  const inside = dir.path ? `${dir.path}/` : '';
  return onDaemonNews((news) => {
    if (news.type === 'hello') return void (news.again && fn({ paths: [], git: false }));
    if (news.type === 'settings' || news.ws !== dir.ws) return;
    if (news.type === 'git') return void (news.dirs.some((d) => d === dir.path || d.startsWith(inside)) && fn({ paths: [], git: true }));
    if (news.by.client === pageId) return;
    if (news.all) return fn({ paths: [], git: false, by: news.by });
    const paths = news.paths.filter((p) => p.startsWith(inside)).map((p) => p.slice(inside.length));
    if (paths.length) fn({ paths, git: false, by: news.by });
  });
}
