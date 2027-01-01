/**
 * Send (/send): the open design, .eml files dropped in, or a folder of them,
 * sent as test emails. Svelte (view/SendPage.svelte) over one state class
 * (sender.svelte.ts); loaded when it is first opened.
 */
import type { Editor } from 'grapesjs';
import { warnUnapplied } from '../codeEditor/unapplied';
import { cmdSendPanel, evSendPanel } from '../core/contracts';
import { lazy } from '../core/lazy';
import { canWarm } from '../core/warm';
import { mountComponent } from '../ui/kit/mount';
import { coverPage } from '../ui/pageCover';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import { toast } from '../workspace/ui/kit';
import type { SendMemory } from './sender.svelte';

export { cmdSendPanel, evSendPanel };

const load = lazy(() => Promise.all([import('./view/SendPage.svelte'), import('./sender.svelte')]));
canWarm('send', load);

async function openSend(editor: Editor, memory: SendMemory, closed: () => boolean, close: () => void) {
  // Covers what's behind it while the page loads.
  const blank = coverPage('send', { onClose: close });
  try {
    const [{ default: SendPage }, { Sender }] = await load();
    if (closed()) return null;
    const sender = new Sender(editor, memory);
    const page = mountComponent(SendPage, { sender, onClose: close, ...appHeaderLinks(editor, close) });
    return { sender, takeDown: () => (sender.stop(), page.destroy()) };
  } catch {
    closed() || (close(), toast('Send didn’t load. Reload the page and try again.', { kind: 'error' }));
    return null;
  } finally {
    blank.remove();
  }
}

export default function loadSend(editor: Editor) {
  const memory: SendMemory = { selected: 'design' };
  let shown: { close: () => void } | null = null;

  editor.Commands.add(cmdSendPanel, {
    async run() {
      if (shown) return;
      let takeDown: (() => void) | null = null;
      const me = {
        close: () => {
          if (shown !== me) return;
          shown = null;
          takeDown?.();
          editor.stopCommand(cmdSendPanel);
          editor.trigger(evSendPanel, false);
        },
      };
      shown = me;
      editor.trigger(evSendPanel, true);
      // The open design is sent as it was last applied.
      warnUnapplied(editor);
      const page = await openSend(editor, memory, () => shown !== me, me.close);
      takeDown = page?.takeDown ?? null;
      await page?.sender.start();
    },
    stop: () => shown?.close(),
  });
  editor.on('destroy', () => shown?.close());
}
