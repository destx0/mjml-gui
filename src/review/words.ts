/** Finds what a comment is about by its words: in the code as written, or among elements. Test data and inboxes change a word here and there. */

const WORD = /[\p{L}\p{N}]+/gu;
export const wordsOf = (s: string): string[] => s.toLowerCase().match(WORD) ?? [];

const BETWEEN = '(?:<[^>]*>|&#?\\w+;|[^\\p{L}\\p{N}<]){1,40}?';

/** Where in `src` the longest run of the quote's words stands; -1: nowhere. */
export function findInSource(src: string, quote: string): { at: number; end: number } | null {
  const words = wordsOf(quote).slice(0, 24);
  if (!words.length) return null;
  const body = Math.max(0, src.search(/<body\b/i));
  const text = src.slice(body);
  for (let n = words.length; n > 0; n = n > 6 ? Math.floor(n * 0.7) : n - 1) {
    // One word alone only when that is all there was, or it is a long one.
    for (let i = 0; i + n <= words.length; i++) {
      const run = words.slice(i, i + n);
      if (n === 1 && words.length > 1 && run[0].length < 7) continue;
      const m = new RegExp(`(?<![\\p{L}\\p{N}])${run.join(BETWEEN)}(?![\\p{L}\\p{N}])`, 'iu').exec(text);
      if (m) return { at: body + m.index, end: body + m.index + m[0].length };
    }
  }
  return null;
}

/** The candidate that says it best: the same words, else most of them; of two alike the later (the inner) one. */
export function bestOf<T>(quote: string, items: { item: T; text: string }[]): T | null {
  const want = wordsOf(quote);
  if (!want.length) return null;
  const set = new Set(want);
  let best: T | null = null;
  let score = 0.5;
  for (const { item, text } of items) {
    const has = wordsOf(text);
    if (!has.length) continue;
    const own = new Set(has);
    let both = 0;
    set.forEach((w) => own.has(w) && both++);
    const s = both / (set.size + own.size - both);
    if (s >= score) {
      best = item;
      score = s;
    }
  }
  return best;
}
