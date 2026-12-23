/** `cmdClientPreview`: the full-screen page. Apart from index.ts, which the page's header leads back to. */
import type { Editor } from 'grapesjs';
import { cmdClientPreview } from '../core/contracts';
import { setClientPreview } from './index';
import { openClientPreviewPage } from './page';

export default function loadClientPreviewPage(editor: Editor) {
  editor.Commands.add(cmdClientPreview, (ed: Editor, _sender: unknown, opts: { layout?: 'one' | 'grid'; id?: string } = {}) =>
    openClientPreviewPage(ed, { ...(opts || {}), onPick: (id) => setClientPreview(ed, id) }),
  );
}
