/**
 * Several blocks through one field. It shows what they have in common, else
 * "Mixed"; what is set goes to all of them, as one step to undo. A field that
 * changes a part of a value (one side of a padding, a border's colour) says
 * what that makes of each block's own (`setEach`), so the rest stays theirs.
 */
import { batch } from 'grapesjs';
import type { Binding, FieldValue, SetOptions } from './binding';

/** The values of one block for a field's new value. */
export type Make = (b: Binding) => Record<string, string>;

/** The blocks a field is for, each with its own binding. */
export const eachOf = (b: Binding): Binding[] => b.each ?? [b];

export const setEach = (b: Binding, make: Make, opts?: SetOptions): void => (b.setEach ? b.setEach(make, opts) : b.set(make(b), opts));

/** One value for several: the same everywhere, or `mixed`. */
export function combined(values: FieldValue[]): FieldValue {
  if (values.length === 1) return values[0];
  const [first] = values;
  const shown = new Map(values.map((v) => [v.value.trim().toLowerCase(), v.value]));
  const overridden = values.some((v) => v.overridden);
  const all = {
    value: first.value,
    inherited: !overridden && values.every((v) => v.inherited),
    overridden,
    baseOnly: values.every((v) => v.baseOnly),
    ...(values.every((v) => v.from === first.from) ? { from: first.from } : {}),
  };
  return shown.size < 2 ? all : { ...all, value: '', inherited: false, from: undefined, mixed: Array.from(shown.values()) };
}

const own = (b: Binding, attr: string) => {
  const v = b.get(attr);
  return v.inherited ? '' : v.value;
};

export function severalBinding(list: Binding[]): Binding {
  if (list.length === 1) return list[0];
  const [first] = list;
  /** What each had before a value being tried. */
  let before: Map<Binding, Record<string, string>> | undefined;
  const together = (run: () => void) => batch(() => void first.editor.UndoManager.group(run));

  const setAll = (make: Make, opts: SetOptions = {}) => {
    const next = list.map((b) => ({ b, values: make(b) }));
    if (!opts.transient) {
      const from = before;
      before = undefined;
      return together(() => next.forEach(({ b, values }) => (from?.has(b) ? b.commit(values, from.get(b)!) : b.set(values))));
    }
    const kept = (before ??= new Map());
    next.forEach(({ b, values }) => {
      const was = kept.get(b) ?? {};
      Object.keys(values).forEach((attr) => attr in was || (was[attr] = own(b, attr)));
      kept.set(b, was);
    });
    batch(() => next.forEach(({ b, values }) => b.set(values, opts)));
  };

  return {
    editor: first.editor,
    cmp: first.cmp,
    type: first.type,
    get tier() {
      return first.tier;
    },
    each: list,
    get: (attr) => combined(list.map((b) => b.get(attr))),
    base: (attr) => (list.every((b) => b.base(attr) === first.base(attr)) ? first.base(attr) : ''),
    set: (values, opts) => setAll(() => values, opts),
    setEach: setAll,
    // Each goes back to its own value first, not to the one the field showed.
    commit: (values) => setAll(() => values),
    restore() {
      const from = before;
      before = undefined;
      from && batch(() => from.forEach((values, b) => b.set(values, { transient: true })));
    },
    forget() {
      before = undefined;
      list.forEach((b) => b.forget?.());
    },
    reset: (attrs) => together(() => list.forEach((b) => b.reset(attrs))),
    isOverrideTier: () => first.isOverrideTier(),
    canOverride: (attr) => list.every((b) => b.canOverride(attr)),
  };
}
