/** Opacity as a percentage, for the Design panel's row and the number keys (`opacityKeys.ts`). Classic Outlook draws everything solid. */
import type { Binding } from '../../inspector/binding';

export const OPACITY = 'style:opacity';

const toPercent = (v: string) => (/^\s*\d*\.?\d+\s*$/.test(v) ? `${Math.round(Number(v) * 100)}%` : v);
/** All of it is nothing to say. */
const toCss = (v: string) => {
  const n = parseFloat(v);
  return v.trim() === '' || !Number.isFinite(n) || n >= 100 ? '' : String(Math.max(0, n) / 100);
};

/** `style:opacity` in percent; the device it is set for stays. */
export function opacityBinding(b: Binding): Binding {
  const css = (values: Record<string, string>) => Object.fromEntries(Object.entries(values).map(([k, v]) => {
    const out = toCss(v);
    // On a phone "100%" has to undo what the desktop says.
    return [k, out === '' && v.trim() && b.isOverrideTier() && b.base(OPACITY) ? '1' : out];
  }));
  return {
    ...b,
    get tier() {
      return b.tier;
    },
    get: (attr) => {
      const v = b.get(attr);
      return { ...v, value: toPercent(v.value) };
    },
    base: (attr) => toPercent(b.base(attr)),
    set: (values, opts) => b.set(css(values), opts),
    commit: (values, before) => b.commit(css(values), css(before)),
  };
}
