/** The classes of a block, or of several. */
import { type Component, type Editor, batch } from 'grapesjs';
import { cmdClasses } from '../../../core/contracts';
import { uiIcon } from '../../../icons';
import { CLS, type Field, escapeHtml, h } from '../../../inspector/fields';
import { blocksWith, hoverClass, keepClass, keptClass } from '../../../ui/classes/light';
import { readAttr, setAttrs } from '../binding';
import { openStylePicker, projectClasses } from './pickers';

/** Classes as chips (× removes), a quick input, and a visual Style picker from `system.scss`. Of several blocks: one that only some have is given to all by clicking it. */
export function classField(editor: Editor, list: Component[]): Field {
  const el = h('div', { class: `${CLS}-full mah-classes` });
  const chips = h('div', { class: 'mah-chips' });
  const listId = `mah-classes-${Math.random().toString(36).slice(2, 8)}`;
  const input = h('input', {
    type: 'text',
    class: `${CLS}-mono`,
    spellcheck: 'false',
    placeholder: 'Add class',
    list: listId,
    'aria-label': 'Add class',
  }) as HTMLInputElement;
  const datalist = h('datalist', { id: listId });
  projectClasses(editor).forEach((name) => datalist.appendChild(h('option', { value: name })));
  const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full` });
  wrap.append(input);
  const pickerBtn = h(
    'button',
    {
      type: 'button',
      class: `${CLS}-icon-btn mah-style-trigger`,
      title: 'Pick styles from stylesheet',
      'aria-label': 'Pick styles from stylesheet',
      'aria-haspopup': 'dialog',
    },
    uiIcon('palette'),
  );
  const bar = h('div', { class: 'mah-field-wrap' });
  bar.append(wrap, pickerBtn);
  el.append(chips, bar, datalist);

  const classesOf = (cmp: Component) =>
    String(readAttr(cmp, 'class') || '')
      .split(/\s+/)
      .filter(Boolean);
  const have = (name: string) => list.filter((c) => classesOf(c).includes(name)).length;
  const current = () => Array.from(new Set(list.flatMap(classesOf)));
  /** What all of them have. */
  const shared = () => current().filter((name) => have(name) === list.length);
  const change = (make: (own: string[]) => string[]) =>
    batch(
      () =>
        void editor.UndoManager.group(() =>
          list.forEach((c) => {
            const own = classesOf(c);
            const next = make(own).join(' ');
            next === own.join(' ') || setAttrs(c, { class: next });
          }),
        ),
    );
  const give = (names: string[]) => change((own) => [...own, ...names.filter((n) => !own.includes(n))]);
  const take = (name: string) => change((own) => own.filter((c) => c !== name));
  const toggle = (name: string) => {
    have(name) === list.length ? take(name) : give([name]);
    update();
  };
  const update = () => {
    chips.innerHTML = '';
    current().forEach((name) => {
      const n = have(name);
      const some = n < list.length;
      const chip = h('span', { class: 'mah-chip', ...(some ? { 'data-some': '' } : {}), title: some ? `${name}: on ${n} of ${list.length}` : name });
      const label = h('button', { type: 'button', class: 'mah-chip-give', title: some ? `${name}: on ${n} of ${list.length}\nClick to give it to all` : `${name}: show it in Classes` }, escapeHtml(name));
      some && label.addEventListener('click', () => (give([name]), update()));
      // Where else it is: pointed at, those blocks light up; clicked, they stay lit.
      some || label.addEventListener('click', () => void editor.runCommand(cmdClasses, { name, force: true }));
      chip.appendChild(label);
      const all = blocksWith(editor, name).length;
      const count = h('button', { type: 'button', class: 'mah-chip-n', 'aria-pressed': String(keptClass(editor) === name), title: `${all === 1 ? 'Only this block has' : `${all} blocks of this email have`} ${name}: click to keep them lit up (Esc: off)`, 'aria-label': `${all} with ${name}: light them up` }, String(all));
      count.addEventListener('pointerenter', () => hoverClass(editor, name));
      count.addEventListener('pointerleave', () => hoverClass(editor, null));
      count.addEventListener('click', () => (keepClass(editor, keptClass(editor) === name ? null : name), update()));
      chip.appendChild(count);
      const x = h('button', { type: 'button', 'aria-label': `Remove ${name}`, title: `Remove ${name}` }, '×');
      x.addEventListener('click', () => (take(name), update()));
      chip.appendChild(x);
      chips.appendChild(chip);
    });
  };
  const add = () => {
    const names = input.value.trim().split(/\s+/).filter(Boolean);
    input.value = '';
    if (!names.length) return;
    give(names);
    update();
  };
  pickerBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openStylePicker(editor, pickerBtn, shared, toggle);
  });
  input.addEventListener('change', add);
  input.addEventListener('keydown', (ev) => ev.key === 'Enter' && (ev.preventDefault(), add()));
  update();
  return { el, update };
}
