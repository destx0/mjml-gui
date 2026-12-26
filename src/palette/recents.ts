/** What was run and opened last, the last search, and the favourites (per browser). */
import { createPrefStore } from '../core/storage';

export const RECENTS_KEY = 'mahmail.palette';
const MAX = 60;

const store = createPrefStore<{ ids: string[]; last: string; favs: string[] }>(
  RECENTS_KEY,
  () => ({ ids: [], last: '', favs: [] }),
  (raw, base) => ({
    ids: Array.isArray(raw.ids) ? raw.ids.filter((x) => typeof x === 'string').slice(0, MAX) : base.ids,
    favs: Array.isArray(raw.favs) ? raw.favs.filter((x) => typeof x === 'string').slice(0, MAX) : base.favs,
    last: typeof raw.last === 'string' ? raw.last : '',
  }),
);

export const recentIds = () => store.get().ids;
export const lastSearch = () => store.get().last;
export const rememberSearch = (text: string) => text.trim() && void store.set({ last: text });

export function rememberUse(id: string) {
  store.set({ ids: [id].concat(recentIds().filter((x) => x !== id)).slice(0, MAX) });
}

/** Kept on top of the palette, in the order they were starred. */
export const favouriteIds = () => store.get().favs;
export const isFavourite = (id: string) => favouriteIds().includes(id);
export const toggleFavourite = (id: string) => void store.set({ favs: isFavourite(id) ? favouriteIds().filter((x) => x !== id) : [...favouriteIds(), id].slice(-MAX) });
/** One up or down among them. */
export function moveFavourite(id: string, by: 1 | -1, among: string[] = favouriteIds()) {
  const other = among[among.indexOf(id) + by];
  if (!other || !isFavourite(id)) return false;
  store.set({ favs: favouriteIds().map((x) => (x === id ? other : x === other ? id : x)) });
  return true;
}
