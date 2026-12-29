/**
 * Choosing a picture: a small pop-up beside what asks for it. A placeholder of
 * any size under a `cid:` name of one's own, one of the project's pictures, or
 * a new file. One is open at a time.
 */
import type { Editor } from 'grapesjs';
import { type Mounted, mountComponent } from '../kit';
import PicturePopup from './PicturePopup.svelte';
import type { PictureAsk } from './types';

export type { PictureAsk, PictureSize, Picked } from './types';

let open: Mounted | undefined;

export function closePictures(): void {
  const was = open;
  open = undefined;
  was?.destroy();
}

export function openPictures(editor: Editor, ask: PictureAsk): void {
  closePictures();
  const back = document.activeElement as HTMLElement | null;
  const close = (refocus = true) => {
    closePictures();
    if (refocus) back?.isConnected ? back.focus({ preventScroll: true }) : editor.Canvas.getWindow()?.focus();
  };
  open = mountComponent(PicturePopup as never, { editor, ask, close } as never);
  editor.once('destroy', closePictures);
}
