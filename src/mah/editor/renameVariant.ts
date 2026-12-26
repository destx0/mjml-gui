/** Renaming a variant in every file. */
import type { Editor } from 'grapesjs';
import { renameEverywhere } from '../../codeEditor/nameUses';
import { fileOfTag, rootOf, variantLabel, variantTag, withMark } from '../variants';
import { changeFiles, projectFiles } from './changeFiles';
import { family, onBoard, problemOf, showVariants, tell } from './variants';

/** Its new name, wherever it is used. */
export async function renameVariant(editor: Editor, tag: string, label: string): Promise<string | undefined> {
  const files = projectFiles(editor);
  const root = rootOf(files, tag);
  const to = variantTag(root, label);
  if (to === tag) return undefined;
  const problem = problemOf(files, root, to);
  if (problem) return problem;
  const changes = renameEverywhere(files, { kind: 'component', name: tag, component: fileOfTag(tag) }, to);
  changes[fileOfTag(to)] = withMark(changes[fileOfTag(to)]!, root);
  const board = onBoard(editor);
  const failed = await changeFiles(editor, files, changes);
  if (failed) return failed;
  if (board) showVariants(editor, root);
  return undefined;
}

export async function askRenameVariant(editor: Editor, tag: string): Promise<void> {
  const now = family(editor, tag);
  if (!now) return;
  const { prompt } = await import('../../workspace/ui/kit');
  const label = await prompt(`Rename ${variantLabel(now.root, tag)}`, { label: 'Name', value: variantLabel(now.root, tag), ok: 'Rename' });
  if (!label || !String(label).trim()) return;
  const why = await renameVariant(editor, tag, String(label));
  if (why) void tell(why);
}
