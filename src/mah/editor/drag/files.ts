/** Pictures from the computer: stored in the project, and their size. */
import type { Component, Editor } from 'grapesjs';
import { displayAssetUrl, getLibraryActions } from '../../../library/context';
import { isPlaceholderImage } from '../../../placeholder';
import { isTemplateUrl } from '../../../templating/templateImages';
import { readAttr, setAttrs } from '../attrs';
import { T } from '../convert';
import { isNewSource } from '../newImages';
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

export interface Size {
  width: number;
  height: number;
}
const scaled = (s: Size, width: number): Size => ({ width, height: Math.max(1, Math.round((s.height * width) / s.width)) });
export const sizeAttrs = (s: Size | undefined): Record<string, string> => (s ? { width: String(s.width), height: String(s.height) } : {});

/** A picture's own size, at most `max` wide; undefined when it doesn't load. */
function loadedSize(url: string, max: number): Promise<Size | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    const late = setTimeout(() => resolve(undefined), PATIENCE);
    const done = (size?: Size) => (clearTimeout(late), resolve(size));
    img.onload = () => {
      const own = { width: img.naturalWidth, height: img.naturalHeight };
      done(own.width && own.height ? scaled(own, fitWidth(own.width, max)) : undefined);
    };
    img.onerror = () => done();
    img.src = url;
  });
}

export const pictureSize = (url: string) => loadedSize(url, Infinity);

/** The size a file goes in at. */
export async function naturalSize(editor: Editor, file: File): Promise<Size | undefined> {
  const url = URL.createObjectURL(file);
  const size = await loadedSize(url, emailWidth(editor));
  URL.revokeObjectURL(url);
  return size;
}

/** The width inside a column or box. A canvas as narrow as a phone says nothing about that. */
export function roomIn(editor: Editor, holder: Component | undefined): number | undefined {
  const el = holder?.getEl?.() as HTMLElement | undefined;
  const win = el?.ownerDocument?.defaultView;
  if (!el || !win || win.innerWidth < emailWidth(editor)) return undefined;
  const style = win.getComputedStyle(el);
  const room = Math.floor(el.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0));
  return room > 24 ? room : undefined;
}

/** The size a picture block gets with this source: the width it has, or the picture's own; undefined when it can't be known (template code, no such file). */
async function sizeForSource(editor: Editor, cmp: Component, src: string): Promise<Size | undefined> {
  if (!src || isTemplateUrl(src, editor)) return undefined;
  const url = displayAssetUrl(src, editor);
  if (isPlaceholderImage(url)) return undefined;
  const size = await loadedSize(url, emailWidth(editor));
  if (!size) return undefined;
  const had = String(readAttr(cmp, 'width') ?? '');
  if (had && !isNewSource(readAttr(cmp, 'src'))) return /^\d+(px)?$/.test(had) && readAttr(cmp, 'height') ? scaled(size, parseFloat(had)) : undefined;
  return scaled(size, Math.min(size.width, roomIn(editor, cmp.parent()) ?? size.width));
}

const latest = new WeakMap<Component, string>();
/** Another picture in a picture block, with its size, in one step. */
export async function setPicture(editor: Editor, cmp: Component, src: string, write: (values: Record<string, string>) => void = (v) => setAttrs(cmp, v)): Promise<void> {
  latest.set(cmp, src);
  const size = await sizeForSource(editor, cmp, src);
  if (latest.get(cmp) !== src) return;
  latest.delete(cmp);
  if (cmp.collection) write({ src, ...sizeAttrs(size) });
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
    const [src, size] = await Promise.all([storeImage(editor, file), naturalSize(editor, file)]);
    if (!src) return { items: [] };
    natural = size?.width;
    items.push(imageDef({ src, alt: altFor(file), ...sizeAttrs(size) }));
  }
  return { items, natural: files.length === 1 ? natural : undefined };
}
