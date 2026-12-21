/**
 * PNG fixer (/png): put PNGs on a transparent canvas of one size, resize,
 * turn and line each one up, and download them (one, or all as a zip). Runs
 * entirely in the browser: nothing is uploaded. The page is Svelte
 * (view/PngFixerPage.svelte); the stage is Konva; every file saved is our
 * whole-pixel render (render.ts).
 */
import type { Editor } from 'grapesjs';
import { cmdPngFixer, evPngFixer } from '../core/contracts';
import { mountComponent } from '../ui/kit/mount';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import PngFixerPage from './view/PngFixerPage.svelte';

export { cmdPngFixer, evPngFixer };

export interface PngFixer {
  close: () => void;
  addFiles: (files: File[]) => Promise<void>;
}

export function openPngFixer(editor: Editor, onClose: () => void = () => undefined): PngFixer {
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    page.destroy();
    onClose();
  };
  const links = appHeaderLinks(editor, close);
  const page = mountComponent(PngFixerPage, { onClose: close, onMenu: links.onMenu, onHome: links.onHome });
  return { close, addFiles: (files) => page.exports.addFiles(files) };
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
