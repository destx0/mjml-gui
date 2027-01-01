/**
 * Release log (/releases): what each version brought, newest first. The page
 * and its text load when it is first opened; the command answers at once
 * (address bar, app menu) with the page's outline until they are here.
 */
import type { Editor } from 'grapesjs';
import { cmdReleases, evReleases } from '../core/contracts';
import { lazy } from '../core/lazy';
import { canWarm } from '../core/warm';
import { mountComponent } from '../ui/kit/mount';
import { coverPage } from '../ui/pageCover';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import { toast } from '../workspace/ui/kit';

const loadPage = lazy(() => import('./view/ReleasesPage.svelte'));
canWarm('releases', loadPage);

export interface ReleasesHandle {
  close: () => void;
  /** Once the page is on screen (or closed before it was). */
  ready: Promise<void>;
}

function openReleases(editor: Editor, onClose: () => void): ReleasesHandle {
  let closed = false;
  let page: { destroy: () => void } | null = null;
  // Covers what's behind it while the page loads.
  const blank = coverPage('releases', { onClose: () => close() });
  const close = () => {
    if (closed) return;
    closed = true;
    blank.remove();
    page?.destroy();
    onClose();
  };
  const ready = loadPage().then(
    ({ default: ReleasesPage }) => {
      if (closed) return;
      const links = appHeaderLinks(editor, close);
      page = mountComponent(ReleasesPage, { onClose: close, onMenu: links.onMenu, onHome: links.onHome });
      blank.remove();
    },
    () => {
      if (closed) return;
      close();
      toast('The release log didn’t load. Reload the page and try again.', { kind: 'error' });
    },
  );
  return { close, ready };
}

/** The command (`cmdReleases`) and its event, for the address bar. */
export default function loadReleases(editor: Editor) {
  let page: ReleasesHandle | null = null;
  editor.Commands.add(cmdReleases, {
    run() {
      if (page) return page;
      page = openReleases(editor, () => {
        page = null;
        editor.stopCommand(cmdReleases);
        editor.trigger(evReleases, false);
      });
      editor.trigger(evReleases, true);
      return page;
    },
    stop() {
      page?.close();
    },
  });
  editor.on('destroy', () => page?.close());
}
