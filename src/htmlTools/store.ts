/**
 * Uploaded HTML files and the page's settings, kept in this browser:
 * files in IndexedDB (memory only where it's missing), settings in
 * localStorage.
 */
import { CharOptions, DEFAULT_CHARS, DEFAULT_TOOLS, ToolState } from './toolsInfo';

export interface HtmlFile {
  id: string;
  name: string;
  html: string;
  addedAt: number;
}

const DB_NAME = 'mahmail-html-tools';
const STORE = 'files';
let memory: HtmlFile[] = [];
let dbPromise: Promise<IDBDatabase | null> | undefined;

const openDb = () =>
  (dbPromise =
    dbPromise ||
    new Promise<IDBDatabase | null>((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') return resolve(null);
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.objectStoreNames.contains(STORE) || req.result.createObjectStore(STORE, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = tx.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

/** Newest first. */
export async function loadFiles(): Promise<HtmlFile[]> {
  const db = await openDb();
  if (!db) return [...memory].sort((a, b) => b.addedAt - a.addedAt);
  const all = ((await withStore<HtmlFile[]>('readonly', (s) => s.getAll())) || []) as HtmlFile[];
  return all.sort((a, b) => b.addedAt - a.addedAt);
}

export async function saveFile(file: HtmlFile): Promise<void> {
  memory = [...memory.filter((f) => f.id !== file.id), file];
  await withStore('readwrite', (s) => s.put(file));
}

/**
 * Saves `file` where the stored text is still `base`, all in one transaction;
 * else nothing is written and the stored file comes back.
 */
export async function saveFileOver(file: HtmlFile, base: string): Promise<'saved' | 'failed' | HtmlFile> {
  const changed = (now: HtmlFile | undefined) => !!now && now.html !== base && now.html !== file.html;
  const db = await openDb();
  if (!db) {
    const now = memory.find((f) => f.id === file.id);
    if (changed(now)) return now!;
    memory = [...memory.filter((f) => f.id !== file.id), file];
    return 'saved';
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const read: IDBRequest<HtmlFile | undefined> = store.get(file.id);
      let theirs: HtmlFile | undefined;
      read.onsuccess = () => {
        if (changed(read.result)) theirs = read.result;
        else store.put(file);
      };
      tx.oncomplete = () => resolve(theirs ?? 'saved');
      tx.onerror = tx.onabort = () => resolve('failed');
    } catch {
      resolve('failed');
    }
  });
}

export async function deleteFile(id: string): Promise<void> {
  memory = memory.filter((f) => f.id !== id);
  await withStore('readwrite', (s) => s.delete(id));
}

/** Test seam. */
export function resetMemoryFiles() {
  memory = [];
}

/* ---------- settings ---------- */

export interface PageSettings {
  tools: ToolState;
  /** Fix characters' settings (Studio's Tools). */
  chars: CharOptions;
  /** One client, or every ticked one. */
  view: 'one' | 'all';
  /** The client shown in "one". */
  current: string;
  /** Clients shown in "all" (empty = every client). */
  shown: string[];
  dark: boolean;
}

const KEY = 'mahmail.htmlTools';

/** Only the known switches, and only true/false: stored settings are never trusted blindly. */
const pickBooleans = <T extends object>(stored: unknown, known: T): Partial<T> =>
  stored && typeof stored === 'object' ? (Object.fromEntries(Object.entries(stored).filter(([k, v]) => k in known && typeof v === 'boolean')) as Partial<T>) : {};
/** v2 stores only the tools switched away from their default, so new defaults reach everyone. */
const VERSION = 2;

/** `key`: Final Touch keeps its own. */
export function loadSettings(defaultClient: string, key = KEY): PageSettings {
  let s: Partial<PageSettings> & { v?: number } = {};
  try {
    s = JSON.parse(globalThis.localStorage?.getItem(key) || '{}') || {};
  } catch {
    s = {};
  }
  return {
    // v1 saved every tool: start again from the defaults.
    tools: { ...DEFAULT_TOOLS, ...(s.v === VERSION ? s.tools || {} : {}) },
    chars: { ...DEFAULT_CHARS, ...pickBooleans(s.chars, DEFAULT_CHARS) },
    view: s.view === 'all' ? 'all' : 'one',
    current: typeof s.current === 'string' ? s.current : defaultClient,
    shown: Array.isArray(s.shown) ? s.shown.filter((x) => typeof x === 'string') : [],
    dark: !!s.dark,
  };
}

export function saveSettings(s: PageSettings, key = KEY) {
  try {
    const changed = Object.fromEntries(Object.entries(s.tools).filter(([id, on]) => DEFAULT_TOOLS[id as keyof ToolState] !== on));
    const chars = Object.fromEntries(Object.entries(s.chars || {}).filter(([id, on]) => DEFAULT_CHARS[id as keyof CharOptions] !== on));
    globalThis.localStorage?.setItem(key, JSON.stringify({ ...s, tools: changed, chars, v: VERSION }));
  } catch {
    // private mode: this visit only
  }
}

/** HTML-ish files a drop or the picker may add. */
export const isHtmlFile = (f: { name: string; type?: string }) => /\.(html?|vm)$/i.test(f.name) || f.type === 'text/html';

/** Every file, gone (the Remove all button). */
export async function clearFiles(): Promise<void> {
  memory = [];
  await withStore('readwrite', (s) => s.clear());
}
