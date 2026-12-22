/** `%`: the lines of a file holding what was typed, as rows. */
import type { PaletteItem } from '../core/palette';
import { compileQuery, findAll } from '../htmlTools/folderSearch';

/** More than this says "type more", not "scroll". */
export const TEXT_MAX = 400;
const PER_FILE = 60;

export interface TextFile {
  id: string;
  /** The heading over its lines. */
  name: string;
  icon: PaletteItem['icon'];
  text: string;
  open: (line: number) => unknown;
}

export function textRows(files: TextFile[], query: string): PaletteItem[] {
  // As VS Code's "smart case": a capital letter asks for that case.
  const re = compileQuery({ text: query, caseSensitive: /[A-Z]/.test(query), wholeWord: false, regex: false });
  if (!re || !(re instanceof RegExp)) return [];
  const out: PaletteItem[] = [];
  for (let i = 0; i < files.length && out.length < TEXT_MAX; i++) {
    const f = files[i];
    let last = 0;
    findAll(f.text, re, PER_FILE).forEach((hit) => {
      // One row a line, however often it is there.
      if (hit.line === last || out.length >= TEXT_MAX) return;
      last = hit.line;
      const before = hit.before.replace(/^\s+/, '');
      out.push({
        id: `text:${f.id}:${hit.line}`,
        title: before + hit.match + hit.after,
        hit: [before.length, before.length + hit.match.length],
        icon: f.icon,
        group: f.name,
        value: String(hit.line),
        run: () => f.open(hit.line),
      });
    });
  }
  return out;
}
