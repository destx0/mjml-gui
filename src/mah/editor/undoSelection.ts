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

export default function loadUndoSelection(editor: Editor): void {
  /** By the entries of its step: Undo comes to the first of them, Redo to the last. */
  const known = new WeakMap<object, { before: Component[]; after: Component[] }>();
  const items = () => editor.UndoManager.getStack() as unknown as Items;
  const selected = () => [...(editor.getSelectedAll() as Component[])];
  const running: { before: Component[]; from: object | undefined }[] = [];

  COMMANDS.forEach((id) => {
    editor.on(`command:run:before:${id}`, () => {
      const stack = items();
      running.push({ before: selected(), from: stack[stack.pointer] });
    });
    editor.on(`command:run:${id}`, () => {
      const run = running.pop();
      const stack = items();
      const last = stack[stack.pointer];
      if (!run || !last || last === run.from || !isMahActive(editor)) return;
      // The app's own selecting after it (the copy, whole conditions) comes first.
      const what = { before: run.before, after: selected() };
      const step = last.get('magicFusionIndex');
      for (let i = stack.pointer; i >= 0 && stack[i].get('magicFusionIndex') === step; i--) known.set(stack[i], what);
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
