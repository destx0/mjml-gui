/**
 * The files an email's `#parse` and `#include` bring in: the other files of
 * the folder (or those dropped here), as they are open now, unsaved edits
 * included. A file not read yet is read, and the preview drawn again.
 */
import type { Diagnostic } from '../../codeEditor/diagnostics';
import { IncludeFiles, findInclude, includesIn } from '../../templating/includes';
import { hashString } from '../renderCache';
import type { Doc } from './types';

export interface StudioIncludesDeps {
  getDocs: () => Doc[];
  ensureRead: (docs: Doc[]) => Promise<void>;
  /** A file it asked for has been read. */
  changed: () => void;
  isClosed: () => boolean;
}

const pathOf = (d: Doc) => d.path || d.name;

export function createStudioIncludes({ getDocs, ensureRead, changed, isClosed }: StudioIncludesDeps) {
  const reading = new Set<string>();

  const find = (d: Doc | null, name: string): Doc | undefined => {
    const docs = getDocs().filter((x) => x !== d);
    const path = findInclude(name, d ? pathOf(d) : '', docs.map(pathOf));
    return path === undefined ? undefined : docs.find((x) => pathOf(x) === path);
  };

  const filesFor = (d: Doc | null): IncludeFiles => (name) => {
    const hit = find(d, name);
    if (!hit) return undefined;
    if (hit.text !== null) return hit.text;
    if (!reading.has(hit.id)) {
      reading.add(hit.id);
      void ensureRead([hit]).then(() => {
        reading.delete(hit.id);
        if (!isClosed()) changed();
      });
    }
    return undefined;
  };

  /** Every file `text` brings in, and those bring in, read. */
  const ready = async (d: Doc | null, text: string, seen = new Set<string>()): Promise<void> => {
    const docs = includesIn(text).flatMap((i) => (i.path && find(d, i.path)) || []).filter((x) => !seen.has(x.id));
    if (!docs.length) return;
    docs.forEach((x) => seen.add(x.id));
    await ensureRead(docs);
    for (const x of docs) if (x.text) await ready(d, x.text, seen);
  };

  /** Changes when a file it brings in does ('' when it brings in none). */
  const signature = (d: Doc | null, text: string, seen = new Set<string>()): string =>
    includesIn(text)
      .map((i) => {
        const x = i.path ? find(d, i.path) : undefined;
        if (!x || seen.has(x.id)) return i.path ?? '';
        seen.add(x.id);
        return x.text === null ? `${x.id}?` : `${x.id}:${hashString(x.text)}${signature(d, x.text, seen)}`;
      })
      .join('|');

  /** Those that name a file this folder doesn't have. */
  const problems = (d: Doc | null, text: string): Diagnostic[] =>
    includesIn(text)
      .filter((i) => i.path && !find(d, i.path))
      .map((i) => ({ severity: 'warning', message: `“${i.path}” isn’t among the open files: previews show #${i.kind} as code`, start: i.start, end: i.end, source: 'Velocity', code: 'velocity/include' }));

  return { filesFor, ready, signature, problems };
}

export type StudioIncludes = ReturnType<typeof createStudioIncludes>;
