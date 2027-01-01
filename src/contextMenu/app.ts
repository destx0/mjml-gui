/** The right-click menu with everything the app brings; the email's own come with its editor (`email.ts`). */
import type { Editor } from 'grapesjs';
import { compatData, loadCompat } from '../compat/data';
import { cmdCompatGuide } from '../core/contracts';
import { codeItems } from './code';
import type { ThingKind } from './codeThing';
import { emailFieldItems } from './fields';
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
  return mountContextMenu({ code: (at) => codeItems(at, { lookUp, known }), page: placeItems, field: emailFieldItems });
}
