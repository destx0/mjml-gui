/**
 * Dragging and scrolling (`scrub.ts`) for a plain input: its number, or the one
 * of several (`8px 12px`, `1px solid #ddd`) under the pointer or at the cursor.
 */
import { round } from './math';
import { type ScrubOptions, scrubOn, turnOn } from './scrub';

export interface InputScrub {
  min?: number;
  max?: number;
  step?: number;
  /** What is pressed and dragged, when more than the input. */
  handle?: HTMLElement;
  /** The wheel only. */
  wheelOnly?: boolean;
  skip?: ScrubOptions['skip'];
  /** What the field makes of a new text. Without it the input says so itself: `input` as it changes, `change` at the end. */
  write?: (text: string, opts?: { transient?: boolean }) => void;
  keep?: ScrubOptions['keep'];
  done?: () => void;
}

/** Numbers that stand on their own: not those in `#336699`, `img-2.png` or `rgb(1 2 3)`. */
const NUMBER = /(^|\s)(-?(?:\d+\.?\d*|\.\d+))(?=(px|pt|pc|em|rem|ex|ch|in|cm|mm|vw|vh|%)?(?:\s|$))/gi;

/** The number of `text` at `offset`, or the one nearest to it. */
export function numberAt(text: string, offset = 0): { start: number; end: number; num: number; unit: string } | undefined {
  // Of a function's own numbers it can't be said what they are.
  if (/[($]/.test(text)) return undefined;
  const all = Array.from(text.matchAll(NUMBER), (m) => {
    const start = m.index + m[1].length;
    const unit = m[3] || '';
    return { start, end: start + m[2].length, num: Number(m[2]), unit, far: Math.max(0, start - offset, offset - (start + m[2].length + unit.length)) };
  });
  return all.sort((a, b) => a.far - b.far)[0];
}

function offsetAt(input: HTMLInputElement, e: PointerEvent | WheelEvent): number {
  if (document.activeElement === input) return input.selectionStart ?? 0;
  const at = (document as { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null }).caretPositionFromPoint?.(e.clientX, e.clientY);
  return at?.offsetNode === input ? at.offset : 0;
}

export function scrubInput(input: HTMLInputElement, o: InputScrub = {}): () => void {
  const handle = o.handle ?? input;
  const say = (type: string) => input.dispatchEvent(new Event(type, { bubbles: true }));
  const options: ScrubOptions = {
    keep: o.keep,
    done: o.done,
    skip: (e) => input.disabled || input.readOnly || document.activeElement === input || !!o.skip?.(e),
    begin: (e) => {
      if (input.disabled || input.readOnly) return undefined;
      const typed = input.value;
      const text = typed.trim() ? typed : input.placeholder;
      const at = numberAt(text, offsetAt(input, e));
      if (!at) return undefined;
      const step = o.step ?? (/em$/i.test(at.unit) || !Number.isInteger(at.num) ? 0.1 : 1);
      const make = (delta: number) => {
        const n = Math.min(Math.max(round(at.num + delta, step), o.min ?? -Infinity), o.max ?? Infinity);
        return delta ? text.slice(0, at.start) + n + text.slice(at.end) : typed;
      };
      return {
        from: at.num,
        step,
        value: make,
        write: (delta, opts) => {
          const next = make(delta);
          const caret = document.activeElement === input ? input.selectionStart : null;
          if (input.value !== next) input.value = next;
          // In the same number, for the next turn.
          if (caret !== null) input.setSelectionRange(Math.min(caret, next.length), Math.min(caret, next.length));
          if (o.write) return o.write(next, opts);
          if (opts?.transient) return void say('input');
          say('input');
          say('change');
        },
      };
    },
  };
  if (o.wheelOnly) return turnOn(handle, options);
  handle.dataset.scrub = '';
  return scrubOn(handle, options);
}
