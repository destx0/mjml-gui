/** A number: type it, a sum, drag it, or scroll over it; ‹ › one step at a time. */
import { type UiIconName, uiIcon } from '../../icons';
import { sum } from '../../core/math';
import type { Binding, FieldValue, SetOptions } from '../binding';
import { combined, eachOf, setEach } from '../several';
import { CLS, type Field, MIXED, h, isFocused, paintState, resetButton, resetValue } from './base';
import { type Drag, scrubOn } from './scrub';
import { isNumberValue, normalizeInput, round, splitUnit } from './values';

export interface NumberFieldOptions {
  /** Takes several values typed at once ("0 0 8px 8px"). */
  whole?: (text: string) => void;
  attr: string;
  /** Short text (`Top`) or an icon name: said only where a row has more than one. */
  label?: string;
  icon?: UiIconName;
  title?: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  /** Read/write through custom functions (e.g. card gap) instead of the binding's attribute. */
  read?: (b: Binding) => FieldValue;
  /** As it is drawn, where none is set: what the arrows and dragging start from. */
  drawn?: (b: Binding) => string;
  /** What a new value makes of a block's own attributes (default: `attr` itself). */
  values?: (value: string, b: Binding) => Record<string, string>;
  write?: (value: string, opts?: SetOptions) => void;
  /** The names it is stored under, for ↺ (default: `attr`; one side of a padding is part of the padding). */
  names?: string[];
  full?: boolean;
}

/** Sizes: dragged down, they stop at nothing. */
const SIZE = /(^|[:-])(width|height|size|gap|cols|at)$/;

/** Ems go in tenths; a line height in px goes by whole ones, as a factor by tenths. */
const stepIn = (unit: string, step: number) => (/^r?em$/i.test(unit) ? Math.min(step, 0.1) : unit && step < 0.5 ? 1 : step);

export function numberField(binding: Binding, o: NumberFieldOptions): Field {
  const unit = o.unit ?? 'px';
  const step = o.step ?? 1;
  const min = o.min ?? (SIZE.test(o.attr) ? 0 : undefined);
  const names = o.names ?? [o.attr];
  const el = h('label', { class: `${CLS}-input ${CLS}-num${o.full ? ` ${CLS}-full` : ''}`, 'data-attr': o.attr });
  const lab = h('span', { class: `${CLS}-lab` }, o.icon ? uiIcon(o.icon) : o.label || '');
  const input = h('input', { type: 'text', spellcheck: 'false', 'aria-label': o.title || o.attr, inputmode: 'decimal' });
  const unitEl = h('span', { class: `${CLS}-unit` }, unit);
  const stepper = (by: number) => h('span', { class: `${CLS}-step`, 'data-by': String(by), 'aria-hidden': 'true' }, by < 0 ? '‹' : '›');
  el.append(lab, stepper(-1), input, unitEl, stepper(1), resetButton(binding, names));

  const readOf = (b: Binding) => (o.read ? o.read(b) : b.get(o.attr));
  const read = () => combined(eachOf(binding).map(readOf));
  const valuesOf = (value: string, b: Binding) => (o.values ? o.values(value, b) : { [o.attr]: value });
  const write = (value: string, opts?: SetOptions) => (o.write ? o.write(value, opts) : setEach(binding, (b) => valuesOf(value, b), opts));

  const clamp = (n: number) => Math.min(Math.max(n, min ?? -Infinity), o.max ?? Infinity);

  /** Values that differ: each goes up or down from its own. */
  const stepEach = (delta: number, from: Map<Binding, string>, opts?: SetOptions) =>
    setEach(
      binding,
      (b) => {
        const { num, unit: u } = splitUnit(from.get(b) ?? '');
        return num === null ? {} : valuesOf(`${clamp(round(num + delta, step))}${u || unit}`, b);
      },
      opts,
    );
  const start = (b: Binding) => readOf(b).value || o.drawn?.(b) || '';
  /** Each from its own: they differ, or none has one and they may be drawn differently. */
  const apart = (v: FieldValue) => !!binding.each && (!!v.mixed || (!v.value && !!o.drawn));
  const now = () => new Map(eachOf(binding).map((b) => [b, start(b)]));

  const update = (typed = false) => {
    const v = read();
    paintState(el, v, binding);
    if (!el.title && o.title) el.title = o.title;
    const { num, unit: u } = splitUnit(v.value);
    unitEl.textContent = num !== null ? u || unit : '';
    unitEl.dataset.unit = unitEl.textContent;
    if (!typed && isFocused(input)) return;
    if (v.inherited) {
      input.value = '';
      input.placeholder = num !== null ? String(num) : v.value || o.placeholder || '';
    } else {
      input.value = num !== null ? String(num) : v.value;
      input.placeholder = v.mixed ? MIXED : o.placeholder || '';
    }
  };

  /** A sum: `24*2`, or going on from the value (`*2`, `+8`): several blocks each from their own. */
  const worked = (typed: string): string | undefined => {
    const result = (b: Binding): string | undefined => {
      const now = splitUnit(start(b));
      const v = sum(typed, { num: now.num ?? 0, unit: now.unit || unit });
      return v ? `${clamp(v.num)}${v.unit || now.unit || unit}` : undefined;
    };
    if (binding.each && /^\s*[+*/]/.test(typed)) {
      if (result(binding) === undefined) return undefined;
      setEach(binding, (b) => valuesOf(result(b)!, b));
      return '';
    }
    return result(binding);
  };

  const commitTyped = () => {
    const typed = input.value.trim();
    const parts = typed.split(/\s+/);
    if (o.whole && parts.length > 1 && parts.length < 5 && parts.every((p) => splitUnit(p).num !== null)) {
      o.whole(parts.join(' '));
      return update(true);
    }
    const out = /[a-z]\(|[${]/i.test(typed) ? undefined : worked(typed);
    if (out === '') return update(true);
    // Not a size ("12x"): back to what it was.
    if (out === undefined && !isNumberValue(typed)) return update(true);
    let next = out ?? normalizeInput(typed, splitUnit(read().value).unit || unit);
    const { num, unit: u } = splitUnit(next);
    if (num !== null && min !== undefined && num < min) next = `${min}${u}`;
    const current = read();
    if (next === '' && current.inherited) return update(true);
    if (next !== (current.inherited ? '' : current.value)) write(next);
    update(true);
  };

  /** Steps up or down, from what is typed or drawn. */
  const nudge = (steps: number) => {
    const v = read();
    const { num, unit: typed } = splitUnit(input.value || start(binding));
    if (!input.value.trim() && apart(v)) return stepEach(steps * step, now());
    const u = typed || splitUnit(v.value).unit || unit;
    const by = stepIn(u, step);
    const next = `${clamp(round((num ?? 0) + steps * by, by))}${u}`;
    write(next);
    input.value = String(splitUnit(next).num);
  };

  input.addEventListener('change', commitTyped);
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') input.blur();
    if (ev.key === 'Escape') {
      update(true);
      input.blur();
    }
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      nudge((ev.shiftKey ? 10 : 1) * (ev.key === 'ArrowUp' ? 1 : -1));
    }
  });
  const on = (ev: Event, cls: string) => (ev.target as Element).closest?.(`.${CLS}-${cls}`);
  // What is typed stays while the rest of the field is pressed.
  el.addEventListener('mousedown', (ev) => isFocused(input) && ev.target !== input && ev.preventDefault());
  el.addEventListener('click', (ev) => {
    if (on(ev, 'reset')) return;
    const by = on(ev, 'step')?.getAttribute('data-by');
    if (by) {
      ev.preventDefault();
      nudge(Number(by) * (ev.shiftKey ? 10 : 1));
      return update(true);
    }
    if (!isFocused(input)) input.focus();
  });

  const begin = (): Drag => {
    // Typed, and then scrolled: from what was typed.
    if (isFocused(input)) commitTyped();
    const was = read();
    const each = apart(was) && now();
    const { num, unit: u } = splitUnit(was.value || start(binding));
    const by = each ? step : stepIn(u || unit, step);
    const at = (delta: number) => `${clamp(round((num ?? 0) + delta, by))}${u || unit}`;
    return {
      from: each ? 0 : num ?? 0,
      step: by,
      value: (delta) => (each ? String(delta) : at(delta)),
      write: (delta, opts) => (each ? stepEach(delta, each, opts) : write(at(delta), opts)),
      show: (delta) => void (input.value = !each ? String(splitUnit(at(delta)).num) : delta ? `${delta > 0 ? '+' : ''}${delta}` : ''),
      forget: () => binding.forget?.(),
    };
  };
  const scrub = (handle: HTMLElement, skip?: (ev: Event) => boolean) => scrubOn(handle, { editor: binding.editor, begin, done: () => update(true), skip });
  // Anywhere on it, until it is typed in.
  scrub(el, (ev) => isFocused(input) || !!on(ev, 'reset') || !!on(ev, 'step'));

  update();
  return { el, update: () => update(), scrubBy: (handle) => scrub(handle), reset: () => resetValue(binding, names) };
}
