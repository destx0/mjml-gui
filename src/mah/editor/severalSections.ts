/**
 * The Design panel for several selected blocks: the settings blocks have in
 * common, each through all of them at once (`inspector/several.ts`). A setting
 * only some of them take (text size, with a picture among them) goes to those.
 */
import type { Component, Editor } from 'grapesjs';
import type { Binding } from '../../inspector/binding';
import { CLS, type Field, boxField, colorField, escapeHtml, h, numberField, segmentedField } from '../../inspector/fields';
import { severalBinding } from '../../inspector/several';
import { componentPropSpecs } from '../include';
import { alignBinding } from './alignment';
import { createMahBinding } from './binding';
import { hasLinks, linkColorBinding, textLookBinding, textSizeBinding } from './colors';
import { T } from './convert';
import { opacityBinding } from './opacity';
import { borderRows, imageSizeBinding, opacityField, typographyRows, virtualBinding } from './designRows';
import { Kind, isSpacer, kindOf, nameOf } from './drag/kinds';
import { componentTargetOf } from './extract';
import type { Built } from './design/built';
import { TEXT_ALIGN } from './design/choices';
import { classField } from './design/classField';
import { hideOnField } from './design/devices';
import { drawnSize, drawnSpacing } from './design/drawn';
import { type Filed, type Sheet, blockDrawers, drawer, fileRows, layOut, sheet } from './design/filing';
import { withSpacingTokens } from './design/pickers';
import { rowOf } from '../../inspector/sections';
import { propField } from './propFields';
import { getMahState } from './state';
import { editTogether, textsOf } from './textsTogether';
import { uiIcon } from '../../icons';

/** What of a selection has settings: not lines of code, notes, or a component's own insides. */
export const settable = (list: Component[]): Component[] =>
  list.filter((c) => !c.get('mahFrozen') && ![T.directive, T.comment, T.slot, 'textnode', 'wrapper'].includes(String(c.get('type'))));
export const styled = (list: Component[]): Component[] => settable(list).filter((c) => c.get('type') !== T.include);

/** "Text ×3, Button". */
export function namesOf(list: Component[]): string {
  const count = new Map<string, number>();
  list.forEach((c) => count.set(nameOf(c), (count.get(nameOf(c)) || 0) + 1));
  return Array.from(count, ([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(', ');
}

const TEXTS: Kind[] = ['heading', 'text', 'list', 'quote', 'item', 'cell'];

/** Where it stands, or its text: what a person means by it for each kind. */
function placeBinding(editor: Editor, cmp: Component, b: Binding): Binding {
  if (TEXTS.includes(kindOf(cmp))) return b;
  if (cmp.get('type') === T.box || cmp.get('type') === T.col) return alignBinding(editor, cmp);
  return virtualBinding(b, () => b.get('align').value, (values) => b.set({ align: Object.values(values)[0] || '' }));
}

/** All uses of one component: its props. */
function propsSection(editor: Editor, uses: Component[], fields: Field[]): HTMLElement | null {
  const state = getMahState(editor);
  const paths = new Set(uses.map((c) => (state ? componentTargetOf(c, state).path : undefined)));
  const [path] = paths;
  const specs = paths.size === 1 && path ? componentPropSpecs(state!.files[path] || '') : [];
  if (!specs.length) return null;
  const sec = drawer('content', 'Component');
  const b = severalBinding(uses.map((c) => createMahBinding(editor, c)));
  specs.forEach((p) => sec.content.appendChild(rowOf(p.kind === 'boolean' ? '' : p.name, fields, propField(editor, b, p))));
  return sec.el;
}

function styleRows(editor: Editor, list: Component[], to: Sheet): void {
  const own = new Map(list.map((c) => [c, createMahBinding(editor, c)]));
  /** Rows for those it fits, said on the label when that isn't all. */
  const rows = (fits: (c: Component) => boolean, make: (add: (label: string, ...items: Field[]) => void, to: (bind?: (c: Component, b: Binding) => Binding) => Binding, of: Component[]) => void) => {
    const of = list.filter(fits);
    if (!of.length) return;
    make(
      (label, ...items) => {
        const row = to.add(label, ...items);
        const name = row.firstElementChild as HTMLElement;
        if (of.length < list.length) name.title = [`${namesOf(of)}: ${of.length} of the ${list.length}`, name.title].filter(Boolean).join('\n');
        // No text among them: it is about where they stand.
        if (label === 'Align' && !list.some(texty)) row.dataset.key = 'align';
      },
      (bind = (_c, b) => b) => severalBinding(of.map((c) => bind(c, own.get(c)!))),
      of,
    );
  };
  const type = (c: Component) => c.get('type');
  const tag = (c: Component) => String(c.get('mahTag') || '');
  const holds = (c: Component) => type(c) === T.box || type(c) === T.col;
  const line = (c: Component) => tag(c) === 'hr' || isSpacer(c);
  const worded = (c: Component) => !line(c) && tag(c) !== 'img' && type(c) !== T.prim;
  const texty = (c: Component) => !line(c) && (type(c) === T.text || type(c) === T.btn || holds(c));
  const look = (l: 'color' | 'line-height') => (c: Component, b: Binding) => textLookBinding(editor, c, b, l);

  to.add('Class', classField(editor, list));
  rows(worded, (add, to) => {
    add('Fill', colorField(to(), { attr: 'style:background-color', title: 'Background colour' }));
    add('Text', colorField(to(look('color')), { attr: 'style:color', title: 'Text colour' }));
  });
  rows((c) => worded(c) && type(c) !== T.btn && hasLinks(c), (add, to) => add('Links', colorField(to((c, b) => linkColorBinding(editor, c, b)), { attr: 'mah:links', title: 'Colour of the links in them', placeholder: 'Stylesheet' })));
  rows(texty, (add, to) => {
    add('Size', numberField(to((c, b) => textSizeBinding(editor, c, b)), { attr: 'style:font-size', label: 'Aa', title: 'Font size', placeholder: 'class', drawn: ({ cmp }) => drawnSize(cmp) }));
    typographyRows(editor, to(), add, to(look('line-height')));
  });
  rows((c) => !line(c) && !['row', 'tr', 'table'].includes(kindOf(c)), (add, to) => add('Align', segmentedField(to((c, b) => placeBinding(editor, c, b)), { attr: 'style:text-align', segments: TEXT_ALIGN, toggle: true, title: 'Texts, and where buttons and pictures stand' })));

  const isButton = (c: Component) => kindOf(c) === 'button';
  const isPicture = (c: Component) => kindOf(c) === 'image';
  const sized = (c: Component) => isButton(c) || isPicture(c) || tag(c) === 'box';
  rows(sized, (add, to, of) => {
    const [empty, title] = of.every(isPicture) ? ['auto', 'Width (px): the height follows'] : of.every(isButton) ? ['fit', 'Fixed width (px)'] : ['fill', 'Fixed width (px)'];
    add('Width', numberField(to((c, b) => (isPicture(c) ? imageSizeBinding(editor, c, b) : b)), { attr: 'width', label: 'W', title: of.some(isPicture) && !of.every(isPicture) ? `${title}: a picture’s height follows` : title, placeholder: of.every((c) => kindOf(c) === kindOf(of[0])) ? empty : '' }));
  });
  rows((c) => isButton(c) || isPicture(c), (add, to) => add('Full below', numberField(to(), { attr: 'full-at', label: 'px', title: 'Full width below this screen width', placeholder: '—' })));
  rows((c) => ['row', 'grid'].includes(kindOf(c)) || tag(c) === 'box', (add, to, of) => {
    const b = to();
    const title = of.every((c) => kindOf(c) === 'row') ? 'Space between columns (px)' : 'Space between what is in them (px)';
    add('Gap', withSpacingTokens(editor, numberField(b, { attr: 'gap', label: 'G', title, placeholder: of.some((c) => tag(c) === 'box') ? '—' : '0' }), () => b.get('gap').value, (v) => b.set({ gap: v })));
  });
  if (list.every((c) => kindOf(c) === 'grid')) rows(() => true, (add, to) => add('On phones', numberField(to(), { attr: 'mobile-cols', label: '#', title: 'Cells a row where the grid would stack', placeholder: '1', unit: '' })));
  if (list.every(isSpacer)) rows(isSpacer, (add, to) => add('Height', numberField(to(), { attr: 'style:height', label: 'H', title: 'How much space (px)', min: 1, values: (v) => ({ 'style:height': v, 'style:line-height': v }) })));

  rows((c) => !line(c) && type(c) !== T.row, (add, to) => {
    const b = to();
    const pad = boxField(b, { attr: 'style:padding', title: 'Inner spacing', longhands: true, drawn: ({ cmp }) => drawnSpacing(cmp, 'padding') });
    add('Padding', withSpacingTokens(editor, pad, () => b.get('style:padding').value, (v) => b.set({ 'style:padding': v })));
  });
  rows((c) => !isSpacer(c) && type(c) !== T.col, (add, to) => {
    const b = to();
    const margin = boxField(b, { attr: 'style:margin', title: 'Space around it', longhands: true, sides: true, drawn: ({ cmp }) => drawnSpacing(cmp, 'margin') });
    add('Margin', withSpacingTokens(editor, margin, () => b.get('style:margin').value, (v) => b.set({ 'style:margin': v, ...Object.fromEntries(['top', 'right', 'bottom', 'left'].map((s) => [`style:margin-${s}`, ''])) })));
  });
  rows((c) => type(c) === T.btn || holds(c) || type(c) === T.row || tag(c) === 'img' || tag(c) === 'table', (add, to) => borderRows(to(), add));
  rows((c) => !isSpacer(c), (add, to) => add('Opacity', opacityField(to((_c, b) => opacityBinding(b)))));
}

export function severalSections(editor: Editor, list: Component[]): Built {
  const el = h('div', {});
  const fields: Field[] = [];
  const all = settable(list);
  const some = styled(list);
  const uses = all.filter((c) => c.get('type') === T.include);
  const props = uses.length === all.length && uses.length ? propsSection(editor, uses, fields) : null;
  const filed: Filed[] = props ? [{ cat: 'content', el: props }] : [];
  const texts = textsOf(editor);
  if (some.length && texts.length) {
    const write = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-full`, title: 'Type once, and all of them say it (Enter)' }, `${uiIcon('tText')}<span>Write in ${texts.length === 2 ? 'both' : `all ${texts.length}`} texts</span>`);
    write.addEventListener('click', () => editTogether(editor));
    filed.push({ cat: 'content', el: drawer('content', 'Words', { rows: [write] }).el });
  }
  const items = h('div', { class: `${CLS}-several` });
  list.forEach((c) => {
    const btn = h('button', { type: 'button', class: `${CLS}-btn`, title: 'Select only this one' }, `<span>${escapeHtml(c.getName())}</span>`);
    btn.addEventListener('click', () => editor.select(c));
    items.appendChild(btn);
  });
  filed.push({ cat: 'content', el: drawer('content', 'Selected', { rows: [items], open: !all.length }).el });
  const made = sheet(fields);
  some.length && styleRows(editor, some, made);
  all.length && made.add('Hide on', hideOnField(editor, all));
  const kinds = new Set(some.map((c) => String(c.get('mahTag') || '')));
  filed.push(...fileRows(made.rows, blockDrawers(kinds.size === 1 ? Array.from(kinds)[0] : '')));
  el.append(...layOut(filed));
  return { el, update: () => fields.forEach((f) => f.update()) };
}
