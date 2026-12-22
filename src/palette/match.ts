/**
 * How well a row fits what was typed. Every word must be found: at a word's
 * start (best), inside it, or as scattered letters in order ("svv" finds
 * "Save version"). The title counts most, then the category, then keywords
 * and details. `marks` are the title's matched ranges, to show.
 */
export interface Match {
  score: number;
  marks: [number, number][];
}

const isBoundary = (text: string, i: number) => {
  if (i <= 0) return true;
  const prev = text[i - 1];
  const ch = text[i];
  if (/[\s/\\\-_.:·,()[\]{}#@›"'“”]/.test(prev)) return true;
  return prev === prev.toLowerCase() && prev !== prev.toUpperCase() && ch !== ch.toLowerCase();
};

/** One word in one text; null when it isn't there. */
function wordIn(word: string, text: string, lower: string): Match | null {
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
    if (!best || score > best.score) best = { score, marks: [[at, at + word.length]] };
    if (at === 0) break;
  }
  if (best) return best;
  if (word.length < 2) return null;

  // Scattered: greedily, taking word starts over letters in the middle.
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
  if (score < word.length * 4.4 || span > word.length * 7 + 12) return null;
  return { score: Math.min(52, score), marks };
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

const lowered: Record<string, string> = {};
let loweredCount = 0;
const lower = (s: string) => {
  const hit = lowered[s];
  if (hit !== undefined) return hit;
  if (++loweredCount > 6000) {
    Object.keys(lowered).forEach((k) => delete lowered[k]);
    loweredCount = 0;
  }
  return (lowered[s] = s.toLowerCase());
};

export const wordsOf = (query: string) => query.toLowerCase().trim().split(/\s+/).filter(Boolean);

export function match(words: string[], f: Fields): Match | null {
  let score = 0;
  let marks: [number, number][] = [];
  let inTitle = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const t = wordIn(w, f.title, lower(f.title));
    const c = f.category ? wordIn(w, f.category, lower(f.category)) : null;
    // Paths and keywords: written out only (scattered letters fit any long text).
    const d = f.detail && lower(f.detail).indexOf(w) >= 0 ? wordIn(w, f.detail, lower(f.detail)) : null;
    const k = f.keywords && lower(f.keywords).indexOf(w) >= 0 ? wordIn(w, f.keywords, lower(f.keywords)) : null;
    const options: [number, Match | null, boolean][] = [[t ? t.score : 0, t, true], [c ? c.score * 0.62 : 0, c, false], [d ? d.score * 0.5 : 0, d, false], [k ? k.score * 0.42 : 0, k, false]];
    const best = options.reduce((a, b) => (b[0] > a[0] ? b : a));
    if (!best[1]) return null;
    score += best[0];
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
  return { score, marks: merge(marks) };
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
