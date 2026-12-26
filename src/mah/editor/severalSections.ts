/**
 * The Design panel for several selected blocks: the settings blocks have in
 * common, each through all of them at once (`inspector/several.ts`). A setting
 * only some of them take (text size, with a picture among them) goes to those.
 */
import type { Component, Editor } from 'grapesjs';
import type { Binding } from '../../inspector/binding';
import { CLS, Field, boxField, colorField, escapeHtml, h, numberField, segmentedField } from '../../inspector/fields';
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
import { Built, TEXT_ALIGN, arrange, classField, collapsible, drawnSize, drawnSpacing, hideOnField, rowOf, section, withSpacingTokens } from './inspector';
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

const FIRST = ['Class', 'Fill', 'Text', 'Links', 'Font', 'Size', 'Weight', 'Align', 'Width', 'Gap', 'Height', 'Padding', 'Margin', 'Corners'];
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
  const sec = section('Component', 'component');
  const b = severalBinding(uses.map((c) => createMahBinding(editor, c)));
  specs.forEach((p) => sec.content.appendChild(rowOf(p.kind === 'boolean' ? '' : p.name, fields, propField(editor, b, p))));
  return sec.el;
}

function styleRows(editor: Editor, list: Component[], fields: Field[]): HTMLElement {
  const sec = section('Style', 'palette');
  const own = new Map(list.map((c) => [c, createMahBinding(editor, c)]));
  /** Rows for those it fits, said on the label when that isn't all. */
  const rows = (fits: (c: Component) => boolean, make: (add: (label: string, ...items: Field[]) => void, to: (bind?: (c: Component, b: Binding) => Binding) => Binding, of: Component[]) => void) => {
    const of = list.filter(fits);
    if (!of.length) return;
    make(
      (label, ...items) => {
        const row = rowOf(label, fields, ...items);
        if (of.length < list.length) (row.firstElementChild as HTMLElement).title = `${namesOf(of)}: ${of.length} of the ${list.length}`;
        sec.content.appendChild(row);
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

  sec.content.appendChild(rowOf('Class', fields, classField(editor, list)));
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

  const kinds = new Set(list.map(kindOf));
  if (kinds.size === 1) {
    rows((c) => kindOf(c) === 'button' || tag(c) === 'box', (add, to) => add('Width', numberField(to(), { attr: 'width', label: 'W', title: 'Fixed width (px)', placeholder: kinds.has('button') ? 'fit' : 'fill' })));
    rows((c) => kindOf(c) === 'image', (add, to) => add('Width', numberField(to((c, b) => imageSizeBinding(editor, c, b)), { attr: 'width', label: 'W', unit: '', title: 'Width (px): the height follows', placeholder: 'auto' })));
    rows((c) => kindOf(c) === 'row', (add, to) => {
      const b = to();
      add('Gap', withSpacingTokens(editor, numberField(b, { attr: 'gap', label: 'G', title: 'Space between columns (px)', placeholder: '0' }), () => b.get('gap').value, (v) => b.set({ gap: v })));
    });
  }
  if (list.every(isSpacer)) rows(isSpacer, (add, to) => add('Height', numberField(to(), { attr: 'style:height', label: 'H', title: 'How much space (px)', min: 1, values: (v) => ({ 'style:height': v, 'style:line-height': v }) })));

  rows((c) => !line(c) && type(c) !== T.row, (add, to) => {
    const b = to();
    const pad = boxField(b, { attr: 'style:padding', title: 'Inner spacing', longhands: true, drawn: ({ cmp }) => drawnSpacing(cmp, 'padding') });
    add('Padding', withSpacingTokens(editor, pad, () => b.get('style:padding').value, (v) => b.set({ 'style:padding': v })));
  });
  rows((c) => !isSpacer(c) && type(c) !== T.col && tag(c) !== 'section', (add, to) => {
    const b = to();
    const margin = boxField(b, { attr: 'style:margin', title: 'Space around it', longhands: true, sides: true, drawn: ({ cmp }) => drawnSpacing(cmp, 'margin') });
    add('Margin', withSpacingTokens(editor, margin, () => b.get('style:margin').value, (v) => b.set({ 'style:margin': v, ...Object.fromEntries(['top', 'right', 'bottom', 'left'].map((s) => [`style:margin-${s}`, ''])) })));
  });
  rows((c) => type(c) === T.btn || holds(c) || type(c) === T.row || tag(c) === 'img' || tag(c) === 'table', (add, to) => borderRows(to(), add));
  rows((c) => !isSpacer(c), (add, to) => add('Opacity', opacityField(to((_c, b) => opacityBinding(b)))));
  arrange(sec, severalBinding(list.map((c) => own.get(c)!)), fields, FIRST, 'several');
  const texts = textsOf(editor);
  if (texts.length) {
    const write = h('button', { type: 'button', class: `${CLS}-btn ${CLS}-full`, title: 'Type once, and all of them say it (Enter)' }, `${uiIcon('tText')}<span>Write in ${texts.length === 2 ? 'both' : `all ${texts.length}`} texts</span>`);
    write.addEventListener('click', () => editTogether(editor));
    sec.content.prepend(write);
  }
  return sec.el;
}

export function severalSections(editor: Editor, list: Component[]): Built {
  const el = h('div', {});
  const fields: Field[] = [];
  const all = settable(list);
  const some = styled(list);
  const uses = all.filter((c) => c.get('type') === T.include);
  const props = uses.length === all.length && uses.length ? propsSection(editor, uses, fields) : null;
  props && el.appendChild(props);
  some.length && el.appendChild(styleRows(editor, some, fields));
  if (all.length) {
    const seen = section('Visibility', 'eye');
    seen.content.appendChild(rowOf('Hide on', fields, hideOnField(editor, all)));
    el.appendChild(seen.el);
  }
  const which = section('Selected', 'layers');
  collapsible(which);
  all.length || which.el.setAttribute('data-open', '');
  const items = h('div', { class: `${CLS}-several` });
  list.forEach((c) => {
    const btn = h('button', { type: 'button', class: `${CLS}-btn`, title: 'Select only this one' }, `<span>${escapeHtml(c.getName())}</span>`);
    btn.addEventListener('click', () => editor.select(c));
    items.appendChild(btn);
  });
  which.content.appendChild(items);
  el.appendChild(which.el);
  return { el, update: () => fields.forEach((f) => f.update()) };
}
