/** The font of a text. */
import { leave } from '../../ui/feel';
import type { Binding } from '../binding';
import { TRY, tryOnHover, tryValue } from '../tryOut';
import { CLS, type Field, escapeHtml, h } from './base';
import { selectField } from './basic';

/**
 * The font of a text: a select whose list shows each font in itself, and in
 * the email while it is pointed at. Typing a name still jumps to it.
 */
export function fontField(binding: Binding, o: Parameters<typeof selectField>[1]): Field {
  const field = selectField(binding, o);
  const select = field.el.querySelector('select')!;
  let close: (() => void) | null = null;
  const open = () => {
    if (close) return close();
    const current = select.value;
    const pop = h('div', { class: `${CLS}-brand-pop mah-token-pop ${CLS}-font-pop`, role: 'dialog', 'aria-label': o.title || 'Font' });
    const options = o.allowEmpty === undefined ? o.options : [{ value: '', label: o.allowEmpty }, ...o.options];
    options.forEach((opt) => {
      const item = h('button', { type: 'button', class: 'mah-tok-item', [TRY]: opt.value, 'aria-pressed': String(opt.value === current) }, `<span>${escapeHtml(opt.label)}</span>`);
      if (opt.value) item.style.fontFamily = opt.value;
      item.addEventListener('click', () => {
        close?.();
        binding.set({ [o.attr]: opt.value });
        field.update();
      });
      pop.append(item);
    });
    const back = tryOnHover(pop, tryValue(binding, o.attr));
    const outside = (e: Event) => !pop.contains(e.target as Node) && !field.el.contains(e.target as Node) && close?.();
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close?.();
      select.focus();
    };
    close = () => {
      close = null;
      back();
      leave(pop, {}, 80);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', esc, true);
    };
    document.body.append(pop);
    const r = field.el.getBoundingClientRect();
    const height = pop.offsetHeight;
    const up = r.bottom + 4 + height > innerHeight - 8 && r.top > height + 12;
    pop.style.width = `${Math.max(180, Math.round(r.width))}px`;
    pop.style.left = `${Math.max(8, Math.min(Math.round(r.left), innerWidth - Math.max(180, r.width) - 8))}px`;
    pop.style.top = `${Math.round(up ? r.top - height - 4 : Math.max(8, Math.min(r.bottom + 4, innerHeight - height - 8)))}px`;
    (pop.querySelector<HTMLElement>('[aria-pressed="true"]') || pop.querySelector('button'))?.focus();
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', esc, true);
  };
  select.addEventListener('mousedown', (e) => {
    if (e.button) return;
    e.preventDefault();
    select.focus();
    open();
  });
  select.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ' && !(e.altKey && /^Arrow(Up|Down)$/.test(e.key))) return;
    e.preventDefault();
    open();
  });
  return field;
}
