/** Right-click in the email: what can be done with the element under the pointer, the text being written, or the desk around it. */
import type { Component, Editor } from 'grapesjs';
import { getCodeDock } from '../codeEditor/toggleCodeDock';
import { type MenuAt, type MenuItem, SEP, tidy } from '../core/contextMenu';
import { availableCommands, openPaletteStep } from '../core/palette';
import { readAttr, setAttrs } from '../mah/editor/attrs';
import { ownerOf, useEverywhere, useInfo, useOriginal } from '../mah/editor/componentEdit';
import { T } from '../mah/editor/convert';
import { detachComponent } from '../mah/editor/designRows';
import { componentTargetOf, mahSourceOf } from '../mah/editor/extract';
import { pickAssetInto } from '../mah/editor/propFields';
import { rangeOfComponent } from '../mah/editor/sourceMap';
import { evEditComponent, getMahState, isMahActive } from '../mah/editor/state';
import { deskItems } from '../ui/canvasDesk';
import { getShell } from '../ui/shell';
import { choicesOf, commandItems } from './commands';
import { copyText, editItems } from './text';

type Node2 = Element & { __gjsv?: { model?: Component } };

const editing = (editor: Editor) => (editor.getModel() as unknown as { getEditing?: () => (Component & { view?: { el: HTMLElement; disableEditing?: () => void } }) | null }).getEditing?.() || null;

/** Selects what is under the pointer, as a click would; several stay selected when it is one of them. */
function select(editor: Editor, at: MenuAt): Component | null {
  const model = (at.path.find((e) => (e as Node2).__gjsv?.model) as Node2 | undefined)?.__gjsv?.model;
  if (!model) return null;
  const several = editor.getSelectedAll() as Component[];
  if (several.length > 1 && several.some((c) => c.getEl()?.contains(at.target))) return editor.getSelected() || null;
  // The nearest one that can be selected: not a component's own insides.
  editor.select(model, { useValid: true } as never);
  return editor.getSelected() || null;
}

const parents = (editor: Editor, cmp: Component): Component[] => {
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

/** What only this kind of element can do. */
function own(editor: Editor, cmp: Component, at?: MenuAt): MenuItem[] {
  const type = cmp.get('type');
  const out: MenuItem[] = [];
  if (type === T.text || type === T.btn) out.push({ label: 'Edit text', icon: 'tText', hint: 'Double-click', run: () => void cmp.trigger('focus') });
  if (at && (type === T.text || type === T.btn)) out.push({ label: 'Add variable…', icon: 'data', run: () => addVariableAt(editor, cmp, at) });
  if (type === T.include) out.push(...ofComponent(editor, cmp));
  if (cmp.get('mahTag') === 'img') {
    out.push({ label: 'Replace picture…', icon: 'tImage', run: () => pickAssetInto(editor, (src) => setAttrs(cmp, { src })) });
  }
  const href = readAttr(cmp, 'href') || '';
  if (/^(https?|mailto|tel):/i.test(href)) out.push({ label: 'Open its link', icon: 'link', run: () => void window.open(href, '_blank', 'noopener') });
  // A part of a component: a right-click on the component lands on one.
  const owner = type === T.include ? undefined : ownerOf(cmp);
  if (owner) out.push(...ofComponent(editor, owner, cmp));
  return out;
}

export function elementItems(editor: Editor, cmp: Component, at?: MenuAt): MenuItem[] {
  const up = parents(editor, cmp);
  const several = (editor.getSelectedAll() as Component[]).length > 1;
  return tidy([
    ...(several ? [] : own(editor, cmp, at)),
    SEP,
    ...commandItems([['edit.cut', 'Cut'], ['edit.copy', 'Copy'], ['edit.paste', 'Paste'], ['edit.duplicate', 'Duplicate']]),
    !several && { label: 'Copy its code', icon: 'code', run: () => copyText(mahSourceOf(editor, cmp)) },
    SEP,
    ...commandItems([
      !several && ['edit.insert', 'Insert after…'],
      { sub: 'Move', icon: 'move', list: [['edit.up', 'Up'], ['edit.down', 'Down'], ['edit.left', 'To the left'], ['edit.right', 'To the right']] },
      ['edit.join', 'Join with…'],
      '-',
      !several && ['edit.class', 'CSS class…'],
      'edit.if',
      'edit.each',
      'edit.elseif',
      'edit.else',
      'edit.unwrap',
      ['edit.component', several ? 'Make them a component' : 'Make it a component'],
    ]),
    SEP,
    !several && up.length > 0 && { label: 'Select around it', icon: 'target', items: up.map((p) => ({ label: p.getName(), run: () => void editor.select(p) })) },
    !several && { label: 'Show in the code', icon: 'code', run: () => showInCode(editor, cmp) },
    !several && { label: 'Inspect', icon: 'target', run: () => inspect(editor) },
    SEP,
    ...commandItems([['edit.delete', 'Delete']]),
  ]);
}

/** While writing: the text's own menu. */
const writingItems = (cmp: { view?: { el: HTMLElement; disableEditing?: () => void } }): MenuItem[] =>
  tidy([
    ...editItems(cmp.view!.el),
    SEP,
    ...commandItems([['edit.token', 'Add variable…']]),
    SEP,
    { label: 'Done writing', icon: 'check', hint: 'Esc', run: () => void cmp.view?.disableEditing?.() },
  ]);

const emptyItems = (): MenuItem[] =>
  tidy([
    ...commandItems(['edit.undo', 'edit.redo', '-', 'edit.insert', ['edit.paste', 'Paste']]),
    SEP,
    choicesOf('view.scale', 'Zoom'),
    ...commandItems([
      { sub: 'Width', icon: 'ruler', list: ['view.desktop', 'view.tablet', 'view.mobile', '-', ['view.width', 'Another width…']] },
      'view.client',
      'view.dark',
      'view.outlines',
      ['view.preview', 'Preview alone'],
    ]),
    SEP,
    ...deskItems(),
    SEP,
    ...commandItems([{ sub: 'Export', icon: 'export', list: ['export.copy', '-', 'export.html', 'export.vm', 'export.eml', '-', 'export.urls'] }, ['go.send', 'Send test'], ['palette.files', 'Search…']]),
  ]);

/** From the keyboard: at the selected element, as far as it shows. */
function placeAt(editor: Editor, at: MenuAt) {
  const el = editor.getSelected()?.getEl();
  const frame = editor.Canvas.getFrameEl();
  if (!el || !frame) return;
  const [r, f, c] = [el.getBoundingClientRect(), frame.getBoundingClientRect(), editor.Canvas.getElement().getBoundingClientRect()];
  const scale = frame.offsetWidth ? f.width / frame.offsetWidth : 1;
  at.x = Math.max(c.left, Math.min(c.right, f.left + r.left * scale + 12));
  at.y = Math.max(c.top, Math.min(c.bottom, f.top + (r.top + Math.min(r.height / 2, 24)) * scale));
}

/** null: not in the canvas. */
export function canvasItems(editor: Editor, at: MenuAt): MenuItem[] | null {
  if (!isMahActive(editor)) return null;
  const inEmail = !!at.frame && at.frame === editor.Canvas.getFrameEl();
  // The column grips and spacing numbers lie over the canvas, not in it.
  const overIt = at.path.some((e) => e.matches('.mah-ov, .mah-lg, .mjci-clip'));
  if (!inEmail && !overIt && !editor.Canvas.getElement()?.contains(at.frame || at.target)) return null;
  // A client's emulation drawn in the canvas's place: nothing to edit there.
  if (at.frame && !inEmail) return emptyItems();
  const now = editing(editor);
  const writing = now?.view?.el;
  if (now && writing && (writing.contains(at.target) || (inEmail && at.keyboard))) return writingItems(now);
  if (at.path.some((e) => e.matches('.gjs-rte-toolbar'))) return now ? writingItems(now) : null;
  const root = editor.getWrapper();
  // Its toolbar and grips, and the menu key, are about what is selected.
  const onTools = overIt || (!inEmail && at.path.some((e) => e.matches('.gjs-toolbar, .gjs-badge, .mah-ov-badge, .gjs-resizer, [class*="grip"]:not(.mjml-frame-grip), button')));
  if (at.keyboard) placeAt(editor, at);
  const cmp = onTools || at.keyboard ? editor.getSelected() : inEmail ? select(editor, at) : null;
  return cmp && cmp !== root && !cmp.get('mahFrozen') ? elementItems(editor, cmp, at) : emptyItems();
}
