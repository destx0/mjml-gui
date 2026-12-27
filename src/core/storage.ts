/**
 * Shared typed browser storage primitives:
 * - `createPrefStore`: safe JSON-backed `localStorage` with change subscribers
 * - `createIdb`: lazy IndexedDB opener + typed transaction helper
 */

export interface PrefStore<T> {
  readonly key: string;
  get(): T;
  set(patch: Partial<T>): T;
  replace(next: T): T;
  reset(): T;
  /** Reads storage again (it was written by something else: a settings file, a reset) and tells everyone. */
  reload(): T;
  subscribe(listener: (value: T) => void): () => void;
}

/** Every store of the page, by the name it is kept under. */
const stores = new Map<string, PrefStore<any>>();

/** Storage changed under the stores: none of them keeps, or later writes back, what it had read. */
export const reloadPrefStores = () => stores.forEach((s) => s.reload());

export function createPrefStore<T extends Record<string, any>>(
  key: string,
  defaults: () => T,
  normalize?: (raw: Partial<T>, base: T) => T,
): PrefStore<T> {
  const listeners = new Set<(value: T) => void>();
  let cache: T | null = null;

  const read = (): T => {
    if (cache) return cache;
    const base = defaults();
    let stored: Partial<T> = {};
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') stored = parsed;
      }
    } catch {
      // storage unavailable or corrupt: fall back to defaults
    }
    cache = normalize ? normalize(stored, base) : { ...base, ...stored };
    return cache;
  };

  const persist = (next: T): T => {
    cache = next;
    try {
      globalThis.localStorage?.setItem(key, JSON.stringify(next));
    } catch {
      // quota or storage disabled: keep in memory
    }
    listeners.forEach((fn) => fn(next));
    return next;
  };

  const store: PrefStore<T> = {
    key,
    get: read,
    set(patch: Partial<T>): T {
      const base = read();
      const merged = { ...base, ...patch };
      return persist(normalize ? normalize(merged, defaults()) : merged);
    },
    replace(next: T): T {
      return persist(normalize ? normalize(next, defaults()) : next);
    },
    reset(): T {
      cache = null;
      try {
        globalThis.localStorage?.removeItem(key);
      } catch {
        // ignore
      }
      const next = defaults();
      cache = next;
      listeners.forEach((fn) => fn(next));
      return next;
    },
    reload(): T {
      cache = null;
      const next = read();
      listeners.forEach((fn) => fn(next));
      return next;
    },
    subscribe(listener: (value: T) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  stores.set(key, store);
  return store;
}

export interface IdbClient {
  tx<T>(storeName: string, mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T>;
  get<T = unknown>(storeName: string, key: IDBValidKey): Promise<T | undefined>;
  put(storeName: string, value: unknown, key?: IDBValidKey): Promise<void>;
  del(storeName: string, key: IDBValidKey): Promise<void>;
  getAll<T = unknown>(storeName: string): Promise<T[]>;
}

export function createIdb(dbName: string, stores: string[], version = 1): IdbClient {
  let dbPromise: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    if (!dbPromise) {
      dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(dbName, version);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const name of stores) {
            if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }).catch((err) => {
        dbPromise = null;
        throw err;
      });
    }
    return dbPromise;
  };

  const tx = async <T>(
    storeName: string,
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest<T> | void,
  ): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const t = db.transaction(storeName, mode);
      const req = fn(t.objectStore(storeName));
      t.oncomplete = () => resolve((req ? req.result : undefined) as T);
      t.onerror = t.onabort = () => reject(t.error || (req && req.error));
    });
  };

  return {
    tx,
    get: <T = unknown>(storeName: string, key: IDBValidKey) =>
      tx<T | undefined>(storeName, 'readonly', (s) => s.get(key)).catch(() => undefined),
    put: (storeName: string, value: unknown, key?: IDBValidKey) =>
      tx<void>(storeName, 'readwrite', (s) => (key !== undefined ? s.put(value, key) : s.put(value)) as unknown as IDBRequest<void>),
    del: (storeName: string, key: IDBValidKey) =>
      tx<void>(storeName, 'readwrite', (s) => s.delete(key) as unknown as IDBRequest<void>),
    getAll: <T = unknown>(storeName: string) =>
      tx<T[]>(storeName, 'readonly', (s) => s.getAll()).catch(() => []),
  };
}
