/** A component where it is used: its file, its variants, its settings and what goes into it. */
import type { Component, Editor } from 'grapesjs';
import { type UiIconName, uiIcon } from '../../../icons';
import { CLS, type Field, escapeHtml, h } from '../../../inspector/fields';
import { rowOf } from '../../../inspector/sections';
import { componentLists, componentPropSpecs } from '../../include';
import { createMahBinding } from '../binding';
import { losesBlocks } from '../boardGuard';
import { useEverywhere, useInfo, useOriginal } from '../componentEdit';
import { T, includeSlotsOf } from '../convert';
import { detachComponent } from '../designRows';
import { componentTargetOf } from '../extract';
import { listAttr } from '../propOfPart';
import { listField, propField } from '../propFields';
import { evEditComponent, getMahState } from '../state';
import { type Family, askNewVariant, chooseVariant, familyOfUse, onBoard, showVariants } from '../variants';
import { drawer } from './filing';

/** Which of its variants it is; a new one; all of them side by side. */
function variantField(editor: Editor, cmp: Component, now: Family): HTMLElement {
  const wrap = h('div', { class: 'mah-field-wrap' });
  const board = onBoard(editor);
  if (!board) {
    const box = h('label', { class: `${CLS}-input ${CLS}-select`, 'data-attr': 'variant' });
    const select = h('select', { 'aria-label': 'Variant' }, now.all.map((v) => `<option value="${escapeHtml(v.tag)}">${escapeHtml(v.label)}</option>`).join('')) as HTMLSelectElement;
    select.value = now.tag;
    select.disabled = now.all.length < 2;
    select.addEventListener('change', () => chooseVariant(editor, cmp, select.value));
    box.append(select, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));
    wrap.appendChild(box);
  } else wrap.appendChild(h('div', { class: `${CLS}-mono mah-path` }, escapeHtml(now.all.find((v) => v.tag === now.tag)?.label || now.tag)));
  const button = (icon: UiIconName, title: string, run: () => void) => {
    const b = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-icon`, title, 'aria-label': title }, uiIcon(icon));
    b.addEventListener('click', run);
    wrap.appendChild(b);
  };
  button('plus', `New variant of ${now.root}`, () => void askNewVariant(editor, cmp));
  board || button('viewPictures', `All variants of ${now.root} side by side`, () => showVariants(editor, now.root));
  return wrap;
}

/** A component use's typed props (from `{{name | default}}`), Edit component action, and content areas. */
export function includeSection(editor: Editor, cmp: Component, fields: Field[]): HTMLElement {
  const state = getMahState(editor)!;
  const target = componentTargetOf(cmp, state);
  const path = target.path ?? target.tried[0] ?? '';
  const sec = drawer('content', 'Component');
  const fileRow = h('div', { class: 'mah-field-wrap' });
  fileRow.appendChild(h('div', { class: `${CLS}-mono mah-path`, title: path }, escapeHtml(path.replace(/^components\//, ''))));
  if (path.startsWith('components/') && state.files[path] !== undefined) {
    const editBtn = h(
      'button',
      { type: 'button', class: `${CLS}-link`, title: `Open ${path} to edit it` },
      'Edit',
    );
    editBtn.addEventListener('click', () => editor.trigger(evEditComponent, { ref: path.slice('components/'.length) }));
    fileRow.appendChild(editBtn);
  }
  if (state.files[path] !== undefined && !onBoard(editor)) {
    const detach = h(
      'button',
      { type: 'button', class: `${CLS}-link`, title: 'Replace this use with the component’s content as ordinary blocks (it no longer follows the component file)' },
      'Detach',
    );
    detach.addEventListener('click', () => detachComponent(editor, cmp));
    fileRow.appendChild(detach);
  }
  sec.content.appendChild(rowOf('File', fields, fileRow));
  const variants = familyOfUse(editor, cmp);
  if (variants) sec.content.appendChild(rowOf('Variant', fields, variantField(editor, cmp, variants)));
  const info = useInfo(editor, cmp);
  if (info) {
    const link = (label: string, title: string, run: () => void) => {
      const b = h('button', { type: 'button', class: `${CLS}-link`, title }, label);
      b.addEventListener('click', run);
      return b;
    };
    const about = info.shared ? 'Click a part of it to change it: this one becomes a variant of its own, the others stay as they are' : 'Click a part of it to change it: the change goes into the component';
    const usedRow = h('div', { class: 'mah-field-wrap', title: about });
    usedRow.appendChild(h('div', { class: `${CLS}-mono mah-path` }, onBoard(editor) ? (info.count ? `in ${info.count} place${info.count === 1 ? '' : 's'}` : 'not yet') : info.count > 1 ? `in ${info.count} places` : 'only here'));
    sec.content.appendChild(rowOf('Used', fields, usedRow));
    if (info.original) {
      const name = info.original.replace(/\.mah$/, '');
      const from = h('div', { class: 'mah-field-wrap' });
      from.appendChild(h('div', { class: `${CLS}-mono mah-path` }, escapeHtml(name)));
      from.appendChild(link('Change all', `${name} takes this look, everywhere it is used`, () => useEverywhere(editor, cmp)));
      from.appendChild(link('Reset', `Back to ${name}`, () => useOriginal(editor, cmp)));
      sec.content.appendChild(rowOf('Version of', fields, from));
    }
  }

  const source = state.files[path];
  if (source === undefined) {
    sec.content.appendChild(h('div', { class: 'mah-warn' }, 'File not found in the project'));
    return sec.el;
  }
  const b = createMahBinding(editor, cmp);
  componentPropSpecs(source).forEach((p) => {
    const field = propField(editor, b, p, cmp);
    const label = p.default === undefined ? `${p.name} *` : p.name;
    const row = rowOf(p.kind === 'boolean' ? '' : label, fields, field);
    if (p.default === undefined) row.title = `${p.name} is required: the component has no default for it`;
    sec.content.appendChild(row);
  });
  componentLists(source).forEach((list) => {
    const field = listField(editor, cmp, list);
    field.el.dataset.attr ??= listAttr(list.name);
    sec.content.appendChild(rowOf(list.name || 'Items', fields, field));
  });

  // Side by side what goes into it isn't kept.
  const slots = onBoard(editor) ? [] : includeSlotsOf(cmp);
  if (slots.length) {
    const slotList = h('div', { class: 'mah-slot-list' });
    slots.forEach((slot) => {
      const name = String(slot.get('mahSlot') || '');
      const liveCount = slot.components().models.filter((c: Component) => !c.get('mahFrozen')).length;
      const btn = h(
        'button',
        {
          type: 'button',
          class: `${CLS}-btn`,
          title: 'Select this content area (drop blocks from Elements into it)',
        },
        `${uiIcon('layout')}<span>${escapeHtml(name || 'default')} (${liveCount})</span>`,
      );
      btn.addEventListener('click', () => editor.select(slot as any));
      slotList.appendChild(btn);
    });
    sec.content.appendChild(rowOf('Content', fields, slotList));
  }
  return sec.el;
}

/** Inspector for a live `<content>` drop-target area inside an `<include>`. */
export function slotSection(editor: Editor, cmp: Component): HTMLElement {
  const name = String(cmp.get('mahSlot') || '');
  const sec = drawer('content', name ? `Content: ${name}` : 'Content area');
  if (losesBlocks(editor, cmp)) {
    sec.content.appendChild(h('div', { class: 'mah-slot-hint' }, 'Filled in where the component is used.'));
    return sec.el;
  }
  sec.content.appendChild(
    h(
      'div',
      { class: 'mah-slot-hint' },
      'Drop elements from the Elements panel into this area to fill the component’s content.',
    ),
  );
  const actions = h('div', { class: `${CLS}-row2` });
  const addText = h(
    'button',
    { type: 'button', class: `${CLS}-btn`, title: 'Add a text paragraph into this content area' },
    `${uiIcon('plus')}<span>Text</span>`,
  );
  addText.addEventListener('click', () => {
    const p = cmp.components().add({
      type: T.text,
      tagName: 'p',
      mahTag: 'p',
      mahAttrs: [],
      content: 'Write something here.',
    } as any);
    editor.select(p as any);
  });
  actions.appendChild(addText);
  let owner: Component | undefined = cmp.parent();
  while (owner && owner.get('type') !== T.include) owner = owner.parent();
  if (owner) {
    const parentInclude = owner;
    const selParent = h(
      'button',
      { type: 'button', class: `${CLS}-btn`, title: 'Select the component' },
      `<span>Component</span>`,
    );
    selParent.addEventListener('click', () => editor.select(parentInclude as any));
    actions.appendChild(selParent);
  }
  sec.content.appendChild(actions);
  return sec.el;
}
