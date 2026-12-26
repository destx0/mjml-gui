/** Dragging things into another order, in a row or a list: they make room while the pointer moves. */
import { tick } from 'svelte';
import { dropAt } from './dropAt';

export interface DragOrder {
  axis: 'x' | 'y';
  /** `id` at `index` among the others now. */
  move: (id: string, index: number) => void;
}

const MOVED = 5;

/** The items are the children of `host` with a `data-st`. A press that moves less is still a click. */
export function dragOrder(host: HTMLElement, o: DragOrder): () => void {
  const items = () => Array.from(host.querySelectorAll<HTMLElement>(':scope > [data-st]'));
  const down = (e: PointerEvent) => {
    const el = (e.target as Element | null)?.closest<HTMLElement>('[data-st]');
    if (!el || e.button || el.parentElement !== host || e.pointerType === 'touch') return;
    const id = el.dataset.st!;
    const from = o.axis === 'x' ? e.clientX : e.clientY;
    let on = false;
    let last = -1;
    const move = async (m: PointerEvent) => {
      const pos = o.axis === 'x' ? m.clientX : m.clientY;
      if (!on && Math.abs(pos - from) < MOVED) return;
      if (!on) {
        on = true;
        el.setAttribute('data-dragged', '');
        document.body.style.cursor = 'grabbing';
        last = items().indexOf(el);
      }
      m.preventDefault();
      const { index } = dropAt(host, pos, o.axis, id);
      if (index === last) return;
      last = index;
      const was = new Map(items().map((n) => [n, n.getBoundingClientRect()]));
      o.move(id, index);
      await tick();
      items().forEach((n) => {
        const [a, b] = [was.get(n), n.getBoundingClientRect()];
        const by = a ? (o.axis === 'x' ? a.left - b.left : a.top - b.top) : 0;
        by && n.animate?.([{ transform: o.axis === 'x' ? `translateX(${by}px)` : `translateY(${by}px)` }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(.16, 1, .3, 1)' });
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      if (!on) return;
      el.removeAttribute('data-dragged');
      document.body.style.cursor = '';
      // Letting go isn't a click on it.
      const quiet = (c: Event) => (c.preventDefault(), c.stopImmediatePropagation());
      window.addEventListener('click', quiet, true);
      setTimeout(() => window.removeEventListener('click', quiet, true), 0);
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
  };
  host.addEventListener('pointerdown', down);
  return () => host.removeEventListener('pointerdown', down);
}
