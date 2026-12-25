/** What changed between two texts, line by line (Myers' shortest edit). */

/** Lines `was`…`wasEnd` of the old text became `now`…`nowEnd` of the new one (0-based, the end not in it). */
export interface LineChange {
  was: number;
  wasEnd: number;
  now: number;
  nowEnd: number;
}

/** More edits than this, and what lies between the first and last change is one change. */
const MAX_EDITS = 1200;

export const splitLines = (text: string) => text.split(/\r\n|\r|\n/);

export function lineChanges(old: string[], now: string[]): LineChange[] {
  let start = 0;
  while (start < old.length && start < now.length && old[start] === now[start]) start++;
  let a = old.length;
  let b = now.length;
  while (a > start && b > start && old[a - 1] === now[b - 1]) {
    a--;
    b--;
  }
  const n = a - start;
  const m = b - start;
  if (!n && !m) return [];
  const whole = [{ was: start, wasEnd: a, now: start, nowEnd: b }];
  if (!n || !m) return whole;

  const max = Math.min(n + m, MAX_EDITS);
  const v = new Int32Array(2 * max + 2);
  const trace: Int32Array[] = [];
  let found = -1;
  search: for (let d = 0; d <= max; d++) {
    trace.push(v.slice(max - d, max + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[max + k - 1] < v[max + k + 1]) ? v[max + k + 1] : v[max + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && old[start + x] === now[start + y]) {
        x++;
        y++;
      }
      v[max + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break search;
      }
    }
  }
  if (found < 0) return whole;

  // Back from the end: one line taken out or put in per step.
  const out: LineChange[] = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const row = trace[d];
    const at = (k: number) => row[d + k];
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const px = down ? at(k + 1) : at(k - 1);
    const py = px - (down ? k + 1 : k - 1);
    const step = { was: start + px, wasEnd: start + px + (down ? 0 : 1), now: start + py, nowEnd: start + py + (down ? 1 : 0) };
    const next = out[out.length - 1];
    if (next && next.was === step.wasEnd && next.now === step.nowEnd) {
      next.was = step.was;
      next.now = step.now;
    } else out.push(step);
    x = px;
    y = py;
  }
  return out.reverse();
}
