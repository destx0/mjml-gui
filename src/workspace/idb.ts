/**
 * Tiny IndexedDB key-value store. Holds what must survive a reload but isn't
 * user content: the workspace folder handle and per-browser settings (the
 * folder's absolute path for "Open in VS Code", last project…).
 */
import { createIdb } from '../core/storage';

const STORE = 'kv';
const idb = createIdb('mjml-workspace', [STORE], 1);

export const kvGet = <T = any>(key: string) => idb.get<T>(STORE, key);
export const kvSet = (key: string, value: any) => idb.put(STORE, value, key);
export const kvDel = (key: string) => idb.del(STORE, key);
