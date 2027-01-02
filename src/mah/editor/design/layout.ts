/** What the compiler reads of a block, by its tag: columns, links, pictures, sizes. */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../../../icons';
import type { Binding } from '../../../inspector/binding';
import { CLS, type Field, colorField, h, numberField, segmentedField, textField, toggleField } from '../../../inspector/fields';
import { linkField } from '../../../inspector/links';
import { createMahBinding, readAttr, setAttrs } from '../binding';
import { isOuter } from '../container';
import { T } from '../convert';
import { cellRows, dividerRows, imageRows, imageSizeRows, menuItems, playPosterButton, rawField, rowLayoutRow, socialItems, tableRows, tagRow, tierSizeBinding, virtualBinding } from '../designRows';
import { setPicture } from '../drag/files';
import { colsOf, fillRow, shareWidths } from '../drag/fit';
import { isSpacer } from '../drag/kinds';
import { choosePicture, replaceImage } from '../pictureEdit';
import { docStackAt } from '../types';
import { ALIGN, VALIGN } from './choices';
import { stackOnField } from './devices';
import { placeOf } from './drawn';
import type { Sheet } from './filing';
import { withSpacingTokens } from './pickers';

type Add = Sheet['add'];

/** `height` and where the content sits in it, for every client (Outlook draws its picture at that height too). */
function heightRows(b: Binding, add: Add): void {
  add(
    'Height',
    numberField(b, { attr: 'height', label: 'H', title: 'At least this tall (px, padding included), in Outlook too', placeholder: 'content', unit: '' }),
    segmentedField(b, { attr: 'valign', segments: VALIGN, toggle: true, fallback: b.get('height').value ? 'middle' : undefined, title: 'Where the content sits when a height is set' }),
  );
}

/** What only a box right in the email can be: wider than it. What says nothing now isn't shown. */
function bandRows(cmp: Component, b: Binding, { add, rows }: Sheet): void {
  const rowOfAttr = (attr: string) => rows.find((r) => r.querySelector(`[data-attr="${attr}"]`));
  const place = () => {
    const bleed = readAttr(cmp, 'full-bleed') !== undefined;
    const wide = bleed || !!readAttr(cmp, 'max-width');
    ([['width', wide], ['align', wide], ['max-width', bleed]] as const).forEach(([attr, off]) => {
      const row = rowOfAttr(attr);
      if (row) row.hidden = off;
    });
  };
  add('Max width', numberField(b, { attr: 'max-width', label: 'W', title: 'Wider than the email (px)', placeholder: 'email' }));
  const bleed = toggleField(b, {
    attr: 'full-bleed',
    label: 'Background across the window',
    read: () => readAttr(cmp, 'full-bleed') !== undefined,
    write: (on) => setAttrs(cmp, { 'full-bleed': on ? null : '' }),
  });
  add('Full bleed', { ...bleed, update: () => (bleed.update(), place()) });
  place();
}

/** Layout settings of the tag (the attributes the compiler reads). */
export function layoutRows(editor: Editor, cmp: Component, to: Sheet): void {
  const { add } = to;
  const b = createMahBinding(editor, cmp);
  const type = cmp.get('type');
  const tag = cmp.get('mahTag');
  if (type === T.prim && tag === 'grid') {
    add('Columns', numberField(b, { attr: 'cols', label: '#', title: 'Cells a row', placeholder: '2', unit: '' }));
    add('On phones', numberField(b, { attr: 'mobile-cols', label: '#', title: 'Cells a row where the grid would stack', placeholder: '1', unit: '' }));
    add(
      'Gap',
      numberField(b, { attr: 'gap', label: 'G', title: 'Space between cells (px)', placeholder: '0' }),
      numberField(b, { attr: 'row-gap', label: 'R', title: 'Space between rows (px; default: the gap)', placeholder: 'gap' }),
    );
    add('Cells', segmentedField(b, { attr: 'valign', segments: VALIGN, fallback: 'top', title: 'Vertical alignment of the cells' }));
  } else if (type === T.prim && tag === 'menu') {
    add('', menuItems(editor, cmp));
    add('Separator', textField(b, { attr: 'separator', placeholder: 'none', title: 'Between the links on desktop ("|", "·")' }));
    add('Separator colour', colorField(b, { attr: 'separator-color', placeholder: 'Text' }));
    add('Link colour', colorField(b, { attr: 'link-color', placeholder: 'Stylesheet' }));
    add('Link padding', textField(b, { attr: 'item-padding', sizes: true, placeholder: '5px 15px', mono: true }));
    add('Align', segmentedField(b, { attr: 'align', segments: ALIGN, fallback: 'center', title: 'Where the links sit' }));
    add(
      'Layout',
      segmentedField(b, {
        attr: 'layout',
        segments: [
          { value: 'horizontal', label: 'Line', title: 'On a line, wrapping' },
          { value: 'vertical', label: 'Column', title: 'One link a row' },
        ],
        fallback: 'horizontal',
      }),
    );
  } else if (type === T.prim && tag === 'social') {
    add('', socialItems(editor, cmp));
    add(
      'Icons',
      numberField(b, { attr: 'size', label: 'px', title: 'Icon width and height', placeholder: '32' }),
      numberField(b, { attr: 'gap', label: 'G', title: 'Space between icons (px)', placeholder: '8' }),
    );
    add('Align', segmentedField(b, { attr: 'align', segments: ALIGN, fallback: 'center', title: 'Where the icons sit' }));
  } else if (type === T.prim && tag === 'video') {
    add('Video', textField(b, { attr: 'src', placeholder: 'https://youtu.be/…', title: 'The page the poster links to', mono: true }));
    add('Poster', textField(b, { attr: 'poster', placeholder: 'YouTube’s own thumbnail', mono: true }));
    add('Alt text', textField(b, { attr: 'alt', placeholder: 'Play video' }));
    add('Width', numberField(b, { attr: 'width', label: 'W', placeholder: 'email' }));
    add('', playPosterButton(editor, cmp));
  } else if (type === T.box) {
    add(
      'Width',
      numberField(b, {
        attr: 'width',
        label: 'W',
        title: 'Fixed width (px); empty fills the parent',
        placeholder: 'fill',
      }),
    );
    add(
      'Align',
      segmentedField(b, { attr: 'align', segments: ALIGN, toggle: true, title: 'Where a box with a width stands' }),
    );
    if (tag === 'box') {
      heightRows(b, add);
      const gap = numberField(b, { attr: 'gap', label: 'G', title: 'Space between the blocks in it (px), instead of their own margins', placeholder: '—' });
      add('Gap', withSpacingTokens(editor, gap, () => b.get('gap').value, (v) => b.set({ gap: v })));
      isOuter(cmp) && bandRows(cmp, b, to);
    }
  } else if (type === T.row) {
    rowLayoutRow(cmp, b, add);
    const gap = numberField(b, { attr: 'gap', label: 'G', title: 'Space between columns (px)', placeholder: '0' });
    add('Gap', withSpacingTokens(editor, gap, () => b.get('gap').value, (v) => b.set({ gap: v })));
    add(
      'Columns',
      segmentedField(b, {
        attr: 'valign',
        segments: VALIGN,
        fallback: 'top',
        title: 'Vertical alignment of the columns',
      }),
    );
    const place = segmentedField(b, { attr: 'align', segments: ALIGN, fallback: 'left', title: 'Where the row stands' });
    // Only a row that leaves some of its line empty has a place on it.
    const placed: Field = { el: place.el, update: () => ((place.el.hidden = readAttr(cmp, 'width') !== 'auto'), place.update()) };
    placed.update();
    add(
      'Width',
      segmentedField(b, {
        attr: 'width',
        segments: [
          { value: '', label: 'Full', title: 'Across the whole line' },
          { value: 'auto', label: 'Content', title: 'Columns close together, as wide as what’s in them (icons on a line)' },
        ],
        read: () => ({ value: String(readAttr(cmp, 'width') ?? ''), inherited: false, overridden: false, baseOnly: true }),
        write: (value) =>
          editor.UndoManager.group(() => {
            // A share of the row means nothing when the row is as wide as its columns.
            if (value) colsOf(cmp).forEach((c) => /%\s*$/.test(String(readAttr(c, 'width') || '')) && setAttrs(c, { width: '' }));
            setAttrs(cmp, { width: value, ...(value ? {} : { align: '' }) });
          }),
        title: 'How wide the row is',
      }),
      placed,
    );
    add(
      'Stack on',
      stackOnField(editor, cmp),
    );
    add(
      'Stack below',
      numberField(b, {
        attr: 'stack-at',
        label: 'px',
        title: 'Columns stack below this width',
        placeholder: String(docStackAt(editor)),
      }),
    );
    add(
      'Reverse',
      toggleField(b, {
        attr: 'stack-reverse',
        label: 'Last one on top',
        title: 'Where the columns stack, the last one is on top',
        read: () => readAttr(cmp, 'stack-reverse') !== undefined,
        write: (on) => setAttrs(cmp, { 'stack-reverse': on ? null : '' }),
      }),
    );
    add(
      'Fluid',
      toggleField(b, {
        attr: 'fluid',
        label: 'In Gmail apps too',
        title: 'Columns stack without media queries',
        read: () => readAttr(cmp, 'fluid') !== undefined,
        write: (on) => setAttrs(cmp, { fluid: on ? null : '' }),
      }),
    );
    add(
      'Order',
      segmentedField(b, {
        attr: 'dir',
        segments: [
          { value: 'ltr', label: 'L→R', title: 'Left to right' },
          { value: 'rtl', label: 'R→L', title: 'Right to left (the last column shows first on desktop)' },
        ],
        fallback: 'ltr',
      }),
    );
    const actions = h('div', { class: `${CLS}-row2` });
    const addCol = h(
      'button',
      { type: 'button', class: `${CLS}-btn`, title: 'Add a column at the end' },
      `${uiIcon('plus')}<span>Column</span>`,
    );
    addCol.addEventListener('click', () => {
      const col = cmp
        .components()
        .add({
          type: T.col,
          tagName: 'td',
          mahTag: 'col',
          mahAttrs: [],
          components: [],
        } as any);
      shareWidths(cmp, [col as unknown as Component]);
      editor.select(col as any);
    });
    actions.appendChild(addCol);
    add('', actions);
  } else if (type === T.col) {
    const row = cmp.parent();
    if (row?.get('type') === T.row) add('Gap', numberField(createMahBinding(editor, row), { attr: 'gap', label: 'G', title: 'Space between the columns of its row (px)', placeholder: '0' }));
    // The other columns fill what's left of the row, in the same undo step.
    const size = tierSizeBinding(b);
    const wide = { ...size, set: (values: Record<string, string>) => (b.isOverrideTier() ? size.set(values) : editor.UndoManager.group(() => (b.set(values), fillRow(cmp)))) } as Binding;
    add(
      'Width',
      textField(wide, { attr: 'width', sizes: true, placeholder: 'auto', title: 'px or %; the other columns fill the rest', mono: true }),
    );
    add(
      'Align',
      segmentedField(b, {
        attr: 'valign',
        segments: VALIGN,
        toggle: true,
        title: 'Vertical alignment (default: the row’s)',
      }),
    );
  } else if (type === T.btn) {
    add('Link', linkField(b, { newTab: true }));
    add(
      'Width',
      textField(b, { attr: 'width', sizes: true, placeholder: 'fit', title: 'px, or % of its place (100% fills it); empty fits the label', mono: true }),
    );
    // A label from data has no width to draw in Outlook.
    if (b.get('outlook-width').value || (!b.get('width').value && /\$!?[{a-z_]/i.test(String(cmp.get('content') || cmp.toHTML?.() || ''))))
      add('In Outlook', numberField(b, { attr: 'outlook-width', label: 'W', title: 'Width classic Outlook draws the rounded button at (px): its label comes from data, so leave room for the longest', placeholder: 'square' }));
    add('Align', segmentedField(b, { attr: 'align', segments: ALIGN, fallback: placeOf(cmp), title: 'Button alignment' }));
    add(
      'Full below',
      numberField(b, { attr: 'full-at', label: 'px', title: 'Full width below this screen width', placeholder: '—' }),
    );
    add('Hover fill', colorField(b, { attr: 'hover-bg', title: 'Fill under the pointer (Apple Mail, Gmail web, Outlook.com)', placeholder: 'None' }));
    add('Hover text', colorField(b, { attr: 'hover-color', title: 'Label colour under the pointer', placeholder: 'None' }));
  } else if (tag === 'img') {
    // Its size comes with it, in the same step.
    let coming: string | undefined;
    const srcBinding = virtualBinding(
      b,
      (attr) => coming ?? b.get(attr).value,
      ({ src }, opts) => {
        coming = undefined;
        if (!src || opts?.transient || b.isOverrideTier()) return b.set({ src }, opts);
        coming = src;
        void setPicture(editor, cmp, src, (values) => {
          coming = undefined;
          b.set(values, opts);
        });
      },
    );
    const srcField = textField(srcBinding, { attr: 'src', placeholder: 'assets/… or cid:…', mono: true });
    const wrap = h('div', { class: 'mah-field-wrap' });
    const pick = h(
      'button',
      { type: 'button', class: `${CLS}-icon-btn`, title: 'Choose image', 'aria-label': 'Choose image' },
      uiIcon('upload'),
    );
    pick.addEventListener('click', () =>
      replaceImage(editor, cmp, pick, (values) => {
        b.set(values);
        srcField.update();
      }),
    );
    wrap.append(srcField.el, pick);
    add('Source', { el: wrap, update: () => srcField.update() });
    const darkField = textField(b, { attr: 'dark-src', placeholder: 'the same', title: 'Picture shown in dark mode instead (Apple Mail; Gmail keeps the first)', mono: true });
    const darkWrap = h('div', { class: 'mah-field-wrap' });
    const pickDark = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: 'Choose image for dark mode', 'aria-label': 'Choose image for dark mode' }, uiIcon('upload'));
    pickDark.addEventListener('click', () =>
      choosePicture(editor, pickDark, String(readAttr(cmp, 'dark-src') ?? ''), (src) => {
        b.set({ 'dark-src': src });
        darkField.update();
      }),
    );
    darkWrap.append(darkField.el, pickDark);
    add('In dark mode', { el: darkWrap, update: () => darkField.update() });
    add('Alt text', textField(b, { attr: 'alt', placeholder: 'Describe the image (empty if decorative)' }));
    imageSizeRows(editor, cmp, b, add);
    const bare = readAttr(cmp, 'full-at') !== undefined && !readAttr(cmp, 'full-at');
    add('Full below', numberField(b, { attr: 'full-at', label: 'px', title: 'As wide as its place below this screen width', placeholder: bare ? 'where it stacks' : '—' }));
    imageRows(editor, cmp, b, add);
  } else if (tag === 'a') {
    add('Link', linkField(b, { newTab: true }));
  } else if (tag === 'hr') {
    dividerRows(b, add);
  } else if (tag === 'table') {
    tableRows(editor, cmp, b, add);
  } else if (tag === 'td' || tag === 'th') {
    cellRows(editor, cmp, add);
  } else if (tag === 'raw') {
    add('', rawField(editor, cmp));
  } else if (isSpacer(cmp)) {
    const height = numberField(b, {
      attr: 'style:height',
      label: 'H',
      title: 'How much space (px)',
      min: 1,
      names: ['style:height', 'style:line-height'],
      values: (value) => ({ 'style:height': value, 'style:line-height': value }),
    });
    add('Height', height);
  } else if (type === T.text) {
    tagRow(editor, cmp, b, add);
    add('Anchor', textField(b, { attr: 'id', placeholder: 'none', title: 'Links to #name jump here', mono: true }));
  }
  if (type === T.box) add('Anchor', textField(b, { attr: 'id', placeholder: 'none', title: 'Links to #name jump here', mono: true }));
}
