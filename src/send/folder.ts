/** A folder of .eml files on disk: read in place, never copied. */

/** Most files listed from one folder. */
export const MAX_FOLDER_FILES = 300;
const MAX_DEPTH = 6;

export interface FolderFile {
  /** Path inside the folder, `/`-separated. */
  path: string;
  file: File;
}

export const isEmlName = (name: string) => /\.eml$/i.test(name);

/** Every .eml under a folder (subfolders too; hidden ones skipped), newest first. */
export async function scanFolder(dir: FileSystemDirectoryHandle, max = MAX_FOLDER_FILES): Promise<FolderFile[]> {
  const out: FolderFile[] = [];
  const walk = async (d: any, prefix: string, depth: number) => {
    const it = d.values();
    for (let r = await it.next(); !r.done && out.length < max; r = await it.next()) {
      const h = r.value;
      if (h.name.startsWith('.')) continue;
      if (h.kind === 'directory') depth < MAX_DEPTH && (await walk(h, `${prefix}${h.name}/`, depth + 1));
      else if (isEmlName(h.name)) out.push({ path: prefix + h.name, file: await h.getFile() });
    }
  };
  await walk(dir, '', 0);
  return out.sort((a, b) => b.file.lastModified - a.file.lastModified || a.path.localeCompare(b.path));
}

/** The same from a folder upload (browsers without the folder picker). */
export function uploadedFolder(files: File[]): { name: string; found: FolderFile[] } {
  const rel = (f: File) => (f as any).webkitRelativePath || f.name;
  const found = files
    .filter((f) => isEmlName(f.name) && !rel(f).split('/').some((part: string) => part.startsWith('.')))
    .map((f) => ({ path: rel(f).split('/').slice(1).join('/') || f.name, file: f }))
    .sort((a, b) => b.file.lastModified - a.file.lastModified)
    .slice(0, MAX_FOLDER_FILES);
  return { name: rel(files[0]).split('/')[0] || 'Folder', found };
}

/** Read access to a remembered folder; asking needs a click (Chrome forgets it after a restart). */
export async function canRead(handle: FileSystemDirectoryHandle, ask: boolean) {
  const h = handle as any;
  if (typeof h.queryPermission !== 'function') return true;
  if ((await h.queryPermission({ mode: 'read' })) === 'granted') return true;
  return ask ? (await h.requestPermission({ mode: 'read' })) === 'granted' : false;
}
