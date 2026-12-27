/** What every field of the Design panel is made of: its element, its state, and putting it back. */
import { uiIcon } from '../../icons';
import type { Binding, FieldValue } from '../binding';

export interface Field {
  el: HTMLElement;
  update(): void;
  /** Number fields: makes dragging `handle` sideways change the number too. */
  scrubBy?(handle: HTMLElement): void;
  /** Its value taken away: what it inherits shows again. */
  reset?(): void;
}

export const CLS = 'mjf';

export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | undefined> = {},
  html = '',
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  Object.keys(attrs).forEach((name) => attrs[name] !== undefined && node.setAttribute(name, attrs[name]!));
  if (html) node.innerHTML = html;
  return node;
};

export function escapeHtml(str: string) {
  return String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}
export const escapeAttr = escapeHtml;

export const isFocused = (el: Element) => typeof document !== 'undefined' && el.contains(document.activeElement);

export const MIXED = 'Mixed';

/** Mark a field container with the value's state (override / inherited / base-only). */
export function paintState(el: HTMLElement, v: FieldValue, binding: Binding) {
  el.toggleAttribute?.('data-overridden', v.overridden);
  el.toggleAttribute?.('data-inherited', v.inherited);
  el.toggleAttribute?.('data-base-only', v.baseOnly);
  el.toggleAttribute?.('data-mixed', !!v.mixed);
  el.toggleAttribute?.('data-set', !!v.mixed || (v.value !== '' && !v.inherited));
  if (v.mixed) {
    const all = v.mixed.map((x) => x || 'not set');
    el.title = `${all.slice(0, 6).join(', ')}${all.length > 6 ? '…' : ''}\nWhat you set here goes to all of them`;
    return;
  }
  const scope = binding.tier[0].toUpperCase() + binding.tier.slice(1);
  if (v.baseOnly && binding.tier !== 'base') el.title = 'Applies to all devices (can’t vary per device)';
  else if (v.overridden) el.title = `${scope} override. ↺ takes it away`;
  else if (v.from) el.title = `From “${v.from}”. Editing sets this element’s own value`;
  else if (v.inherited) el.title = binding.isOverrideTier() ? `Inherited. Editing sets a ${scope} override` : 'Inherited. Editing sets its own value';
  else el.removeAttribute('title');
}

/**
 * Takes a value away, by the names it is stored under: on a device its
 * override, in the base what the block sets itself. What can't differ per
 * device is always the base's.
 */
export function resetValue(binding: Binding, attrs: string[]): void {
  const own = binding.isOverrideTier() ? attrs.filter((a) => binding.canOverride(a)) : [];
  const rest = attrs.filter((a) => !own.includes(a));
  if (own.length) binding.reset(own);
  if (rest.length) binding.set(Object.fromEntries(rest.map((a) => [a, ''])));
}

/** Small ↺ button: the value goes, what it inherits shows again. */
export function resetButton(binding: Binding, attrs: string[]) {
  const btn = h('button', { type: 'button', class: `${CLS}-reset`, title: 'Reset to inherited value', 'aria-label': 'Reset' }, uiIcon('reset'));
  btn.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    resetValue(binding, attrs);
  });
  return btn;
}
