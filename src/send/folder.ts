/** A folder of .eml files on disk: read in place, never copied. */

import { daemonDir, diskOf } from '../workspace/daemonFs';

/** Most files listed from one folder. */
export const MAX_FOLDER_FILES = 300;
const MAX_DEPTH = 6;

export interface FolderFile {
  /** Path inside the folder, `/`-separated. */
  path: string;
  size: number;
  /** When it was last changed. */
  modified: number;
  file(): Promise<File>;
}

const plain = (path: string, file: File): FolderFile => ({ path, size: file.size, modified: file.lastModified, file: async () => file });
const newest = (files: FolderFile[]) => files.sort((a, b) => b.modified - a.modified || a.path.localeCompare(b.path));

export const isEmlName = (name: string) => /\.eml$/i.test(name);

/** Every .eml under a folder (subfolders too; hidden ones skipped), newest first. */
export async function scanFolder(dir: FileSystemDirectoryHandle, max = MAX_FOLDER_FILES): Promise<FolderFile[]> {
  const disk = diskOf(dir);
  if (disk) {
    const files = await disk.scan('', { ext: ['.eml'], depth: MAX_DEPTH, max: 20000 });
    return newest(files.filter((f) => !f.path.split('/').some((part) => part.startsWith('.'))).map((f) => ({ path: f.path, size: f.size, modified: f.mtime, file: () => daemonDir(dir)!.file(f.path).getFile() }))).slice(0, max);
  }
  const out: FolderFile[] = [];
  const walk = async (d: any, prefix: string, depth: number) => {
    const it = d.values();
    for (let r = await it.next(); !r.done && out.length < max; r = await it.next()) {
      const h = r.value;
      if (h.name.startsWith('.')) continue;
      if (h.kind === 'directory') depth < MAX_DEPTH && (await walk(h, `${prefix}${h.name}/`, depth + 1));
      else if (isEmlName(h.name)) out.push(plain(prefix + h.name, await h.getFile()));
    }
  };
  await walk(dir, '', 0);
  return newest(out);
}

/** The same from a folder upload (browsers without the folder picker). */
export function uploadedFolder(files: File[]): { name: string; found: FolderFile[] } {
  const rel = (f: File) => (f as any).webkitRelativePath || f.name;
  const found = files
    .filter((f) => isEmlName(f.name) && !rel(f).split('/').some((part: string) => part.startsWith('.')))
    .map((f) => plain(rel(f).split('/').slice(1).join('/') || f.name, f));
  return { name: rel(files[0]).split('/')[0] || 'Folder', found: newest(found).slice(0, MAX_FOLDER_FILES) };
}

/** Read access to a remembered folder; asking needs a click (Chrome forgets it after a restart). */
export async function canRead(handle: FileSystemDirectoryHandle, ask: boolean) {
  const h = handle as any;
  if (typeof h.queryPermission !== 'function') return true;
  if ((await h.queryPermission({ mode: 'read' })) === 'granted') return true;
  return ask ? (await h.requestPermission({ mode: 'read' })) === 'granted' : false;
}
