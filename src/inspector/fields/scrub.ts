/**
 * Changing a number by dragging it sideways: on the number itself, or on its
 * label. A few pixels first tell a drag from a click. Shift goes finer, Ctrl
 * (⌘) in tens, Esc puts the source back as it was. At the edge of the screen it
 * keeps going. However long it was, it is one step to undo.
 */
import type { Editor } from 'grapesjs';
import { snapshotOf } from '../../mah/editor/snapshot';
import type { SetOptions } from '../binding';
import { isFocused } from './base';
import { round } from './values';

export const DRAG_HINT = 'Drag to change it (Shift: finer, Ctrl: in tens, Esc: as it was). Sums work too: 24*2';

/** One drag, from where it began. `delta` is in the value's own numbers. */
export interface Drag {
  /** The number it starts from: Ctrl goes to the tens around it. */
  from: number;
  step: number;
  /** What `delta` makes of it: the same as at 0 means nothing changed. */
  value(delta: number): string;
  write(delta: number, opts?: SetOptions): void;
  /** Shown while dragging, where the field doesn't by itself. */
  show?(delta: number): void;
  /** What was remembered while trying values goes. */
  forget?(): void;
}

export interface ScrubOptions {
  editor: Editor;
  /** Undefined: there is no number to drag. */
  begin(): Drag | undefined;
  /** It ended, or was called off. */
  done(): void;
  /** Parts of the handle that aren't for dragging. */
  skip?(ev: Event): boolean;
}

/** Pixels before a press is a drag. */
const THRESHOLD = 3;
const PX_PER_STEP = 2;
/** At the edge: how often, how many steps, and how long after the pointer got stuck there. */
const EDGE = { every: 50, steps: 1.5, after: 90 };

/** The way a pointer can't go any further: -1, 1, or 0. */
const edgeOf = (e: PointerEvent): number => {
  const s = globalThis.screen as (Screen & { availLeft?: number }) | undefined;
  const left = s?.availLeft ?? 0;
  if (e.clientX === 0 || (s?.availWidth && e.screenX <= left)) return -1;
  if (e.clientX === innerWidth - 1 || (s?.availWidth && e.screenX >= left + s.availWidth - 1)) return 1;
  return 0;
};

export function scrubOn(handle: HTMLElement, o: ScrubOptions): void {
  let pressed = false;
  // Pressing it doesn't put the cursor in it: that is for a click, which it isn't yet.
  handle.addEventListener('mousedown', (ev) => pressed && ev.preventDefault());

  handle.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0 || o.skip?.(ev)) return;
    pressed = true;
    const active = document.activeElement;
    // What was being typed elsewhere is meant.
    if (active instanceof HTMLElement && active !== document.body && !isFocused(handle)) active.blur();

    let x = ev.clientX;
    let drag: Drag | undefined;
    let back: (() => void) | undefined;
    /** How far it went, in steps: a modifier changes the pace from here on, not what was done. */
    let gone = 0;
    let delta = 0;
    let shown = '';
    let zero = '';
    let way = 0;
    let stuck: ReturnType<typeof setInterval> | undefined;
    let last = { e: ev, at: 0 };
    let keys = { fine: false, tens: false };

    const apply = () => {
      if (!drag) return;
      const by = Math.round(gone) * drag.step;
      const tens = 10 * drag.step;
      delta = round(keys.tens ? Math.round((drag.from + by) / tens) * tens - drag.from : by, drag.step);
      const next = drag.value(delta);
      if (next === shown) return;
      shown = next;
      back ??= snapshotOf(o.editor);
      drag.write(delta, { transient: true });
      drag.show?.(delta);
    };
    const mods = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => (keys = { fine: e.shiftKey, tens: e.ctrlKey || e.metaKey });

    const start = (e: PointerEvent): boolean => {
      drag = o.begin();
      if (!drag) return false;
      shown = zero = drag.value(0);
      handle.setPointerCapture?.(e.pointerId);
      document.documentElement.classList.add('mjf-scrubbing');
      stuck = setInterval(() => {
        const to = edgeOf(last.e);
        if (!to || to !== way || Date.now() - last.at < EDGE.after) return;
        gone += to * EDGE.steps * (keys.fine ? 0.1 : 1);
        apply();
      }, EDGE.every);
      return true;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== ev.pointerId) return;
      if (!drag) {
        const by = e.clientX - x;
        if (Math.abs(by) < THRESHOLD) return;
        if (!start(e)) return stop();
        x += Math.sign(by) * THRESHOLD;
      }
      mods(e);
      const by = e.clientX - x;
      if (by) way = Math.sign(by);
      gone += (by / PX_PER_STEP) * (keys.fine ? 0.1 : 1);
      x = e.clientX;
      last = { e, at: Date.now() };
      apply();
    };
    const stop = () => {
      pressed = false;
      clearInterval(stuck);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('keyup', key, true);
      document.documentElement.classList.remove('mjf-scrubbing');
      handle.hasPointerCapture?.(ev.pointerId) && handle.releasePointerCapture(ev.pointerId);
    };
    const undo = () => {
      drag?.forget?.();
      back?.();
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== ev.pointerId) return;
      const did = drag;
      stop();
      if (!did) return;
      swallowClick();
      // As it was, then the outcome: one step.
      undo();
      if (shown !== zero) did.write(delta);
      o.done();
    };
    const key = (e: KeyboardEvent) => {
      if (!drag) return;
      if (e.type === 'keydown' && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        stop();
        swallowClick(true);
        undo();
        return o.done();
      }
      mods(e);
      apply();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
  });
}

/** The click a drag ends with isn't one: it would put the cursor in the field. `held`: the button is still down. */
function swallowClick(held = false): void {
  const eat = (e: Event) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    off();
  };
  const off = () => {
    window.removeEventListener('click', eat, true);
    window.removeEventListener('pointerup', later, true);
  };
  const later = () => void setTimeout(off);
  window.addEventListener('click', eat, true);
  held ? window.addEventListener('pointerup', later, true) : later();
}
