/**
 * Design panel ↔ project library: "Create component" turns the selection
 * into a `.mah` component. Shown only when an app (the workspace) provides
 * library actions.
 */
import type { Component, Editor } from 'grapesjs';
import { altKeyHint } from '../core/dom';
import { getLibraryActions } from '../library/context';
import { isMahActive } from '../mah/editor/state';
import { canExtractMah, createMahComponentFrom } from '../mah/editor/extract';

/** Extra Design-header buttons for the library. */
export function libraryHeaderActions(editor: Editor, cmp: Component, act: (icon: any, label: string, fn: () => void, disabled?: boolean) => void) {
  const actions = getLibraryActions(editor);
  if (!actions?.createMahComponent || !isMahActive(editor) || !canExtractMah(cmp)) return;
  act('component', `Create component (${altKeyHint('K')})`, () => createMahComponentFrom(editor, cmp));
}

/** ⌥⌘K: make the selection a component. */
export function addLibraryKeymaps(editor: Editor) {
  editor.Keymaps.add(
    'mah:create-component',
    '⌘+alt+k, ctrl+alt+k',
    () => {
      const list = editor.getSelectedAll();
      if (!list.length || !isMahActive(editor)) return;
      getLibraryActions(editor)?.createMahComponent && createMahComponentFrom(editor, list.length > 1 ? list : list[0]);
    },
    { prevent: true } as any,
  );
}
