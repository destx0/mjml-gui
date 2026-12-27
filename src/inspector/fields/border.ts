/** Border: width and line joined over its color, for every side or each on its own. */
import { uiIcon } from '../../icons';
import type { Binding, SetOptions } from '../binding';
import { rememberColor } from '../recentColors';
import { combined, eachOf, setEach } from '../several';
import { tryValue } from '../tryOut';
import { CLS, type Field, MIXED, h, isFocused, paintState, resetButton, resetValue } from './base';
import { segmentedField } from './basic';
import { openBrandColors, paintMixed, toHexColor } from './color';
import { numberField } from './number';
import { BORDER_SIDES, BORDER_STYLES, borderShorthand, parseBorder } from './values';

const SIDE_LABEL: Record<(typeof BORDER_SIDES)[number], string> = { top: 'Top', right: 'Right', bottom: 'Bottom', left: 'Left' };

/**
 * A border with an All / Each side switch: one `border` for every side, or
 * `border-top` … `border-left` (per-side attributes). Switching keeps
 * what's drawn: All → Each side copies the border to each side; back takes
 * the first side that has one.
 */
export function sidedBorderField(binding: Binding, o: { attr: string }): Field {
  const sideAttrs = BORDER_SIDES.map((s) => `${o.attr}-${s}`);
  const el = h('div', { class: `${CLS}-sided ${CLS}-full`, 'data-attr': `${o.attr}:sides` });
  const eachSide = () => eachOf(binding).some((b) => sideAttrs.some((a) => (b.get(a).value || '') !== ''));
  let apart = eachSide();
  const mode = segmentedField(binding, {
    attr: `${o.attr}:mode`,
    full: true,
    title: 'One border for every side, or each side on its own',
    segments: [
      { value: 'all', label: 'All', title: 'Same border on every side' },
      { value: 'sides', label: 'Each side', title: 'Top, right, bottom and left on their own' },
    ],
    read: () => ({ value: apart ? 'sides' : 'all', inherited: false, overridden: false, baseOnly: false }),
    write: (value) => {
      const next = value === 'sides';
      if (next === apart) return;
      setEach(binding, (b) => {
        const all = b.get(o.attr).value;
        const drawn = all && all !== 'none' ? all : '';
        const first = sideAttrs.map((a) => b.get(a).value).find((v) => v && v !== 'none') || '';
        // Of several, some may be this way already.
        if (next) return first ? {} : { [o.attr]: '', ...Object.fromEntries(sideAttrs.map((a) => [a, drawn])) };
        return { [o.attr]: first || (binding.each ? drawn : ''), ...Object.fromEntries(sideAttrs.map((a) => [a, ''])) };
      });
      apart = next;
      paint();
    },
  });
  const all = borderField(binding, { attr: o.attr });
  const sides = BORDER_SIDES.map((side, i) => borderField(binding, { attr: sideAttrs[i], side: SIDE_LABEL[side] }));
  el.append(mode.el, all.el, ...sides.map((s) => s.el));
  const paint = () => {
    all.el.hidden = apart;
    sides.forEach((s) => (s.el.hidden = !apart));
  };
  const update = () => {
    // Undo / another element: follow what's set.
    if (eachSide()) apart = true;
    else if (eachOf(binding).some((b) => (b.get(o.attr).value || '') !== '')) apart = false;
    mode.update();
    all.update();
    sides.forEach((s) => s.update());
    paint();
  };
  paint();
  return { el, update, scrubBy: all.scrubBy, reset: () => resetValue(binding, [o.attr, ...sideAttrs]) };
}

export function borderField(binding: Binding, o: { attr: string; side?: string }): Field {
  const el = h('div', { class: `${CLS}-border ${CLS}-stack ${CLS}-full`, 'data-attr': o.attr });
  if (o.side) el.setAttribute('data-side', o.side.toLowerCase());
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
  const withPart = (b: Binding, part: Part, value: string) => ({ [o.attr]: borderShorthand({ ...read(b).parts, [part]: value }) });
  const write = (part: Part, value: string, opts?: SetOptions) => setEach(binding, (b) => withPart(b, part, value), opts);

  const width = numberField(binding, {
    attr: `${o.attr}:width`,
    names: [o.attr],
    label: o.side,
    title: o.side ? `${o.side}: border width` : 'Border width',
    placeholder: '0',
    min: 0,
    read: (b) => {
      const { v, parts } = read(b);
      return { ...v, value: parts.width };
    },
    values: (value, b) => withPart(b, 'width', value || '0px'),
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
    openBrandColors(binding.editor, brand, readPart('color').value, (value) => (write('color', value), rememberColor(value)), tryValue(binding, o.attr, (c, b) => withPart(b, 'color', c)[o.attr]));
  });
  color.append(brand, resetButton(binding, [o.attr]));
  hex.addEventListener('change', () => {
    let next = hex.value.trim();
    if (/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(next)) next = `#${next}`;
    write('color', next);
    rememberColor(next);
  });

  const row = h('div', { class: `${CLS}-row2` });
  row.append(width.el, style);
  el.append(row, color);

  const update = () => {
    const v = binding.get(o.attr);
    paintState(el, v, binding);
    color.toggleAttribute?.('data-overridden', v.overridden);
    style.toggleAttribute?.('data-overridden', v.overridden);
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
  return { el, update, scrubBy: width.scrubBy, reset: () => resetValue(binding, [o.attr]) };
}
