/**
 * Review (/review): emails gone through with an agent. The page itself is in
 * review/ and loads when it is first opened; what it shows comes from the
 * app's server on this computer (tools/reviews/).
 */
import type { Editor } from 'grapesjs';
import { cmdReviewPage, evReviewPage } from '../core/contracts';
import { lazy } from '../core/lazy';
import { canWarm } from '../core/warm';
import { mountComponent } from '../ui/kit/mount';
import { coverPage } from '../ui/pageCover';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import { toast } from '../workspace/ui/kit';

const loadPage = lazy(async () => (await import('../../review/App.svelte')).default);
canWarm('review', loadPage);

interface ReviewPage {
  close: () => void;
  ready: Promise<void>;
}

function openPage(editor: Editor, onClose: () => void): ReviewPage {
  let closed = false;
  let page: { destroy: () => void } | null = null;
  const close = () => {
    if (closed) return;
    closed = true;
    blank.remove();
    page?.destroy();
    onClose();
  };
  const blank = coverPage('review', { onClose: close });
  const ready = loadPage().then(
    (App) => {
      if (closed) return;
      const { onHome, onMenu } = appHeaderLinks(editor, close);
      page = mountComponent(App, { onHome, onMenu, onClose: close });
      blank.remove();
    },
    () => {
      if (closed) return;
      close();
      toast('Review didn’t load. Reload the page and try again.', { kind: 'error' });
    },
  );
  return { close, ready };
}

export default function loadReviewPage(editor: Editor) {
  let page: ReviewPage | null = null;
  editor.Commands.add(cmdReviewPage, {
    run() {
      if (page) return page;
      page = openPage(editor, () => {
        page = null;
        editor.stopCommand(cmdReviewPage);
        editor.trigger(evReviewPage, false);
      });
      editor.trigger(evReviewPage, true);
      return page;
    },
    stop() {
      page?.close();
    },
  });
  editor.on('destroy', () => page?.close());
}
