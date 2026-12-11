/**
 * Design panel sections for `<mah-row>` and for `<mj-column>` slots inside it:
 * - Row section: Gap, Vertical align, Mobile layout (Columns | Stack | 2×2),
 *   Add column, Equalize, Flip axis (↔ ↔ ↕).
 * - Column slot section (when `<mj-column>` is inside `<mah-row>`):
 *   Sizing mode (Fill | Hug | Fixed), width input, and "Select Row" shortcut.
 * - Stack-to-row shortcut (when any `<mj-column>` has 2+ vertical items):
 *   "Flip to horizontal row" button.
 */
import type { Component, Editor } from 'grapesjs';
import {
  getRowSettings,
  isInMahRow,
  isMahRow,
  setRowAttrs,
  slotSizingOf,
  type as typeMahRow,
} from '../components/MahRow';
import { SlotSizing } from '../components/mahRowMjml';
import { equalizeRow, flipAxis, insertRowColumn, setSlotSizing } from '../layout/rowOps';
import { uiIcon } from '../icons';
import { createBinding } from './binding';
import { CLS, Field, escapeHtml, h, numberField, segmentedField } from './fields';
import type { SectionView } from './cardSection';

const plain = (value: string) => ({ value, inherited: false, overridden: false, baseOnly: false });

export function rowSection(editor: Editor, cmp: Component): SectionView | null {
  const type = String(cmp.get('type'));

  // 1. `<mah-row>` itself
  if (type === typeMahRow) {
    const binding = createBinding(editor, cmp);
    const fields: Field[] = [];
    const el = h('section', { class: `${CLS}-sec ${CLS}-sec-row` });
    el.appendChild(h('div', { class: `${CLS}-sec-head` }, `<span class="${CLS}-sec-title">${uiIcon('tGroup')}Row layout</span>`));
    const body = h('div', { class: `${CLS}-sec-body` });
    el.appendChild(body);

    const addRow = (label: string, ...items: (Field | HTMLElement)[]) => {
      const r = h('div', { class: `${CLS}-row` });
      r.appendChild(h('div', { class: `${CLS}-row-lab` }, escapeHtml(label)));
      const holder = items.length > 1 ? h('div', { class: `${CLS}-row2` }) : r;
      items.forEach((item) => {
        if (item instanceof HTMLElement) return holder.appendChild(item);
        fields.push(item);
        holder.appendChild(item.el);
      });
      if (holder !== r) r.appendChild(holder);
      body.appendChild(r);
      return r;
    };

    // Layout on the tier being edited (base or a tier override).
    addRow(
      'Layout',
      segmentedField(binding, {
        attr: 'layout',
        title: 'Side by side or stacked, on this screen size',
        full: true,
        fallback: 'row',
        segments: [
          { value: 'row', icon: 'rowCols', title: 'Side by side' },
          { value: 'stack', icon: 'rowStack', title: 'Stacked (Outlook too, on the base size)' },
        ],
      }),
      segmentedField(binding, {
        attr: 'align',
        title: 'Row position when no column fills it',
        full: true,
        fallback: 'left',
        segments: [
          { value: 'left', icon: 'alignLeft', title: 'Left' },
          { value: 'center', icon: 'alignCenter', title: 'Center' },
          { value: 'right', icon: 'alignRight', title: 'Right' },
        ],
      }),
    );

    // Mobile layout mode: Columns (default!) | Stack | 2×2
    addRow(
      'Mobile',
      segmentedField(binding, {
        attr: 'mobile-layout',
        title: 'Mobile layout behavior',
        full: true,
        fallback: 'columns',
        segments: [
          { value: 'columns', label: 'Columns', title: 'Keep side-by-side everywhere' },
          { value: 'stack', label: 'Stack', title: 'Stack vertically on mobile' },
          { value: 'grid-2', label: '2×2', title: 'Wrap into 2-column grid on mobile' },
        ],
        read: () => plain(getRowSettings(cmp).mobileLayout),
        write: (value) => setRowAttrs(cmp, { 'mobile-layout': value }),
      }),
    );

    // Gap + Vertical align
    addRow(
      'Gap',
      numberField(binding, {
        attr: 'gap',
        icon: 'gap',
        title: 'Space between columns',
        min: 0,
        full: true,
        // On a device override the binding keeps the gap per device.
        ...(binding.isOverrideTier()
          ? {}
          : {
              read: () => plain(`${getRowSettings(cmp).gap}px`),
              write: (value: string) => setRowAttrs(cmp, { gap: value || '0px' }),
            }),
      }),
    );

    addRow(
      'Align',
      segmentedField(binding, {
        attr: 'vertical-align',
        title: 'Vertical alignment of columns',
        full: true,
        fallback: 'top',
        segments: [
          { value: 'top', icon: 'vTop', title: 'Top' },
          { value: 'middle', icon: 'vMiddle', title: 'Middle' },
          { value: 'bottom', icon: 'vBottom', title: 'Bottom' },
        ],
        read: () => plain(getRowSettings(cmp).valign),
        write: (value) => setRowAttrs(cmp, { 'vertical-align': value }),
      }),
    );

    // Quick actions: + Column, Equalize, Flip ↕
    const actions = h('div', { class: `${CLS}-row2` });
    const addBtn = h(
      'button',
      { type: 'button', class: `${CLS}-btn ${CLS}-btn-icon`, title: 'Add a new column to the right' },
      `${uiIcon('plus')}<span>Column</span>`,
    );
    const eqBtn = h(
      'button',
      { type: 'button', class: `${CLS}-btn`, title: 'Reset all columns to equal Fill widths' },
      'Equalize',
    );
    const flipBtn = h(
      'button',
      { type: 'button', class: `${CLS}-btn`, title: 'Flip horizontal row into a vertical stack' },
      'Flip ↕',
    );
    addBtn.addEventListener('click', () => {
      const col = insertRowColumn(cmp, cmp.components().length);
      editor.select(col);
    });
    eqBtn.addEventListener('click', () => equalizeRow(cmp));
    flipBtn.addEventListener('click', () => flipAxis(editor, cmp));
    actions.append(addBtn, eqBtn, flipBtn);
    addRow('Columns', actions);

    return {
      el,
      update() {
        fields.forEach((f) => f.update());
      },
    };
  }

  // 2. `<mj-column>` inside `<mah-row>` (or any column with 2+ items for Flip ↔)
  if (type === 'mj-column') {
    const inRow = isInMahRow(cmp);
    const canFlip = cmp.components().length >= 2;
    if (!inRow && !canFlip) return null;

    const binding = createBinding(editor, cmp);
    const fields: Field[] = [];
    const el = h('section', { class: `${CLS}-sec ${CLS}-sec-row-slot` });
    el.appendChild(
      h('div', { class: `${CLS}-sec-head` }, `<span class="${CLS}-sec-title">${uiIcon('tColumn')}${inRow ? 'Row column' : 'Stack layout'}</span>`),
    );
    const body = h('div', { class: `${CLS}-sec-body` });
    el.appendChild(body);

    const addRow = (label: string, ...items: (Field | HTMLElement)[]) => {
      const r = h('div', { class: `${CLS}-row` });
      r.appendChild(h('div', { class: `${CLS}-row-lab` }, escapeHtml(label)));
      const holder = items.length > 1 ? h('div', { class: `${CLS}-row2` }) : r;
      items.forEach((item) => {
        if (item instanceof HTMLElement) return holder.appendChild(item);
        fields.push(item);
        holder.appendChild(item.el);
      });
      if (holder !== r) r.appendChild(holder);
      body.appendChild(r);
      return r;
    };

    if (inRow) {
      addRow(
        'Sizing',
        segmentedField(binding, {
          attr: 'sizing',
          title: 'Column sizing mode inside the row',
          full: true,
          fallback: 'fill',
          segments: [
            { value: 'fill', label: 'Fill', title: 'Share remaining width equally' },
            { value: 'hug', label: 'Hug', title: 'Shrink to fit content width' },
            { value: 'fixed', label: 'Fixed', title: 'Explicit % or px width' },
          ],
          read: () => plain(slotSizingOf(cmp.getAttributes())),
          write: (value) => setSlotSizing(cmp, value as SlotSizing),
        }),
      );

      const widthField = numberField(binding, {
        attr: 'width',
        label: 'W',
        title: 'Fixed column width (% or px)',
        unit: '%',
        min: 1,
        full: true,
        // A device override is just that device's width (the base keeps its sizing mode).
        ...(binding.isOverrideTier()
          ? {}
          : {
              read: () => plain(cmp.getAttributes().width || ''),
              write: (value: string) => {
                if (!value) setSlotSizing(cmp, 'fill');
                else setSlotSizing(cmp, 'fixed', value);
              },
            }),
      });
      const widthRow = addRow('Width', widthField);
      const syncWidthRow = () => {
        widthRow.hidden = !binding.isOverrideTier() && slotSizingOf(cmp.getAttributes()) !== 'fixed';
      };
      syncWidthRow();
      fields.push({ el: widthRow, update: syncWidthRow });

      const parentRow = cmp.parent();
      if (parentRow && isMahRow(parentRow)) {
        const btns = h('div', { class: `${CLS}-row2` });
        const selRow = h('button', { type: 'button', class: `${CLS}-btn`, title: 'Select the parent row' }, 'Select row');
        const eqRow = h('button', { type: 'button', class: `${CLS}-btn`, title: 'Equalize all columns in this row' }, 'Equalize');
        selRow.addEventListener('click', () => editor.select(parentRow));
        eqRow.addEventListener('click', () => equalizeRow(parentRow));
        btns.append(selRow, eqRow);
        addRow('Parent', btns);
      }
    }

    if (canFlip) {
      const flipBtn = h(
        'button',
        { type: 'button', class: `${CLS}-btn`, title: 'Convert stacked items into side-by-side columns' },
        'Flip to columns ↔',
      );
      flipBtn.addEventListener('click', () => flipAxis(editor, cmp));
      addRow('Direction', flipBtn);
    }

    return {
      el,
      update() {
        fields.forEach((f) => f.update());
      },
    };
  }

  return null;
}
