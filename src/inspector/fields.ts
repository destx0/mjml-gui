/**
 * Compact, Figma-like controls for the Design panel. Every control is bound
 * to element values through a `Binding` and can `update()` itself in place
 * (values change from the canvas, undo, the code dock…) without losing focus.
 */
import { popoverMenu } from '../ui/popover';
import { recentColors, rememberColor } from './recentColors';
import { UiIconName, uiIcon } from '../icons';
import { Binding, FieldValue } from './binding';
import { isMahActive } from '../mah/editor/state';
import { mahTokens } from '../mah/editor/tokens';
import { leave } from '../ui/feel';
import { combined, eachOf, setEach } from './several';
import { sum } from '../core/math';
import { TRY, tryOnHover, tryValue } from './tryOut';

export interface Field {
  el: HTMLElement;
  update(): void;
  /** Number fields: makes dragging `handle` sideways change the number too. */
  scrubBy?(handle: HTMLElement): void;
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

const isFocused = (el: Element) => typeof document !== 'undefined' && el.contains(document.activeElement);

/** Mark a field container with the value's state (override / inherited / base-only). */
function paintState(el: HTMLElement, v: FieldValue, binding: Binding) {
  el.toggleAttribute?.('data-overridden', v.overridden);
  el.toggleAttribute?.('data-inherited', v.inherited);
  el.toggleAttribute?.('data-base-only', v.baseOnly);
  el.toggleAttribute?.('data-mixed', !!v.mixed);
  if (v.mixed) {
    const all = v.mixed.map((x) => x || 'not set');
    el.title = `${all.slice(0, 6).join(', ')}${all.length > 6 ? '…' : ''}\nWhat you set here goes to all of them`;
    return;
  }
  const tierName = binding.tier[0].toUpperCase() + binding.tier.slice(1);
  if (v.baseOnly) el.title = 'Applies to all devices (can’t vary per device)';
  else if (v.overridden) el.title = `${tierName} override — click ↺ to inherit`;
  else if (v.from) el.title = `From “${v.from}” — editing sets this element’s own value`;
  else if (v.inherited) el.title = `Inherited — editing sets a ${tierName} override`;
  else el.removeAttribute('title');
}

const MIXED = 'Mixed';

/** Small ↺ button that clears a tier override. */
function resetButton(binding: Binding, attrs: string[]) {
  const btn = h('button', { type: 'button', class: `${CLS}-reset`, title: 'Reset to inherited value', 'aria-label': 'Reset' }, uiIcon('reset'));
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    binding.reset(attrs);
  });
  return btn;
}

// ---------------------------------------------------------------------------
// Value helpers
// ---------------------------------------------------------------------------
export const splitUnit = (value: string): { num: number | null; unit: string } => {
  const match = /^\s*(-?\d*\.?\d+)\s*([a-z%]*)\s*$/i.exec(String(value ?? ''));
  if (!match) return { num: null, unit: '' };
  return { num: parseFloat(match[1]), unit: match[2] };
};

const round = (n: number, step: number) => {
  const decimals = (String(step).split('.')[1] || '').length;
  return parseFloat((Math.round(n / step) * step).toFixed(decimals));
};

/**
 * Turn what was typed into an attribute value: bare numbers get `unit`,
 * anything else (`auto`, `50%`, `1.5`, `normal`) is kept as typed.
 */
export const normalizeInput = (raw: string, unit: string): string => {
  const text = raw.trim();
  if (!text) return '';
  if (/^-?\d*\.?\d+$/.test(text)) return unit ? `${text}${unit}` : text;
  return text;
};

const UNITS = /^(px|pt|em|rem|ex|ch|%|vw|vh|vmin|vmax|in|cm|mm|pc)?$/i;
const SIZE_WORDS = /^(auto|normal|none|inherit|initial|unset|thin|medium|thick)$/i;
/** Whether a number field can take this as written: sizes, size words, and variables or `calc()`. Sums are worked out first. */
export const isNumberValue = (text: string): boolean =>
  /[${(]/.test(text) ||
  text
    .trim()
    .split(/\s+/)
    .every((part) => part === '' || SIZE_WORDS.test(part) || (splitUnit(part).num !== null && UNITS.test(splitUnit(part).unit)));

// ---------------------------------------------------------------------------
// Number field: [label] [value] [unit] — drag the label to scrub
// ---------------------------------------------------------------------------
export const DRAG_HINT = 'Drag to change it (Shift: faster, Alt: finer). Sums work too: 24*2';

export interface NumberFieldOptions {
  /** Takes several values typed at once ("0 0 8px 8px"). */
  whole?: (text: string) => void;
  attr: string;
  /** Short text (`W`) or an icon name. */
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
  write?: (value: string, opts?: { transient?: boolean }) => void;
  commit?: (value: string, before: string) => void;
  full?: boolean;
}

export function numberField(binding: Binding, o: NumberFieldOptions): Field {
  const unit = o.unit ?? 'px';
  const step = o.step ?? 1;
  const el = h('label', { class: `${CLS}-input ${CLS}-num${o.full ? ` ${CLS}-full` : ''}`, 'data-attr': o.attr });
  const lab = h(
    'span',
    { class: `${CLS}-lab`, title: o.title ? `${o.title}. ${DRAG_HINT}` : DRAG_HINT },
    o.icon ? uiIcon(o.icon) : o.label || '',
  );
  const input = h('input', { type: 'text', spellcheck: 'false', 'aria-label': o.title || o.attr, inputmode: 'decimal' });
  const unitEl = h('span', { class: `${CLS}-unit` }, unit);
  el.append(lab, input, unitEl, resetButton(binding, [o.attr]));

  const readOf = (b: Binding) => (o.read ? o.read(b) : b.get(o.attr));
  const read = () => combined(eachOf(binding).map(readOf));
  const valuesOf = (value: string, b: Binding) => (o.values ? o.values(value, b) : { [o.attr]: value });
  const write = (value: string, opts?: { transient?: boolean }) => (o.write ? o.write(value, opts) : setEach(binding, (b) => valuesOf(value, b), opts));
  const commit = (value: string, before: string) => {
    if (binding.each) return write(value);
    if (o.commit) return o.commit(value, before);
    binding.commit(valuesOf(value, binding), valuesOf(before, binding));
  };

  const clamp = (n: number) => Math.min(Math.max(n, o.min ?? -Infinity), o.max ?? Infinity);

  /** Values that differ: each goes up or down from its own. */
  const stepEach = (delta: number, from: Map<Binding, string>, opts?: { transient?: boolean }) =>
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
    if (num !== null && o.min !== undefined && num < o.min) next = `${o.min}${u}`;
    const current = read();
    if (next === '' && current.inherited) return update(true);
    if (next !== (current.inherited ? '' : current.value)) write(next);
    update(true);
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
      const v = read();
      const { num, unit: u } = splitUnit(input.value || start(binding));
      const delta = (ev.shiftKey ? 10 : 1) * step * (ev.key === 'ArrowUp' ? 1 : -1);
      const none = !input.value.trim();
      if (none && apart(v)) return stepEach(delta, now());
      const next = `${clamp(round((num ?? 0) + delta, step))}${u || splitUnit(v.value).unit || unit}`;
      write(next);
      input.value = String(splitUnit(next).num);
    }
  });

  // Scrub: drag the label sideways (Shift: ten times as fast, Alt: ten times finer).
  const scrubBy = (handle: HTMLElement) => handle.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    const was = read();
    const before = was.inherited ? '' : was.value;
    const { num, unit: u } = splitUnit(was.value || start(binding));
    const startNum = num ?? 0;
    const usedUnit = u || unit;
    let x = ev.clientX;
    /** How far it went, in steps: a modifier changes the pace from here on, not what was done. */
    let gone = 0;
    let last = before;
    const each = apart(was) && now();
    let by = 0;
    handle.setPointerCapture?.(ev.pointerId);
    document.documentElement.classList.add('mjf-scrubbing');
    const onMove = (mv: PointerEvent) => {
      gone += ((mv.clientX - x) / 2) * (mv.shiftKey ? 10 : mv.altKey ? 0.1 : 1);
      x = mv.clientX;
      const delta = Math.round(gone) * step;
      if (each) {
        if (delta === by) return;
        by = delta;
        stepEach(by, each, { transient: true });
        input.value = by ? `${by > 0 ? '+' : ''}${round(by, step)}` : '';
        return;
      }
      const next = `${clamp(round(startNum + delta, step))}${usedUnit}`;
      if (next === last) return;
      last = next;
      write(next, { transient: true });
      input.value = String(splitUnit(next).num);
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      document.documentElement.classList.remove('mjf-scrubbing');
      if (each) by ? stepEach(by, each) : binding.restore?.();
      else if (last !== before) commit(last, before);
      update();
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  });
  scrubBy(lab);

  update();
  return { el, update: () => update(), scrubBy };
}

// ---------------------------------------------------------------------------
// Text field
// ---------------------------------------------------------------------------
export function textField(
  binding: Binding,
  o: { attr: string; label?: string; icon?: UiIconName; placeholder?: string; title?: string; full?: boolean; mono?: boolean },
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
  update();
  return { el, update };
}

// ---------------------------------------------------------------------------
// Select
// ---------------------------------------------------------------------------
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
  return { el, update };
}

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

// ---------------------------------------------------------------------------
// Segmented control (icons)
// ---------------------------------------------------------------------------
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
  return { el, update };
}

// ---------------------------------------------------------------------------
// Color field: [swatch] [#hex] — swatch opens the native picker
// ---------------------------------------------------------------------------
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
function paintMixed(swatch: HTMLElement, v: FieldValue) {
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
  return { el, update };
}

/**
 * Under a color field: the last colors picked, then the email's color tokens
 * (`$name: #hex` in `styles/tokens.scss`). Click one to use it.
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
    if (!tokens.length && !recent.length) pop.appendChild(h('span', { class: `${CLS}-brand-empty` }, 'Define color $variables in styles/tokens.scss'));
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

// ---------------------------------------------------------------------------
// Toggle (switch)
// ---------------------------------------------------------------------------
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
  return { el, update };
}

// ---------------------------------------------------------------------------
// Box (padding) field: H/V pair, or four sides
// ---------------------------------------------------------------------------
type Side = 'top' | 'right' | 'bottom' | 'left';
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

export const parseBoxValue = (value: string): Record<Side, string> => {
  const parts = String(value || '').trim().split(/\s+/).filter(Boolean);
  const [top = '0px', right = top, bottom = top, left = right] = parts;
  return { top, right, bottom, left };
};

const pxNum = (value: string) => splitUnit(value).num ?? 0;
const withPx = (value: string) => (splitUnit(value).unit ? value : `${pxNum(value)}px`);

/** CSS shorthand from four sides (shortest form). */
export function boxShorthand(box: Record<Side, string>): string {
  const [t, r, b, l] = SIDES.map((side) => withPx(box[side]));
  if (t === b && r === l) return t === r ? t : `${t} ${r}`;
  if (r === l) return `${t} ${r} ${b}`;
  return `${t} ${r} ${b} ${l}`;
}

export interface BoxFieldOptions {
  /** Shorthand attribute (`padding`, `inner-padding`). */
  attr: string;
  /** Longhand prefix, if the component supports `padding-top`… */
  longhands?: boolean;
  /** Shown side by side from the start: mostly one of them is meant. */
  sides?: boolean;
  title?: string;
  /** The spacing as drawn, for when none is set on the block itself. */
  drawn?: (b: Binding) => Record<Side, string> | undefined;
}

/** Per property: its sides one by one, or two at a time. */
const splitBoxes = new Map<string, boolean>();

export function boxField(binding: Binding, o: BoxFieldOptions): Field {
  const el = h('div', { class: `${CLS}-box ${CLS}-full`, 'data-attr': o.attr });
  const grid = h('div', { class: `${CLS}-box-grid` });
  const modeBtn = h(
    'button',
    { type: 'button', class: `${CLS}-icon-btn ${CLS}-box-mode`, title: 'Individual sides', 'aria-pressed': 'false' },
    uiIcon('sides'),
  );
  el.append(grid, modeBtn);
  const longs = SIDES.map((side) => `${o.attr}-${side}`);
  // As it was last left: who sets one side mostly goes on with it.
  let four = splitBoxes.get(o.attr) ?? !!o.sides;
  /** Nothing set here: the spacing a class or the stylesheet draws. Told apart from a set value (`inherited`), and kept on the sides that aren't changed. */
  const drawn = (v: FieldValue, b: Binding): Record<Side, string> | undefined => {
    if (v.value !== '' || (o.longhands && longs.some((l) => b.get(l).value !== ''))) return undefined;
    return o.drawn?.(b);
  };

  /** Effective sides: shorthand, then longhands (they win). */
  const readBox = (b: Binding): { box: Record<Side, string>; v: FieldValue } => {
    const v = b.get(o.attr);
    const from = drawn(v, b);
    if (from) return { box: from, v: { ...v, inherited: true, from: 'the stylesheet' } };
    const box = v.value === '' && o.longhands ? { ...(o.drawn?.(b) ?? parseBoxValue('')) } : parseBoxValue(v.value);
    if (o.longhands) {
      SIDES.forEach((side, i) => {
        const lv = b.get(longs[i]);
        if (lv.value !== '' && (!lv.inherited || v.inherited)) box[side] = lv.value;
      });
    }
    const anyOverride = v.overridden || (o.longhands && longs.some((l) => b.get(l).overridden));
    return { box, v: { ...v, overridden: !!anyOverride, inherited: !anyOverride && v.inherited } };
  };

  const boxValues = (box: Record<Side, string>) => {
    const values: Record<string, string> = { [o.attr]: boxShorthand(box) };
    if (o.longhands) longs.forEach((l) => (values[l] = ''));
    return values;
  };
  const commitBox = (box: Record<Side, string>, before: Record<Side, string> | undefined) => {
    const values = boxValues(box);
    const prev: Record<string, string> = { [o.attr]: before ? boxShorthand(before) : '' };
    if (o.longhands) longs.forEach((l) => (prev[l] = ''));
    binding.commit(values, prev);
  };

  const symmetric = () => eachOf(binding).every((b) => (({ box }) => box.left === box.right && box.top === box.bottom)(readBox(b)));

  let fields: Field[] = [];
  const build = () => {
    grid.innerHTML = '';
    const make = (sides: Side[], icon: UiIconName, title: string) =>
      numberField(binding, {
        attr: `${o.attr}:${sides.join('-')}`,
        icon,
        title,
        min: 0,
        read: (b) => {
          const { box, v } = readBox(b);
          return { ...v, value: box[sides[0]] };
        },
        // "8px 0 16px": all sides at once.
        whole: (text) => binding.set(boxValues(parseBoxValue(text))),
        values: (value, b) => {
          const { box } = readBox(b);
          sides.forEach((side) => (box[side] = value || '0px'));
          return boxValues(box);
        },
        commit: (value, before) => {
          const { box } = readBox(binding);
          const prev = { ...box };
          sides.forEach((side) => ((box[side] = value || '0px'), (prev[side] = before || box[side])));
          // Nothing was set before: undo gives the stylesheet's back.
          commitBox(box, before === '' ? undefined : prev);
        },
      });
    fields = four
      ? [
          make(['top'], 'padT', 'Top'),
          make(['right'], 'padR', 'Right'),
          make(['bottom'], 'padB', 'Bottom'),
          make(['left'], 'padL', 'Left'),
        ]
      : [make(['left', 'right'], 'padH', 'Horizontal'), make(['top', 'bottom'], 'padV', 'Vertical')];
    fields.forEach((f) => grid.appendChild(f.el));
    el.toggleAttribute?.('data-four', four);
    modeBtn.setAttribute('aria-pressed', String(four));
  };

  modeBtn.addEventListener('click', () => {
    four = !four;
    splitBoxes.set(o.attr, four);
    build();
  });

  const update = () => {
    if (!symmetric() && !four) {
      four = true;
      build();
    }
    fields.forEach((f) => f.update());
  };
  four ||= !symmetric();
  build();
  return { el, update };
}

// ---------------------------------------------------------------------------
// Border: [width] [style] [color] → `border` shorthand
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Corner radius: one value, or four corners (TL TR BR BL, CSS order)
// ---------------------------------------------------------------------------
type Corner = 'tl' | 'tr' | 'br' | 'bl';
const CORNERS: Corner[] = ['tl', 'tr', 'br', 'bl'];

export const parseRadius = (value: string): Record<Corner, string> => {
  const { top, right, bottom, left } = parseBoxValue(value);
  return { tl: top, tr: right, br: bottom, bl: left };
};

/** CSS `border-radius` shorthand from four corners (shortest form). */
export const radiusShorthand = (r: Record<Corner, string>): string => boxShorthand({ top: r.tl, right: r.tr, bottom: r.br, left: r.bl });

export function radiusField(binding: Binding, o: { attr: string; title?: string }): Field {
  const el = h('div', { class: `${CLS}-box ${CLS}-radius ${CLS}-full`, 'data-attr': o.attr });
  const grid = h('div', { class: `${CLS}-box-grid` });
  const modeBtn = h(
    'button',
    { type: 'button', class: `${CLS}-icon-btn ${CLS}-box-mode`, title: 'Which corners: all, top only, bottom only, or each by itself', 'aria-haspopup': 'menu', 'aria-pressed': 'false' },
    uiIcon('corners'),
  );
  el.append(grid, modeBtn);
  let four = false;

  const read = (b = binding) => {
    const v = b.get(o.attr);
    return { v, r: parseRadius(v.value) };
  };
  const ICONS: Record<Corner, [UiIconName, string]> = {
    tl: ['radiusTL', 'Top left'],
    tr: ['radiusTR', 'Top right'],
    br: ['radiusBR', 'Bottom right'],
    bl: ['radiusBL', 'Bottom left'],
  };

  let fields: Field[] = [];
  const build = () => {
    grid.innerHTML = '';
    const make = (corners: Corner[], icon: UiIconName, title: string) =>
      numberField(binding, {
        attr: `${o.attr}:${corners.join('-')}`,
        icon,
        title,
        min: 0,
        read: (b) => {
          const { v, r } = read(b);
          return { ...v, value: v.value === '' ? '' : r[corners[0]] };
        },
        // "0 0 8px 8px": all corners at once.
        whole: (text) => {
          binding.set({ [o.attr]: radiusShorthand(parseRadius(text)) });
          update();
        },
        values: (value, b) => {
          const { r } = read(b);
          corners.forEach((c) => (r[c] = value || '0px'));
          return { [o.attr]: radiusShorthand(r) };
        },
        commit: (value, before) => {
          const { v, r } = read();
          const prev = { ...r };
          corners.forEach((c) => ((r[c] = value || '0px'), (prev[c] = before || r[c])));
          binding.commit({ [o.attr]: radiusShorthand(r) }, { [o.attr]: v.value === '' && !before ? '' : radiusShorthand(prev) });
        },
      });
    // Grid order: TL TR / BL BR, like the corners they edit.
    fields = four
      ? (['tl', 'tr', 'bl', 'br'] as Corner[]).map((c) => make([c], ICONS[c][0], ICONS[c][1]))
      : [make(CORNERS, 'radius', o.title || 'Corner radius')];
    fields.forEach((f) => grid.appendChild(f.el));
    el.toggleAttribute?.('data-four', four);
    modeBtn.setAttribute('aria-pressed', String(four));
  };

  /** Round only these, as much as the roundest is now. */
  const only = (corners: Corner[]) => {
    four = corners.length < 4;
    setEach(binding, (b) => {
      const { r } = read(b);
      const most = CORNERS.map((c) => r[c]).sort((x, y) => parseFloat(y) - parseFloat(x))[0];
      const size = parseFloat(most) ? most : '8px';
      return { [o.attr]: radiusShorthand(Object.fromEntries(CORNERS.map((c) => [c, corners.includes(c) ? size : '0px'])) as Record<Corner, string>) };
    });
    build();
  };
  modeBtn.addEventListener('click', () => {
    const has = (...round: Corner[]) => eachOf(binding).every((b) => CORNERS.every((c) => !!parseFloat(read(b).r[c]) === round.includes(c)));
    popoverMenu(modeBtn, [
      { label: 'All corners', icon: 'radius', checked: has(...CORNERS), run: () => only(CORNERS) },
      { label: 'Top only', icon: 'radiusTL', checked: has('tl', 'tr'), run: () => only(['tl', 'tr']) },
      { label: 'Bottom only', icon: 'radiusBL', checked: has('bl', 'br'), run: () => only(['bl', 'br']) },
      { label: 'Each by itself', icon: 'corners', run: () => ((four = true), build()) },
    ]);
  });

  const uniform = () => eachOf(binding).every((b) => (({ r }) => CORNERS.every((c) => r[c] === r.tl))(read(b)));
  const update = () => {
    if (!four && !uniform()) {
      four = true;
      build();
    }
    fields.forEach((f) => f.update());
  };
  four = !uniform();
  build();
  return { el, update };
}

const BORDER_STYLES = ['solid', 'dashed', 'dotted', 'double', 'none'];

export function parseBorder(value: string): { width: string; style: string; color: string } {
  const out = { width: '', style: '', color: '' };
  String(value || '')
    .trim()
    .split(/\s+(?![^(]*\))/)
    .filter(Boolean)
    .forEach((part) => {
      if (BORDER_STYLES.includes(part) || ['groove', 'ridge', 'inset', 'outset', 'hidden'].includes(part)) out.style = part;
      else if (/^-?\d*\.?\d+[a-z%]*$/i.test(part)) out.width = part;
      else out.color = part;
    });
  return out;
}

export const BORDER_SIDES = ['top', 'right', 'bottom', 'left'] as const;
const SIDE_LABEL: Record<(typeof BORDER_SIDES)[number], string> = { top: 'Top', right: 'Right', bottom: 'Bottom', left: 'Left' };

/**
 * A border with an All / Individual switch: one `border` for every side, or
 * `border-top` … `border-left` (per-side attributes). Switching keeps
 * what's drawn: All → Individual copies the border to each side; back takes
 * the first side that has one.
 */
export function sidedBorderField(binding: Binding, o: { attr: string }): Field {
  const sideAttrs = BORDER_SIDES.map((s) => `${o.attr}-${s}`);
  const el = h('div', { class: `${CLS}-sided ${CLS}-full`, 'data-attr': `${o.attr}:sides` });
  const isIndividual = () => eachOf(binding).some((b) => sideAttrs.some((a) => (b.get(a).value || '') !== ''));
  let individual = isIndividual();
  const mode = segmentedField(binding, {
    attr: `${o.attr}:mode`,
    full: true,
    title: 'One border for every side, or each side on its own',
    segments: [
      { value: 'all', label: 'All', title: 'Same border on every side' },
      { value: 'sides', label: 'Individual', title: 'Top, right, bottom and left on their own' },
    ],
    read: () => ({ value: individual ? 'sides' : 'all', inherited: false, overridden: false, baseOnly: true }),
    write: (value) => {
      const next = value === 'sides';
      if (next === individual) return;
      setEach(binding, (b) => {
        const all = b.get(o.attr).value;
        const drawn = all && all !== 'none' ? all : '';
        const first = sideAttrs.map((a) => b.get(a).value).find((v) => v && v !== 'none') || '';
        // Of several, some may be this way already.
        if (next) return first ? {} : { [o.attr]: '', ...Object.fromEntries(sideAttrs.map((a) => [a, drawn])) };
        return { [o.attr]: first || (binding.each ? drawn : ''), ...Object.fromEntries(sideAttrs.map((a) => [a, ''])) };
      });
      individual = next;
      paint();
    },
  });
  const all = borderField(binding, { attr: o.attr });
  const sides = BORDER_SIDES.map((side, i) => {
    const wrap = h('div', { class: `${CLS}-side`, 'data-side': side });
    wrap.append(h('div', { class: `${CLS}-side-lab` }, SIDE_LABEL[side]));
    const f = borderField(binding, { attr: sideAttrs[i] });
    wrap.appendChild(f.el);
    return { wrap, f };
  });
  el.append(mode.el, all.el, ...sides.map((s) => s.wrap));
  const paint = () => {
    all.el.hidden = individual;
    sides.forEach((s) => (s.wrap.hidden = !individual));
  };
  const update = () => {
    // Undo / another element: follow what's set.
    if (isIndividual()) individual = true;
    else if (eachOf(binding).some((b) => (b.get(o.attr).value || '') !== '')) individual = false;
    mode.update();
    all.update();
    sides.forEach((s) => s.f.update());
    paint();
  };
  paint();
  return { el, update };
}

export function borderField(binding: Binding, o: { attr: string }): Field {
  const el = h('div', { class: `${CLS}-border ${CLS}-full`, 'data-attr': o.attr });
  const read = (b: Binding) => {
    const v = b.get(o.attr);
    return { v, parts: parseBorder(v.value === 'none' ? '' : v.value) };
  };
  type Part = 'width' | 'style' | 'color';
  /** One part of it, of all blocks. */
  const readPart = (part: Part) =>
    combined(
      eachOf(binding).map((b) => {
        const { v, parts } = read(b);
        return { ...v, value: part === 'style' ? parts.style || (parts.width || parts.color ? 'solid' : 'none') : parts[part] };
      }),
    );
  const shorthand = (parts: { width: string; style: string; color: string }) =>
    parts.style === 'none' || (!parts.color && !parts.width && !parts.style) ? '' : `${withPx(parts.width || '1px')} ${parts.style || 'solid'} ${parts.color || '#000000'}`;
  const withPart = (b: Binding, part: Part, value: string) => ({ [o.attr]: shorthand({ ...read(b).parts, [part]: value }) });
  const write = (part: Part, value: string, opts?: { transient?: boolean }) => setEach(binding, (b) => withPart(b, part, value), opts);

  const width = numberField(binding, {
    attr: `${o.attr}:width`,
    label: 'W',
    title: 'Border width',
    min: 0,
    read: (b) => {
      const { v, parts } = read(b);
      return { ...v, value: parts.width };
    },
    values: (value, b) => withPart(b, 'width', value || '0px'),
    commit: (value) => write('width', value || '0px'),
  });
  const style = h('label', { class: `${CLS}-input ${CLS}-select` });
  const select = h('select', { 'aria-label': 'Border style' });
  select.innerHTML = `<option value="${MIXED}" disabled hidden>${MIXED}</option>${BORDER_STYLES.map((s) => `<option value="${s}">${s[0].toUpperCase()}${s.slice(1)}</option>`).join('')}`;
  style.append(select, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));
  select.addEventListener('change', () => write('style', select.value));

  const color = h('div', { class: `${CLS}-input ${CLS}-color ${CLS}-full` });
  const swatch = h('span', { class: `${CLS}-swatch` });
  const picker = h('input', { type: 'color', tabindex: '-1', 'aria-label': 'Border color' });
  swatch.appendChild(picker);
  const hex = h('input', { type: 'text', spellcheck: 'false', 'aria-label': 'Border color', placeholder: 'Color' });
  color.append(swatch, hex);
  picker.addEventListener('input', () => write('color', picker.value, { transient: true }));
  picker.addEventListener('change', () => {
    write('color', picker.value);
    rememberColor(picker.value);
  });
  const brand = h('button', { type: 'button', class: `${CLS}-brand`, title: 'Brand and recent colors', 'aria-label': 'Brand and recent colors', 'aria-haspopup': 'true' }, uiIcon('palette'));
  brand.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openBrandColors(binding.editor, brand, readPart('color').value, (value) => (write('color', value), rememberColor(value)), tryValue(binding, o.attr, (color, b) => withPart(b, 'color', color)[o.attr]));
  });
  color.appendChild(brand);
  hex.addEventListener('change', () => {
    let next = hex.value.trim();
    if (/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(next)) next = `#${next}`;
    write('color', next);
    rememberColor(next);
  });

  const row = h('div', { class: `${CLS}-row2` });
  row.append(width.el, style);
  el.append(row, color, resetButton(binding, [o.attr]));

  const update = () => {
    const v = binding.get(o.attr);
    paintState(el, v, binding);
    width.update();
    const line = readPart('style');
    if (!isFocused(select)) select.value = line.mixed ? MIXED : line.value;
    const c = readPart('color');
    swatch.style.setProperty('--sw', c.value || 'transparent');
    paintMixed(swatch, c);
    const hx = toHexColor(c.value);
    if (hx) picker.value = hx;
    if (!isFocused(hex)) hex.value = c.value.toUpperCase();
    hex.placeholder = c.mixed ? MIXED : 'Color';
    el.toggleAttribute?.('data-empty', !v.mixed && (!v.value || v.value === 'none'));
  };
  update();
  return { el, update };
}

export function escapeHtml(str: string) {
  return String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}
const escapeAttr = escapeHtml;
