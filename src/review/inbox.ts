/** The reviews that came back, kept in this browser, and which email each review page was made from. */
import { type Review, parseReview } from './types';

export interface Received extends Review {
  /** Comments taken care of. */
  done: string[];
  got: number;
}

export type DeckSource = { kind: 'studio'; doc: string; name: string } | { kind: 'mah'; root?: string; project: string; file: { kind: 'email' | 'component'; name: string } | null };

const KEY = 'mah-reviews';
const DECKS = 'mah-review-decks';
const listeners = new Set<() => void>();

const read = <T>(key: string, or: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) || 'null') as T) ?? or;
  } catch {
    return or;
  }
};
const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
};

export function reviews(): Received[] {
  const all = read<unknown>(KEY, []);
  return (Array.isArray(all) ? all : []).flatMap((o) => {
    const r = parseReview(JSON.stringify(o));
    return r ? [{ ...r, done: Array.isArray(o.done) ? o.done.filter((d: unknown) => typeof d === 'string') : [], got: Number(o.got) || 0 }] : [];
  });
}
/** False: the browser has no room for it. */
const save = (list: Received[]) => {
  const ok = write(KEY, list);
  listeners.forEach((f) => f());
  return ok;
};
export const onReviews = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));

const same = (a: Review, b: Review) => a.deck === b.deck && a.by === b.by;

/** A newer file of the same person takes the place of the older one; what was ticked stays ticked. */
export function addReview(r: Review): boolean {
  const all = reviews();
  const was = all.find((o) => same(o, r));
  if (was && was.at > r.at) return true;
  return save([{ ...r, done: (was?.done ?? []).filter((id) => r.comments.some((c) => c.id === id)), got: Date.now() }, ...all.filter((o) => !same(o, r))].slice(0, 100));
}
export const removeReview = (r: Review) => save(reviews().filter((o) => !same(o, r)));
export const restoreReview = (r: Received) => save([r, ...reviews().filter((o) => !same(o, r))]);
export const setDone = (r: Review, id: string, on: boolean) => save(reviews().map((o) => (same(o, r) ? { ...o, done: on ? [...new Set([...o.done, id])] : o.done.filter((d) => d !== id) } : o)));

/** Comments nobody has ticked yet. */
export const openCount = (list = reviews()) => list.reduce((n, r) => n + r.comments.filter((c) => !r.done.includes(c.id)).length, 0);

export function rememberDeck(id: string, source: DeckSource) {
  const all = read<Record<string, DeckSource>>(DECKS, {});
  write(DECKS, Object.fromEntries([[id, source], ...Object.entries(all)].slice(0, 100)));
}
export const sourceOf = (deck: string): DeckSource | null => read<Record<string, DeckSource>>(DECKS, {})[deck] ?? null;
