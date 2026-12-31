/** What a block is written with: every attribute of it, and the text of a note. */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../../../icons';
import { CLS, type Field, escapeHtml, h } from '../../../inspector/fields';
import { readableValue } from '../../attrText';
import { getAttrs, setAttrs } from '../attrs';
import { numberAt, scrubInput } from '../../../core/scrubInput';
import { isScrubbing } from '../../../core/scrub';
import { snapshotOf } from '../snapshot';
import { drawer } from './filing';

/** A code textarea bound to a model property (notes). */
export function codeArea(cmp: Component, prop: string, onChange?: () => void): Field {
  const area = h('textarea', {
    class: `${CLS}-mono mah-code`,
    spellcheck: 'false',
    rows: '3',
    'aria-label': 'Code',
  }) as HTMLTextAreaElement;
  const update = () => {
    if (document.activeElement !== area) area.value = String(cmp.get(prop) ?? '');
  };
  area.addEventListener('change', () => {
    const value = area.value.replace(/\s+$/, '');
    if (value === cmp.get(prop)) return;
    cmp.set(prop, value);
    onChange?.();
  });
  update();
  return { el: area, update };
}

/** Values with sizes in them; numbers in a text or an address aren't. */
const hasSizes = (name: string, value: string) => (name.startsWith('style:') || /^[\d.\s%a-z-]{1,24}$/i.test(value) && /^-?[\d.]/.test(value.trim())) && !!numberAt(value);

/** Every attribute as a row (name → value), plus one to add. */
export function attributesSection(editor: Editor, cmp: Component, fields: Field[]): HTMLElement {
  const sec = drawer('code', 'Attributes', { open: false });
  const body = h('div', { class: 'mah-attrs' });
  const update = () => {
    if (isScrubbing()) return;
    // Drawn again, it is still where one was.
    const typing = body.contains(document.activeElement) ? document.activeElement?.getAttribute('aria-label') : undefined;
    body.innerHTML = '';
    getAttrs(cmp).forEach((a) => {
      const r = h('div', { class: `${CLS}-row` });
      r.appendChild(h('div', { class: `${CLS}-row-lab ${CLS}-mono`, title: a.name }, escapeHtml(a.name)));
      const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full` });
      const input = h('input', {
        type: 'text',
        class: `${CLS}-mono`,
        spellcheck: 'false',
        value: readableValue(a.value ?? ''),
        placeholder: a.value === null ? '(no value)' : '',
        'aria-label': a.name,
      }) as HTMLInputElement;
      input.addEventListener('change', () =>
        setAttrs(cmp, { [a.name]: input.value === '' && a.value === null ? null : input.value }),
      );
      if (hasSizes(a.name, input.value)) scrubInput(input, { min: /margin|spacing/.test(a.name) ? undefined : 0, keep: () => snapshotOf(editor), write: (text, opts) => setAttrs(cmp, { [a.name]: text }, opts?.transient ? { avoidStore: true } : {}) });
      wrap.appendChild(input);
      const del = h(
        'button',
        { type: 'button', class: `${CLS}-icon-btn`, title: `Remove ${a.name}`, 'aria-label': `Remove ${a.name}` },
        uiIcon('close'),
      );
      del.addEventListener('click', () => setAttrs(cmp, { [a.name]: '' }));
      r.append(wrap, del);
      body.appendChild(r);
    });
    const add = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full`, title: 'name="value", or a bare name' });
    const input = h('input', {
      type: 'text',
      class: `${CLS}-mono`,
      spellcheck: 'false',
      placeholder: 'name="value"',
      'aria-label': 'Add attribute',
    }) as HTMLInputElement;
    input.addEventListener('change', () => {
      const m = /^\s*([^\s=]+)\s*(?:=\s*"?([^"]*)"?)?\s*$/.exec(input.value);
      if (m) setAttrs(cmp, { [m[1]]: m[2] === undefined ? null : m[2] });
    });
    add.appendChild(input);
    body.appendChild(add);
    if (typing) Array.from(body.querySelectorAll('input')).find((el) => el.getAttribute('aria-label') === typing)?.focus();
  };
  update();
  fields.push({ el: body, update });
  sec.content.appendChild(body);
  return sec.el;
}
