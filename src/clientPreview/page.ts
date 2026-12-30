/** Opens and closes the full-screen inbox previews (view/Page.svelte). */
import type { Editor } from 'grapesjs';
import { setCovered } from '../ui/cover';
import { mountComponent } from '../ui/kit/mount';
import { appHeaderLinks } from '../workspace/ui/appMenu';
import { DEFAULT_VARIANT, variantById } from './clients';
import { ensureClientPreviewStyles } from './ui';
import Page from './view/Page.svelte';

export interface PageOptions {
  layout?: 'one' | 'grid';
  id?: string;
  /** "On canvas": preview this inbox over the canvas. */
  onPick?: (id: string) => void;
}

let closeOpen: (() => void) | null = null;

export function openClientPreviewPage(editor: Editor, opts: PageOptions = {}) {
  closeOpen?.();
  ensureClientPreviewStyles();
  const close = () => {
    if (closeOpen !== close) return;
    closeOpen = null;
    page.destroy();
    setCovered(editor, 'clients', false);
  };
  closeOpen = close;
  const page = mountComponent(Page, {
    editor,
    start: { layout: opts.layout === 'grid' ? 'grid' : 'one', variant: variantById(opts.id) || variantById(DEFAULT_VARIANT)! },
    oncanvas: opts.onPick,
    onclose: close,
    ...appHeaderLinks(editor, close),
  });
  setCovered(editor, 'clients', true);
  return { close };
}
