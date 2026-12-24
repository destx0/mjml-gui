/** The right-click menu with everything the app brings. */
import type { Editor } from 'grapesjs';
import { type MenuAt, type MenuItem, SEP, provideMenu, tidy } from '../core/contextMenu';
import { activePlaces } from '../core/palette';
import { insertBlock } from '../mah/editor/keys';
import { evEditComponent } from '../mah/editor/state';
import { appPreferences } from '../settings/preferences';
import { listElements } from '../ui/elements/catalog';
import { canvasItems } from './canvas';
import { codeItems } from './code';
import { commandItems } from './commands';
import { placeItems } from './places';
import { editableAt } from './text';
import { mountContextMenu } from '.';

const VIEWS = { compact: 'Compact', pictures: 'Pictures', shelf: 'Shelf' } as const;

/** An element or component of the Elements panel, in any of its views. */
function elementCard(editor: Editor, at: MenuAt): MenuItem[] | null {
  const id = at.path.find((e) => e.hasAttribute('data-mah-block'))?.getAttribute('data-mah-block');
  if (!id) return null;
  const component = listElements(editor).find((i) => i.id === id)?.component;
  const now = appPreferences.get().elementsView;
  return tidy([
    { label: 'Insert after the selection', icon: 'plus', run: () => void insertBlock(editor, id) },
    // Shared and ready-made ones become the project's own once used.
    !!component && !component.files && { label: 'Edit component', icon: 'component', run: () => void editor.trigger(evEditComponent, { ref: component.path.replace(/^components\//, '') }) },
    SEP,
    { label: 'Show as', icon: 'viewCompact', items: (Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((v) => ({ label: VIEWS[v], checked: v === now, run: () => void appPreferences.set({ elementsView: v }) })) },
  ]);
}

/** A value in Design. */
function designValue(at: MenuAt): MenuItem[] {
  // Its field takes variables: the button beside it.
  const variable = editableAt(at) && at.path.map((e) => e.querySelector<HTMLElement>(':scope > .mah-token-btn')).find(Boolean);
  const add = variable && { label: 'Add variable…', icon: 'data' as const, run: () => variable.click() };
  const row = at.path.find((e) => e.hasAttribute('data-attr'));
  if (!row) return tidy([add]);
  const reset = row.hasAttribute('data-overridden') ? row.querySelector<HTMLElement>('.mjf-reset') : null;
  return tidy([add, reset && { label: 'Back to the inherited value', icon: 'reset', run: () => reset.click() }, ...commandItems([['view.find.design', 'Search the Design panel']])]);
}

export function mountAppContextMenu(editor: Editor): () => void {
  const offs = [
    provideMenu((at) => elementCard(editor, at), 1),
    provideMenu((at) => (at.frame || editableAt(at) ? null : designValue(at)), 1),
    // Only while the email is what shows: not under Studio, Settings, Projects.
    provideMenu((at) => (activePlaces().some((p) => p.id === 'email') ? canvasItems(editor, at) : null)),
    mountContextMenu({ code: codeItems, page: placeItems, field: designValue }),
  ];
  return () => offs.forEach((off) => off());
}
