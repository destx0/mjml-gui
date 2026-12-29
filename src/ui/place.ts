/** Where a pop-up goes for what it is about: beside it, so that stays in sight; else under or over it. */
export type Place = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

const GAP = 10;
const EDGE = 8;

export function besides(anchor: Element | Place, el: HTMLElement, gap = GAP): { left: number; top: number } {
  const a = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
  const [w, h] = [el.offsetWidth, el.offsetHeight];
  const fit = (v: number, room: number) => Math.max(EDGE, Math.min(v, room - EDGE));
  const right = a.right + gap + w <= innerWidth - EDGE;
  const left = a.left - gap - w >= EDGE;
  if (right || left) return { left: right ? a.right + gap : a.left - gap - w, top: fit(a.top, innerHeight - h) };
  const under = a.bottom + gap + h <= innerHeight - EDGE;
  return { left: fit(a.left, innerWidth - w), top: under ? a.bottom + gap : fit(a.top - gap - h, innerHeight - h) };
}
