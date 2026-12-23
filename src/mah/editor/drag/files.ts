/** Pictures from the computer: stored in the project, and their size. */
import type { Component, Editor } from 'grapesjs';
import { displayAssetUrl, getLibraryActions } from '../../../library/context';
import { isPlaceholderImage } from '../../../placeholder';
import { isTemplateUrl } from '../../../templating/templateImages';
import { T } from '../convert';
import { emailWidth } from './place';

/** A picture block with no picture yet. */
export const imageDef = (attrs: Record<string, string>) => ({
  type: T.el,
  tagName: 'img',
  mahTag: 'img',
  mahAttrs: Object.entries(attrs).map(([name, value]) => ({ name, value })),
});

/** The width a picture goes in at: its own, at most `max`. Retina pictures (over one and a half times that) at half. */
export const fitWidth = (own: number, max: number) => Math.min(own > max * 1.5 ? Math.round(own / 2) : own, max);

/** How long a picture may take to load before it goes in without its size. */
const PATIENCE = 4000;

function loadedWidth(url: string, max: number): Promise<number | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    const late = setTimeout(() => resolve(undefined), PATIENCE);
    const done = (width?: number) => (clearTimeout(late), resolve(width));
    img.onload = () => done(img.naturalWidth ? fitWidth(img.naturalWidth, max) : undefined);
    img.onerror = () => done();
    img.src = url;
  });
}

/** The width a file goes in at. */
export async function naturalWidth(editor: Editor, file: File): Promise<number | undefined> {
  const url = URL.createObjectURL(file);
  const width = await loadedWidth(url, emailWidth(editor));
  URL.revokeObjectURL(url);
  return width;
}

/** The width a picture block gets with this source; undefined when it can't be known (template code, no such file). */
export async function widthForSource(editor: Editor, cmp: Component, src: string): Promise<number | undefined> {
  if (!src || isTemplateUrl(src, editor)) return undefined;
  const url = displayAssetUrl(src, editor);
  if (isPlaceholderImage(url)) return undefined;
  const max = emailWidth(editor);
  const width = await loadedWidth(url, max);
  // Inside a column or a box: at most its room. A canvas as narrow as a phone says nothing about that.
  const holder = cmp.parent()?.getEl?.() as HTMLElement | undefined;
  const win = holder?.ownerDocument?.defaultView;
  if (!width || !holder || !win || win.innerWidth < max) return width;
  const style = win.getComputedStyle(holder);
  const room = Math.floor(holder.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0));
  return room > 24 ? Math.min(width, room) : width;
}

/** Store a dropped picture in the project; its `cid:` reference, or undefined without a project. */
export async function storeImage(editor: Editor, file: File): Promise<string | undefined> {
  const add = getLibraryActions(editor)?.addAsset;
  if (!add) {
    import('../../../workspace/ui/kit').then(({ toast }) => toast('Open a project to add pictures', { kind: 'error' }));
    return undefined;
  }
  const path = await add(file);
  return `cid:${path.split('/').pop()!.replace(/\.[^.]+$/, '')}`;
}

export const altFor = (file: File) => file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');

/** The files as picture blocks, stored in the project. */
export async function pictureBlocks(editor: Editor, files: File[]): Promise<{ items: ReturnType<typeof imageDef>[]; natural?: number }> {
  const items: ReturnType<typeof imageDef>[] = [];
  let natural: number | undefined;
  for (const file of files) {
    const [src, width] = await Promise.all([storeImage(editor, file), naturalWidth(editor, file)]);
    if (!src) return { items: [] };
    natural = width;
    items.push(imageDef({ src, alt: altFor(file), ...(width ? { width: String(width) } : {}) }));
  }
  return { items, natural: files.length === 1 ? natural : undefined };
}
