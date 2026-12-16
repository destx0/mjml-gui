/**
 * What the tools removed from the input and added to the output, for Split.
 *
 * Both sides are cut into words, entities and single punctuation marks, and
 * spacing is ignored, so Minify's reflowing doesn't paint everything; what's
 * left is real change: dropped CSS rules and comments, `&nbsp;` between the
 * last words, `…` turned into `&hellip;`. A plain Myers diff over the tokens,
 * with a cap so a huge rewrite gives up quietly instead of stalling.
 */

export interface DiffRange {
  /** Character offsets, end exclusive. */
  start: number;
  end: number;
}

export interface SplitDiff {
  /** In the input: what the output no longer has. */
  removed: DiffRange[];
  /** In the output: what the input didn't have. */
  added: DiffRange[];
}

const TOKEN_RE = /&#?[a-z0-9]+;|[a-z0-9_]+|[^\sa-z0-9_]/gi;

interface Tokens {
  ids: Int32Array;
  starts: Int32Array;
  ends: Int32Array;
}

function tokenize(text: string, intern: Map<string, number>): Tokens {
  const ids: number[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  TOKEN_RE.lastIndex = 0;
  for (let m = TOKEN_RE.exec(text); m; m = TOKEN_RE.exec(text)) {
    let id = intern.get(m[0]);
    if (id === undefined) intern.set(m[0], (id = intern.size));
    ids.push(id);
    starts.push(m.index);
    ends.push(m.index + m[0].length);
  }
  return { ids: Int32Array.from(ids), starts: Int32Array.from(starts), ends: Int32Array.from(ends) };
}

/**
 * Myers' diff of a[lo..] and b[lo..] (common ends already trimmed). Marks
 * deleted a-indices and inserted b-indices; false when it needs more than
 * maxD edits.
 */
function myers(a: Int32Array, b: Int32Array, aLo: number, aHi: number, bLo: number, bHi: number, maxD: number, delA: Uint8Array, insB: Uint8Array): boolean {
  const n = aHi - aLo;
  const m = bHi - bLo;
  const max = n + m;
  if (!max) return true;
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= Math.min(max, maxD); d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[aLo + x] === b[bLo + y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
    if (found >= 0) break;
  }
  if (found < 0) return false;
  // Walk back through the snapshots (each holds k in [-d-1, d+1] of the round before d).
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const snap = trace[d];
    const at = (k: number) => snap[k + d + 1];
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      x--;
      y--;
    }
    if (down) insB[bLo + prevY] = 1;
    else delA[aLo + prevX] = 1;
    x = prevX;
    y = prevY;
  }
  return true;
}

/**
 * A run of changes can often slide along equal tokens and stay correct
 * (`!-- x -->\n<` is the same edit as `<!-- x -->`). Slide each run to where
 * it starts with `<`, or else right after a space, so marks fall on tags and
 * words.
 */
function slide(text: string, t: Tokens, marked: Uint8Array, lt: number | undefined) {
  const n = marked.length;
  for (let i = 0; i < n; i++) {
    if (!marked[i]) continue;
    let j = i;
    while (j + 1 < n && marked[j + 1]) j++;
    const len = j - i + 1;
    let lo = i;
    while (lo > 0 && !marked[lo - 1] && t.ids[lo - 1] === t.ids[lo + len - 1]) lo--;
    let hi = i;
    while (hi + len < n && !marked[hi + len] && t.ids[hi + len] === t.ids[hi]) hi++;
    if (lo !== hi) {
      const score = (s: number) => (t.ids[s] === lt ? 2 : s === 0 || /\s/.test(text[t.starts[s] - 1] || '') ? 1 : 0);
      let best = i;
      for (let s = lo; s <= hi; s++) if (score(s) > score(best)) best = s;
      if (best !== i) {
        marked.fill(0, i, j + 1);
        marked.fill(1, best, best + len);
      }
      j = Math.max(j, best + len - 1);
    }
    i = j;
  }
}

/** Marked tokens as ranges; neighbours separated only by spacing join up. */
function toRanges(text: string, t: Tokens, marked: Uint8Array): DiffRange[] {
  const out: DiffRange[] = [];
  for (let i = 0; i < marked.length; i++) {
    if (!marked[i]) continue;
    const last = out[out.length - 1];
    if (last && !text.slice(last.end, t.starts[i]).trim()) last.end = t.ends[i];
    else out.push({ start: t.starts[i], end: t.ends[i] });
  }
  return out;
}

/** The diff, or null when the two are too different to mark usefully. */
export function diffForSplit(input: string, output: string, maxEdits = 2500): SplitDiff | null {
  const intern = new Map<string, number>();
  const a = tokenize(input, intern);
  const b = tokenize(output, intern);
  let lo = 0;
  let aHi = a.ids.length;
  let bHi = b.ids.length;
  while (lo < aHi && lo < bHi && a.ids[lo] === b.ids[lo]) lo++;
  while (aHi > lo && bHi > lo && a.ids[aHi - 1] === b.ids[bHi - 1]) {
    aHi--;
    bHi--;
  }
  const delA = new Uint8Array(a.ids.length);
  const insB = new Uint8Array(b.ids.length);
  if (!myers(a.ids, b.ids, lo, aHi, lo, bHi, maxEdits, delA, insB)) return null;
  slide(input, a, delA, intern.get('<'));
  slide(output, b, insB, intern.get('<'));
  return { removed: toRanges(input, a, delA), added: toRanges(output, b, insB) };
}
