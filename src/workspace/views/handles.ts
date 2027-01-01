/**
 * Multi-folder handle persistence in IndexedDB (`mjml-workspace` `kv`).
 *
 * Lets users keep multiple local folders / projects open across views and
 * workspace sets. Handles are deduplicated via `FileSystemHandle.isSameEntry`
 * and stored under `folder:<id>`. Post-restart permission checks surface a
 * clear "Allow access to <folder>" action instead of failing silently.
 */
import { revive } from '../daemonFs';
import { kvDel, kvGet, kvSet } from '../idb';
import { dialog, el, toast } from '../ui/kit';

export const FOLDER_KEY_PREFIX = 'folder:';
const FOLDER_INDEX_KEY = 'folders:index';

export interface StoredFolderMeta {
  id: string;
  name: string;
  kind: 'folder' | 'opfs';
  addedAt: number;
}

export interface StoredFolderRecord extends StoredFolderMeta {
  handle: FileSystemDirectoryHandle;
}

export type PermissionStateResult = 'granted' | 'prompt' | 'denied';

let seq = 0;
const makeFolderId = () => `fld_${Date.now().toString(36)}_${(++seq).toString(36)}`;

async function readIndex(): Promise<string[]> {
  try {
    const raw = await kvGet<string[]>(FOLDER_INDEX_KEY);
    return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && id.length > 0) : [];
  } catch {
    return [];
  }
}

async function writeIndex(ids: string[]): Promise<void> {
  await kvSet(FOLDER_INDEX_KEY, Array.from(new Set(ids)));
}

async function isSameDir(a: FileSystemDirectoryHandle, b: FileSystemDirectoryHandle): Promise<boolean> {
  if (a === b) return true;
  try {
    if (typeof (a as any).isSameEntry === 'function') {
      return Boolean(await (a as any).isSameEntry(b));
    }
  } catch {
    // cross-origin / revoked handle fallback
  }
  return false;
}

/** List all persisted folder handles in IndexedDB. */
export async function listFolderHandles(): Promise<StoredFolderRecord[]> {
  const ids = await readIndex();
  const out: StoredFolderRecord[] = [];
  for (const id of ids) {
    try {
      const rec = await kvGet<StoredFolderRecord>(`${FOLDER_KEY_PREFIX}${id}`);
      const handle = revive(rec?.handle);
      if (rec && handle && typeof rec.id === 'string') out.push({ ...rec, handle });
    } catch {
      // skip unreadable record
    }
  }
  return out;
}

/** Fetch one folder record by id. */
export async function getFolderHandle(id: string): Promise<StoredFolderRecord | null> {
  if (!id) return null;
  try {
    const rec = await kvGet<StoredFolderRecord>(`${FOLDER_KEY_PREFIX}${id}`);
    const handle = revive(rec?.handle);
    return rec && handle ? { ...rec, handle } : null;
  } catch {
    return null;
  }
}

/**
 * Register a folder handle in IndexedDB, returning the existing record if
 * `isSameEntry` matches an already-stored folder.
 */
export async function registerFolderHandle(
  handle: FileSystemDirectoryHandle,
  kind: 'folder' | 'opfs' = 'folder',
): Promise<StoredFolderRecord> {
  const existing = await listFolderHandles();
  for (const rec of existing) {
    if (rec.kind === kind && (await isSameDir(rec.handle, handle))) {
      if (rec.name !== handle.name) {
        const updated: StoredFolderRecord = { ...rec, name: handle.name, handle };
        await kvSet(`${FOLDER_KEY_PREFIX}${rec.id}`, updated);
        return updated;
      }
      return rec;
    }
  }
  const id = makeFolderId();
  const record: StoredFolderRecord = {
    id,
    name: handle.name || (kind === 'opfs' ? 'This browser' : 'Folder'),
    kind,
    addedAt: Date.now(),
    handle,
  };
  await kvSet(`${FOLDER_KEY_PREFIX}${id}`, record);
  await writeIndex([...existing.map((r) => r.id), id]);
  return record;
}

/** Find the persisted folder id for a handle (or null if not registered yet). */
export async function findFolderHandleId(handle: FileSystemDirectoryHandle): Promise<string | null> {
  const existing = await listFolderHandles();
  for (const rec of existing) {
    if (await isSameDir(rec.handle, handle)) return rec.id;
  }
  return null;
}

/** Remove a folder handle from IndexedDB. */
export async function removeFolderHandle(id: string): Promise<void> {
  const ids = await readIndex();
  await kvDel(`${FOLDER_KEY_PREFIX}${id}`);
  await writeIndex(ids.filter((x) => x !== id));
}

/** Query (and optionally request) readwrite permission on a directory handle. */
export async function checkFolderPermission(
  handle: FileSystemDirectoryHandle,
  request = false,
): Promise<PermissionStateResult> {
  const h = handle as any;
  const opts = { mode: 'readwrite' };
  if (typeof h?.queryPermission !== 'function') return 'granted';
  try {
    const q = await h.queryPermission(opts);
    if (q === 'granted') return 'granted';
    if (!request) return q === 'denied' ? 'denied' : 'prompt';
    const r = await h.requestPermission?.(opts);
    return r === 'granted' ? 'granted' : r === 'denied' ? 'denied' : 'prompt';
  } catch {
    return 'denied';
  }
}

/**
 * Ensure readwrite access to a previously persisted folder handle.
 * When Chromium requires a user gesture after restart, shows a clear dialog
 * with an "Allow access to <folder>" button so the click itself grants permission.
 */
export async function ensureFolderAccess(record: StoredFolderRecord): Promise<boolean> {
  const state = await checkFolderPermission(record.handle, false);
  if (state === 'granted') return true;
  if (typeof document === 'undefined') return false;

  const choice = await dialog({
    title: `Allow access to “${record.name}”`,
    body: el(
      'p',
      {},
      `Your browser needs permission to reopen the folder “${record.name}” after a restart.`,
    ),
    buttons: [
      { label: 'Cancel', value: '' },
      { label: `Allow access to ${record.name}`, value: 'allow', primary: true },
    ],
  });
  if (choice !== 'allow') return false;
  const granted = (await checkFolderPermission(record.handle, true)) === 'granted';
  if (!granted) toast(`Access to “${record.name}” was not granted.`, { kind: 'error' });
  return granted;
}
