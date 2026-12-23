/** The .eml files added to Send, kept on this device (IndexedDB; in memory without it). */

export interface StoredEml {
  id: string;
  name: string;
  /** File bytes as a binary string. */
  raw: string;
  size: number;
  addedAt: number;
  sentAt?: number;
  /** Subject typed over the file's. */
  subject?: string;
}

const DB_NAME = 'mahmail-send';
const STORE = 'emls';
/** Small keyed values: the open folder's handle, and what was sent from it. */
const KV = 'kv';
let memory: StoredEml[] = [];
let dbPromise: Promise<IDBDatabase | null> | undefined;

const openDb = () =>
  (dbPromise ??= new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.objectStoreNames.contains(STORE) || db.createObjectStore(STORE, { keyPath: 'id' });
        db.objectStoreNames.contains(KV) || db.createObjectStore(KV);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void, name = STORE): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(name, mode);
      const req = run(tx.objectStore(name));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = tx.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

/** Newest first. */
export async function loadLibrary(): Promise<StoredEml[]> {
  const all = (await withStore<StoredEml[]>('readonly', (s) => s.getAll() as IDBRequest<StoredEml[]>)) ?? memory;
  return [...all].sort((a, b) => b.addedAt - a.addedAt);
}

export async function saveEml(rec: StoredEml) {
  memory = [rec, ...memory.filter((m) => m.id !== rec.id)];
  await withStore('readwrite', (s) => void s.put(rec));
}

export async function removeEml(id: string) {
  memory = memory.filter((m) => m.id !== id);
  await withStore('readwrite', (s) => void s.delete(id));
}

const memoryKv = new Map<string, unknown>();

export async function kvGet<T>(key: string): Promise<T | undefined> {
  if (memoryKv.has(key)) return memoryKv.get(key) as T;
  return withStore<T>('readonly', (s) => s.get(key) as IDBRequest<T>, KV);
}

export async function kvSet(key: string, value: unknown) {
  value === undefined ? memoryKv.delete(key) : memoryKv.set(key, value);
  await withStore('readwrite', (s) => void (value === undefined ? s.delete(key) : s.put(value, key)), KV);
}
