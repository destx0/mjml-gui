/** Changes to several files of the project, the open email among them, as one undo step. */
import type { Editor } from 'grapesjs';
import { type Files, isStyles } from '../../codeEditor/nameUses';
import { getLibraryActions } from '../../library/context';
import { loadMahSource, prepareDocStyles, updateMahFiles } from '.';
import { saveFiles } from './fileSteps';
import { readMah } from './source';
import { getMahState } from './state';

/** The project's files, each once, the open one as it is on the canvas. */
export function projectFiles(editor: Editor): Files {
  const state = getMahState(editor);
  if (!state) return {};
  const lib = getLibraryActions(editor);
  const out: Files = {};
  Object.keys(state.files).forEach((path) => (path.startsWith('library/') || !lib?.isShared?.(path)) && (out[path] = state.files[path]));
  out[state.path] = readMah(editor);
  return out;
}

/** `files`: what `changes` was made from. Resolves with why it can't be done; undefined when it is done. */
export async function changeFiles(editor: Editor, files: Files, changes: Record<string, string | undefined>): Promise<string | undefined> {
  const lib = getLibraryActions(editor);
  const open = getMahState(editor);
  const defined = Object.fromEntries(Object.entries(changes).filter((c): c is [string, string] => c[1] !== undefined));
  if (open && Object.keys(changes).some(isStyles)) await prepareDocStyles({ ...open, files: { ...open.files, ...defined } });
  const state = getMahState(editor);
  // Asked for a while ago: the email may be another one by now.
  if (!state || files[state.path] === undefined || readMah(editor) !== files[state.path]) return 'The email changed meanwhile: try again';
  const { path } = state;
  state.files[path] = files[path];
  const all = { ...changes };
  Object.keys(changes).forEach((p) => p.startsWith('library/') && lib?.isShared?.(p.replace('library/', '')) && (all[p.replace('library/', '')] = changes[p]));
  const um = editor.UndoManager as any;
  um.group(() => {
    saveFiles(editor, state, all);
    if (changes[path] !== undefined) loadMahSource(editor, { path, src: changes[path]!, files: state.files, again: true });
    else um.skip(() => updateMahFiles(editor, state.files));
  });
  editor.trigger('update');
  return undefined;
}
