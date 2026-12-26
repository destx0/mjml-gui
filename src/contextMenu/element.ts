/**
 * Right-click on an element of the email. On top what it is and Cut, Copy,
 * Paste, Duplicate; then what only its kind can do; then what every element
 * can: something after it, something else in its place, something around it.
 */
import type { Component, Editor } from 'grapesjs';
import { getCodeDock } from '../codeEditor/toggleCodeDock';
import { type MenuAt, type MenuItem, SEP, tidy, titled } from '../core/contextMenu';
import { availableCommands, openPaletteStep } from '../core/palette';
import { type UiIconName, uiIcon } from '../icons';
import { createMahBinding } from '../mah/editor/binding';
import { alignBinding } from '../mah/editor/alignment';
import {
  type TablePlace, addColumn, addListItem, addTableColumn, addTableRow, canReplaceWith, canUngroup, equalColumns, group, groupable, keeps, removeColumn, removeTableColumn, removeTableRow, replaceWith, reverseColumns, tablePlace, ungroup as ungroupBlock,
} from '../mah/editor/arrange';
import { readAttr, setAttrs } from '../mah/editor/attrs';
import { ownerOf, useEverywhere, useInfo, useOriginal } from '../mah/editor/componentEdit';
import { T } from '../mah/editor/convert';
import { applyRowLayout, detachComponent, retag } from '../mah/editor/designRows';
import { colsOf } from '../mah/editor/drag/fit';
import { type Kind, kindOf, plainOf } from '../mah/editor/drag/kinds';
import { componentTargetOf, mahSourceOf } from '../mah/editor/extract';
import { insertBlock } from '../mah/editor/keys';
import { directiveBlock, directiveKind, removeMahBranch } from '../mah/editor/logic';
import { clearLook, copiedLook, copyLook, hasLook, pasteLook } from '../mah/editor/look';
import { pickAssetInto } from '../mah/editor/propFields';
import { setStackedOn, stackedOn } from '../mah/editor/rowLayout';
import { rangeOfComponent } from '../mah/editor/sourceMap';
import { evEditComponent, getMahState } from '../mah/editor/state';
import { TEXT_KINDS, textKindOf, useForAll } from '../mah/editor/textStyles';
import { type Tier, hiddenOn, setHiddenOn, toggleHidden } from '../mah/editor/visibility';
import { type ElementItem, listElements } from '../ui/elements/catalog';
import { peekElement } from '../ui/elements/peek';
import { getShell } from '../ui/shell';
import { commandItems } from './commands';
import { copyText } from './text';

type Items = (MenuItem | null | undefined | false)[];

const KIND_ICON: Partial<Record<Kind, UiIconName>> = {
  heading: 'tText', text: 'tText', image: 'tImage', button: 'tButton', list: 'alignJustify', item: 'alignJustify', quote: 'tQuote', table: 'tTable', tr: 'tTable', cell: 'tTable', section: 'tSection', box: 'card', row: 'rowCols', col: 'tColumn', grid: 'grid', menu: 'tNav', social: 'tSocial', video: 'tPlay', use: 'component',
};
const DEVICES: { tier: Tier; label: string }[] = [
  { tier: 'mobile', label: 'Phones' },
  { tier: 'tablet', label: 'Tablets' },
  { tier: 'desktop', label: 'Desktop and Outlook' },
];

export function iconOf(c: Component): UiIconName {
  if (c.get('type') === T.directive) return directiveKind(String(c.get('mahValue') || '')) === 'foreach' ? 'loop' : 'logic';
  if (c.get('type') === T.comment) return 'info';
  const tag = c.get('mahTag');
  return tag === 'hr' ? 'tDivider' : tag === 'raw' ? 'code' : KIND_ICON[kindOf(c)] || (kindOf(c) === 'line' ? 'tSpacer' : 'blocks');
}

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** A little about it, to know it's the right one: its words, its picture, how many columns. */
function aboutOf(c: Component): string {
  switch (kindOf(c)) {
    case 'heading':
    case 'text':
    case 'button':
    case 'item':
    case 'cell':
      return short(plainOf(c), 40);
    case 'image':
      return short(readAttr(c, 'alt') || (readAttr(c, 'src') || '').split('/').pop() || '', 40);
    case 'row':
      return `${colsOf(c).length} columns`;
    case 'col':
      return readAttr(c, 'width') || '';
    default: {
      const cls = readAttr(c, 'class');
      return cls ? short(`.${cls.trim().split(/\s+/).join(' .')}`, 40) : '';
    }
  }
}

/* ---------- the way elsewhere ---------- */

export const parents = (editor: Editor, cmp: Component): Component[] => {
  const root = editor.getWrapper();
  const out: Component[] = [];
  for (let p = cmp.parent(); p && p !== root; p = p.parent()) if (!p.get('mahFrozen') && p.get('selectable') !== false && p.get('type') !== T.slot) out.push(p);
  return out;
};

/** The selected element in the Inspector tab. */
function inspect(editor: Editor) {
  const shell = getShell(editor);
  shell?.setRightOpen(true);
  shell?.setRightTab('inspector');
}

function showInCode(editor: Editor, cmp: Component) {
  const shell = getShell(editor);
  shell?.setCodeOpen(true);
  const dock = getCodeDock(editor);
  if (!dock) return;
  dock.showTab('source');
  const range = rangeOfComponent(editor, dock.getSource(), cmp);
  if (!range) return;
  dock.code.selectOffsets(range.start, range.start);
  dock.code.revealOffset(range.start, range.end);
}

/** What can be done with a component where it is used; `part`: asked from a block in it, which says which component is meant. */
function ofComponent(editor: Editor, use: Component, part?: Component): MenuItem[] {
  const out: MenuItem[] = [];
  const state = getMahState(editor);
  const path = state ? componentTargetOf(use, state).path || '' : '';
  if (!state || state.files[path] === undefined) return out;
  const called = part && use.getName();
  if (path.startsWith('components/')) out.push({ label: called ? `Edit ${called}` : 'Edit component', icon: 'component', hint: part ? undefined : 'Double-click', run: () => void editor.trigger(evEditComponent, { ref: path.slice('components/'.length) }) });
  const info = part ? undefined : useInfo(editor, use);
  if (info?.original) {
    const name = info.original.replace(/\.mah$/, '');
    out.push({ label: `Change every ${name} to this`, icon: 'component', run: () => useEverywhere(editor, use) });
    out.push({ label: `Back to ${name}`, icon: 'undo', run: () => useOriginal(editor, use) });
  }
  out.push({ label: `Detach from ${called || 'the component'}`, icon: 'unlink', run: () => void detachComponent(editor, use) });
  return out;
}

/** A caret inside a word goes to the word's nearer end. */
export function toWordEdge(range: Range): void {
  const { startContainer: node, startOffset: at } = range;
  if (node.nodeType !== 3) return;
  const text = node.nodeValue || '';
  const before = /[\p{L}\p{N}_$!{}.-]*$/u.exec(text.slice(0, at))![0].length;
  const after = /^(?:[\p{L}\p{N}_{}-]|\.(?=\p{L}))*/u.exec(text.slice(at))![0].length;
  if (!before || !after) return;
  range.setStart(node, before <= after ? at - before : at + after);
  range.collapse(true);
}

/** Starts writing in a text where it was right-clicked (from the keyboard: at its end), and asks for the variable to put there. */
function addVariableAt(editor: Editor, cmp: Component, at: MenuAt) {
  const { x, y } = at;
  const inside = !!at.frame && !at.keyboard;
  editor.once('rte:enable', (view: { el: HTMLElement }) => {
    const doc = view.el.ownerDocument;
    const frame = editor.Canvas.getFrameEl();
    const box = frame.getBoundingClientRect();
    const scale = frame.offsetWidth ? box.width / frame.offsetWidth : 1;
    const caret = inside ? doc.caretRangeFromPoint?.((x - box.left) / scale, (y - box.top) / scale) : null;
    const range = caret && view.el.contains(caret.startContainer) ? caret : null;
    // Once writing has begun: it puts the caret somewhere of its own.
    setTimeout(() => {
      view.el.focus();
      const sel = doc.getSelection();
      if (range) {
        toWordEdge(range);
        sel?.removeAllRanges();
        sel?.addRange(range);
      } else {
        sel?.selectAllChildren(view.el);
        sel?.collapseToEnd();
      }
      const ask = availableCommands().find((c) => c.id === 'edit.token');
      ask && openPaletteStep(ask);
    });
  });
  cmp.trigger('focus');
}

/* ---------- what one kind can do ---------- */

const ALIGNS: { value: string; label: string; icon: UiIconName; text: UiIconName }[] = [
  { value: 'left', label: 'Left', icon: 'alignLeft', text: 'textLeft' },
  { value: 'center', label: 'Centre', icon: 'alignCenter', text: 'textCenter' },
  { value: 'right', label: 'Right', icon: 'alignRight', text: 'textRight' },
];

/** Left, centre, right: of words, of what is in it, or of the block itself. */
function alignItem(editor: Editor, c: Component): MenuItem {
  const kind = kindOf(c);
  const words = ['heading', 'text', 'item', 'cell', 'list', 'quote'].includes(kind);
  const inside = ['section', 'box', 'col'].includes(kind);
  const b = inside ? alignBinding(editor, c) : createMahBinding(editor, c);
  const attr = words || inside ? 'style:text-align' : 'align';
  const now = String(b.get(attr).value || '');
  return {
    label: inside ? 'Align what is in it' : 'Align',
    icon: words || inside ? 'textLeft' : 'alignLeft',
    items: ALIGNS.map((a) => ({ label: a.label, icon: words || inside ? a.text : a.icon, checked: now === a.value, run: () => b.set({ [attr]: now === a.value ? '' : a.value }) })),
  };
}

function hideItem(editor: Editor, c: Component): MenuItem {
  const now = hiddenOn(editor, c);
  return { label: 'Hide on', icon: 'eye', items: DEVICES.map((d) => ({ label: d.label, icon: d.tier, checked: now.includes(d.tier), run: () => setHiddenOn(editor, c, toggleHidden(now, d.tier)) })) };
}

function stackItem(editor: Editor, row: Component): MenuItem {
  const now = stackedOn(editor, row);
  return {
    label: 'One under the other on',
    icon: 'rowStack',
    items: DEVICES.map((d) => ({ label: d.label, icon: d.tier, checked: now.includes(d.tier), run: () => setStackedOn(editor, row, now.includes(d.tier) ? now.filter((t) => t !== d.tier) : [...now, d.tier]) })),
  };
}

const LAYOUTS: [value: string, label: string, block: string][] = [
  ['1-1', 'Two equal', 'row-2'],
  ['1-2', 'Narrow and wide', 'row-1-2'],
  ['2-1', 'Wide and narrow', 'row-2-1'],
  ['1-1-1', 'Three', 'row-3'],
  ['1-1-1-1', 'Four', 'row-4'],
];

function ofRow(editor: Editor, row: Component): Items {
  const all = listElements(editor);
  return [
    { label: 'Add a column', icon: 'plus', run: () => addColumn(editor, row) },
    { label: 'Layout', icon: 'layout', items: LAYOUTS.map(([value, label, block]) => ({ label, iconHtml: all.find((i) => i.key === block)?.media || uiIcon('rowCols'), run: () => editor.UndoManager.group(() => applyRowLayout(row, value)) })) },
    colsOf(row).length > 1 && { label: 'Make the columns equal', icon: 'tGroup', run: () => equalColumns(editor, row) },
    colsOf(row).length > 1 && { label: 'Reverse the order', icon: 'swap', run: () => reverseColumns(editor, row) },
    stackItem(editor, row),
  ];
}

const COLUMN = (editor: Editor, col: Component): Items => [
  { label: 'Add a column to the left', icon: 'plus', run: () => addColumn(editor, col, 'left') },
  { label: 'Add a column to the right', icon: 'plus', run: () => addColumn(editor, col, 'right') },
  { label: 'Make the columns equal', icon: 'tGroup', run: () => equalColumns(editor, col.parent()!) },
  alignItem(editor, col),
];

function ofTable(editor: Editor, place: TablePlace): Items {
  const { row, cell } = place;
  return [
    ...(row
      ? [
          { label: 'Add a row', icon: 'plus' as const, items: [{ label: 'Above', run: () => addTableRow(editor, place, 'above') }, { label: 'Below', run: () => addTableRow(editor, place) }] },
          { label: 'Add a column', icon: 'plus' as const, items: [{ label: 'To the left', run: () => addTableColumn(editor, place, 'left') }, { label: 'To the right', run: () => addTableColumn(editor, place) }] },
          { label: 'Delete the row', icon: 'minus' as const, run: () => removeTableRow(editor, place) },
          cell && { label: 'Delete the column', icon: 'minus' as const, run: () => removeTableColumn(editor, place) },
        ]
      : [
          { label: 'Add a row', icon: 'plus' as const, run: () => addTableRow(editor, place) },
          { label: 'Add a column', icon: 'plus' as const, run: () => addTableColumn(editor, place) },
        ]),
  ];
}

const link = (c: Component): MenuItem | false => {
  const href = readAttr(c, 'href') || '';
  return /^(https?|mailto|tel):/i.test(href) && { label: 'Open its link', icon: 'link', run: () => void window.open(href, '_blank', 'noopener') };
};

const design = (editor: Editor) => () => {
  const shell = getShell(editor);
  shell?.setRightOpen(true);
  shell?.setRightTab('design');
};

/** How many texts of its kind the email has. */
const sameKind = (editor: Editor, c: Component) => editor.getWrapper()!.find('*').filter((x) => textKindOf(x) === textKindOf(c)).length;

function ofKind(editor: Editor, c: Component, at?: MenuAt): Items {
  const kind = kindOf(c);
  const written = c.get('type') === T.text || c.get('type') === T.btn;
  const write: Items = kind === 'line' || !written ? [] : [
    { label: 'Edit text', icon: 'tText', hint: 'Double-click', run: () => void c.trigger('focus') },
    !!at && { label: 'Add variable…', icon: 'data', run: () => addVariableAt(editor, c, at) },
  ];
  const same = TEXT_KINDS.find((k) => k.kind === textKindOf(c));
  switch (kind) {
    case 'heading':
    case 'text':
      return [...write, alignItem(editor, c), !!same && sameKind(editor, c) > 1 && { label: `Make all ${same.many} like this`, icon: 'check', run: () => useForAll(editor, c) }];
    case 'button':
      return [
        ...write,
        alignItem(editor, c),
        { label: 'As wide as it can be', icon: 'width', checked: readAttr(c, 'width') === '100%' || undefined, run: () => setAttrs(c, { width: readAttr(c, 'width') === '100%' ? '' : '100%' }) },
        link(c),
      ];
    case 'image':
      return [{ label: 'Replace picture…', icon: 'tImage', run: () => pickAssetInto(editor, (src) => setAttrs(c, { src })) }, alignItem(editor, c), link(c)];
    case 'list': {
      const dots = c.get('mahTag') === 'ul';
      return [
        { label: 'Add an item', icon: 'plus', run: () => addListItem(editor, c) },
        { label: dots ? 'Number the items' : 'Use dots', icon: 'alignJustify', run: () => void retag(editor, c, dots ? 'ol' : 'ul') },
      ];
    }
    case 'item':
      return [...write, { label: 'Add an item below', icon: 'plus', run: () => addListItem(editor, c) }];
    case 'cell':
      return [...write, alignItem(editor, c), SEP, ...ofTable(editor, tablePlace(c)!)];
    case 'table':
    case 'tr':
      return ofTable(editor, tablePlace(c)!);
    case 'row':
      return ofRow(editor, c);
    case 'col':
      return COLUMN(editor, c);
    case 'section':
    case 'box':
      return [
        alignItem(editor, c),
        { label: 'Background picture…', icon: 'tImage', run: () => pickAssetInto(editor, (src) => setAttrs(c, { 'style:background-image': `url(${src})`, 'style:background-size': 'cover', 'style:background-position': 'center' })) },
        !!readAttr(c, 'style:background-image') && { label: 'Take the background picture away', icon: 'close', run: () => setAttrs(c, { 'style:background-image': '', 'style:background-size': '', 'style:background-position': '', 'style:background-repeat': '' }) },
      ];
    case 'menu':
      return [{ label: 'Edit its links', icon: 'link', run: design(editor) }, alignItem(editor, c)];
    case 'social':
      return [{ label: 'Edit its icons', icon: 'tSocial', run: design(editor) }, alignItem(editor, c)];
    case 'video':
      return [{ label: 'Edit the video', icon: 'tPlay', run: design(editor) }];
    case 'grid':
      return [{ label: 'Edit the grid', icon: 'grid', run: design(editor) }];
    case 'use':
      return ofComponent(editor, c);
    default:
      return [];
  }
}

/* ---------- what is after it, in its place, around it ---------- */

const asItem = (editor: Editor, i: ElementItem, run: () => unknown): MenuItem => ({ label: i.label, iconHtml: i.component ? uiIcon('component') : i.media, preview: (row, list) => peekElement(editor, i, list, row), run });

const FIRST = ['p', 'h2', 'btn', 'img', 'list', 'hr', 'spacer', 'row-2', 'box', 'section', 'table'];

/** The usual ones, and the way to all of them. */
export function insertItem(editor: Editor, label: string): MenuItem {
  const all = listElements(editor);
  return {
    label,
    icon: 'plus',
    items: () => [
      ...FIRST.flatMap((k) => all.find((i) => i.key === k && !i.component) || []).map((i) => asItem(editor, i, () => insertBlock(editor, i.id))),
      SEP,
      ...commandItems([['edit.insert', 'All elements…']]),
    ],
  };
}

const INSTEAD = ['p', 'h2', 'list', 'quote', 'btn', 'box', 'section', 'img', 'row-2', 'row-3', 'table', 'hr', 'spacer'];
const HEADINGS = ['h1', 'h2', 'h3'];

/** Something else in its place: first what keeps its words or its content. */
function replaceItem(editor: Editor, c: Component): MenuItem | null {
  const all = listElements(editor);
  if (!all.some((i) => canReplaceWith(editor, c, i.id))) return null;
  return {
    label: 'Replace with',
    icon: 'swap',
    items: () => {
      const can = INSTEAD.flatMap((k) => all.find((i) => i.key === k && !i.component) || []).filter((i) => canReplaceWith(editor, c, i.id));
      const row = (i: ElementItem): MenuItem[] => {
        // A heading comes in sizes.
        if (i.key !== 'h2' || !['heading', 'text'].includes(kindOf(c))) return [asItem(editor, i, () => replaceWith(editor, c, i.id))];
        return HEADINGS.filter((t) => t !== c.get('mahTag')).map((t) => ({ ...asItem(editor, i, () => retag(editor, c, t)), label: `Heading ${t[1]}` }));
      };
      // The same heading, but another size.
      if (kindOf(c) === 'heading' && !can.some((i) => i.key === 'h2')) can.splice(1, 0, ...all.filter((i) => i.key === 'h2'));
      const [text, content] = (['text', 'content'] as const).map((k) => can.filter((i) => (i.key === 'h2' && ['heading', 'text'].includes(kindOf(c)) ? k === 'text' : keeps(editor, c, i.id) === k)));
      const rest = can.filter((i) => !text.includes(i) && !content.includes(i));
      return tidy([
        text.length > 0 && { label: 'Keeps the text', heading: true },
        ...text.flatMap(row),
        content.length > 0 && { label: 'Keeps what is in it', heading: true },
        ...content.flatMap(row),
        rest.length > 0 && text.length + content.length > 0 && { label: 'Something new', heading: true },
        ...rest.slice(0, 6).flatMap(row),
        SEP,
        ...commandItems([['edit.replace', 'All elements…']]),
      ]);
    },
  };
}

const AROUND: { kind: 'box' | 'card' | 'section'; label: string; icon: UiIconName }[] = [
  { kind: 'box', label: 'Box', icon: 'group' },
  { kind: 'card', label: 'Card', icon: 'card' },
  { kind: 'section', label: 'Section', icon: 'tSection' },
];
/** Something around it, or around all that are selected. */
const wrapItem = (editor: Editor, label: string, more: Items = []): MenuItem | null => {
  const items = tidy([
    ...AROUND.filter((a) => groupable(editor, a.kind).length).map((a) => ({ label: a.label, icon: a.icon, hint: a.kind === 'box' ? commandItems(['edit.group'])[0]?.hint : undefined, run: () => group(editor, a.kind) })),
    ...more,
    SEP,
    ...commandItems([['edit.if', '#if…'], ['edit.each', '#foreach…']]),
    SEP,
    ...commandItems([['edit.component', 'Component…']]),
  ]);
  return items.length ? { label, icon: 'group', items } : null;
};

/** Always these four in the same places: the hand finds them. */
const strip = (): MenuItem => ({
  label: '',
  strip: (['cut', 'copy', 'paste', 'duplicate'] as const).map((k) => {
    const label = k[0].toUpperCase() + k.slice(1);
    return commandItems([[`edit.${k}`, label]])[0] || { label, icon: k, disabled: true };
  }),
});
const MOVE = () => commandItems([{ sub: 'Move', icon: 'move', list: [['edit.up', 'Up'], ['edit.down', 'Down'], ['edit.left', 'To the left'], ['edit.right', 'To the right'], '-', ['edit.join', 'Join with…']] }]);

/** Its class and style, taken along to others. */
export function lookItem(editor: Editor): MenuItem {
  const list = editor.getSelectedAll() as Component[];
  const from = copiedLook();
  return {
    label: 'Look',
    icon: 'style',
    items: tidy([
      ...commandItems([['edit.class', 'CSS class…']]),
      SEP,
      list.length === 1 && { label: 'Copy its look', icon: 'copy', disabled: !hasLook(list[0]), run: () => copyLook(list[0]) },
      { label: from ? `Paste the look of ${from.name}` : 'Paste the look', icon: 'paste', disabled: !from, run: () => pasteLook(editor, list) },
      SEP,
      list.some(hasLook) && { label: 'Clear the look', icon: 'reset', run: () => clearLook(editor, list) },
    ]),
  };
}

/** Several at once: what can be done with them together. */
function together(editor: Editor, list: Component[]): MenuItem[] {
  const align = list.filter((c) => !['line', 'use'].includes(kindOf(c)));
  return tidy([
    titled(`${list.length} selected`, 'layers', Array.from(new Set(list.map((c) => c.getName()))).slice(0, 3).join(', ')),
    strip(),
    SEP,
    ...commandItems([['edit.texts', 'Write in all of them']]),
    groupable(editor).length > 0 && { label: 'Group in a box', icon: 'group', hint: commandItems(['edit.group'])[0]?.hint, run: () => group(editor) },
    groupable(editor, 'columns').length > 0 && { label: 'Put side by side', icon: 'rowCols', run: () => group(editor, 'columns') },
    wrapItem(editor, 'Wrap in'),
    SEP,
    align.length > 0 && {
      label: 'Align',
      icon: 'alignLeft',
      items: ALIGNS.map((a) => ({
        label: a.label,
        icon: a.icon,
        run: () => editor.UndoManager.group(() => align.forEach((c) => ['section', 'box', 'col'].includes(kindOf(c)) ? alignBinding(editor, c).set({ x: a.value }) : setAttrs(c, { [['heading', 'text', 'list', 'quote', 'item', 'cell'].includes(kindOf(c)) ? 'style:text-align' : 'align']: a.value }))),
      })),
    },
    lookItem(editor),
    ...MOVE(),
    { label: 'Copy their code', icon: 'code', run: () => copyText(mahSourceOf(editor, list)) },
    SEP,
    ...commandItems([['edit.delete', 'Delete']]),
  ]);
}

/** A line of a condition or a loop. */
function ofLogic(editor: Editor, c: Component): MenuItem[] {
  const code = String(c.get('mahValue') || '').trim();
  const kind = directiveKind(code);
  const block = directiveBlock(c);
  const loop = block?.kind === 'foreach';
  const branch = !!block && block.branches.includes(c) && c !== block.opener;
  return tidy([
    titled(short(code, 34), iconOf(c), block ? (loop ? 'loop' : 'condition') : ''),
    kind === 'if' || kind === 'elseif' || kind === 'foreach'
      ? commandItems([[loop ? 'edit.each' : 'edit.if', loop ? 'Change the list…' : 'Change the condition…']])[0]
      : !!block && { label: `Select ${short(String(block.opener.get('mahValue') || ''), 24)}`, icon: 'target', run: () => editor.select(block.opener) },
    ...commandItems([['edit.elseif', 'Add #elseif'], ['edit.else', 'Add #else'], ['edit.conditions', 'Saved conditions…']]),
    SEP,
    !!block && block.lines.length > 2 && { label: 'Select what is in it', icon: 'target', run: () => editor.select(block.lines.filter((l) => l.get('type') !== T.directive)) },
    ...commandItems([['edit.if', 'Wrap in #if…'], ['edit.each', 'Wrap in #foreach…']]).filter((_, i) => !block || (loop ? i === 0 : i === 1)),
    { label: 'Copy its code', icon: 'copy', run: () => copyText(block?.lines.length ? mahSourceOf(editor, block.lines) : code) },
    { label: 'Show in the code', icon: 'code', run: () => showInCode(editor, c) },
    SEP,
    branch && { label: `Remove this ${kind === 'else' ? '#else' : '#elseif'}`, icon: 'minus', run: () => removeMahBranch(editor, c) },
    ...commandItems([['edit.unwrap', loop ? 'Remove the loop, keep what is in it' : 'Remove the condition, keep what is in it'], ['edit.delete', block ? 'Delete it with what is in it' : 'Delete']]),
  ]);
}

export function elementItems(editor: Editor, cmp: Component, at?: MenuAt): MenuItem[] {
  const all = editor.getSelectedAll() as Component[];
  if (all.length > 1) return together(editor, all);
  if (cmp.get('type') === T.directive) return ofLogic(editor, cmp);
  const up = parents(editor, cmp);
  const kind = kindOf(cmp);
  // A part of a component: a right-click on the component lands on one.
  const owner = cmp.get('type') === T.include ? undefined : ownerOf(cmp);
  const around = up.length > 0 && { label: 'Select around it', icon: 'target' as const, items: up.map((p) => ({ label: p.getName(), icon: iconOf(p), hint: aboutOf(p) || undefined, run: () => void editor.select(p) })) };
  const box = cmp.parent();
  const inTable = kind !== 'cell' && kind !== 'tr' && kind !== 'table';
  const holds = ['section', 'box', 'col'].includes(kind);
  const ungroup = commandItems([['edit.ungroup', kind === 'row' ? 'Take the columns apart' : kind === 'list' ? 'Take the list apart' : 'Ungroup']]);
  return tidy([
    titled(cmp.getName(), iconOf(cmp), aboutOf(cmp)),
    strip(),
    SEP,
    ...ofKind(editor, cmp, at),
    ...(owner ? [SEP, ...ofComponent(editor, owner, cmp)] : []),
    SEP,
    inTable && kind !== 'item' && insertItem(editor, holds ? 'Insert in it' : 'Insert after'),
    replaceItem(editor, cmp),
    wrapItem(editor, 'Wrap in'),
    // A component comes apart with Detach, above.
    ...(kind === 'use' ? [] : ungroup),
    // Right after grouping, the pointer is on what is in it.
    !ungroup.length && !!box && kindOf(box) === 'box' && canUngroup(box) && { label: `Ungroup ${box.getName()} around it`, icon: 'ungroup', run: () => ungroupBlock(editor, box) },
    SEP,
    ...MOVE(),
    ...(kind !== 'line' && kind !== 'use' ? [lookItem(editor)] : commandItems([['edit.class', 'CSS class…']])),
    kind !== 'line' && kind !== 'tr' && hideItem(editor, cmp),
    SEP,
    around,
    { label: 'Code', icon: 'code', items: [{ label: 'Show in the code', icon: 'code', run: () => showInCode(editor, cmp) }, { label: 'Copy its code', icon: 'copy', run: () => copyText(mahSourceOf(editor, cmp)) }, { label: 'Inspect', icon: 'inspect', run: () => inspect(editor) }] },
    SEP,
    kind === 'col' ? { label: 'Delete the column', icon: 'trash', danger: true, run: () => removeColumn(editor, cmp) } : commandItems([['edit.delete', 'Delete']])[0],
  ]);
}

/** The line between two columns. */
export function gripItems(editor: Editor, row: Component): MenuItem[] {
  const gap = parseInt(String(readAttr(row, 'gap') || '0'), 10) || 0;
  return tidy([
    titled('Between the columns', 'rowCols', `${gap} px`),
    { label: 'Space between', icon: 'gap', items: [0, 8, 12, 16, 24, 32].map((n) => ({ label: n ? `${n} px` : 'None', checked: n === gap, run: () => setAttrs(row, { gap: n ? `${n}px` : '' }) })) },
    SEP,
    ...ofRow(editor, row),
  ]);
}
