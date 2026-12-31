/**
 * What is selected goes along with Undo and Redo: a deleted block that comes
 * back is selected again, and so is the one a taken back copy was made from.
 * Without it nothing is, and Design shows the email's settings.
 */
import type { Component, Editor } from 'grapesjs';
import { isMahActive } from './state';

/** What adds or takes away blocks and changes what is selected. */
const COMMANDS = ['core:component-delete', 'tlb-clone', 'core:paste'];

type Items = { pointer: number; length: number; [i: number]: { get(k: 'magicFusionIndex'): number } };

/** By the entries of its step: Undo comes to the first of them, Redo to the last. */
const known = new WeakMap<object, { before: Component[]; after: Component[] }>();
const itemsOf = (editor: Editor) => editor.UndoManager.getStack() as unknown as Items;
const selectedIn = (editor: Editor) => [...(editor.getSelectedAll() as Component[])];

/** What was done since `run` began took the selection from one block to another: Undo and Redo do too. */
const remember = (editor: Editor, run: { before: Component[]; from: object | undefined }) => {
  const stack = itemsOf(editor);
  const last = stack[stack.pointer];
  if (!last || last === run.from) return;
  const what = { before: run.before, after: selectedIn(editor) };
  const step = last.get('magicFusionIndex');
  for (let i = stack.pointer; i >= 0 && stack[i].get('magicFusionIndex') === step; i--) known.set(stack[i], what);
};

/** Puts another block in the place of the selected one (`swap` selects it), so that Undo selects the first again. */
export function swapSelected<R>(editor: Editor, swap: () => R): R {
  const stack = itemsOf(editor);
  const run = { before: selectedIn(editor), from: stack[stack.pointer] };
  const result = swap();
  remember(editor, run);
  return result;
}

export default function loadUndoSelection(editor: Editor): void {
  const items = () => itemsOf(editor);
  const selected = () => selectedIn(editor);
  const running: { before: Component[]; from: object | undefined }[] = [];

  COMMANDS.forEach((id) => {
    editor.on(`command:run:before:${id}`, () => {
      const stack = items();
      running.push({ before: selected(), from: stack[stack.pointer] });
    });
    editor.on(`command:run:${id}`, () => {
      const run = running.pop();
      // The app's own selecting after it (the copy, whole conditions) comes first.
      if (run && isMahActive(editor)) remember(editor, run);
    });
  });

  const wrapper = () => editor.getWrapper();
  const inEmail = (c: Component | undefined): boolean => !!c && (c === wrapper() || (!!c.collection?.includes(c) && inEmail(c.parent())));
  const follow = (undone: boolean) => {
    // Undoing the making of a block takes it out of the email: it can't stay selected.
    const gone = selected().filter((c) => !inEmail(c));
    gone.length && editor.selectRemove(gone);
    const stack = items();
    const step = known.get(stack[stack.pointer + (undone ? 1 : 0)] ?? {});
    const back = step?.[undone ? 'before' : 'after'].filter(inEmail) ?? [];
    back.length && editor.select(back);
  };
  editor.on('undo', () => follow(true));
  editor.on('redo', () => follow(false));
}
