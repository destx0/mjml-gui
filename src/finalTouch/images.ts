/** The pictures of an email on Final Touch: cid: names found among the images added to Studio in this browser. */
import type { Editor } from 'grapesjs';
import { packImages } from '../clientPreview/packImages';
import type { InlinePart } from '../exportImages';
import { addImages, indexImages, inlineParts, loadAddedImages, loadCidMap, markImages, previewImages, unmarkImages } from '../htmlTools/imageLibrary';
import { resolveAssets } from '../library/context';

export interface EmailImages {
  /** Adds some to those Studio has too. */
  add: (files: File[]) => Promise<number>;
  /** The email with its pictures in it, to look at. */
  shown: (html: string) => string;
  /** … and to send. */
  payloadOf: (html: string) => Promise<{ html: string; inline: InlinePart[] }>;
  dispose: () => void;
}

export async function emailImages(editor: Editor): Promise<EmailImages> {
  const urls = new Map<Blob, string>();
  const urlOf = (img: { blob?: Blob }) => {
    if (!img.blob) return '';
    if (!urls.has(img.blob)) urls.set(img.blob, URL.createObjectURL(img.blob));
    return urls.get(img.blob)!;
  };
  const read = async () => indexImages(await loadAddedImages(), [], loadCidMap());
  let index = await read();
  return {
    async add(files) {
      const n = await addImages(files);
      index = await read();
      return n;
    },
    shown: (html) => resolveAssets(previewImages(html, index, urlOf), editor),
    async payloadOf(html) {
      const marked = markImages(html, index);
      return packImages(unmarkImages(resolveAssets(marked.html, editor)), await inlineParts(marked.used));
    },
    dispose: () => urls.forEach((u) => URL.revokeObjectURL(u)),
  };
}
