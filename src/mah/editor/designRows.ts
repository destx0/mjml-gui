/**
 * Design panel rows for .mah blocks beyond layout: type (font, weight,
 * line height, spacing, case), borders and corners, background images,
 * dividers, a linked/aligned/decorative image, a text block's tag, the
 * links of a menu and the icons of a social row, a data table's look and
 * shape, raw HTML.
 */
import type { Component, Editor } from 'grapesjs';
import { drawNow } from 'grapesjs';
import { uiIcon, UiIconName } from '../../icons';
import { cssUrl, cssUrls } from '../../core/cssUrl';
import type { Binding, FieldValue, SetOptions } from '../../inspector/binding';
import {
  CLS,
  Field,
  colorField,
  escapeHtml,
  h,
  numberField,
  parseBorder,
  radiusField,
  segmentedField,
  fontField,
  selectField,
  sidedBorderField,
  textField,
  toggleField,
} from '../../inspector/fields';
import { WEIGHTS, fontOptions } from '../../inspector/fontOptions';
import { linkField, variableButton } from '../../inspector/links';
import { getLibraryActions, getLibraryContext } from '../../library/context';
import { MahElement, MahNode, cloneNode, el as mkEl, getAttr, isBlankText, isElement, text as mkText } from '../ast';
import { createMahBinding, readAttr, setAttrs } from './binding';
import { T, astOf, componentDefs } from './convert';
import { fitWidth } from './drag/files';
import { fillRow, hugIcons } from './drag/fit';
import { imageWidth } from './drag/kinds';
import { getMahState, hostOf } from './state';
import { expandComponentUse } from '../include';
import { assetForCid } from '../../cidAssets';
import { youtubeId } from '../lower';
import { IconStyle, NETWORKS, guessNetwork, iconName, iconPng, networkById } from './socialIcons';
import { swapSelected } from './undoSelection';

export type AddRow = (label: string, ...items: Field[]) => void;

/** A binding whose values come from `read` and go to `write` (composite values: a divider's line). */
export function virtualBinding(b: Binding, read: (attr: string) => string, write: (values: Record<string, string>, opts?: { transient?: boolean }) => void): Binding {
  const value = (attr: string): FieldValue => ({ value: read(attr), inherited: false, overridden: false, baseOnly: true });
  return {
    ...b,
    get: value,
    base: read,
    set: (values, opts) => write(values, opts),
    reset() {},
    isOverrideTier: () => false,
    canOverride: () => false,
    commit: (values) => write(values),
  };
}

/* ------------------------------------------------------------- type */

export function typographyRows(editor: Editor, b: Binding, add: AddRow, lines = b): void {
  add('Font', fontField(b, { attr: 'style:font-family', options: fontOptions(editor), allowEmpty: 'Inherit', title: 'Font family', full: true }));
  add('Weight', selectField(b, { attr: 'style:font-weight', options: WEIGHTS, allowEmpty: 'Inherit', title: 'Font weight', full: true }));
  add(
    'Line height',
    numberField(lines, {
      attr: 'style:line-height',
      label: 'LH',
      unit: '',
      step: 0.1,
      min: 0,
      title: 'Line height (24 px, or 1.5 times the size)',
      placeholder: 'auto',
      // Nobody means 24 times the size, or a line of 1.5 px.
      values: (value) => {
        const n = /^(\d+(?:\.\d+)?)(px)?$/.exec(value);
        return { 'style:line-height': n ? (Number(n[1]) > 4 ? `${n[1]}px` : n[1]) : value };
      },
    }),
  );
  add(
    'Letters',
    numberField(b, { attr: 'style:letter-spacing', label: 'LS', step: 0.5, title: 'Letter spacing', placeholder: '0' }),
  );
  add(
    'Case',
    segmentedField(b, {
      attr: 'style:text-transform',
      segments: [
        { value: 'uppercase', label: 'AA', title: 'Uppercase' },
        { value: 'capitalize', label: 'Aa', title: 'Capitalise each word' },
        { value: 'lowercase', label: 'aa', title: 'Lowercase' },
      ],
      toggle: true,
      title: 'Letter case',
    }),
    segmentedField(b, {
      attr: 'style:text-decoration',
      segments: [
        { value: 'underline', label: 'U', title: 'Underline' },
        { value: 'line-through', label: 'S', title: 'Strikethrough' },
        { value: 'none', label: '—', title: 'No underline (links)' },
      ],
      toggle: true,
      title: 'Text decoration',
    }),
  );
}

/* -------------------------------------------------------- borders */

export function borderRows(b: Binding, add: AddRow): void {
  add('Border', sidedBorderField(b, { attr: 'style:border' }));
  add('Corners', radiusField(b, { attr: 'style:border-radius', title: 'Corner radius (Outlook draws square corners, but a sized button stays round)' }));
}

/** How solid it is, in percent (a binding made by `opacityBinding`). */
export const opacityField = (b: Binding): Field =>
  numberField(b, { attr: 'style:opacity', icon: 'moon', unit: '%', min: 0, max: 100, placeholder: '100', drawn: () => '100%', title: 'Opacity: the number keys set it too (5 is 50%). Classic Outlook draws it solid' });

/* ------------------------------------------------ background images */

/** Background image with size, position and repeat (Outlook gets it through VML). */
export function backgroundRows(editor: Editor, b: Binding, add: AddRow, pick: (button: HTMLElement, src: string, onPick: (src: string) => void) => void): void {
  const imgBinding = virtualBinding(
    b,
    () => cssUrls(b.get('style:background-image').value || '')[0] || '',
    (values, opts) => b.set({ 'style:background-image': values.src ? cssUrl(values.src) : '' }, opts),
  );
  const src = textField(imgBinding, { attr: 'src', placeholder: 'assets/… or cid:…', mono: true, title: 'Background image' });
  const wrap = h('div', { class: 'mah-field-wrap' });
  const btn = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: 'Choose a background image', 'aria-label': 'Choose a background image' }, uiIcon('upload'));
  btn.addEventListener('click', () =>
    pick(btn, String(imgBinding.get('src').value || ''), (value) => {
      imgBinding.set({ src: value });
      src.update();
    }),
  );
  wrap.append(src.el, btn);
  add('Image', { el: wrap, update: () => src.update() });
  add(
    'Fit',
    segmentedField(b, {
      attr: 'style:background-size',
      segments: [
        { value: 'cover', label: 'Cover', title: 'Fill the block (cropped)' },
        { value: 'contain', label: 'Fit', title: 'Whole image inside the block' },
        { value: 'auto', label: 'Actual', title: 'Its own size' },
      ],
      toggle: true,
      title: 'Image size',
    }),
  );
  add(
    'Position',
    selectField(b, {
      attr: 'style:background-position',
      options: ['center', 'top', 'bottom', 'left', 'right', 'top left', 'top right', 'bottom left', 'bottom right'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })),
      allowEmpty: 'Top left',
      full: true,
    }),
    segmentedField(b, {
      attr: 'style:background-repeat',
      segments: [
        { value: 'no-repeat', label: '1×', title: 'Once' },
        { value: 'repeat', label: 'Tile', title: 'Tiled' },
      ],
      toggle: true,
      title: 'Repeat',
    }),
  );
}

/* --------------------------------------------------------- divider */

export function dividerRows(b: Binding, add: AddRow): void {
  const line = () => parseBorder(b.get('style:border-top').value || '');
  const lb = virtualBinding(
    b,
    (attr) => {
      const l = line();
      return attr === 'line:width' ? l.width : attr === 'line:style' ? l.style : attr === 'line:color' ? l.color : '';
    },
    (values, opts) => {
      const l = line();
      const width = values['line:width'] ?? (l.width || '1px');
      const style = values['line:style'] ?? (l.style || 'solid');
      const color = values['line:color'] ?? (l.color || '#cccccc');
      b.set({ 'style:border-top': `${/^\d+(\.\d+)?$/.test(width) ? `${width}px` : width || '1px'} ${style || 'solid'} ${color || '#cccccc'}` }, opts);
    },
  );
  add(
    'Line',
    numberField(lb, { attr: 'line:width', label: 'T', title: 'Thickness', min: 0, placeholder: '1' }),
    segmentedField(lb, {
      attr: 'line:style',
      segments: [
        { value: 'solid', label: '—', title: 'Solid' },
        { value: 'dashed', label: '- -', title: 'Dashed' },
        { value: 'dotted', label: '···', title: 'Dotted' },
      ],
      fallback: 'solid',
      title: 'Line style',
    }),
  );
  add('Colour', colorField(lb, { attr: 'line:color', title: 'Line colour', placeholder: '#CCCCCC' }));
  add('Width', textField(b, { attr: 'style:width', sizes: true, placeholder: '100%', title: 'px or %', mono: true }));
  add(
    'Align',
    segmentedField(b, {
      attr: 'align',
      segments: [
        { value: 'left', icon: 'alignLeft', title: 'Left' },
        { value: 'center', icon: 'alignCenter', title: 'Center' },
        { value: 'right', icon: 'alignRight', title: 'Right' },
      ],
      fallback: 'center',
      title: 'Where a narrower line sits',
    }),
  );
}

/* ------------------------------------------------------------ image */

const linkParentOf = (cmp: Component): Component | undefined => {
  const p = cmp.parent();
  return p && p.get('mahTag') === 'a' && p.components().length === 1 ? p : undefined;
};

/** The image's link: its parent `<a>`, made (or taken away) as the link is set. */
function imageLinkBinding(editor: Editor, cmp: Component, b: Binding): Binding {
  const parentBinding = () => {
    const p = linkParentOf(cmp);
    return p ? createMahBinding(editor, p) : undefined;
  };
  return virtualBinding(
    b,
    (attr) => parentBinding()?.get(attr).value || '',
    (values) => {
      const pb = parentBinding();
      if (pb) {
        if (values.href === '') {
          const a = linkParentOf(cmp)!;
          const grand = a.parent()!;
          cmp.move(grand, { at: a.index() });
          a.remove();
          editor.select(cmp);
        } else pb.set(values);
        return;
      }
      if (!values.href) return;
      const parent = cmp.parent();
      if (!parent) return;
      const at = cmp.index();
      const added = parent.components().add({ type: T.el, tagName: 'a', mahTag: 'a', mahAttrs: [{ name: 'href', value: values.href }] } as any, { at }) as unknown as Component;
      cmp.move(added, { at: 0 });
      const rest = { ...values };
      delete rest.href;
      Object.keys(rest).length && setAttrs(added, rest);
      editor.select(cmp);
    },
  );
}

export function imageRows(editor: Editor, cmp: Component, b: Binding, add: AddRow): void {
  add('Link', linkField(imageLinkBinding(editor, cmp, b), { newTab: true, placeholder: 'No link' }));
  add(
    'Align',
    segmentedField(b, {
      attr: 'align',
      segments: [
        { value: 'left', icon: 'alignLeft', title: 'Left' },
        { value: 'center', icon: 'alignCenter', title: 'Center' },
        { value: 'right', icon: 'alignRight', title: 'Right' },
      ],
      toggle: true,
      title: 'Image alignment',
    }),
  );
  add(
    'Decorative',
    toggleField(b, {
      attr: 'role',
      label: 'Screen readers skip it (empty alt)',
      read: () => readAttr(cmp, 'role') === 'presentation',
      write: (on) => setAttrs(cmp, on ? { alt: null, role: 'presentation' } : { role: '' }),
    }),
  );
}

/** A picture's or column's size: its attributes, and on Tablet and Mobile `@media` rules of its own. */
export function tierSizeBinding(base: Binding): Binding {
  const css = (values: Record<string, string>): Record<string, string> => {
    if (!base.isOverrideTier()) return values;
    const px = (v: string) => (/^\d+(\.\d+)?$/.test(v) ? `${v}px` : v);
    const out = Object.fromEntries(Object.entries(values).map(([k, v]) => [`style:${k}`, px(v)]));
    // The height follows, unless it is what was set.
    return base.type !== T.col && 'width' in values && !('height' in values) ? { ...out, 'style:height': values.width ? 'auto' : '' } : out;
  };
  return {
    ...base,
    get tier() {
      return base.tier;
    },
    get(attr) {
      if (!base.isOverrideTier()) return base.get(attr);
      const v = base.get(`style:${attr}`);
      return v.value ? { ...v, value: String(v.value).replace(/^([\d.]+)px$/, '$1') } : { value: base.base(attr), inherited: true, overridden: false, baseOnly: false };
    },
    set: (values, opts) => base.set(css(values), opts),
    commit: (values, before) => base.commit(css(values), css(before)),
    reset: () => base.reset(['style:width', 'style:height']),
    canOverride: () => true,
  };
}

/** A picture wider than its share of the row: its column gets as wide, or the email would shrink it. */
function widenColumn(cmp: Component): void {
  const col = cmp.parent();
  const row = col?.parent();
  const width = imageWidth(cmp);
  if (!col || !row || col.get('type') !== T.col || !width || readAttr(row, 'width') === 'auto') return;
  const own = String(readAttr(col, 'width') || '');
  // Its old size may have stretched the row.
  drawNow();
  const all = (row.getEl?.() as HTMLElement | undefined)?.offsetWidth || 0;
  const has = /%\s*$/.test(own) ? (parseFloat(own) / 100) * all : parseFloat(own);
  // The others need some of the row too.
  if (!all || !has || width <= has || width > all * 0.8) return;
  setAttrs(col, { width: `${width}px` });
  fillRow(col);
}

/** Width and height: changing one keeps the image's proportions. */
export function imageSizeBinding(editor: Editor, cmp: Component, base: Binding): Binding {
  const b = tierSizeBinding(base);
  const img = () => cmp.getEl?.() as HTMLImageElement | undefined;
  // A stand-in for a picture that isn't there says nothing about its shape.
  const isStandIn = () => /^\s*cid:/i.test(String(readAttr(cmp, 'src') || '')) && /^data:/.test(img()?.src || '');
  const ratio = (): number | undefined => {
    if (isStandIn()) return undefined;
    const w = parseFloat(String(readAttr(cmp, 'width') || ''));
    const hgt = parseFloat(String(readAttr(cmp, 'height') || ''));
    if (w > 0 && hgt > 0) return hgt / w;
    const el = img();
    return el?.naturalWidth ? el.naturalHeight / el.naturalWidth : undefined;
  };
  /** From before a size being tried: the other side changed with it. */
  let was: Record<string, string> | undefined;
  const set = (given: Record<string, string>, opts?: SetOptions): void => {
    const attr = 'width' in given ? 'width' : 'height';
    const value = given[attr];
    if (b.isOverrideTier()) {
      const col = cmp.parent();
      // A column as wide as its picture stays so on this device too.
      const hugs = attr === 'width' && !opts?.transient && col?.get('type') === T.col && parseFloat(String(readAttr(col, 'width'))) === imageWidth(cmp);
      return void editor.UndoManager.group(() => {
        b.set({ [attr]: value }, opts);
        hugs && tierSizeBinding(createMahBinding(editor, col!)).set({ width: value });
      });
    }
    if (opts?.transient) was ??= { width: b.get('width').value, height: b.get('height').value };
    const r = ratio();
    const n = parseFloat(value);
    const other = attr === 'width' ? 'height' : 'width';
    const hasOther = !!readAttr(cmp, other);
    const values: Record<string, string> = { [attr]: value.replace(/px$/, '') };
    if (r && n > 0 && hasOther) values[other] = String(Math.round(attr === 'width' ? n * r : n / r));
    if (opts?.transient) return b.set(values, opts);
    editor.UndoManager.group(() => {
      b.set(values, opts);
      widenColumn(cmp);
      hugIcons(cmp.closestType(T.row));
    });
  };
  return {
    ...b,
    get tier() {
      return b.tier;
    },
    set,
    forget: () => void (was = undefined),
    commit(values, before) {
      b.set(was ?? before, { transient: true });
      was = undefined;
      set(values);
    },
  };
}

export function imageSizeRows(editor: Editor, cmp: Component, base: Binding, add: AddRow): void {
  const b = imageSizeBinding(editor, cmp, base);
  const sized = (attr: 'width' | 'height') =>
    numberField(b, { attr, label: attr === 'width' ? 'W' : 'H', placeholder: 'auto', unit: '', title: attr === 'width' ? 'Width (px): the height follows' : 'Height (px)' });
  const natural = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: 'Use the picture’s own size (at most the email’s width)', 'aria-label': 'Natural size' }, uiIcon('reset'));
  natural.addEventListener('click', () => {
    const img = cmp.getEl?.() as HTMLImageElement | undefined;
    if (!img?.naturalWidth) return;
    const body = getMahState(editor)?.body || [];
    const max = parseFloat(String(body.find((a) => a.name === 'width')?.value || '600')) || 600;
    const w = fitWidth(img.naturalWidth, max);
    setAttrs(cmp, { width: String(w), height: String(Math.round((w * img.naturalHeight) / img.naturalWidth)) });
  });
  const w = sized('width');
  const hh = sized('height');
  add('Size', w, hh, { el: natural, update: () => void (natural.style.display = b.isOverrideTier() ? 'none' : '') });
}

/* ------------------------------------------------------ text tag */

const TEXT_TAGS = ['p', 'h1', 'h2', 'h3', 'h4'];

/** Detach a component use: its content goes into the document as ordinary, editable blocks. */
export function detachComponent(editor: Editor, cmp: Component): Component[] {
  const state = getMahState(editor);
  const node = astOf([cmp], editor).filter(isElement)[0];
  if (!state || !node || !cmp.parent()) return [];
  const nodes = expandComponentUse(cloneNode(node) as MahElement, { host: hostOf(state), file: state.path, diagnostics: [] });
  // What the file says about itself first (`<!-- A card with… -->`) isn't the email's.
  const first = nodes.findIndex((n) => n.type !== 'comment' && !isBlankText(n));
  const defs = componentDefs(nodes.slice(Math.max(first, 0)), { state, file: state.path });
  if (!defs.length) return [];
  const added = cmp.replaceWith(defs as any) as unknown as Component[];
  added[0] && editor.select(added[0]);
  return added;
}

/** Turn a text block into another (paragraph ↔ heading), keeping its content and attributes. */
export function retag(editor: Editor, cmp: Component, tag: string): Component | undefined {
  const state = getMahState(editor);
  const parent = cmp.parent();
  if (!state || !parent) return;
  const nodes = astOf([cmp], editor).filter(isElement);
  const node = nodes[0];
  if (!node || node.name === tag) return;
  node.name = tag;
  const def = componentDefs([node], { state, file: state.path })[0];
  return swapSelected(editor, () => {
    const [next] = cmp.replaceWith(def) as unknown as Component[];
    next && editor.select(next);
    return next;
  });
}

export function tagRow(editor: Editor, cmp: Component, b: Binding, add: AddRow): void {
  const tag = String(cmp.get('mahTag') || 'p');
  if (!TEXT_TAGS.includes(tag)) return;
  add(
    'Kind',
    segmentedField(b, {
      attr: 'mah:tag',
      segments: TEXT_TAGS.map((t) => ({ value: t, label: t === 'p' ? '¶' : t.toUpperCase(), title: t === 'p' ? 'Paragraph' : `Heading ${t[1]}` })),
      read: () => ({ value: String(cmp.get('mahTag') || 'p'), inherited: false, overridden: false, baseOnly: true }),
      write: (value) => value && retag(editor, cmp, value),
      title: 'Paragraph or heading',
    }),
  );
}

/* ------------------------------------------------- row layouts */

const ROW_LAYOUTS: { value: string; label: string; title: string; widths: string[] }[] = [
  { value: '1-1', label: '1:1', title: 'Two equal columns', widths: ['50%', '50%'] },
  { value: '1-2', label: '1:2', title: 'Narrow + wide (33% / 67%)', widths: ['33%', '67%'] },
  { value: '2-1', label: '2:1', title: 'Wide + narrow (67% / 33%)', widths: ['67%', '33%'] },
  { value: '1-1-1', label: '3', title: 'Three equal columns', widths: ['33.33%', '33.33%', '33.33%'] },
  { value: '1-1-1-1', label: '4', title: 'Four equal columns', widths: ['25%', '25%', '25%', '25%'] },
];

const colsOf = (row: Component) => row.components().models.filter((c: Component) => c.get('type') === T.col);

/** Which preset a row matches ('' for any other). */
function rowLayoutOf(row: Component): string {
  const widths = colsOf(row).map((c) => String(readAttr(c, 'width') ?? '').trim() || null);
  const hit = ROW_LAYOUTS.find((l) => l.widths.length === widths.length && l.widths.every((w, i) => widths[i] !== null && Math.abs(Number.parseFloat(widths[i]!) - Number.parseFloat(w)) < 1 && widths[i]!.endsWith('%')));
  return hit?.value || '';
}

/** Give a row a preset's columns: adds empty ones, or moves the content of removed ones into the last kept one. */
export function applyRowLayout(row: Component, value: string): void {
  const layout = ROW_LAYOUTS.find((l) => l.value === value);
  if (!layout) return;
  let cols = colsOf(row);
  const n = layout.widths.length;
  while (cols.length < n) {
    row.components().add({ type: T.col, tagName: 'td', mahTag: 'col', mahAttrs: [], components: [] });
    cols = colsOf(row);
  }
  if (cols.length > n) {
    const keep = cols[n - 1];
    cols.slice(n).forEach((extra) => {
      extra.components().models.slice().forEach((child: Component) => child.move(keep, { at: keep.components().length }));
      extra.remove();
    });
    cols = colsOf(row);
  }
  cols.forEach((c, i) => setAttrs(c, { width: layout.widths[i] }));
  // Columns in % have nothing to be a part of in a row as wide as its content.
  readAttr(row, 'width') === 'auto' && setAttrs(row, { width: '' });
}

export function rowLayoutRow(cmp: Component, b: Binding, add: AddRow): void {
  add(
    'Layout',
    segmentedField(b, {
      attr: 'mah:layout',
      segments: ROW_LAYOUTS.map(({ value, label, title }) => ({ value, label, title })),
      read: () => ({ value: rowLayoutOf(cmp), inherited: false, overridden: false, baseOnly: true }),
      write: (value) => value && applyRowLayout(cmp, value),
      title: 'Column layout (drag the grips on the canvas for other widths)',
    }),
  );
}

/* ------------------------------------------------- built-in lists */

const innerOf = (cmp: Component): MahNode[] => ((cmp.get('mahInner') as MahNode[]) || []).map(cloneNode);

function setInner(editor: Editor, cmp: Component, inner: MahNode[]): void {
  // Its view follows (types.ts).
  cmp.set('mahInner', inner);
  editor.trigger('update');
}

/** A grid's cells: the elements in it. */
export const gridCells = (grid: Component): number => ((grid.get('mahInner') as MahNode[]) || []).filter(isElement).length;
/** One more cell in a grid, like the last one. */
export function addGridCell(editor: Editor, grid: Component): void {
  const inner = innerOf(grid);
  const last = inner.map((n) => isElement(n)).lastIndexOf(true);
  const cell = last < 0 ? mkEl('p', [], [mkText('New cell')]) : cloneNode(inner[last]);
  inner.splice(last + 1, 0, mkText('\n'), cell);
  setInner(editor, grid, inner);
}

const itemsOf = (inner: MahNode[]) => inner.filter((n): n is MahElement => isElement(n) && n.name === 'a');

/** Rebuild the inner nodes from items, one a line (Velocity and notes between them are kept at the end). */
const withItems = (inner: MahNode[], items: MahElement[]): MahNode[] => {
  const rest = inner.filter((n) => !(isElement(n) && n.name === 'a') && !isBlankText(n));
  return [...items.flatMap((a) => [mkText('\n'), a]), ...rest.flatMap((n) => [mkText('\n'), n]), mkText('\n')];
};

function listRow(label: HTMLElement, actions: { icon: UiIconName; title: string; run: () => void; disabled?: boolean }[], ...fields: HTMLElement[]): HTMLElement {
  const row = h('div', { class: 'mah-items-row' });
  const head = h('div', { class: 'mah-items-head' });
  head.appendChild(label);
  actions.forEach((a) => {
    const btn = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: a.title, 'aria-label': a.title }, uiIcon(a.icon));
    a.disabled && btn.setAttribute('disabled', '');
    btn.addEventListener('click', a.run);
    head.appendChild(btn);
  });
  row.append(head, ...fields);
  return row;
}

function plainInput(value: string, placeholder: string, label: string, onChange: (v: string) => void, mono = false): HTMLElement {
  const wrap = h('label', { class: `${CLS}-input ${CLS}-text ${CLS}-full`, title: label });
  const input = h('input', { type: 'text', placeholder, 'aria-label': label, spellcheck: mono ? 'false' : 'true' }) as HTMLInputElement;
  mono && input.classList.add(`${CLS}-mono`);
  input.value = value;
  input.addEventListener('change', () => onChange(input.value));
  input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur());
  wrap.appendChild(input);
  return wrap;
}

/** A menu's links: text and address each, reordered, added and removed here. */
export function menuItems(editor: Editor, cmp: Component): Field {
  const el = h('div', { class: 'mah-items' });
  const update = () => {
    if (el.contains(document.activeElement)) return;
    el.innerHTML = '';
    const inner = innerOf(cmp);
    const items = itemsOf(inner);
    const commit = (next: MahElement[]) => setInner(editor, cmp, withItems(inner, next));
    items.forEach((a, i) => {
      const label = String(a.children.map((c) => ('value' in c ? c.value : '')).join('')).trim();
      const href = getAttr(a, 'href') || '';
      const move = (d: number) => {
        const next = items.slice();
        next.splice(i + d, 0, next.splice(i, 1)[0]);
        commit(next);
      };
      const hrefWrap = h('div', { class: 'mah-field-wrap' });
      const hrefInput = plainInput(href, 'https://', 'Address', (v) => {
        const next = items.map(cloneNode);
        const at = next[i].attrs.find((x) => x.name === 'href');
        at ? (at.value = v.trim()) : next[i].attrs.unshift({ name: 'href', value: v.trim() });
        commit(next);
      }, true);
      hrefWrap.append(hrefInput, variableButton(editor, hrefInput.querySelector('input')!));
      el.appendChild(
        listRow(
          h('span', { class: 'mah-items-n' }, String(i + 1)),
          [
            { icon: 'chevron', title: 'Move up', run: () => move(-1), disabled: i === 0 },
            { icon: 'close', title: 'Remove', run: () => commit(items.filter((_, k) => k !== i)) },
          ],
          plainInput(label, 'Link text', 'Link text', (v) => {
            const next = items.map(cloneNode);
            next[i].children = [mkText(v.trim() || 'Link')];
            commit(next);
          }),
          hrefWrap,
        ),
      );
    });
    const addBtn = h('button', { type: 'button', class: `${CLS}-btn` }, `${uiIcon('plus')}<span>Link</span>`);
    addBtn.addEventListener('click', () => commit([...items, mkEl('a', [{ name: 'href', value: 'https://' }], [mkText('Link')])]));
    el.appendChild(addBtn);
  };
  update();
  return { el, update };
}

/** Make (once) and use project icon images for a social row. */
async function iconFor(editor: Editor, id: string, style: IconStyle): Promise<string> {
  const n = networkById(id);
  const actions = getLibraryActions(editor);
  if (!n) return '';
  const name = iconName(id, style);
  // Made before (this project already has the file): reuse it.
  if (actions?.addAsset && !getLibraryContext(editor).assetUrl?.(`assets/${name}.png`)) await actions.addAsset(await iconPng(n, style));
  return `cid:${name}`;
}

/** A social row's icons: network, address and icon each; one click makes matching icon images. */
export function socialItems(editor: Editor, cmp: Component): Field {
  const el = h('div', { class: 'mah-items' });
  const canMake = !!getLibraryActions(editor)?.addAsset;
  const update = () => {
    if (el.contains(document.activeElement)) return;
    el.innerHTML = '';
    const inner = innerOf(cmp);
    const items = itemsOf(inner);
    const commit = (next: MahElement[]) => setInner(editor, cmp, withItems(inner, next));
    const iconOf = (a: MahElement) => getAttr(a, 'icon') ?? (a.children.find((c): c is MahElement => isElement(c) && c.name === 'img') ? getAttr(a.children.find((c) => isElement(c) && c.name === 'img') as MahElement, 'src') : '') ?? '';
    items.forEach((a, i) => {
      const href = getAttr(a, 'href') || '';
      const net = guessNetwork(href, iconOf(a) || '');
      const set = (patch: Record<string, string>) => {
        const next = items.map(cloneNode);
        Object.entries(patch).forEach(([k, v]) => {
          const at = next[i].attrs.find((x) => x.name === k);
          at ? (at.value = v) : next[i].attrs.push({ name: k, value: v });
        });
        commit(next);
      };
      const sel = h('select', { 'aria-label': 'Network' }) as HTMLSelectElement;
      sel.innerHTML = `<option value="">Other</option>${NETWORKS.map((n) => `<option value="${n.id}">${escapeHtml(n.label)}</option>`).join('')}`;
      sel.value = net?.id || '';
      sel.addEventListener('change', async () => {
        const n = networkById(sel.value);
        if (!n) return;
        const style = /-dark\b/.test(iconOf(a) || '') ? 'dark' : /-light\b/.test(iconOf(a) || '') ? 'light' : 'color';
        const icon = canMake ? await iconFor(editor, n.id, style) : `cid:${iconName(n.id, style)}`;
        set({ href: href && !/^https?:\/\/$/.test(href) && guessNetwork(href)?.id === n.id ? href : n.url, title: n.label, icon });
      });
      const selWrap = h('label', { class: `${CLS}-input ${CLS}-select ${CLS}-full`, title: 'Network' });
      selWrap.append(sel, h('span', { class: `${CLS}-chev` }, uiIcon('chevron')));
      const move = (d: number) => {
        const next = items.slice();
        next.splice(i + d, 0, next.splice(i, 1)[0]);
        commit(next);
      };
      el.appendChild(
        listRow(
          selWrap,
          [
            { icon: 'chevron', title: 'Move up', run: () => move(-1), disabled: i === 0 },
            { icon: 'close', title: 'Remove', run: () => commit(items.filter((_, k) => k !== i)) },
          ],
          plainInput(href, 'https://', 'Address', (v) => set({ href: v.trim() }), true),
          plainInput(iconOf(a) || '', 'cid:… or assets/…', 'Icon image', (v) => set({ icon: v.trim() }), true),
        ),
      );
    });
    const foot = h('div', { class: `${CLS}-row2` });
    const addBtn = h('button', { type: 'button', class: `${CLS}-btn` }, `${uiIcon('plus')}<span>Icon</span>`);
    addBtn.addEventListener('click', async () => {
      const used = new Set(items.map((a) => guessNetwork(getAttr(a, 'href') || '', iconOf(a) || '')?.id));
      const n = NETWORKS.find((x) => !used.has(x.id)) || NETWORKS[0];
      const icon = canMake ? await iconFor(editor, n.id, 'color') : `cid:${iconName(n.id, 'color')}`;
      commit([...items, mkEl('a', [{ name: 'href', value: n.url }, { name: 'icon', value: icon }, { name: 'title', value: n.label }], [])]);
    });
    foot.appendChild(addBtn);
    if (canMake) {
      (['color', 'dark', 'light'] as IconStyle[]).forEach((style) => {
        const b = h('button', { type: 'button', class: `${CLS}-btn`, title: `Make ${style} icon images for every network (saved in assets/)` }, `<span>${style[0].toUpperCase()}${style.slice(1)}</span>`);
        b.addEventListener('click', async () => {
          b.setAttribute('disabled', '');
          const next = items.map(cloneNode);
          for (const a of next) {
            const n = guessNetwork(getAttr(a, 'href') || '', iconOf(a) || '');
            if (!n) continue;
            const icon = await iconFor(editor, n.id, style);
            a.children = [];
            const at = a.attrs.find((x) => x.name === 'icon');
            at ? (at.value = icon) : a.attrs.push({ name: 'icon', value: icon });
            a.attrs.some((x) => x.name === 'title') || a.attrs.push({ name: 'title', value: n.label });
          }
          commit(next);
        });
        foot.appendChild(b);
      });
    }
    el.appendChild(foot);
  };
  update();
  return { el, update };
}

/* ------------------------------------------------------- data table */

const rowsOf = (table: Component): Component[] => {
  const out: Component[] = [];
  table.components().forEach((c: Component) => {
    const tag = c.get('mahTag');
    if (tag === 'tr') out.push(c);
    else if (['thead', 'tbody', 'tfoot'].includes(String(tag))) c.components().forEach((r: Component) => r.get('mahTag') === 'tr' && out.push(r));
  });
  return out;
};
const cellDef = (tag: 'td' | 'th', content: string) => ({ type: T.text, tagName: tag, mahTag: tag, mahAttrs: [], content });

export function tableRows(editor: Editor, cmp: Component, b: Binding, add: AddRow): void {
  add('Stripe', colorField(b, { attr: 'stripe', title: 'Every other row', placeholder: 'None' }));
  add('Lines', textField(b, { attr: 'lines', sizes: true, placeholder: '1px solid #dddddd', title: 'A line under each row', mono: true }));
  add('Cell padding', textField(b, { attr: 'cell-padding', sizes: true, placeholder: '8px 12px', mono: true }));
  const actions = h('div', { class: `${CLS}-row2` });
  const btn = (label: string, title: string, run: () => void) => {
    const x = h('button', { type: 'button', class: `${CLS}-btn`, title }, `${uiIcon('plus')}<span>${label}</span>`);
    x.addEventListener('click', run);
    actions.appendChild(x);
  };
  btn('Row', 'Add a row at the end', () => {
    const rows = rowsOf(cmp);
    const last = rows[rows.length - 1];
    const cols = Math.max(1, last ? last.components().length : 2);
    const host = last?.parent() || cmp;
    host.components().add({ type: T.el, tagName: 'tr', mahTag: 'tr', mahAttrs: [], components: Array.from({ length: cols }, () => cellDef('td', '—')) } as any);
  });
  btn('Column', 'Add a column at the end', () =>
    rowsOf(cmp).forEach((r, i) => {
      const head = r.components().length > 0 && r.components().every((c: Component) => c.get('mahTag') === 'th');
      r.components().add(cellDef(head || (i === 0 && r.parent()?.get('mahTag') === 'thead') ? 'th' : 'td', head ? 'Heading' : '—') as any);
    }),
  );
  add('', { el: actions, update() {} });
}

/** A selected cell: remove its row or column. */
export function cellRows(editor: Editor, cmp: Component, add: AddRow): void {
  const row = cmp.parent();
  if (!row || row.get('mahTag') !== 'tr') return;
  const index = cmp.index();
  let table: Component | undefined = row.parent();
  while (table && table.get('mahTag') !== 'table') table = table.parent();
  const actions = h('div', { class: `${CLS}-row2` });
  const btn = (label: string, run: () => void) => {
    const x = h('button', { type: 'button', class: `${CLS}-btn` }, `${uiIcon('close')}<span>${label}</span>`);
    x.addEventListener('click', run);
    actions.appendChild(x);
  };
  btn('Row', () => {
    editor.select(table as any);
    row.remove();
  });
  table &&
    btn('Column', () => {
      editor.select(table as any);
      rowsOf(table!).forEach((r) => r.components().at(index)?.remove());
    });
  add('Remove', { el: actions, update() {} });
}

/* -------------------------------------------------------- raw HTML */

/** `<raw>`: its HTML, edited as code (it goes out exactly as written). */
export function rawField(editor: Editor, cmp: Component): Field {
  const area = h('textarea', { class: `${CLS}-mono mah-code`, spellcheck: 'false', rows: '8', 'aria-label': 'Raw HTML' }) as HTMLTextAreaElement;
  const update = () => {
    if (document.activeElement !== area) area.value = String(cmp.get('content') ?? '');
  };
  area.addEventListener('change', () => {
    cmp.components().reset();
    cmp.set('content', area.value);
    (cmp as any).view?.render?.();
    editor.trigger('update');
  });
  area.addEventListener('keydown', (e) => e.stopPropagation());
  update();
  return { el: area, update };
}

export const DESIGN_ROWS_CSS = `
.mah-items { display: grid; gap: 8px; width: 100%; }
.mah-items-row { display: grid; gap: 4px; padding-bottom: 8px; border-bottom: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mah-items-head { display: flex; align-items: center; gap: 4px; }
.mah-items-head > :first-child { flex: 1; min-width: 0; }
.mah-items-head .${CLS}-icon-btn:first-of-type svg { transform: rotate(180deg); }
.mah-items-n { font: 600 11px var(--mj-font-ui, sans-serif); color: var(--mj-fg-3); }
.mah-token-btn { flex: none; }
`;

/* ------------------------------------------------------------- video */

/** A canvas URL for an image reference: `cid:` and project paths resolve to the project's file. */
function canvasImageUrl(editor: Editor, ref: string): string {
  const { assetUrl } = getLibraryContext(editor);
  if (/^cid:/i.test(ref)) {
    const path = assetForCid(ref, (p) => !!assetUrl?.(p));
    return (path && assetUrl?.(path)) || '';
  }
  if (/^assets\//.test(ref)) return assetUrl?.(ref) || '';
  return ref;
}

/** Draw a play button over a picture: a dark disc with a white triangle, centred. */
export function drawPlayIcon(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const r = Math.max(18, Math.round(Math.min(w, h) * 0.13));
  const cx = w / 2;
  const cy = h / 2;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.08);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.32, cy - r * 0.45);
  ctx.lineTo(cx + r * 0.5, cy);
  ctx.lineTo(cx - r * 0.32, cy + r * 0.45);
  ctx.closePath();
  ctx.fill();
}

/**
 * The video's poster with a play button drawn into it, stored in the project
 * as `<poster>-play.png`: the play icon then shows in every client (Outlook
 * included) without overlays.
 */
export function playPosterButton(editor: Editor, cmp: Component): Field {
  const btn = h('button', { type: 'button', class: `${CLS}-btn`, title: 'Draw a play button into the poster and store it in the project' }, `${uiIcon('tPlay')}<span>Add play icon to poster</span>`) as HTMLButtonElement;
  const fail = (msg: string) => import('../../workspace/ui/kit').then(({ toast }) => toast(msg, { kind: 'error', ms: 8000 }));
  btn.addEventListener('click', async () => {
    const add = getLibraryActions(editor)?.addAsset;
    if (!add) return fail('Open a project first: the new poster is saved in it');
    const src = String(readAttr(cmp, 'src') || '');
    const id = youtubeId(src);
    const poster = String(readAttr(cmp, 'poster') || '') || (id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '');
    if (!poster) return fail('Set a poster picture first');
    if (/-play$/.test(poster.replace(/\.[^.]+$/, ''))) return fail('This poster already has a play icon');
    const url = canvasImageUrl(editor, poster);
    if (!url) return fail(`“${poster}” isn’t in the project yet`);
    btn.disabled = true;
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('load'));
        img.src = url;
      });
      const scale = Math.min(1, 1200 / (img.naturalWidth || 1));
      const w = Math.round(img.naturalWidth * scale);
      const hgt = Math.round(img.naturalHeight * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = hgt;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, hgt);
      drawPlayIcon(ctx, w, hgt);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('encode');
      const stem = (/^cid:(.+)$/i.exec(poster)?.[1] || poster.split(/[/?#]/).filter(Boolean).pop() || 'poster').replace(/\.[^.]+$/, '');
      const base = id && !readAttr(cmp, 'poster') ? `video-${id}` : stem;
      const path = await add(new File([blob], `${base}-play.png`, { type: 'image/png' }));
      setAttrs(cmp, { poster: `cid:${path.split('/').pop()!.replace(/\.[^.]+$/, '')}` });
    } catch {
      fail('Couldn’t read the poster (the site doesn’t allow it). Save the picture into the project, use it as the poster, then try again.');
    } finally {
      btn.disabled = false;
    }
  });
  return { el: btn, update() {} };
}
