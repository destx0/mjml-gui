/** Where an item (`data-st`) dropped at `pos` lands in `zone`: the index among its other items, and the one it goes before. */
export function dropAt(zone: HTMLElement, pos: number, axis: 'x' | 'y', dragging: string): { index: number; before?: HTMLElement; last?: HTMLElement } {
  const others = Array.from(zone.querySelectorAll<HTMLElement>(':scope > [data-st]')).filter((n) => n.dataset.st !== dragging);
  const seen = (n: HTMLElement) => n.getClientRects().length > 0;
  const i = others.findIndex((n) => {
    if (!seen(n)) return false;
    const r = n.getBoundingClientRect();
    return pos < (axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2);
  });
  return { index: i < 0 ? others.length : i, before: others[i], last: others.filter(seen).pop() };
}
