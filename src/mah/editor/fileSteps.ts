/**
 * Changes to other files of the project as part of an undo step. What the
 * files are is kept with the email's root (`mahFiles`): undo and redo change
 * that, and the files follow.
 */
import type { Editor } from 'grapesjs';
import { getLibraryActions } from '../../library/context';
import { parseMah } from '../parse';
import { applyCanvasCss } from './canvas';
import { splitDocument } from './document';
import type { MahDocState } from './state';

const FILES = 'mahFiles';
/** Null: the file is gone. */
type Files = Record<string, string | null>;

interface Kept {
  /** Files before the first change here (undefined: there was none). */
  before: Map<string, string | undefined>;
  /** What was last written. */
  now: Map<string, string | undefined>;
}
const kept = new WeakMap<MahDocState, Kept>();
const keptOf = (state: MahDocState): Kept => kept.get(state) || kept.set(state, { before: new Map(), now: new Map() }).get(state)!;

/** Change the project's files as part of the current step. */
export function saveFiles(editor: Editor, state: MahDocState, changes: Record<string, string | undefined>): void {
  const root = editor.getWrapper()!;
  const { before } = keptOf(state);
  const next: Files = { ...(root.get(FILES) as Files | undefined) };
  Object.keys(changes).forEach((path) => {
    before.has(path) || before.set(path, state.files[path]);
    next[path] = changes[path] ?? null;
  });
  root.set(FILES, next);
  writeFiles(editor, state);
}

/** Bring the project's files to what the email's root says: after a change here, an undo or a redo. */
export function writeFiles(editor: Editor, state: MahDocState): boolean {
  const { before, now } = keptOf(state);
  const wanted = (editor.getWrapper()?.get(FILES) as Files | undefined) || {};
  let changed = false;
  let styles = false;
  before.forEach((old, path) => {
    const text = path in wanted ? wanted[path] ?? undefined : old;
    if (text === (now.has(path) ? now.get(path) : old)) return;
    now.set(path, text);
    changed = true;
    if (text === undefined) delete state.files[path];
    else state.files[path] = text;
    if (path === state.path) {
      // On the canvas already (and saved from there): what is around it, which undo doesn't know.
      if (text === undefined) return;
      const { prefix, body, bodyBlank, suffix } = splitDocument(parseMah(text, { file: path }).doc.children);
      Object.assign(state, { prefix, body, bodyBlank, suffix });
    } else getLibraryActions(editor)?.saveFile?.(path, text);
    styles ||= !path.endsWith('.mah');
  });
  styles && applyCanvasCss(editor);
  return changed;
}

/** Has this document's history begun? */
export const hasFileSteps = (state: MahDocState): boolean => kept.has(state);

/** Another email: what was changed in the last one is done. */
export function forgetFiles(editor: Editor, state?: MahDocState): void {
  state && kept.set(state, { before: new Map(), now: new Map() });
  const root = editor.getWrapper();
  root?.get(FILES) && (editor.UndoManager as any).skip(() => root.set(FILES, undefined, { silent: true }));
}
