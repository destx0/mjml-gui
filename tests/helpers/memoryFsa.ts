/**
 * In-memory File System Access handles (the subset the workspace uses), for
 * tests. Mirrors Chromium's error names: NotFoundError, TypeMismatchError,
 * InvalidModificationError.
 */
const domError = (name: string, message = name) => Object.assign(new Error(message), { name });

let clock = 1_700_000_000_000;

class MemFile {
  kind = 'file' as const;
  data = new Uint8Array();
  lastModified = clock;
  constructor(public name: string) {}
  async getFile() {
    const bytes = this.data.slice();
    if (typeof File !== 'undefined') {
      const f = new File([bytes], this.name, { lastModified: this.lastModified });
      Object.defineProperty(f, 'text', { value: async () => Buffer.from(bytes).toString('utf8') });
      Object.defineProperty(f, 'arrayBuffer', { value: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
      return f;
    }
    return {
      name: this.name,
      size: bytes.length,
      lastModified: this.lastModified,
      text: async () => Buffer.from(bytes).toString('utf8'),
      arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    };
  }
  async createWritable() {
    const chunks: Uint8Array[] = [];
    return {
      write: async (data: any) => {
        if (typeof data === 'string') chunks.push(new Uint8Array(Buffer.from(data, 'utf8')));
        else if (ArrayBuffer.isView(data)) chunks.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice());
        else if (data?.arrayBuffer) chunks.push(new Uint8Array(await data.arrayBuffer()));
        else if (data?.byteLength !== undefined) chunks.push(new Uint8Array(data).slice());
        else throw new TypeError('unsupported write');
      },
      close: async () => {
        this.data = new Uint8Array(Buffer.concat(chunks.map((c) => Buffer.from(c))));
        this.lastModified = clock += 1000;
      },
    };
  }
}

export class MemDir {
  kind = 'directory' as const;
  children = new Map<string, MemDir | MemFile>();
  constructor(public name = '', public blockDotGit = false) {}

  async getDirectoryHandle(name: string, opts: { create?: boolean } = {}) {
    if (this.blockDotGit && name === '.git') {
      throw new TypeError("Failed to execute 'getDirectoryHandle' on 'FileSystemDirectoryHandle': Name is not allowed.");
    }
    const found = this.children.get(name);
    if (found) {
      if (found.kind !== 'directory') throw domError('TypeMismatchError');
      return found;
    }
    if (!opts.create) throw domError('NotFoundError');
    const dir = new MemDir(name, this.blockDotGit);
    this.children.set(name, dir);
    return dir;
  }

  async getFileHandle(name: string, opts: { create?: boolean } = {}) {
    const found = this.children.get(name);
    if (found) {
      if (found.kind !== 'file') throw domError('TypeMismatchError');
      return found;
    }
    if (!opts.create) throw domError('NotFoundError');
    const file = new MemFile(name);
    this.children.set(name, file);
    return file;
  }

  async removeEntry(name: string, opts: { recursive?: boolean } = {}) {
    const found = this.children.get(name);
    if (!found) throw domError('NotFoundError');
    if (found.kind === 'directory' && found.children.size && !opts.recursive) throw domError('InvalidModificationError');
    this.children.delete(name);
  }

  async *values() {
    for (const child of Array.from(this.children.values())) yield child;
  }

  async *entries() {
    for (const [name, child] of Array.from(this.children.entries())) yield [name, child];
  }

  async queryPermission() {
    return 'granted';
  }

  async requestPermission() {
    return 'granted';
  }
}

export const memRoot = (opts?: { blockDotGit?: boolean }) =>
  new MemDir('root', Boolean(opts?.blockDotGit)) as unknown as FileSystemDirectoryHandle;
