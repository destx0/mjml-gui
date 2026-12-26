/** Renaming a component, a prop or a class in every file of the project, as one undo step. */
import type { Editor } from 'grapesjs';
import { type ProjectName, renameEverywhere, renameProblem, usesOfName } from '../../codeEditor/nameUses';
import { changeFiles, projectFiles } from './changeFiles';

export { projectFiles };

export const nameLabel = (n: Pick<ProjectName, 'kind' | 'name'>): string => (n.kind === 'component' ? `<${n.name}>` : n.kind === 'class' ? `.${n.name}` : n.name);
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Resolves with why it can't be done; '' when the user said no; undefined when it is done. */
export async function renameName(editor: Editor, from: ProjectName, to: string): Promise<string | undefined> {
  if (to === from.name) return '';
  const files = projectFiles(editor);
  const problem = renameProblem(files, from, to);
  if (problem) return problem;
  const changes = renameEverywhere(files, from, to);
  const { confirm, toast } = await import('../../workspace/ui/kit');
  const ofLibrary = Object.keys(changes).filter((p) => p.startsWith('library/'));
  if (ofLibrary.length && !(await confirm('Rename it in the shared library too?', `${ofLibrary.map((p) => p.replace('library/', '')).join(', ')} ${ofLibrary.length === 1 ? 'is' : 'are'} shared: other projects that use ${nameLabel(from)} lose its rules until they are changed too.`, 'Rename for all projects', true))) return '';
  const failed = await changeFiles(editor, files, changes);
  if (failed) return failed;
  const uses = usesOfName(files, from);
  toast(`Renamed ${nameLabel(from)} to ${nameLabel({ ...from, name: to })}: ${count(uses.length, 'place')} in ${count(new Set(uses.map((u) => u.path)).size, 'file')}`, { kind: 'done', action: 'Undo', onAction: () => editor.UndoManager.undo() });
  return undefined;
}
