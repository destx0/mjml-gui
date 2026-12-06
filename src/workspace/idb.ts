/**
 * Tiny IndexedDB key-value store. Holds what must survive a reload but isn't
 * user content: the workspace folder handle and per-browser settings (the
 * folder's absolute path for "Open in VS Code", last project…).
 */
const DB = 'mjml-workspace';
const STORE = 'kv';

let dbPromise: Promise<IDBDatabase> | null = null;
const open = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
};

const tx = async <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest): Promise<T> => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
};

export const kvGet = <T = any>(key: string) => tx<T | undefined>('readonly', (s) => s.get(key)).catch(() => undefined);
export const kvSet = (key: string, value: any) => tx<void>('readwrite', (s) => s.put(value, key));
export const kvDel = (key: string) => tx<void>('readwrite', (s) => s.delete(key));
