/**
 * How much of a side panel is empty under what it lists: the artwork there
 * takes only that, and none when the list is long. It never lies under text.
 */
import { ART_HEIGHT } from './scenes';

/** Less than this shows no artwork. */
const LEAST = 110;
const GAP = 14;
/** More parts than this: a long list, not worth measuring. */
const MOST = 4000;

const SOLID = /^(svg|img|input|textarea|select|button|canvas|iframe)$/i;

/** The lowest edge of anything to see in `root`; Infinity when something in it scrolls. */
export function contentBottom(root: Element, skip?: Element): number {
  let low = root.getBoundingClientRect().top;
  let seen = 0;
  const visit = (parent: Element | ShadowRoot): boolean => {
    for (const el of parent.children) {
      if (el === skip) continue;
      if (++seen > MOST) return false;
      if (/^(style|script|template)$/i.test(el.tagName)) continue;
      const inner = el.shadowRoot;
      const contents = getComputedStyle(el).display === 'contents';
      if (!contents && !el.getClientRects().length) continue;
      if (el.scrollHeight > el.clientHeight + 1 && el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return false;
      const text = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.nodeValue?.trim());
      if (text || SOLID.test(el.tagName)) low = Math.max(low, el.getBoundingClientRect().bottom);
      if (!SOLID.test(el.tagName) && (!visit(el) || (inner && !visit(inner)))) return false;
    }
    return true;
  };
  return visit(root) ? low : Infinity;
}

/** What the artwork gets of `room` px: 0 when that is too little. */
export const artHeight = (room: number) => (room < LEAST + GAP ? 0 : Math.min(ART_HEIGHT, Math.floor(room - GAP)));

/** Keeps `art` as tall as what is free at the foot of `panel`. Gives back how to stop. */
export function fitArt(panel: HTMLElement, art: HTMLElement): () => void {
  let frame = 0;
  const watched = new WeakSet<Node>();
  const fit = () => {
    frame = 0;
    // The file tree draws itself in a shadow root, which comes later than the panel.
    panel.querySelectorAll('*').forEach((el) => el.shadowRoot && watch(el.shadowRoot));
    const box = panel.getBoundingClientRect();
    const height = box.height ? artHeight(box.bottom - contentBottom(panel, art)) : 0;
    art.style.height = `${height}px`;
  };
  const soon = () => void (frame ||= requestAnimationFrame(fit));
  const changes = new MutationObserver((list) => list.some((m) => m.target !== art) && soon());
  const watch = (node: Node) => {
    if (watched.has(node)) return;
    watched.add(node);
    changes.observe(node, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'style', 'class', 'open'] });
  };
  const size = new ResizeObserver(soon);
  size.observe(panel);
  watch(panel);
  soon();
  return () => {
    cancelAnimationFrame(frame);
    changes.disconnect();
    size.disconnect();
  };
}
