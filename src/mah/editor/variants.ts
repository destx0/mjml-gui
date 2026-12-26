/** Choosing, making, renaming and deleting variants of a component. */
import type { Component, Editor } from 'grapesjs';
import { type Files, renameProblem } from '../../codeEditor/nameUses';
import { boardName, familyOf, fileOfTag, isBoard, rootOf, tagOfFile, variantLabel, variantTag, withMark } from '../variants';
import { countUses, redrawAll, retarget } from './componentEdit';
import { componentTargetOf } from './extract';
import { saveFiles } from './fileSteps';
import { evMahState, getMahState } from './state';

/** Open all variants side by side: `{ root: 'Button' }`; again when they are open already. */
export const evVariants = 'mah:component:variants';
export const showVariants = (editor: Editor, root: string) => void editor.trigger(evVariants, { root, name: boardName(root) });
export const onBoard = (editor: Editor) => isBoard(getMahState(editor)?.path || '');

export interface Family {
  /** The one in use. */
  tag: string;
  root: string;
  all: { tag: string; label: string; count: number }[];
}

/** The variants there are of the component used here. */
export function familyOfUse(editor: Editor, use: Component): Family | undefined {
  const state = getMahState(editor);
  const path = state && componentTargetOf(use, state).path;
  const tag = path && tagOfFile(path);
  return tag ? family(editor, tag) : undefined;
}

export function family(editor: Editor, tag: string): Family | undefined {
  const state = getMahState(editor);
  if (!state || state.files[fileOfTag(tag)] === undefined) return undefined;
  const root = rootOf(state.files, tag);
  return { tag, root, all: familyOf(state.files, tag).map((t) => ({ tag: t, label: variantLabel(root, t), count: countUses(editor, state, fileOfTag(t)) })) };
}

function follow(editor: Editor): void {
  const state = getMahState(editor)!;
  redrawAll(editor, state);
  editor.trigger(evMahState, state);
  editor.trigger('component:toggled');
}

/** This use shows another one of its family; what it says stays. */
export function chooseVariant(editor: Editor, use: Component, tag: string): void {
  const state = getMahState(editor);
  if (!state || state.files[fileOfTag(tag)] === undefined) return;
  editor.UndoManager.group(() => retarget(use, fileOfTag(tag)));
  follow(editor);
}

export const tell = async (message: string, undo?: () => void) => (await import('../../workspace/ui/kit')).toast(message, undo ? { kind: 'done', action: 'Undo', onAction: undo } : { kind: 'error' });

export const problemOf = (files: Files, root: string, to: string): string | undefined => {
  if (!to) return 'Give it a name with letters or digits, like Outline';
  return renameProblem(files, { kind: 'component', name: root, component: fileOfTag(root) }, to);
};

/** Another one like this, for this use only. Resolves with why it can't be made. */
export function newVariant(editor: Editor, use: Component, label: string): string | undefined {
  const state = getMahState(editor);
  const now = familyOfUse(editor, use);
  if (!state || !now) return 'There is no such component here';
  const to = variantTag(now.root, label);
  const problem = problemOf(state.files, now.root, to);
  if (problem) return problem;
  const board = isBoard(state.path);
  editor.UndoManager.group(() => {
    saveFiles(editor, state, { [fileOfTag(to)]: withMark(state.files[fileOfTag(now.tag)], now.root) });
    board || retarget(use, fileOfTag(to));
  });
  if (board) showVariants(editor, now.root);
  else follow(editor);
  return undefined;
}

export async function askNewVariant(editor: Editor, use: Component): Promise<void> {
  const now = familyOfUse(editor, use);
  if (!now) return;
  const { prompt } = await import('../../workspace/ui/kit');
  const label = await prompt(`New variant of ${now.root}`, { label: 'Name', placeholder: 'Outline', ok: 'Create', hint: `It starts as a copy of ${variantLabel(now.root, now.tag)}.` });
  if (label === null || label === undefined || !String(label).trim()) return;
  const why = newVariant(editor, use, String(label));
  if (why) void tell(why);
}

/** One nothing uses. */
export function deleteVariant(editor: Editor, tag: string): void {
  const state = getMahState(editor);
  const now = family(editor, tag);
  if (!state || !now || tag === now.root || now.all.find((v) => v.tag === tag)?.count) return;
  const src = state.files[fileOfTag(tag)];
  // One made from it belongs to the component itself then.
  const orphans = Object.fromEntries(now.all.flatMap((v) => (v.tag !== tag && v.tag !== now.root && rootOf({ ...state.files, [fileOfTag(tag)]: undefined as never }, v.tag) !== now.root ? [[fileOfTag(v.tag), withMark(state.files[fileOfTag(v.tag)], now.root)]] : [])));
  const board = isBoard(state.path);
  editor.UndoManager.group(() => saveFiles(editor, state, { [fileOfTag(tag)]: undefined, ...orphans }));
  if (board) showVariants(editor, now.root);
  else follow(editor);
  void tell(`Deleted ${variantLabel(now.root, tag)}`, () => {
    if (!board) return void editor.UndoManager.undo();
    const at = getMahState(editor);
    if (!at) return;
    saveFiles(editor, at, { [fileOfTag(tag)]: src });
    isBoard(at.path) && showVariants(editor, now.root);
  });
}


