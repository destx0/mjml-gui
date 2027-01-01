/**
 * PNG fixer (/png): put PNGs on a transparent canvas of one size, resize,
 * turn and line each one up, and download them (one, or all as a zip). Runs
 * entirely in the browser: nothing is uploaded. The page is Svelte
 * (view/PngFixerPage.svelte); the stage is Konva; every file saved is our
 * whole-pixel render (render.ts).
 *
 * The page and Konva load when it is first opened; the command answers at once
 * (address bar, app menu) with the page's outline until they are here.
 */
import type { Editor } from 'grapesjs';
import { cmdPngFixer, evPngFixer } from '../core/contracts';
import { lazy } from '../core/lazy';
import { canWarm } from '../core/warm';
import { mountComponent } from '../ui/kit/mount';
import { coverPage } from '../ui/pageCover';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import { toast } from '../workspace/ui/kit';

export { cmdPngFixer, evPngFixer };

const loadPage = lazy(() => import('./view/PngFixerPage.svelte'));
canWarm('png', loadPage);

export interface PngFixer {
  close: () => void;
  /** Once the page is on screen (or closed before it was). */
  ready: Promise<void>;
  addFiles: (files: File[]) => Promise<void>;
}

export function openPngFixer(editor: Editor, onClose: () => void = () => undefined): PngFixer {
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    blank.remove();
    page?.destroy();
    onClose();
  };
  // Covers what's behind it while the page loads.
  const blank = coverPage('png', { onClose: close });
  const mountPage = (PngFixerPage: Awaited<ReturnType<typeof loadPage>>['default']) => {
    const links = appHeaderLinks(editor, close);
    return mountComponent(PngFixerPage, { onClose: close, onMenu: links.onMenu, onHome: links.onHome });
  };
  let page: ReturnType<typeof mountPage> | null = null;
  const ready = loadPage().then(
    (mod) => {
      if (closed) return;
      page = mountPage(mod.default);
      blank.remove();
    },
    () => {
      if (closed) return;
      close();
      toast('The PNG fixer didn’t load. Reload the page and try again.', { kind: 'error' });
    },
  );
  return { close, ready, addFiles: async (files) => (await ready, page?.exports.addFiles(files)) };
}

/** The command (`cmdPngFixer`) and its event, for the address bar. */
export default function loadPngFixer(editor: Editor) {
  let page: PngFixer | null = null;
  editor.Commands.add(cmdPngFixer, {
    run() {
      if (page) return page;
      page = openPngFixer(editor, () => {
        page = null;
        editor.stopCommand(cmdPngFixer);
        editor.trigger(evPngFixer, false);
      });
      editor.trigger(evPngFixer, true);
      return page;
    },
    stop() {
      page?.close();
    },
  });
}
