/**
 * Changing a number without typing it, as in Photoshop: by dragging sideways on
 * it or on its label, and with the wheel. A few pixels first tell a drag from a
 * click: that puts the cursor in the field, to type. Shift (or Ctrl, ⌘) goes in tens, Alt finer, Esc puts back what was
 * there. At the edge of the screen a drag keeps going.
 *
 * The wheel belongs to the page where there is something to scroll: there the
 * number takes it once it was clicked into. However long a drag or a turn of the
 * wheel was, it is one change.
 */
import { round } from './math';

/** One change, from where it began. `delta` is in the value's own numbers. */
export interface Drag {
  /** The number it starts from: Shift goes to the tens around it. */
  from: number;
  step: number;
  /** What `delta` makes of it: the same as at 0 means nothing changed. */
  value(delta: number): string;
  /** `transient`: it is still being dragged. */
  write(delta: number, opts?: { transient?: boolean }): void;
  /** Shown while dragging, where the field doesn't by itself. */
  show?(delta: number): void;
  /** What was remembered while trying values goes. */
  forget?(): void;
}

export interface ScrubOptions {
  /** Undefined: there is no number to change. */
  begin(e: PointerEvent | WheelEvent): Drag | undefined;
  /** It ended, or was called off. */
  done?(): void;
  /** Parts of the handle that aren't for dragging. */
  skip?(e: Event): boolean;
  /** Keeps things as they are now, to go back to before the outcome is written: what makes it one step to undo. */
  keep?(): () => void;
}

/** On the page while a number is dragged, and while the wheel turns it. */
const DRAGGING = 'mjf-scrubbing';
const TURNING = 'mjf-turning';
/** What would draw the field again waits until this is false. */
export const isScrubbing = (): boolean => [DRAGGING, TURNING].some((c) => document.documentElement.classList.contains(c));

/** Pixels before a press is a drag. */
const THRESHOLD = 3;
/** Pixels a step: big steps (15°, 1000 px) take a longer way. */
const pace = (step: number) => (step > 1 ? 6 : 2);
/** At the edge: how often, how many steps, and how long after the pointer got stuck there. */
const EDGE = { every: 50, steps: 1.5, after: 90 };
/** The wheel: how long after the last notch it is over, what a touchpad scrolls for one step, and from where on it is a notch of a wheel. */
const WHEEL = { over: 500, perStep: 24, notch: 50 };

/** The way a pointer can't go any further: -1, 1, or 0. */
const edgeOf = (e: PointerEvent): number => {
  const s = globalThis.screen as (Screen & { availLeft?: number }) | undefined;
  const left = s?.availLeft ?? 0;
  if (e.clientX === 0 || (s?.availWidth && e.screenX <= left)) return -1;
  if (e.clientX === innerWidth - 1 || (s?.availWidth && e.screenX >= left + s.availWidth - 1)) return 1;
  return 0;
};

const holdsFocus = (el: Element) => el.contains(document.activeElement);

/** Something around it scrolls up and down. */
function inScroller(el: Element): boolean {
  for (let at = el.parentElement; at; at = at.parentElement) {
    if (at.scrollHeight > at.clientHeight + 1 && (at === document.scrollingElement || /auto|scroll/.test(getComputedStyle(at).overflowY))) return true;
  }
  return false;
}

/** One change being made: tried live, then kept as one or taken back. */
function change(o: ScrubOptions, e: PointerEvent | WheelEvent) {
  const drag = o.begin(e);
  if (!drag) return undefined;
  const zero = drag.value(0);
  let shown = zero;
  let delta = 0;
  let back: (() => void) | undefined;
  let tried = false;
  return {
    drag,
    /** False: it was that already. */
    to(next: number): boolean {
      const text = drag.value(next);
      if (text === shown) return false;
      delta = next;
      shown = text;
      back ??= o.keep?.();
      tried = true;
      drag.write(delta, { transient: true });
      drag.show?.(delta);
      return true;
    },
    /** False: it was never anything else. */
    end(kept: boolean): boolean {
      // As it was, then the outcome: one step.
      drag.forget?.();
      back?.();
      if (kept && shown !== zero) drag.write(delta);
      else if (tried && !o.keep && !kept) {
        drag.write(0);
        drag.show?.(0);
      }
      o.done?.();
      return tried;
    },
  };
}
type Change = NonNullable<ReturnType<typeof change>>;

/** Makes `handle` change a number: dragged, and with the wheel over it. */
export function scrubOn(handle: HTMLElement, o: ScrubOptions): () => void {
  const undrag = dragOn(handle, o);
  const unturn = turnOn(handle, o);
  return () => (undrag(), unturn());
}

function dragOn(handle: HTMLElement, o: ScrubOptions): () => void {
  let pressed = false;
  // Pressing it doesn't put the cursor in it: that is for a click, which it isn't yet.
  const mousedown = (ev: Event) => pressed && ev.preventDefault();

  const pointerdown = (ev: PointerEvent) => {
    if (ev.button !== 0 || o.skip?.(ev)) return;
    pressed = true;
    const active = document.activeElement;
    // What was being typed elsewhere is meant.
    if (active instanceof HTMLElement && active !== document.body && !holdsFocus(handle)) active.blur();

    /** It was a click: the cursor goes where pressing it would have put it, had it not been held back. */
    const type = () => {
      const field = handle instanceof HTMLInputElement ? handle : handle.querySelector('input');
      if (!field || field.disabled || holdsFocus(field)) return;
      field.focus();
      // Typing takes the number's place.
      if (field.type !== 'checkbox' && field.selectionStart === field.selectionEnd) field.select();
    };

    let x = ev.clientX;
    let now: Change | undefined;
    /** How far it went, in steps: a modifier changes the pace from here on, not what was done. */
    let gone = 0;
    let way = 0;
    let stuck: ReturnType<typeof setInterval> | undefined;
    let last = { e: ev, at: 0 };
    let keys = { fine: false, tens: false };

    const apply = () => {
      if (!now) return;
      const { from, step } = now.drag;
      const by = Math.round(gone) * step;
      const tens = 10 * step;
      now.to(round(keys.tens ? Math.round((from + by) / tens) * tens - from : by, step));
    };
    const mods = (e: PointerEvent | KeyboardEvent) => (keys = { fine: e.altKey, tens: e.shiftKey || e.ctrlKey || e.metaKey });

    const start = (e: PointerEvent): boolean => {
      now = change(o, ev);
      if (!now) return false;
      handle.setPointerCapture?.(e.pointerId);
      document.documentElement.classList.add(DRAGGING);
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
      if (!now) {
        const by = e.clientX - x;
        if (Math.abs(by) < THRESHOLD) return;
        if (!start(e)) return (stop(), type());
        x += Math.sign(by) * THRESHOLD;
      }
      mods(e);
      const by = e.clientX - x;
      if (by) way = Math.sign(by);
      gone += (by / pace(now!.drag.step)) * (keys.fine ? 0.1 : 1);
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
      document.documentElement.classList.remove(DRAGGING);
      handle.hasPointerCapture?.(ev.pointerId) && handle.releasePointerCapture(ev.pointerId);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== ev.pointerId) return;
      const did = now;
      stop();
      if (!did) return type();
      swallowClick();
      // A hand that shook a little while it clicked.
      if (!did.end(true)) type();
    };
    const key = (e: KeyboardEvent) => {
      if (!now) return;
      if (e.type === 'keydown' && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        stop();
        swallowClick(true);
        return now.end(false);
      }
      // Alone, it would go to the browser's menu on Windows.
      if (e.key === 'Alt') e.preventDefault();
      mods(e);
      apply();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
  };
  handle.addEventListener('mousedown', mousedown);
  handle.addEventListener('pointerdown', pointerdown);
  return () => {
    handle.removeEventListener('mousedown', mousedown);
    handle.removeEventListener('pointerdown', pointerdown);
  };
}

/** The wheel alone, for where dragging does something else. */
export function turnOn(handle: HTMLElement, o: ScrubOptions): () => void {
  let end: ((kept?: boolean) => void) | undefined;
  let turn: ((e: WheelEvent) => void) | undefined;

  const start = (first: WheelEvent) => {
    const now = change(o, first);
    if (!now) return;
    const { step } = now.drag;
    let timer: ReturnType<typeof setTimeout>;
    let delta = 0;
    /** What a touchpad scrolled, short of a step. */
    let rest = 0;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Shift' || e.key === 'Alt') return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopImmediatePropagation();
          return end?.(false);
        }
      }
      end?.();
    };
    const OVER = ['pointerdown', 'keydown', 'blur'] as const;
    end = (kept = true) => {
      end = turn = undefined;
      clearTimeout(timer);
      OVER.forEach((type) => window.removeEventListener(type, away, true));
      document.documentElement.classList.remove(TURNING);
      now.end(kept);
    };
    turn = (e) => {
      // With Shift a wheel goes sideways.
      const raw = -(e.deltaY || e.deltaX);
      const px = e.deltaMode ? raw * WHEEL.notch : raw;
      let by: number;
      if (Math.abs(px) >= WHEEL.notch) by = Math.sign(px);
      else {
        rest = Math.sign(rest) === -Math.sign(px) ? px : rest + px;
        by = Math.trunc(rest / WHEEL.perStep);
        rest -= by * WHEEL.perStep;
      }
      const next = round(delta + by * step * (e.shiftKey ? 10 : 1), step);
      // At its limit it stays there: the way back starts at once.
      if (by && now.to(next)) delta = next;
      clearTimeout(timer);
      timer = setTimeout(() => end?.(), WHEEL.over);
    };
    OVER.forEach((type) => window.addEventListener(type, away, true));
    document.documentElement.classList.add(TURNING);
  };

  const wheel = (e: WheelEvent) => {
    // That zooms.
    if (e.ctrlKey || e.metaKey || !(e.deltaY || e.deltaX)) return;
    if (document.documentElement.classList.contains(DRAGGING)) return;
    if (!turn) {
      if (!holdsFocus(handle) && inScroller(handle)) return;
      start(e);
      if (!turn) return;
    }
    e.preventDefault();
    e.stopPropagation();
    (turn as (e: WheelEvent) => void)(e);
  };
  handle.addEventListener('wheel', wheel, { passive: false });
  return () => {
    end?.();
    handle.removeEventListener('wheel', wheel);
  };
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
