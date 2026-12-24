/**
 * Sample values in the test data: a variable nobody gave a value shows one
 * (and the email is drawn with it), but it is never kept as if you wrote it.
 */
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** `now` without the samples still in it. `filled` is `saved` with its samples. */
function strip(now: unknown, saved: unknown, filled: unknown): unknown {
  if (same(now, filled)) return saved;
  if (isObj(now) && isObj(filled)) {
    const out: Obj = {};
    for (const k of Object.keys(now)) {
      const v = Object.hasOwn(filled, k) ? strip(now[k], isObj(saved) ? saved[k] : undefined, filled[k]) : now[k];
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  // A list that is all sample is kept whole once something in it changed.
  if (Array.isArray(now) && Array.isArray(filled) && Array.isArray(saved)) return now.map((v, i) => (i < saved.length ? strip(v, saved[i], filled[i]) : v));
  return now;
}

export const ownValues = (now: Obj, saved: Obj, filled: Obj): Obj => (strip(now, saved, filled) ?? {}) as Obj;

/** Whether the value at `path` is a sample: `saved` has none there. */
export function isSample(saved: unknown, path: (string | number)[]): boolean {
  let at = saved;
  for (const k of path) {
    if (!at || typeof at !== 'object' || !Object.hasOwn(at, k)) return true;
    at = (at as Obj)[k];
  }
  return false;
}
