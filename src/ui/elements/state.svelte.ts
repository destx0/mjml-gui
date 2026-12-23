/** What the Elements panel shows, set by its controller (index.ts). */
import type { ElementItem } from './catalog';

export class ElementsState {
  items = $state.raw<ElementItem[]>([]);
  query = $state('');
  /** How often the open email uses each component, by its path. */
  used = $state.raw<ReadonlyMap<string, number>>(new Map());
  /** Blocks used last, newest first. */
  recent = $state.raw<string[]>([]);
  /** Goes up when the pictures have to be drawn again. */
  drawn = $state(0);
  /** The tab is on screen. */
  visible = $state(false);
}
