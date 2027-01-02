/**
 * Final Touch (/final-touch): one email's HTML on the left, what the tools make
 * of it beside it, the tools at the right. Sending is a button in the header.
 * It loads when it is first opened.
 */
import type { Editor } from 'grapesjs';
import { cmdFinalTouch, evFinalTouch } from '../core/contracts';
import { lazy } from '../core/lazy';
import { canWarm } from '../core/warm';
import { mountComponent } from '../ui/kit/mount';
import { coverPage } from '../ui/pageCover';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import { toast } from '../workspace/ui/kit';

export { cmdFinalTouch, evFinalTouch };

const loadPage = lazy(async () => {
  const [page, { Bench }, { emailImages }] = await Promise.all([import('./view/FinalTouchPage.svelte'), import('./bench.svelte'), import('./images')]);
  return { Page: page.default, bench: new Bench(), emailImages };
});
canWarm('final', loadPage);

export interface FinalTouch {
  close: () => void;
  ready: Promise<void>;
  addFiles: (files: File[]) => Promise<void>;
}

function openPage(editor: Editor, onClose: () => void): FinalTouch {
  let closed = false;
  let done: (() => void) | null = null;
  let add: ((files: File[]) => Promise<void>) | null = null;
  const close = () => {
    if (closed) return;
    closed = true;
    blank.remove();
    done?.();
    onClose();
  };
  const blank = coverPage('final', { onClose: close });
  const ready = loadPage().then(
    async ({ Page, bench, emailImages }) => {
      const images = await emailImages(editor);
      if (closed) return images.dispose();
      const links = appHeaderLinks(editor, close);
      const page = mountComponent(Page, { bench, images, onClose: close, onMenu: links.onMenu, onHome: links.onHome });
      add = page.exports.addFiles;
      done = () => {
        page.destroy();
        images.dispose();
      };
      blank.remove();
    },
  ).catch(() => {
    if (closed) return;
    close();
    toast('Final Touch didn’t load. Reload the page and try again.', { kind: 'error' });
  });
  return { close, ready, addFiles: async (files) => (await ready, add?.(files)) };
}

export default function loadFinalTouch(editor: Editor) {
  let page: FinalTouch | null = null;
  editor.Commands.add(cmdFinalTouch, {
    run() {
      if (page) return page;
      page = openPage(editor, () => {
        page = null;
        editor.stopCommand(cmdFinalTouch);
        editor.trigger(evFinalTouch, false);
      });
      editor.trigger(evFinalTouch, true);
      return page;
    },
    stop() {
      page?.close();
    },
  });
  editor.on('destroy', () => page?.close());
}
