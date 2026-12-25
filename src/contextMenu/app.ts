/** The right-click menu with everything the app brings. */
import type { Editor } from 'grapesjs';
import { compatData, loadCompat } from '../compat/data';
import { cmdCompatGuide } from '../core/contracts';
import { provideMenu } from '../core/contextMenu';
import { activePlaces } from '../core/palette';
import { canvasItems } from './canvas';
import { codeItems } from './code';
import type { ThingKind } from './codeThing';
import { designItems, elementsItems, fieldItems } from './panel';
import { placeItems } from './places';
import { mountContextMenu } from '.';

export function mountAppContextMenu(editor: Editor): () => void {
  const known = (name: string, kind: ThingKind) => {
    const data = compatData();
    // Read once it is wanted; until then only what is there for sure.
    if (!data) return void loadCompat().catch(() => undefined), kind !== 'attribute';
    const is = new RegExp(`(^|[\\s,</])${name.replace(/[^\w-]/g, '')}($|[\\s,>:])`, 'i');
    return data.features.some((f) => is.test(f.title));
  };
  const lookUp = (query: string) => editor.runCommand(cmdCompatGuide, { query });
  const offs = [
    provideMenu((at) => (at.frame ? null : elementsItems(editor, at)), 1),
    provideMenu((at) => designItems(editor, at), 1),
    // Only while the email is what shows: not under Studio, Settings, Projects.
    provideMenu((at) => (activePlaces().some((p) => p.id === 'email') ? canvasItems(editor, at) : null)),
    mountContextMenu({ code: (at) => codeItems(at, { lookUp, known }), page: placeItems, field: (at) => fieldItems(editor, at) }),
  ];
  return () => offs.forEach((off) => off());
}
