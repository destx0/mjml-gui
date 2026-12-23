/** Pictures from the computer: stored in the project, and their size. */
import type { Editor } from 'grapesjs';
import { getLibraryActions } from '../../../library/context';
import { T } from '../convert';
import { emailWidth } from './place';

/** A picture block with no picture yet. */
export const imageDef = (attrs: Record<string, string>) => ({
  type: T.el,
  tagName: 'img',
  mahTag: 'img',
  mahAttrs: Object.entries(attrs).map(([name, value]) => ({ name, value })),
});

/** The size an image goes in at: its own width, at most the email's. */
export function naturalWidth(editor: Editor, file: File): Promise<number | undefined> {
  const max = emailWidth(editor);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      // Retina pictures (more than twice the email's width) go in at half.
      const w = img.naturalWidth;
      resolve(w ? Math.min(w > max * 1.5 ? Math.round(w / 2) : w, max) : undefined);
    };
    img.onerror = () => (URL.revokeObjectURL(url), resolve(undefined));
    img.src = url;
  });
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
