/**
 * Another picture for a block: from a double click on it (partEdit.ts), the right-click
 * menu and the Design panel, all through the same pop-up (`ui/pictures`).
 *
 * A picture that is a component's setting goes to this use of it, as typed
 * words do (componentSource.ts). A file chosen for it keeps the size the
 * component gives; a size chosen in the pop-up is the component's own.
 */
import type { Component, Editor } from 'grapesjs';
import { cssUrl, cssUrls } from '../../core/cssUrl';
import { displayAssetUrl } from '../../library/context';
import { type Picked, type PictureSize, openPictures } from '../../ui/pictures';
import type { Place } from '../../ui/place';
import { readAttr, setAttrs } from './attrs';
import { ownerOf } from './componentEdit';
import { selectPart } from './deepSelect';
import { pictureSize, setPicture, sizeAttrs } from './drag/files';
import { atPath, pathFrom } from './drag/kinds';
import { frameBox } from './drag/stage';
import { uniqueCid } from './newImages';
import { propsOfPart } from './propOfPart';

type Write = (values: Record<string, string>) => void;
type Anchor = Element | Place;

const elOf = (c: Component) => c.getEl?.() as HTMLElement | undefined;
const px = (v: unknown) => (/^\s*\d+(\.\d+)?(px)?\s*$/.test(String(v ?? '')) ? Math.round(parseFloat(String(v))) : undefined);

/** A block's place in the app's window. */
export function placeOf(editor: Editor, cmp: Component): Place {
  const box = frameBox(editor);
  const r = elOf(cmp)?.getBoundingClientRect();
  // Not drawn (another device's): in the middle.
  if (!box || !r) return { left: innerWidth / 2, right: innerWidth / 2, top: innerHeight / 4, bottom: innerHeight / 4 };
  return { left: box.left + r.left * box.scale, right: box.left + r.right * box.scale, top: box.top + r.top * box.scale, bottom: box.top + r.bottom * box.scale };
}

/** The size it is shown at: as written, else as drawn. */
function sizeOf(cmp: Component): PictureSize {
  const el = elOf(cmp);
  const [w, h] = [px(readAttr(cmp, 'width')), px(readAttr(cmp, 'height'))];
  return { width: w || el?.offsetWidth || 300, height: h || el?.offsetHeight || 200 };
}

/** One address: a background, a poster, a setting no picture of the canvas shows. */
export function choosePicture(editor: Editor, anchor: Anchor, src: string, onPick: (src: string) => void): void {
  openPictures(editor, { anchor, src, fresh: uniqueCid(editor), onPick: (p) => onPick(p.src) });
}

/** A file of another shape in a component's picture: the size stays, and one click makes it fit. */
async function offerFit(editor: Editor, cmp: Component, src: string): Promise<void> {
  const [w, h] = [px(readAttr(cmp, 'width')), px(readAttr(cmp, 'height'))];
  const own = w && h ? await pictureSize(displayAssetUrl(src, editor)) : undefined;
  if (!own || !cmp.collection || Math.abs((own.height / own.width) * w! - h!) <= 2) return;
  const use = ownerOf(cmp)!;
  const path = pathFrom(use, cmp);
  const { toast } = await import('../../workspace/ui/kit');
  toast('The new picture has another shape', {
    action: 'Fit its height',
    ms: 7000,
    onAction: () => {
      const now = use.collection && atPath(use, path);
      if (!now || now.get('mahTag') !== 'img') return;
      selectPart(editor, now);
      setAttrs(now, { height: String(Math.max(1, Math.round((own.height / own.width) * w!))) });
    },
  });
}

/** What was picked for an `<img>`, written in one step. */
export function applyPicture(editor: Editor, cmp: Component, { src, size }: Picked, had: PictureSize, write: Write = (v) => setAttrs(cmp, v)): void {
  if (size) {
    // What wasn't changed stays as written: `100%`, a variable.
    const same = size.width === had.width && size.height === had.height;
    const sized = sizeAttrs(size);
    return write({ src, ...(same ? Object.fromEntries(Object.entries(sized).filter(([n]) => !readAttr(cmp, n))) : sized) });
  }
  if (!ownerOf(cmp)) return void setPicture(editor, cmp, src, write);
  write({ src });
  void offerFit(editor, cmp, src);
}

/** The pop-up for an `<img>`, beside it or beside a button. */
export function replaceImage(editor: Editor, cmp: Component, anchor: Anchor = placeOf(editor, cmp), write?: Write): void {
  const size = sizeOf(cmp);
  openPictures(editor, { anchor, src: String(readAttr(cmp, 'src') ?? ''), fresh: uniqueCid(editor), size, onPick: (picked) => cmp.collection && applyPicture(editor, cmp, picked, size, write) });
}

export function replacePoster(editor: Editor, cmp: Component): void {
  choosePicture(editor, placeOf(editor, cmp), String(readAttr(cmp, 'poster') ?? ''), (poster) => cmp.collection && setAttrs(cmp, { poster }));
}

export function replaceBackground(editor: Editor, cmp: Component): void {
  const now = cssUrls(String(readAttr(cmp, 'style:background-image') ?? ''))[0] || '';
  const fresh = now ? {} : { 'style:background-size': 'cover', 'style:background-position': 'center' };
  choosePicture(editor, placeOf(editor, cmp), now, (src) => cmp.collection && setAttrs(cmp, { 'style:background-image': cssUrl(src), ...fresh }));
}

/** The one picture of a component that shows this setting. */
export function pictureOfProp(use: Component, name: string): Component | undefined {
  const found: Component[] = [];
  use.onAll((c) => void (c.get('mahTag') === 'img' && !c.get('mahFrozen') && ownerOf(c) === use && propsOfPart(c, use)[0] === name && found.push(c)));
  return found.length === 1 ? found[0] : undefined;
}
