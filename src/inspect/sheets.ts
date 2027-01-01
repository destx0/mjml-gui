/** Stylesheets as rules that know where they are written, so that each can be shown and changed there. */
import { parseDecls, scanCssRules } from '../htmlTools/devtools/sourcePatch';
import type { IDecl, IRule, Place } from './types';

/** A stretch of CSS as it is written: `css` begins `base` into the file `path` ('' is the email itself). */
export interface Sheet {
  path: string;
  css: string;
  base: number;
  /** The `@media` its `@import` asks for. */
  media?: string[];
}

export const plainSheet = (path: string, css: string, base = 0, media: string[] = []): Sheet => ({ path, css, base, media });

const lineStarts = (text: string): number[] => {
  const out = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) out.push(i + 1);
  return out;
};
/** The last of `sorted` that isn't after `at`. */
function lastUpTo<T>(sorted: T[], at: number, of: (x: T) => number): number {
  let [lo, hi] = [0, sorted.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    of(sorted[mid]) <= at ? (lo = mid + 1) : (hi = mid);
  }
  return lo - 1;
}

/** The declarations of a block, their offsets `base` further. Velocity and notes between them are left out. */
export function readDecls(body: string, base = 0): IDecl[] {
  return parseDecls(body)
    .filter((d) => !d.opaque)
    .map((d) => ({ name: d.name, value: d.value.trim(), important: d.important, off: d.disabled, at: { start: base + d.start, end: base + d.end, valueStart: base + d.valueStart, valueEnd: base + d.valueEnd } }));
}

/** `final`: a value as the email gets it (custom properties written out). */
export function readRules(sheets: Sheet[], file: (path: string) => string, final: (value: string) => string = (v) => v): IRule[] {
  const out: IRule[] = [];
  const seen = new Map<string, number>();
  const lines = new Map<string, number[]>();
  const place = (path: string, start: number, end: number): Place => {
    if (!lines.has(path)) lines.set(path, lineStarts(file(path)));
    return { path, start, end, line: lastUpTo(lines.get(path)!, start, (x) => x) + 1 };
  };
  for (const { path, css, base, media = [] } of sheets)
    for (const r of scanCssRules(css)) {
      const selector = r.selector.replace(/\s+/g, ' ');
      const medias = [...media, ...r.media];
      const id = `${path}|${medias.join('|')}|${r.selector}`;
      const nth = seen.get(id) || 0;
      seen.set(id, nth + 1);
      const block = { start: base + r.declStart, end: base + r.declEnd, path };
      const head = Math.max(0, css.slice(0, r.declStart - 1).lastIndexOf(r.selector.split('\n')[0]));
      const decls = readDecls(css.slice(r.declStart, r.declEnd), block.start);
      decls.forEach((d) => d.off || (d.final = final(d.value)));
      out.push({ key: `${id}|${nth}`, selector, media: medias, decls, order: out.length, block, place: place(path, base + head, block.end + 1) });
    }
  return out;
}
