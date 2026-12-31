/**
 * Spacing changed by dragging its number on the canvas: a block's padding and
 * margin (the inspector's labels) and the gap between columns (`overlay.ts`).
 * In steps of 4 px, Shift: 1 px, Esc: back. The wheel goes by 1 px (Shift: 10).
 * A double click types it instead.
 */
import type { Component, Editor } from 'grapesjs';
import { batch } from 'grapesjs';
import { sum } from '../../../core/math';
import { turnOn } from '../../../core/scrub';
import { scrubInput } from '../../../core/scrubInput';
import { px } from '../../lower';
import { Side, evSpacingGuides, SIDES, isSpacingGuidesOn } from '../../../ui/canvasInspector';
import { readAttr, setAttrs } from '../attrs';
import { isMahActive } from '../state';
import { frameBox } from './stage';

const STEP = 4;
const MAX = 200;

export interface NumberDrag {
  from: number;
  axis: 'x' | 'y';
  /** Moving down or right: more (1) or less (-1). */
  sign: 1 | -1;
  write: (n: number) => void;
}

/** Follow the pointer from `e` on: each step is shown on the canvas, letting go makes it one undo step. */
export function dragNumber(editor: Editor, e: PointerEvent, handle: HTMLElement, { from, axis, sign, write }: NumberDrag): void {
  if (e.button) return;
  e.preventDefault();
  e.stopPropagation();
  const um = editor.UndoManager;
  const scale = frameBox(editor)?.scale || 1;
  const start = axis === 'x' ? e.clientX : e.clientY;
  let now = from;
  let trial: { cancel(): void } | undefined;
  handle.setPointerCapture(e.pointerId);
  handle.setAttribute('data-drag', '');
  const back = () => {
    trial?.cancel();
    trial = undefined;
  };
  const move = (ev: PointerEvent) => {
    const by = (((axis === 'x' ? ev.clientX : ev.clientY) - start) / scale) * sign;
    const step = ev.shiftKey ? 1 : STEP;
    const next = Math.abs(by) < 2 ? from : Math.max(0, Math.min(MAX, Math.round((from + by) / step) * step));
    if (next === now) return;
    now = next;
    batch(() => {
      back();
      if (now !== from) trial = um.tryOut(() => write(now), { quiet: true });
    });
    editor.trigger(evSpacingGuides, isSpacingGuidesOn());
  };
  const end = (keep: boolean) => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', up);
    handle.removeEventListener('pointercancel', stop);
    window.removeEventListener('keydown', key, true);
    handle.removeAttribute('data-drag');
    batch(() => {
      back();
      if (keep && now !== from) um.group(() => write(now));
    });
    editor.trigger(evSpacingGuides, isSpacingGuidesOn());
  };
  const up = () => end(true);
  const stop = () => end(false);
  const key = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    stop();
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', up);
  handle.addEventListener('pointercancel', stop);
  window.addEventListener('keydown', key, true);
}

/** The wheel over the number: a turn of it is one undo step. */
export function turnNumber(editor: Editor, handle: HTMLElement, read: () => Pick<NumberDrag, 'from' | 'write'> | undefined): void {
  const um = editor.UndoManager;
  let trial: { cancel(): void } | undefined;
  const back = () => {
    trial?.cancel();
    trial = undefined;
  };
  turnOn(handle, {
    keep: () => back,
    begin: () => {
      const now = read();
      if (!now) return undefined;
      const at = (delta: number) => Math.max(0, Math.min(MAX, now.from + delta));
      return {
        from: now.from,
        step: 1,
        value: (delta) => String(at(delta)),
        write: (delta, opts) =>
          batch(() => {
            if (!opts?.transient) return um.group(() => now.write(at(delta)));
            back();
            trial = um.tryOut(() => now.write(at(delta)), { quiet: true });
          }),
      };
    },
    done: () => editor.trigger(evSpacingGuides, isSpacingGuidesOn()),
  });
}

/** What was typed as whole px, or undefined when it isn't a length: `24`, `24px`, `8*3`, `+4`. */
export function typedPx(text: string, from: number): number | undefined {
  const s = sum(text, { num: from, unit: 'px' });
  const n = s ? (s.unit === 'px' || !s.unit ? s.num : undefined) : /^\s*\d*[.,]?\d+\s*(px)?\s*$/i.test(text) ? parseFloat(text.replace(',', '.')) : undefined;
  return n === undefined ? undefined : Math.max(0, Math.round(n));
}

/** A field in the number's place, to type it: Enter or a click elsewhere keeps it (one undo step), Esc doesn't. */
export function typeNumber(editor: Editor, handle: HTMLElement, { from, write }: Pick<NumberDrag, 'from' | 'write'>): void {
  const r = handle.getBoundingClientRect();
  const look = getComputedStyle(handle);
  const input = document.createElement('input');
  input.className = 'mah-num-edit';
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.setAttribute('aria-label', 'Spacing in px');
  input.value = String(from);
  Object.assign(input.style, { left: `${r.left + r.width / 2}px`, top: `${r.top + r.height / 2}px`, background: look.backgroundColor, color: look.color });
  const frame = editor.Canvas.getWindow();
  let open = true;
  const close = (keep: boolean) => {
    if (!open) return;
    open = false;
    frame?.removeEventListener('scroll', done);
    window.removeEventListener('resize', done);
    editor.off('destroy', drop);
    const n = typedPx(input.value, from);
    input.remove();
    if (keep && n !== undefined && n !== from) editor.UndoManager.group(() => write(n));
    editor.trigger(evSpacingGuides, isSpacingGuidesOn());
  };
  const done = () => close(true);
  const drop = () => close(false);
  input.addEventListener('blur', done);
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Enter') done();
    else if (e.key === 'Escape') drop();
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const n = typedPx(input.value, from) ?? from;
      input.value = String(Math.max(0, n + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)));
    } else return;
    e.preventDefault();
  });
  frame?.addEventListener('scroll', done);
  window.addEventListener('resize', done);
  editor.on('destroy', drop);
  document.body.appendChild(input);
  scrubInput(input, { min: 0, max: MAX, wheelOnly: true });
  input.focus();
  input.select();
}

/** The four sides of a `padding`/`margin` value, or none when it's not plain lengths. */
function sidesOf(value: string | null | undefined): Record<Side, string> | undefined {
  const parts = (value || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length || parts.length > 4 || parts.some((p) => /[(${#]/.test(p))) return undefined;
  const [top, right = top, bottom = top, left = right] = parts;
  return { top, right, bottom, left };
}
const shortest = ({ top, right, bottom, left }: Record<Side, string>): string =>
  (left !== right ? [top, right, bottom, left] : bottom !== top ? [top, right, bottom] : right !== top ? [top, right] : [top]).join(' ');

/** One side of a block's padding or margin, written the way its style is. */
export function setSpacing(c: Component, kind: 'padding' | 'margin', side: Side, n: number): void {
  const own = `style:${kind}-${side}`;
  const all = sidesOf(readAttr(c, `style:${kind}`));
  if (readAttr(c, own) === undefined && all) setAttrs(c, { [`style:${kind}`]: shortest({ ...all, [side]: n ? `${n}px` : '0' }) });
  else setAttrs(c, { [own]: n ? `${n}px` : '0' });
}

export const gapOf = (row: Component): number => px(readAttr(row, 'gap') ?? '') ?? 0;

export default function loadSpacingDrag(editor: Editor): void {
  if (typeof document === 'undefined') return;
  /** The spacing number under the pointer: what it stands for. */
  const labelAt = (e: Event) => (e.target instanceof HTMLElement ? (e.target.closest('.mjci-label') as HTMLElement | null) : null);
  const numberAt = (label: HTMLElement | null) => {
    const c = label && isMahActive(editor) && (editor.getSelected() as Component | undefined);
    if (!label || !c) return undefined;
    const side = label.dataset.side as Side;
    if (!SIDES.includes(side)) return undefined;
    const kind = label.dataset.kind === 'pad' ? 'padding' : 'margin';
    const number: NumberDrag = {
      from: Number(label.textContent) || 0,
      axis: side === 'left' || side === 'right' ? 'x' : 'y',
      sign: side === 'right' ? -1 : 1,
      write: (n) => setSpacing(c, kind, side, n),
    };
    return { label, number };
  };
  const down = (e: PointerEvent) => {
    const at = numberAt(labelAt(e));
    if (at) dragNumber(editor, e, at.label, at.number);
  };
  const twice = (e: MouseEvent) => {
    const at = numberAt(labelAt(e));
    if (!at) return;
    e.preventDefault();
    e.stopPropagation();
    typeNumber(editor, at.label, at.number);
  };
  const turning = new WeakSet<HTMLElement>();
  /** On its way to a label for the first time: from here on that one listens. */
  const wheel = (e: WheelEvent) => {
    const label = labelAt(e);
    if (!label || turning.has(label)) return;
    turning.add(label);
    turnNumber(editor, label, () => numberAt(label)?.number);
  };
  document.addEventListener('wheel', wheel, { capture: true, passive: true });
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('dblclick', twice, true);
  editor.on('destroy', () => {
    document.removeEventListener('wheel', wheel, true);
    document.removeEventListener('pointerdown', down, true);
    document.removeEventListener('dblclick', twice, true);
  });
}
