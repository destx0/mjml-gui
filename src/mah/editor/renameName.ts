/** Renaming a component, a prop or a class in every file of the project, as one undo step. */
import type { Editor } from 'grapesjs';
import { type Files, type ProjectName, isStyles, renameEverywhere, renameProblem, usesOfName } from '../../codeEditor/nameUses';
import { getLibraryActions } from '../../library/context';
import { ensureSass, loadMahSource, updateMahFiles } from '.';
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

export const nameLabel = (n: Pick<ProjectName, 'kind' | 'name'>): string => (n.kind === 'component' ? `<${n.name}>` : n.kind === 'class' ? `.${n.name}` : n.name);
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Resolves with why it can't be done; '' when the user said no; undefined when it is done. */
export async function renameName(editor: Editor, from: ProjectName, to: string): Promise<string | undefined> {
  if (to === from.name) return '';
  const files = projectFiles(editor);
  const problem = renameProblem(files, from, to);
  if (problem) return problem;
  const changes = renameEverywhere(files, from, to);
  const lib = getLibraryActions(editor);
  const { confirm, toast } = await import('../../workspace/ui/kit');
  const ofLibrary = Object.keys(changes).filter((p) => p.startsWith('library/'));
  if (ofLibrary.length && !(await confirm('Rename it in the shared library too?', `${ofLibrary.map((p) => p.replace('library/', '')).join(', ')} ${ofLibrary.length === 1 ? 'is' : 'are'} shared: other projects that use ${nameLabel(from)} lose its rules until they are changed too.`, 'Rename for all projects', true))) return '';
  if (Object.keys(changes).some(isStyles)) await ensureSass();
  const state = getMahState(editor);
  // Asked for a while ago: the email may be another one by now.
  if (!state || files[state.path] === undefined || readMah(editor) !== files[state.path]) return 'The email changed meanwhile: try again';
  const { path } = state;
  state.files[path] = files[path];
  const all = { ...changes };
  ofLibrary.forEach((p) => lib?.isShared?.(p.replace('library/', '')) && (all[p.replace('library/', '')] = changes[p]));
  const um = editor.UndoManager as any;
  um.group(() => {
    saveFiles(editor, state, all);
    if (changes[path] !== undefined) loadMahSource(editor, { path, src: changes[path]!, files: state.files, again: true });
    else um.skip(() => updateMahFiles(editor, state.files));
  });
  editor.trigger('update');
  const uses = usesOfName(files, from);
  toast(`Renamed ${nameLabel(from)} to ${nameLabel({ ...from, name: to })}: ${count(uses.length, 'place')} in ${count(new Set(uses.map((u) => u.path)).size, 'file')}`, { kind: 'done', action: 'Undo', onAction: () => editor.UndoManager.undo() });
  return undefined;
}
