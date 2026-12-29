/** What a picture is asked for with, and what comes back. */
import type { Place } from '../place';

export interface PictureSize {
  width: number;
  height: number;
}
export interface Picked {
  src: string;
  /** Only when it was typed or chosen: the size it should get. */
  size?: PictureSize;
}
export interface PictureAsk {
  /** What it opens beside: a button, or a place in the window (a picture on the canvas). */
  anchor: Element | Place;
  /** The picture there is now. */
  src: string;
  /** A name for one that has none yet, `cid:…`. */
  fresh: string;
  /** The size it is shown at; none: a size means nothing here (a background). */
  size?: PictureSize;
  onPick: (picked: Picked) => void;
}
