/** Text, a list to choose from, a few choices side by side, and a switch. */
import { type UiIconName, uiIcon } from '../../icons';
import type { Binding, FieldValue } from '../binding';
import { scrubInput } from '../../core/scrubInput';
import { snapshotOf } from '../../mah/editor/snapshot';
import { eachOf } from '../several';
import { CLS, type Field, MIXED, escapeAttr, escapeHtml, h, isFocused, paintState, resetButton, resetValue } from './base';

export function textField(
  binding: Binding,
  o: { attr: string; label?: string; icon?: UiIconName; placeholder?: string; title?: string; full?: boolean; mono?: boolean; /** Sizes are written in it (`8px 12px`): they can be dragged and scrolled. */ sizes?: boolean },
): Field {
  const el = h('label', { class: `${CLS}-input ${CLS}-text${o.full !== false ? ` ${CLS}-full` : ''}`, 'data-attr': o.attr });
  const lab = h('span', { class: `${CLS}-lab ${CLS}-lab-static` }, o.icon ? uiIcon(o.icon) : o.label || '');
  const input = h('input', { type: 'text', spellcheck: 'false', placeholder: o.placeholder || '', 'aria-label': o.title || o.attr });
  if (o.mono) input.classList.add(`${CLS}-mono`);
  if (o.icon || o.label) el.append(lab);
  el.append(input, resetButton(binding, [o.attr]));
  const update = () => {
    const v = binding.get(o.attr);
    paintState(el, v, binding);
    if (isFocused(input)) return;
    input.value = v.inherited ? '' : v.value;
    input.placeholder = v.mixed ? MIXED : v.inherited ? v.value : o.placeholder || '';
  };
  input.addEventListener('change', () => {
    binding.set({ [o.attr]: input.value.trim() });
    update();
  });
  input.addEventListener('keydown', (ev) => ev.key === 'Enter' && input.blur());
  if (o.sizes) {
    scrubInput(input, {
      min: /margin|spacing|indent|position|offset/.test(o.attr) ? undefined : 0,
      keep: () => snapshotOf(binding.editor),
      write: (text, opts) => binding.set({ [o.attr]: text.trim() }, opts),
      done: () => {
        binding.forget?.();
        update();
      },
    });
  }
  update();
  return { el, update, reset: () => resetValue(binding, [o.attr]) };
}

export interface Option {
  value: string;
  label: string;
}

export function selectField(
  binding: Binding,
  o: { attr: string; options: Option[]; label?: string; icon?: UiIconName; title?: string; full?: boolean; allowEmpty?: string },
): Field {
  const el = h('label', { class: `${CLS}-input ${CLS}-select${o.full ? ` ${CLS}-full` : ''}`, 'data-attr': o.attr });
  const select = h('select', { 'aria-label': o.title || o.attr });
  const chevron = h('span', { class: `${CLS}-chev` }, uiIcon('chevron'));
  if (o.icon || o.label) el.append(h('span', { class: `${CLS}-lab ${CLS}-lab-static` }, o.icon ? uiIcon(o.icon) : o.label!));
  el.append(select, chevron, resetButton(binding, [o.attr]));

  const fill = (current: string, mixed: boolean) => {
    const options = [...o.options];
    if (o.allowEmpty !== undefined) options.unshift({ value: '', label: o.allowEmpty });
    if (current && !options.some((opt) => opt.value === current)) options.push({ value: current, label: current });
    select.innerHTML = options.map((opt) => `<option value="${escapeAttr(opt.value)}">${escapeHtml(opt.label)}</option>`).join('');
    mixed && select.insertAdjacentHTML('afterbegin', `<option value="${MIXED}" disabled hidden>${MIXED}</option>`);
  };
  const update = () => {
    const v = binding.get(o.attr);
    paintState(el, v, binding);
    if (isFocused(select) && !select.querySelector(`[value="${MIXED}"]`)) return;
    fill(v.value, !!v.mixed);
    select.value = v.mixed ? MIXED : v.value;
  };
  select.addEventListener('change', () => binding.set({ [o.attr]: select.value }));
  update();
  return { el, update, reset: () => resetValue(binding, [o.attr]) };
}

export interface Segment {
  value: string;
  icon?: UiIconName;
  label?: string;
  title: string;
}

export function segmentedField(
  binding: Binding,
  o: {
    attr: string;
    segments: Segment[];
    full?: boolean;
    title?: string;
    /** Value when the attribute is empty (the default). */
    fallback?: string;
    read?: () => FieldValue;
    write?: (value: string) => void;
    /** Clicking the active segment clears the value (toggle buttons). */
    toggle?: boolean;
  },
): Field {
  const el = h('div', {
    class: `${CLS}-seg${o.full ? ` ${CLS}-full` : ''}`,
    role: 'radiogroup',
    'aria-label': o.title || o.attr,
    'data-attr': o.attr,
  });
  const read = () => (o.read ? o.read() : binding.get(o.attr));
  const write = (value: string) => (o.write ? o.write(value) : binding.set({ [o.attr]: value }));
  const buttons = o.segments.map((seg) => {
    const btn = h(
      'button',
      { type: 'button', role: 'radio', class: `${CLS}-seg-btn`, title: seg.title, 'aria-label': seg.title, 'data-value': seg.value },
      seg.icon ? uiIcon(seg.icon) : `<span>${escapeHtml(seg.label || seg.value)}</span>`,
    );
    btn.addEventListener('click', () => {
      const now = read();
      const current = now.mixed ? null : now.value || o.fallback || '';
      if (current === seg.value) {
        o.toggle && write('');
        return;
      }
      write(seg.value);
    });
    el.appendChild(btn);
    return btn;
  });
  el.appendChild(resetButton(binding, [o.attr]));
  const update = () => {
    const v = read();
    paintState(el, v, binding);
    const current = v.mixed ? null : v.value || o.fallback || '';
    buttons.forEach((btn) => btn.setAttribute('aria-checked', String(btn.dataset.value === current)));
  };
  update();
  return { el, update, reset: () => resetValue(binding, [o.attr]) };
}

export function toggleField(
  binding: Binding,
  o: { attr: string; label: string; title?: string; on?: string; off?: string; read?: (b: Binding) => boolean; write?: (on: boolean) => void },
): Field {
  const el = h('label', { class: `${CLS}-toggle ${CLS}-full`, 'data-attr': o.attr, ...(o.title ? { title: o.title } : {}) });
  const input = h('input', { type: 'checkbox', role: 'switch' });
  el.append(input, h('span', { class: `${CLS}-switch` }), h('span', { class: `${CLS}-toggle-lab` }, escapeHtml(o.label)));
  const onValue = o.on ?? 'true';
  const readOf = (b: Binding) => (o.read ? o.read(b) : b.get(o.attr).value === onValue);
  const update = () => {
    const all = eachOf(binding).map(readOf);
    input.checked = all.every(Boolean);
    input.indeterminate = !input.checked && all.some(Boolean);
  };
  input.addEventListener('change', () => {
    if (o.write) o.write(input.checked);
    else binding.set({ [o.attr]: input.checked ? onValue : o.off ?? '' });
  });
  update();
  return { el, update, reset: () => resetValue(binding, [o.attr]) };
}
