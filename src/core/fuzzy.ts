/**
 * Fuzzy search, the same in every search field of the app: how well a row fits
 * what was typed. Every word must be found: at a word's start (best), inside
 * it, as scattered letters in order ("svv" finds "Save version"), or with a
 * slip of the finger ("buton", "pading", "heigth"). The title counts most, then
 * the category, then keywords and details. `marks` are the title's matched
 * ranges, to show. A list to choose from goes through `best`; `keep` is for
 * lists that stay in their own order. Both forgive only when nothing in the
 * list is written as typed.
 */
export interface Match {
  score: number;
  marks: [number, number][];
  /** A slip was forgiven: only worth showing when nothing is written so. */
  slip?: true;
  /** How closely it was found: every word starts one (none), some are inside one (1), or their letters are apart or slipped (2). */
  far?: 1 | 2;
  /** Every word is in the title. */
  named?: true;
}

const isBoundary = (text: string, i: number) => {
  if (i <= 0) return true;
  const prev = text[i - 1];
  const ch = text[i];
  if (/[\s/\\\-_.:·,()[\]{}#@›"'“”]/.test(prev)) return true;
  return prev === prev.toLowerCase() && prev !== prev.toUpperCase() && ch !== ch.toLowerCase();
};

/** One word in one text; null when it isn't there. `exact`: only as it is written. */
function wordIn(word: string, text: string, lower: string, exact = false): Match | null {
  if (!word) return { score: 0, marks: [] };
  // Written out: the best place it starts at.
  let best: Match | null = null;
  for (let at = lower.indexOf(word); at >= 0; at = lower.indexOf(word, at + 1)) {
    const start = isBoundary(text, at);
    const whole = at + word.length >= lower.length || isBoundary(text, at + word.length) || !/[a-z0-9]/.test(lower[at + word.length]);
    let score = 60 + Math.min(24, word.length * 3);
    if (at === 0) score += 34;
    else if (start) score += 24;
    if (start && whole) score += 14;
    score -= Math.min(10, at / 6);
    if (!best || score > best.score) best = { score, marks: [[at, at + word.length]], ...(!start && { far: 1 as const }) };
    if (at === 0) break;
  }
  if (best) return best;
  if (exact || word.length < 2) return null;
  return inParts(word, text, lower) || scattered(word, text, lower) || slipped(word, text, lower);
}

/** "border-raduis": each part on its own. */
function inParts(word: string, text: string, lower: string): Match | null {
  const parts = word.split(/[-_]+/).filter(Boolean);
  if (parts.length < 2) return null;
  const found = parts.map((p) => wordIn(p, text, lower));
  if (!found.every((m) => m !== null)) return null;
  return { score: Math.min(52, found.reduce((sum, m) => sum + m.score, 0) / parts.length), marks: merge(found.flatMap((m) => m.marks)), slip: true, far: 2 };
}

function scattered(word: string, text: string, lower: string): Match | null {
  // Greedily, taking word starts over letters in the middle.
  const marks: [number, number][] = [];
  let score = 0;
  let from = 0;
  let run = 0;
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    let at = lower.indexOf(ch, from);
    if (at < 0) return null;
    if (at !== from || i === 0) {
      // A later word start is a better place than a letter in the middle.
      for (let j = at; j >= 0; j = lower.indexOf(ch, j + 1)) {
        if (isBoundary(text, j)) {
          // …unless the rest no longer fits after it.
          if (fits(word, i + 1, lower, j + 1)) at = j;
          break;
        }
      }
    }
    const joined = marks.length > 0 && marks[marks.length - 1][1] === at;
    run = joined ? run + 1 : 0;
    score += joined ? 7 + Math.min(run, 3) : isBoundary(text, at) ? 9 : 1;
    if (joined) marks[marks.length - 1][1] = at + 1;
    else marks.push([at, at + 1]);
    from = at + 1;
  }
  // Letters flung all over the text aren't a match anyone meant.
  const span = marks[marks.length - 1][1] - marks[0][0];
  if (span > word.length * 7 + 12) return null;
  if (score < word.length * 4.4) {
    // One word without its vowels ("dvdr") is, when nothing else is meant.
    const [first, last] = [marks[0][0], marks[marks.length - 1][1]];
    const oneWord = word.length > 2 && isBoundary(text, first) && !/[^\p{L}]/u.test(text.slice(first, last));
    if (!oneWord || span > word.length * 2) return null;
    return { score, marks, slip: true, far: 2 };
  }
  return { score: Math.min(52, score), marks, far: 2 };
}

/** Letters or numbers of any alphabet, together. */
const WORD = /[\p{L}\p{N}]+/gu;

/**
 * How many slips turn `typed` into the start of `word`: a letter missing, too
 * many, wrong, or two swapped. More than `max`: Infinity.
 */
function slips(typed: string, word: string, max: number): { slips: number; length: number } {
  const n = word.length;
  let before: number[] = [];
  let row = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j <= n; j++) {
      const same = typed[i - 1] === word[j - 1];
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    if (Math.min(...next) > max) return { slips: Infinity, length: 0 };
    before = row;
    row = next;
  }
  // As far into the word as was typed: "pading-t" is on its way to "padding-top".
  let length = 0;
  row.forEach((s, j) => s <= row[length] && (length = j));
  return { slips: row[length] <= max ? row[length] : Infinity, length };
}

/** One slip from four letters on, two from eight; the first letter is nearly always right. */
function slipped(word: string, text: string, lower: string): Match | null {
  if (word.length < 4 || /\d/.test(word)) return null;
  const max = word.length < 8 ? 1 : 2;
  let best: Match | null = null;
  for (const m of lower.matchAll(WORD)) {
    // In "PaddingTop" each part is a word too.
    const starts = [0, ...Array.from(m[0], (_, i) => i).slice(1).filter((i) => isBoundary(text, m.index + i))];
    for (const s of starts) {
      const rest = m[0].slice(s);
      if (rest[0] !== word[0] && !(rest[1] === word[0] && rest[0] === word[1])) continue;
      if (rest.length < word.length - max) continue;
      const got = slips(word, rest.slice(0, word.length + max), max);
      if (got.slips === Infinity) continue;
      const at = m.index + s;
      const score = 44 - got.slips * 10 + (got.length === rest.length ? 6 : 0) - Math.min(6, at / 8);
      if (!best || score > best.score) best = { score, marks: [[at, at + got.length]], slip: true, far: 2 };
    }
  }
  return best;
}

function fits(word: string, i: number, lower: string, from: number) {
  for (let at = from; i < word.length; i++) {
    at = lower.indexOf(word[i], at);
    if (at < 0) return false;
    at++;
  }
  return true;
}

export interface Fields {
  title: string;
  category?: string;
  detail?: string;
  keywords?: string;
}

/** Small letters without accents ("Général" is found by "general"), as long as the text itself, so marks fit. */
const plain = (s: string): string => {
  const low = s.toLowerCase();
  if (low.length !== s.length || !/[\u0080-\uffff]/.test(low)) return low;
  return Array.from(low, (ch) => {
    const base = ch.normalize('NFD').replace(/\p{M}/gu, '');
    return base.length === ch.length ? base : ch;
  }).join('');
};

const lowered: Record<string, string> = {};
let loweredCount = 0;
const lower = (s: string) => {
  const hit = lowered[s];
  if (hit !== undefined) return hit;
  if (++loweredCount > 6000) {
    Object.keys(lowered).forEach((k) => delete lowered[k]);
    loweredCount = 0;
  }
  return (lowered[s] = plain(s));
};

export const wordsOf = (query: string) => plain(query).trim().split(/\s+/).filter(Boolean);

const inLong = (word: string, text: string, slip: boolean): Match | null => {
  const low = lower(text);
  return low.includes(word) ? wordIn(word, text, low) : slip ? slipped(word, text, low) : null;
};

/** Longer than this, some letters of any word are in it in order. */
const SHORT = 60;

/** Is every word (`wordsOf`) in the text? `loose`: a slip in a word is forgiven, and in a short text letters left out. */
export const says = (words: string[], text: string, loose = false): boolean => {
  const low = lower(text);
  return words.every((w) => low.includes(w) || (loose && !!(slipped(w, text, low) || (text.length <= SHORT && w.length > 1 && scattered(w, text, low)))));
};

/** The items with every word of `query`, in their own order; when none is written so, those a slip away. */
export function keep<T>(items: T[], query: string, textOf: (item: T) => string | Fields): T[] {
  return find(items, query, textOf).map((f) => f.item);
}

/** The items with every word of `query`, best first. `starts`: words are looked for where words start, inside one ("round" in "background") only when that finds nothing. */
export function best<T>(items: T[], query: string, textOf: (item: T) => string | Fields, { starts = false } = {}): T[] {
  return find(items, query, textOf, starts)
    .sort((a, b) => b.match.score - a.match.score || a.at - b.at)
    .map((f) => f.item);
}

function find<T>(items: T[], query: string, textOf: (item: T) => string | Fields, starts = false): { item: T; match: Match; at: number }[] {
  const words = wordsOf(query);
  if (!words.length) return items.map((item, at) => ({ item, at, match: { score: 0, marks: [] } }));
  const fields = items.map((item) => {
    const t = textOf(item);
    return typeof t !== 'string' ? t : t.length <= SHORT ? { title: t } : { title: '', detail: t };
  });
  const pass = (exact: boolean) =>
    items.flatMap((item, at) => {
      const m = match(words, fields[at], exact);
      return m ? [{ item, at, match: m }] : [];
    });
  const found = pass(true);
  if (!found.length) {
    // A name that nearly fits is what was meant, not a hidden word that nearly does.
    const near = pass(false);
    const named = near.filter((f) => f.match.named);
    return named.length ? named : near;
  }
  const sure = starts ? found.filter((f) => !f.match.far) : [];
  return sure.length ? sure : found;
}

export function match(words: string[], f: Fields, exact = false): Match | null {
  let score = 0;
  let marks: [number, number][] = [];
  let inTitle = 0;
  let slip = false;
  let far = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const t = wordIn(w, f.title, lower(f.title), exact);
    const c = f.category ? wordIn(w, f.category, lower(f.category), exact) : null;
    // Paths and keywords: no scattered letters (they fit any long text), and slips only where nothing better was found.
    const d = f.detail ? inLong(w, f.detail, !exact && !t && !c) : null;
    // A few letters inside a keyword say nothing: "hr" isn't "three".
    const inWords = f.keywords ? inLong(w, f.keywords, !exact && !t && !c) : null;
    const k = inWords?.far === 1 && w.length < 4 ? null : inWords;
    const options: [number, Match | null, boolean][] = [[t ? t.score : 0, t, true], [c ? c.score * 0.62 : 0, c, false], [d ? d.score * 0.5 : 0, d, false], [k ? k.score * 0.42 : 0, k, false]];
    const best = options.reduce((a, b) => (b[0] > a[0] ? b : a));
    if (!best[1]) return null;
    score += best[0];
    slip ||= !!best[1].slip;
    // Where it scores best, or anywhere it starts a word.
    far = Math.max(far, options.some(([, m]) => m && !m.far) ? 0 : best[1].far ?? 0);
    if (best[2]) {
      inTitle++;
      marks = marks.concat(best[1].marks);
    }
  }
  if (!words.length) return { score: 0, marks: [] };
  // The whole query as the title starts, or is.
  const all = words.join(' ');
  const title = lower(f.title);
  if (title === all) score += 60;
  else if (title.indexOf(all) === 0) score += 26;
  else if (words.length > 1 && title.indexOf(all) > 0) score += 14;
  if (inTitle === words.length) score += 8;
  // Of two equal ones, the shorter says it more exactly.
  score -= Math.min(12, f.title.length / 9);
  return { score, marks: merge(marks), ...(inTitle === words.length && { named: true as const }), ...(slip && { slip: true as const }), ...(far && { far: far as 1 | 2 }) };
}

function merge(marks: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  marks
    .slice()
    .sort((a, b) => a[0] - b[0])
    .forEach((m) => {
      const last = out[out.length - 1];
      if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
      else out.push([m[0], m[1]]);
    });
  return out;
}

/** `text` cut at the marks: [part, marked]. */
export function pieces(text: string, marks: [number, number][]): [string, boolean][] {
  const out: [string, boolean][] = [];
  let at = 0;
  marks.forEach(([a, b]) => {
    if (a > at) out.push([text.slice(at, a), false]);
    out.push([text.slice(a, b), true]);
    at = b;
  });
  if (at < text.length) out.push([text.slice(at), false]);
  return out;
}
