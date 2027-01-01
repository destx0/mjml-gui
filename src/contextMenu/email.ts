/** The right-click menus of an open email: its canvas, the Design and Elements panels. */
import type { Editor } from 'grapesjs';
import { provideMenu } from '../core/contextMenu';
import { activePlaces } from '../core/palette';
import { canvasItems } from './canvas';
import { provideFieldItems } from './fields';
import { designItems, elementsItems, fieldItems } from './panel';

export function mountEmailMenus(editor: Editor): () => void {
  const offs = [
    provideMenu((at) => (at.frame ? null : elementsItems(editor, at)), 1),
    provideMenu((at) => designItems(editor, at), 1),
    // Only while the email is what shows: not under Studio, Settings, Projects.
    provideMenu((at) => (activePlaces().some((p) => p.id === 'email') ? canvasItems(editor, at) : null)),
    provideFieldItems((at) => fieldItems(editor, at)),
  ];
  return () => offs.forEach((off) => off());
}
