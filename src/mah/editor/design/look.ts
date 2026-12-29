/** How a block looks: its classes, spacing, text, fill and border. */
import type { Component, Editor } from 'grapesjs';
import { uiIcon } from '../../../icons';
import { CLS, type Field, boxField, colorField, h, numberField, segmentedField } from '../../../inspector/fields';
import { alignBinding } from '../alignment';
import { createMahBinding } from '../binding';
import { blockDefaultsField, blockKindLabel, hasBlockDefaults } from '../blockDefaults';
import { hasLinks, linkColorBinding, textLookBinding, textSizeBinding } from '../colors';
import { T } from '../convert';
import { backgroundRows, borderRows, opacityField, typographyRows } from '../designRows';
import { opacityBinding } from '../opacity';
import { choosePicture } from '../pictureEdit';
import { TEXT_KINDS, textKindOf, useForAll } from '../textStyles';
import { TEXT_ALIGN } from './choices';
import { classField } from './classField';
import { drawnSize, drawnSpacing } from './drawn';
import type { Sheet } from './filing';
import { withSpacingTokens } from './pickers';

/** Styles: classes from the stylesheet, and the block's own (inline, or a device's in `@media`). */
export function lookRows(editor: Editor, cmp: Component, { add }: Sheet): void {
  const b = createMahBinding(editor, cmp);
  const type = cmp.get('type');
  const tag = String(cmp.get('mahTag') || '');
  add('Class', classField(editor, [cmp]));
  add('Fill', colorField(b, { attr: 'style:background-color', title: 'Background colour' }));
  add('Text', colorField(textLookBinding(editor, cmp, b, 'color'), { attr: 'style:color', title: type === T.box || type === T.col ? 'Text colour of everything in it' : 'Text colour' }));
  if (type !== T.btn && hasLinks(cmp)) add('Links', colorField(linkColorBinding(editor, cmp, b), { attr: 'mah:links', title: 'Colour of the links in it', placeholder: 'Stylesheet' }));
  // The space inside a row is its columns' and the box's around it: a table's own padding does nothing.
  const pads = type !== T.row || !!b.get('style:padding').value;
  const pad = boxField(b, { attr: 'style:padding', title: 'Inner spacing', longhands: true, drawn: ({ cmp }) => drawnSpacing(cmp, 'padding') });
  pads && add('Padding', withSpacingTokens(editor, pad, () => b.get('style:padding').value, (v) => b.set({ 'style:padding': v })));
  // Columns have none.
  if (type !== T.col) {
    const margin = boxField(b, { attr: 'style:margin', title: 'Space around it', longhands: true, sides: true, drawn: ({ cmp }) => drawnSpacing(cmp, 'margin') });
    add('Margin', withSpacingTokens(editor, margin, () => b.get('style:margin').value, (v) => b.set({ 'style:margin': v, ...Object.fromEntries(['top', 'right', 'bottom', 'left'].map((s) => [`style:margin-${s}`, ''])) })));
  }
  const texty = type === T.text || type === T.btn || type === T.box || type === T.col;
  if (texty) {
    add(
      'Size',
      numberField(textSizeBinding(editor, cmp, b), { attr: 'style:font-size', label: 'Aa', title: 'Font size', placeholder: 'class', drawn: ({ cmp }) => drawnSize(cmp) }),
    );
    add(
      'Align',
      segmentedField(type === T.box || type === T.col ? alignBinding(editor, cmp) : b, {
        attr: 'style:text-align',
        segments: TEXT_ALIGN,
        toggle: true,
        title: type === T.box || type === T.col ? 'Everything in it: texts, buttons, narrower boxes and rows' : 'Text alignment',
      }),
    );
    typographyRows(editor, b, add, textLookBinding(editor, cmp, b, 'line-height'));
  }
  if (type === T.btn || type === T.box || type === T.col || type === T.row || tag === 'img' || tag === 'table') borderRows(b, add);
  type !== T.include && add('Opacity', opacityField(opacityBinding(b)));
  if (type === T.box || type === T.col) {
    const bg = (label: string, ...items: Field[]) => (add(label, ...items).dataset.key = `bg:${label.toLowerCase()}`);
    backgroundRows(editor, b, bg, (button, src, onPick) => choosePicture(editor, button, src, onPick));
  }
  const kind = TEXT_KINDS.find((k) => k.kind === textKindOf(cmp));
  if (kind) {
    const all = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-btn-icon`, title: `All ${kind.many} in this email take this one’s size, colour, weight and space above and below, on every device. One with a look of its own keeps it. Later: click beside the email, Text styles` }, `${uiIcon('check')}<span>Make like this</span>`);
    all.addEventListener('click', () => useForAll(editor, cmp));
    add('All others', all);
  }
  if (hasBlockDefaults(cmp)) add('New ones', blockDefaultsField(editor, cmp)).title = `How new ${blockKindLabel(cmp)} from Elements look`;
}
