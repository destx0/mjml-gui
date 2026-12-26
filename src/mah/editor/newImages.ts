/**
 * New pictures come in complete: a `cid:` name of their own and a width and
 * height, which Outlook needs and which keep the place while images are
 * blocked. A picture chosen for one brings its own size.
 */
import type { Component, Editor } from 'grapesjs';
import type { MahAttr } from '../ast';
import { readAttr, setAttrs } from './attrs';

/** The size of a picture nobody chose yet. */
export const NEW_IMAGE = { width: 300, height: 200 };

const MADE_UP = /^\s*cid:image-[a-z0-9]{6}\s*$/;
/** No picture was chosen for it: nothing, or a name we made up. */
export const isNewSource = (src: unknown) => !String(src ?? '').trim() || MADE_UP.test(String(src));

const newCid = () => `cid:image-${Array.from({ length: 6 }, () => Math.floor(Math.random() * 36).toString(36)).join('')}`;

/** A made-up name no picture in the email has. */
export function uniqueCid(editor: Editor): string {
  const taken = new Set<string>();
  editor.getWrapper()?.onAll((c) => ((c.get('mahAttrs') as MahAttr[]) || []).forEach((a) => a.name === 'src' && taken.add(String(a.value))));
  let cid = newCid();
  while (taken.has(cid)) cid = newCid();
  return cid;
}

/** What a picture lacks of a name, a size and an `alt`. */
export function missingOf(editor: Editor, cmp: Component): Record<string, string> {
  const out: Record<string, string> = {};
  if (!String(readAttr(cmp, 'src') ?? '').trim()) out.src = uniqueCid(editor);
  const [w, h] = ['width', 'height'].map((a) => readAttr(cmp, a));
  if (w && h) return out;
  const el = cmp.getEl?.() as HTMLImageElement | undefined;
  // Only a real picture says what shape it is.
  const real = !!el?.naturalWidth && !/^data:image\/svg/.test(el.src);
  const ratio = real ? el!.naturalHeight / el!.naturalWidth : NEW_IMAGE.height / NEW_IMAGE.width;
  const px = (v: unknown) => (/^\s*\d+(\.\d+)?(px)?\s*$/.test(String(v ?? '')) ? parseFloat(String(v)) : undefined);
  // `100%`, a variable: the author's own.
  if ((w && px(w) === undefined) || (h && px(h) === undefined)) return out;
  const width = px(w) ?? (px(h) !== undefined ? Math.round(px(h)! / ratio) : Math.round(el?.offsetWidth || NEW_IMAGE.width));
  if (!w) out.width = String(width);
  if (!h) out.height = String(Math.round(width * ratio));
  return out;
}

/** Gives the new pictures in `added` what they lack. */
export function completeImages(editor: Editor, added: Component[]): void {
  const visit = (c: Component): void => {
    if (c.get('mahFrozen')) return;
    if (c.get('mahTag') === 'img' && !String(readAttr(c, 'src') ?? '').trim()) setAttrs(c, missingOf(editor, c));
    c.components().models.slice().forEach(visit);
  };
  added.forEach(visit);
}
