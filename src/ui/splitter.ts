import { ensureUiStyles } from './styles';

export interface SplitterHandlers {
  /** Drag started. Capture the start size here. */
  onStart?: () => void;
  /**
   * Pointer moved `by` screen px from where the drag started: right, or down
   * on the vertical axis. `ev` carries the modifier keys (pointer move or a key).
   */
  onMove: (by: number, ev?: MouseEvent | KeyboardEvent) => void;
  /** Drag finished (pointerup / cancel / window blur). Persist here. */
  onEnd?: () => void;
  /** Double-click on the handle, or Enter: back to the default size. */
  onReset?: () => void;
}

export interface SplitterOptions {
  /** Accessible name, also used as the tooltip. */
  label?: string;
  /** Arrow-key step in px (Shift = ×4). @default 16 */
  keyStep?: number;
  /** The way it moves: left and right between columns, up and down between rows. @default 'horizontal' */
  axis?: 'horizontal' | 'vertical';
  /**
   * How small and large the pane goes, and its size now: Home and End, and
   * what a screen reader says. `grows: -1`: the pane is after the handle (a
   * right or bottom dock), so it grows to the left or up. @default 1
   */
  range?: () => { min: number; max: number; now: number; grows?: 1 | -1 };
}

/** Class on <html> while any splitter drags (iframes stop eating events). */
export const DRAGGING_CLASS = 'mjml-dragging';
/** Beside it, while the drag goes up and down. */
export const DRAGGING_Y_CLASS = 'mjml-dragging-y';

/**
 * Turn `handle` into a drag handle between two panes: dragged, or with the
 * arrow keys (Shift: further), Home, End and Enter.
 *
 * Why not plain mousemove on document: the canvas is an iframe, and a
 * cursor over it stops delivering mousemove/mouseup to the parent page —
 * the drag freezes, and releasing over the iframe leaves it "stuck".
 * Here the pointer is captured on the handle, and every iframe gets
 * `pointer-events:none` for the duration of the drag (see styles.ts).
 *
 * Returns a cleanup function.
 */
export function attachSplitter(handle: HTMLElement, handlers: SplitterHandlers, opts: SplitterOptions = {}): () => void {
  ensureUiStyles();
  const doc = handle.ownerDocument || document;
  const root = doc.documentElement;
  const keyStep = opts.keyStep ?? 16;
  const upDown = opts.axis === 'vertical';
  const posOf = (ev: MouseEvent) => (upDown ? ev.clientY : ev.clientX);

  handle.classList.add('mjml-splitter');
  handle.setAttribute('role', 'separator');
  // The line's own direction: across the way it moves.
  handle.setAttribute('aria-orientation', upDown ? 'horizontal' : 'vertical');
  handle.tabIndex = 0;
  if (opts.label) {
    handle.setAttribute('aria-label', opts.label);
    handle.title = `${opts.label} — drag to resize, double-click to reset`;
  }

  const say = () => {
    const r = opts.range?.();
    if (!r) return;
    handle.setAttribute('aria-valuemin', String(Math.round(r.min)));
    handle.setAttribute('aria-valuemax', String(Math.round(r.max)));
    handle.setAttribute('aria-valuenow', String(Math.round(r.now)));
  };
  say();

  let start = 0;
  let pointerId: number | null = null;
  let dragging = false;

  const onMove = (ev: MouseEvent) => {
    if (!dragging) return;
    handlers.onMove(posOf(ev) - start, ev);
    say();
  };

  const finish = () => {
    if (!dragging) return;
    dragging = false;
    doc.removeEventListener('pointermove', onMove as any);
    doc.removeEventListener('pointerup', finish);
    doc.removeEventListener('pointercancel', finish);
    doc.defaultView?.removeEventListener('blur', finish);
    try {
      pointerId !== null && handle.releasePointerCapture?.(pointerId);
    } catch {
      // capture already released by the browser
    }
    pointerId = null;
    handle.classList.remove('is-active');
    root.classList.remove(DRAGGING_CLASS, DRAGGING_Y_CLASS);
    handlers.onEnd?.();
    say();
  };

  const onDown = (ev: MouseEvent) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    start = posOf(ev);
    dragging = true;
    pointerId = (ev as PointerEvent).pointerId ?? null;
    try {
      pointerId !== null && handle.setPointerCapture?.(pointerId);
    } catch {
      // synthetic event (tests) — document listeners still work
    }
    handle.classList.add('is-active');
    root.classList.add(DRAGGING_CLASS);
    upDown && root.classList.add(DRAGGING_Y_CLASS);
    handlers.onStart?.();
    doc.addEventListener('pointermove', onMove as any);
    doc.addEventListener('pointerup', finish);
    doc.addEventListener('pointercancel', finish);
    doc.defaultView?.addEventListener('blur', finish);
  };

  const onDblClick = (ev: MouseEvent) => {
    ev.preventDefault();
    handlers.onReset?.();
    say();
  };

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Enter' && handlers.onReset) {
      ev.preventDefault();
      handlers.onReset();
      return say();
    }
    const step = keyStep * (ev.shiftKey ? 4 : 1);
    const r = opts.range?.();
    const end = (size: number) => r && (size - r.now) * (r.grows ?? 1);
    const by = { [upDown ? 'ArrowUp' : 'ArrowLeft']: -step, [upDown ? 'ArrowDown' : 'ArrowRight']: step, Home: end(r?.min ?? 0), End: end(r?.max ?? 0) }[ev.key];
    if (by === undefined) return;
    ev.preventDefault();
    // Arrow keys move the selected block elsewhere.
    ev.stopPropagation();
    handlers.onStart?.();
    handlers.onMove(by, ev);
    handlers.onEnd?.();
    say();
  };

  handle.addEventListener('pointerdown', onDown as any);
  handle.addEventListener('dblclick', onDblClick);
  handle.addEventListener('keydown', onKey);

  return () => {
    finish();
    handle.removeEventListener('pointerdown', onDown as any);
    handle.removeEventListener('dblclick', onDblClick);
    handle.removeEventListener('keydown', onKey);
  };
}
