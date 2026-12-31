/**
 * Design panel for .mah documents: the settings of the selected block, or of
 * the email with nothing selected (`design/email.ts`). What a block has is
 * made in `design/` (layout, look, component, attributes) and put in its place
 * by `design/filing.ts`.
 */
import type { Component, Editor } from 'grapesjs';
import { CLS, type Field, escapeHtml, h, toggleField } from '../../inspector/fields';
import { createMahBinding } from './binding';
import { losesBlocks } from './boardGuard';
import { isShowingHidden, setShowHidden } from './canvas';
import { ownerOf } from './componentEdit';
import { showWhenField } from './conditions';
import { T } from './convert';
import { attributesSection, codeArea } from './design/attributes';
import type { Built } from './design/built';
import { includeSection, slotSection } from './design/component';
import { hideOnField } from './design/devices';
import { type Filed, type Sheet, blockDrawers, drawer, fileRows, layOut, sheet } from './design/filing';
import { layoutRows } from './design/layout';
import { lookRows } from './design/look';
import { mahLogicSection } from './logic';
import { evShowField, propsOfPart } from './propOfPart';

export type { Built };
export { bodyBinding, mahEmailSections } from './design/email';
export { openSpacingTokens, openStylePicker } from './design/pickers';

/** Its condition, and the devices it is hidden on (`hide-on`); desktop-hidden content never reaches classic Outlook. */
function shownRows(editor: Editor, cmp: Component, { add }: Sheet): void {
  // Around a variant, side by side, it would not be kept.
  losesBlocks(editor, cmp.parent()) || add('#if', showWhenField(editor, cmp));
  if (cmp.get('type') === T.include) return;
  add('Hide on', hideOnField(editor, [cmp]));
  add(
    '',
    toggleField(createMahBinding(editor, cmp), {
      attr: 'mah:show-hidden',
      label: 'Show hidden blocks dimmed',
      read: () => isShowingHidden(editor),
      write: (on) => setShowHidden(editor, on),
    }),
  );
}

/** Of a part of a component: the way to it, and to the settings this part shows. */
function partLine(editor: Editor, cmp: Component, owner: Component): HTMLElement {
  const link = (cls: string, label: string, title: string, run: () => void) => {
    const btn = h('button', { type: 'button', class: `${CLS}-link ${cls}`, title }, escapeHtml(label));
    btn.addEventListener('click', run);
    return btn;
  };
  const line = h('div', { class: 'mah-part-line' });
  line.appendChild(link('mah-part-of', `Part of ${owner.getName()}`, 'Select the whole component', () => editor.select(owner)));
  propsOfPart(cmp, owner).slice(0, 3).forEach((name) => {
    const label = name.replace(/^each:/, '') || 'Items';
    line.appendChild(link('mah-part-prop', label, `${label}: a setting of ${owner.getName()}. Go to it`, () => (editor.select(owner), void editor.trigger(evShowField, name))));
  });
  return line;
}

export function mahSections(editor: Editor, cmp: Component): Built {
  const el = h('div', {});
  const fields: Field[] = [];
  const type = cmp.get('type');
  const done = (filed: Filed[]): Built => {
    el.append(...layOut(filed));
    return { el, update: () => fields.forEach((f) => f.update()) };
  };
  if (type === T.directive) {
    const logic = mahLogicSection(editor, cmp);
    fields.push(logic);
    return done([{ cat: 'content', el: logic.el }]);
  }
  if (type === T.comment) {
    const field = codeArea(cmp, 'mahValue', () => (cmp as any).view?.render());
    fields.push(field);
    return done([{ cat: 'content', el: drawer('content', 'Note', { rows: [field.el] }).el }]);
  }
  const owner = ownerOf(cmp);
  if (owner) el.appendChild(partLine(editor, cmp, owner));
  if (type === T.slot) return done([{ cat: 'content', el: slotSection(editor, cmp) }]);

  const made = sheet(fields);
  const filed: Filed[] = [];
  if (type === T.include) filed.push({ cat: 'content', el: includeSection(editor, cmp, fields) });
  else {
    layoutRows(editor, cmp, made);
    lookRows(editor, cmp, made);
  }
  shownRows(editor, cmp, made);
  filed.push(...fileRows(made.rows, blockDrawers(String(cmp.get('mahTag') || ''), type === T.text)));
  filed.push({ cat: 'code', el: attributesSection(editor, cmp, fields) });
  return done(filed);
}
