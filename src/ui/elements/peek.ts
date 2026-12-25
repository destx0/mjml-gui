/**
 * Resting the pointer on an element anywhere it is listed (a menu, the
 * palette) shows it large beside the list, as the Elements panel does.
 */
import type { Editor } from 'grapesjs';
import { mountComponent } from '../kit';
import HoverCard from './HoverCard.svelte';
import { type ElementItem, listElements } from './catalog';
import { type Previews, createPreviews } from './preview';

const CARD = 280;
const EDGE = 8;

const shared = new WeakMap<Editor, Previews>();
/** One set of pictures for the whole editor. */
export function previewsOf(editor: Editor): Previews {
  let made = shared.get(editor);
  if (!made) {
    shared.set(editor, (made = createPreviews(editor)));
    editor.on('destroy', () => (shared.get(editor)?.destroy(), shared.delete(editor)));
  }
  return made;
}

/** Shows it beside `list`, on the side with room, level with `row`. Returns how to take it away. */
export function peekElement(editor: Editor, what: string | ElementItem, list: DOMRect, row: DOMRect, note?: string): () => void {
  const item = typeof what === 'string' ? listElements(editor).find((i) => i.id === what) : what;
  if (!item) return () => undefined;
  const previews = previewsOf(editor);
  previews.refresh();
  const middle = row.top + row.height / 2;
  const right = list.right + EDGE + CARD <= innerWidth;
  const at = right ? { left: list.right + EDGE, middle } : { right: Math.min(innerWidth - list.left + EDGE, innerWidth - CARD - EDGE), middle };
  const card = mountComponent(HoverCard as any, { item, previews, drawn: 0, used: 0, at, note } as any, document.createElement('div'));
  return () => card.destroy();
}
