/**
 * Trying a value before choosing it: pointing at a colour or a font in a
 * list (or reaching it with the arrow keys) shows it in the email; going away
 * puts back what was there. Nothing of it can be undone or is remembered:
 * only the choice is.
 */
import type { Binding } from './binding';
import { setEach } from './several';

/** Marks an item with the value it stands for. */
export const TRY = 'data-try';

/** Passing over an item on the way to another one doesn't show it. */
const REST = 70;

/** Items of `pop` with a `data-try` show their value through `show`; `null` puts back what was there. */
export function tryOnHover(pop: HTMLElement, show: (value: string | null) => void) {
  let timer = 0;
  let shown: string | null = null;
  const set = (value: string | null) => {
    clearTimeout(timer);
    if (value === shown) return;
    shown = value;
    show(value);
  };
  const point = (e: Event) => {
    const value = (e.target as Element).closest?.(`[${TRY}]`)?.getAttribute(TRY) ?? null;
    clearTimeout(timer);
    timer = window.setTimeout(() => set(value), REST);
  };
  pop.addEventListener('pointerover', point);
  pop.addEventListener('pointerleave', () => set(null));
  // The list focuses its current item as it opens: that is no wish to try it.
  setTimeout(() => pop.addEventListener('focusin', (e) => (e.target as Element).matches?.(':focus-visible') && point(e)));
  /** Before a choice, or as the list closes: the value from before. */
  return () => set(null);
}

/** Shows values of `attr` through `binding` without a step to undo. */
export function tryValue(binding: Binding, attr: string, make: (value: string, b: Binding) => string = (v) => v) {
  let before: string | null = null;
  return (value: string | null) => {
    if (value === null) {
      if (binding.restore) return binding.restore();
      before !== null && binding.set({ [attr]: before }, { transient: true });
      before = null;
      return;
    }
    if (before === null) {
      const now = binding.get(attr);
      before = now.inherited ? '' : now.value;
    }
    setEach(binding, (b) => ({ [attr]: make(value, b) }), { transient: true });
  };
}
