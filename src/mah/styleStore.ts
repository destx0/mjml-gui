/** Compiled stylesheets kept between visits, in IndexedDB. For whoever compiles them (`compile.worker.ts`), and for the page to read. */
import { createIdb } from '../core/storage';
import { addStyles, stylesToKeep } from './styles';

/** Bump when the compile options or the output format change. */
const VERSION = 2;
const STORE = 'css';
const idb = createIdb('mahmail-styles', [STORE], 1);

let reading: Promise<void> | null = null;
/** Puts what was kept in the cache, once. */
export const readKeptStyles = (): Promise<void> =>
  (reading ??= idb.get<{ v: number; styles: Parameters<typeof addStyles>[0] }>(STORE, 'all').then((kept) => {
    if (kept?.v === VERSION && Array.isArray(kept.styles)) addStyles(kept.styles);
  }));

let timer: ReturnType<typeof setTimeout> | null = null;
/** Keeps what is compiled now, in a moment. */
export function keepStyles(): void {
  timer ??= setTimeout(() => {
    timer = null;
    // Full or switched off: compiled again next time.
    void idb.put(STORE, { v: VERSION, styles: stylesToKeep() }, 'all').catch(() => undefined);
  }, 300);
}

export const clearKeptStyles = (): Promise<void> => idb.del(STORE, 'all').catch(() => undefined);
