/** Side by side only the variants can be changed: what is around them isn't kept. */
import type { Component, Editor } from 'grapesjs';
import { lock, ownerOf } from '../../mah/editor/componentEdit';
import { T } from '../../mah/editor/convert';
import { onBoard } from '../../mah/editor/boardGuard';

/** The variants on the page, top to bottom. */
export function boardUses(editor: Editor): Component[] {
  const out: Component[] = [];
  editor.getWrapper()?.onAll((c) => void (c.get('type') === T.include && !ownerOf(c) && out.push(c)));
  return out;
}

/** Only the variants can be changed here: nothing else of it is kept. */
export function lockBoard(editor: Editor): void {
  if (!onBoard(editor)) return;
  const walk = (list: Component[]) =>
    list.forEach((c) => {
      if (c.get('type') === T.include) return void c.set({ draggable: false, removable: false, copyable: false, toolbar: [] } as never, { avoidStore: true } as never);
      lock(c, true);
      // Locked, but still in the code and in the preview.
      c.set({ mahBoard: true } as never, { avoidStore: true } as never);
      walk(c.components().models);
    });
  (editor.UndoManager as unknown as { skip: (fn: () => void) => void }).skip(() => walk(editor.getWrapper()?.components().models || []));
}
