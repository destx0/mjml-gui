/**
 * Two versions of a text that come from the same one, put together (diff3, on
 * top of our own line diff). Changes that touch are one place: as in Git, two
 * sides that changed lines next to each other are asked about, never guessed.
 */
import { type LineChange, lineChanges } from './lineDiff';

/** A stretch of the result: settled, or changed by both sides in different ways. */
export type MergePart = { ok: string[] } | { ours: string[]; base: string[]; theirs: string[] };

const same = (a: string[], b: string[]) => a.length === b.length && a.every((line, i) => line === b[i]);

/** One side, read along the lines of the base. */
function side(base: string[], lines: string[]) {
  const changes = lineChanges(base, lines);
  let i = 0;
  /** This side's line number less the base's, after the changes so far. */
  let shift = 0;
  return {
    peek: (): LineChange | undefined => changes[i],
    take() {
      const c = changes[i++];
      shift = c.nowEnd - c.wasEnd;
      return c;
    },
    /** What it has for the base's lines `from`…`to`, where the first of its changes in there began with `before`. */
    slice: (from: number, to: number, before: number) => lines.slice(from + before, to + shift),
    shift: () => shift,
  };
}

export function mergeLines(base: string[], ours: string[], theirs: string[]): MergePart[] {
  const a = side(base, ours);
  const b = side(base, theirs);
  const out: MergePart[] = [];
  const settle = (lines: string[]) => {
    const last = out[out.length - 1];
    if (!lines.length) return;
    if (last && 'ok' in last) for (const line of lines) last.ok.push(line);
    else out.push({ ok: [...lines] });
  };
  let at = 0;
  for (;;) {
    const from = Math.min(a.peek()?.was ?? Infinity, b.peek()?.was ?? Infinity);
    if (from === Infinity) break;
    settle(base.slice(at, from));
    const before = [a.shift(), b.shift()];
    let to = from;
    for (let grew = true; grew; ) {
      grew = false;
      for (const s of [a, b]) {
        while (s.peek() && s.peek()!.was <= to) {
          to = Math.max(to, s.take().wasEnd);
          grew = true;
        }
      }
    }
    const was = base.slice(from, to);
    const mine = a.slice(from, to, before[0]);
    const other = b.slice(from, to, before[1]);
    if (same(mine, other) || same(other, was)) settle(mine);
    else if (same(mine, was)) settle(other);
    else out.push({ ours: mine, base: was, theirs: other });
    at = to;
  }
  settle(base.slice(at));
  return out;
}
