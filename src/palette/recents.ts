/** What was run and opened last, and the last search (per browser). */
import { createPrefStore } from '../core/storage';

export const RECENTS_KEY = 'mahmail.palette';
const MAX = 60;

const store = createPrefStore<{ ids: string[]; last: string }>(
  RECENTS_KEY,
  () => ({ ids: [], last: '' }),
  (raw, base) => ({
    ids: Array.isArray(raw.ids) ? raw.ids.filter((x) => typeof x === 'string').slice(0, MAX) : base.ids,
    last: typeof raw.last === 'string' ? raw.last : '',
  }),
);

export const recentIds = () => store.get().ids;
export const lastSearch = () => store.get().last;
export const rememberSearch = (text: string) => text.trim() && void store.set({ last: text });

export function rememberUse(id: string) {
  store.set({ ids: [id].concat(recentIds().filter((x) => x !== id)).slice(0, MAX) });
}
