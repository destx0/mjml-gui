/** A color: a swatch that opens the browser's picker, its value, and the brand's and recent ones. */
import { uiIcon } from '../../icons';
import { isMahActive } from '../../mah/editor/state';
import { mahTokens } from '../../mah/editor/tokens';
import { leave } from '../../ui/feel';
import type { Binding, FieldValue } from '../binding';
import { recentColors, rememberColor } from '../recentColors';
import { TRY, tryOnHover, tryValue } from '../tryOut';
import { CLS, type Field, MIXED, escapeAttr, escapeHtml, h, isFocused, paintState, resetButton, resetValue } from './base';

export function toHexColor(value: string): string | null {
  const v = String(value || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return v.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${v.slice(1).split('').map((c) => c + c).join('')}`.toLowerCase();
  if (!v || typeof document === 'undefined') return null;
  const probe = document.createElement('span');
  probe.style.color = v;
  if (!probe.style.color) return null;
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).color;
  probe.remove();
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb);
  return m ? `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : null;
}

/** Colours that differ, side by side. */
export function paintMixed(swatch: HTMLElement, v: FieldValue) {
  const colors = (v.mixed || []).slice(0, 4);
  const stops = colors.map((c, i) => `${toHexColor(c) || 'transparent'} ${(i / colors.length) * 100}% ${((i + 1) / colors.length) * 100}%`);
  swatch.style.background = stops.length ? `linear-gradient(90deg, ${stops.join(', ')}), repeating-conic-gradient(#d9d9d9 0 25%, #fff 0 50%) 0 0 / 8px 8px` : '';
}

export function colorField(
  binding: Binding,
  o: {
    attr: string;
    label?: string;
    title?: string;
    placeholder?: string;
    /** What "remove" sets (e.g. `transparent` where an empty value means a default color). */
    clearTo?: string;
  },
): Field {
  const el = h('div', { class: `${CLS}-input ${CLS}-color ${CLS}-full`, 'data-attr': o.attr });
  const swatch = h('span', { class: `${CLS}-swatch`, title: 'Pick a color' });
  const picker = h('input', { type: 'color', tabindex: '-1', 'aria-label': `${o.title || o.attr} picker` });
  swatch.appendChild(picker);
  const input = h('input', { type: 'text', spellcheck: 'false', 'aria-label': o.title || o.attr, placeholder: o.placeholder || 'None' });
  const lab = o.label ? h('span', { class: `${CLS}-color-lab` }, escapeHtml(o.label)) : null;
  const clearTitle = o.clearTo ? 'No fill (transparent)' : 'Remove';
  const clear = h('button', { type: 'button', class: `${CLS}-clear`, title: clearTitle, 'aria-label': clearTitle }, uiIcon('minus'));
  el.append(swatch, input);
  lab && el.append(lab);
  const brand = h('button', { type: 'button', class: `${CLS}-brand`, title: 'Brand and recent colors', 'aria-label': 'Brand and recent colors', 'aria-haspopup': 'true' }, uiIcon('palette'));
  el.append(brand, clear, resetButton(binding, [o.attr]));
  brand.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openBrandColors(binding.editor, brand, binding.get(o.attr).value, (color) => pick(color), tryValue(binding, o.attr));
  });

  const update = () => {
    const v = binding.get(o.attr);
    paintState(el, v, binding);
    const hex = toHexColor(v.value);
    swatch.style.setProperty('--sw', v.value || 'transparent');
    paintMixed(swatch, v);
    el.toggleAttribute?.('data-empty', !v.value && !v.mixed);
    if (hex) picker.value = hex;
    if (isFocused(input)) return;
    input.value = v.inherited ? '' : /^#[0-9a-f]{3,8}$/i.test(v.value) ? v.value.toUpperCase() : v.value;
    input.placeholder = v.mixed ? MIXED : v.inherited ? v.value : o.placeholder || 'None';
  };
  const set = (value: string, transient = false) => binding.set({ [o.attr]: value }, { transient });

  const pick = (value: string) => {
    set(value);
    rememberColor(value);
  };

  let before: string | null = null;
  picker.addEventListener('focus', () => (before = binding.get(o.attr).inherited ? '' : binding.get(o.attr).value));
  picker.addEventListener('click', () => (before = binding.get(o.attr).inherited ? '' : binding.get(o.attr).value));
  picker.addEventListener('input', () => {
    set(picker.value, true);
    input.value = picker.value.toUpperCase();
    swatch.style.setProperty('--sw', picker.value);
  });
  picker.addEventListener('change', () => {
    binding.commit({ [o.attr]: picker.value }, { [o.attr]: before ?? '' });
    rememberColor(picker.value);
    before = null;
    update();
  });
  input.addEventListener('change', () => {
    let next = input.value.trim();
    if (/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(next)) next = `#${next}`;
    pick(next);
    update();
  });
  input.addEventListener('keydown', (ev) => ev.key === 'Enter' && input.blur());
  clear.addEventListener('click', () => set(o.clearTo ?? ''));
  update();
  return { el, update, reset: () => resetValue(binding, [o.attr]) };
}

/**
 * Under a color field: the last colors picked, then the email's color tokens
 * (`--name: #hex` in `styles/tokens.css`). Click one to use it.
 */
export function openBrandColors(editor: Binding['editor'], anchor: HTMLElement, current: string, use: (color: string) => void, show: (color: string | null) => void = () => {}) {
  document.querySelector(`.${CLS}-brand-pop`)?.remove();
  const doc = anchor.ownerDocument || document;
  const pop = h('div', { class: `${CLS}-brand-pop mah-token-pop`, role: 'dialog', 'aria-label': 'Colors' });
  const back = tryOnHover(pop, show);
  const close = () => {
    back();
    leave(pop, {}, 80);
    doc.removeEventListener('mousedown', outside, true);
    doc.removeEventListener('keydown', esc, true);
  };
  const outside = (ev: Event) => !pop.contains(ev.target as Node) && ev.target !== anchor && close();
  const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && close();
  const paint = () => {
    pop.innerHTML = '';
    const tokens = isMahActive(editor) ? mahTokens(editor).colors : [];
    const recent = recentColors();
    if (recent.length) {
      const row = h('div', { class: `${CLS}-recent`, role: 'group', 'aria-label': 'Recent colors' });
      recent.forEach((color) => {
        const chip = h('button', {
          type: 'button',
          class: `${CLS}-brand-chip`,
          title: `${color.toUpperCase()} (recent)`,
          [TRY]: color,
          'aria-label': color,
          'aria-pressed': String(color === String(current).toLowerCase()),
        });
        chip.style.setProperty('--sw', color);
        chip.addEventListener('click', () => {
          close();
          use(color);
        });
        row.appendChild(chip);
      });
      pop.appendChild(row);
    }
    tokens.forEach((tok) => {
      const item = h(
        'button',
        {
          type: 'button',
          class: 'mah-tok-item',
          title: `${tok.name}: ${tok.value}`,
          [TRY]: tok.value,
          'aria-label': `${tok.name} (${tok.value})`,
          'aria-pressed': String(tok.value.toLowerCase() === String(current).toLowerCase()),
        },
        `<span class="mah-tok-sw" style="--sw:${escapeAttr(tok.value)}"></span><span class="mah-tok-name">${escapeHtml(tok.name)}</span><span class="mah-tok-val">${escapeHtml(tok.value)}</span>`,
      );
      item.addEventListener('click', () => {
        close();
        use(tok.value);
      });
      pop.appendChild(item);
    });
    if (!tokens.length && !recent.length) pop.appendChild(h('span', { class: `${CLS}-brand-empty` }, 'Name colors in :root { --brand: #…; } in styles/tokens.css'));
  };
  paint();
  const r = anchor.getBoundingClientRect();
  pop.style.left = `${Math.max(8, Math.min(Math.round(r.right - 180), window.innerWidth - 208))}px`;
  doc.body.appendChild(pop);
  // Below the field; where the page ends before the list does, above it.
  const height = pop.offsetHeight;
  const up = r.bottom + 4 + height > innerHeight - 8 && r.top > height + 12;
  pop.style.top = `${Math.round(up ? r.top - height - 4 : Math.max(8, Math.min(r.bottom + 4, innerHeight - height - 8)))}px`;
  (pop.querySelector<HTMLElement>('[aria-pressed="true"]') || pop.querySelector('button'))?.focus();
  doc.addEventListener('mousedown', outside, true);
  doc.addEventListener('keydown', esc, true);
  return pop;
}
