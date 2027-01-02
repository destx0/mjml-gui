/** Right-click in the email: what can be done with the element under the pointer, the text being written, or the desk around it. */
import type { Component, Editor } from 'grapesjs';
import { getCurrentCanvasWidth, setCustomWidth } from '../canvasResize';
import { getClientPreview, setClientPreview } from '../clientPreview';
import { type MenuAt, type MenuItem, SEP, tidy, titled } from '../core/contextMenu';
import { WIDTH_PRESETS } from '../deviceBar/presets';
import { closest, kids, kindOf } from '../mah/editor/drag/kinds';
import { onBoard } from '../mah/editor/boardGuard';
import { T } from '../mah/editor/convert';
import { getMahState, isMahActive } from '../mah/editor/state';
import { deskItems } from '../ui/canvasDesk';
import { getShell } from '../ui/shellRef';
import { type Entry, choicesOf, commandItems } from './commands';
import { elementItems, gripItems, insertItem } from './element';
import { editItems } from './text';

type Node2 = Element & { __gjsv?: { model?: Component } };

const editing = (editor: Editor) => (editor.getModel() as unknown as { getEditing?: () => (Component & { view?: { el: HTMLElement; disableEditing?: () => void } }) | null }).getEditing?.() || null;

/** Selects what is under the pointer, as a click would; several stay selected when it is one of them, and so does a whole component. */
function select(editor: Editor, at: MenuAt): Component | null {
  const model = (at.path.find((e) => (e as Node2).__gjsv?.model) as Node2 | undefined)?.__gjsv?.model;
  if (!model) return null;
  const several = editor.getSelectedAll() as Component[];
  if (several.length > 1 && several.some((c) => c.getEl()?.contains(at.target))) return editor.getSelected() || null;
  // A component that is selected: its menu (Detach, Variant…), not that of the part under the pointer, which a click would go on to.
  const [only] = several;
  if (only?.get('type') === T.include && only.getEl()?.contains(at.target)) return only;
  // The nearest one that can be selected: not a component's own insides.
  editor.select(model, { useValid: true } as never);
  return editor.getSelected() || null;
}

/** While writing: the text's own menu. */
const writingItems = (cmp: { view?: { el: HTMLElement; disableEditing?: () => void } }): MenuItem[] =>
  tidy([
    titled('Writing', 'tText'),
    ...editItems(cmp.view!.el),
    SEP,
    ...commandItems([['edit.token', 'Add variable…'], ['edit.find', 'Find text…']]),
    SEP,
    { label: 'Done writing', icon: 'check', hint: 'Esc', run: () => void cmp.view?.disableEditing?.() },
  ]);

const boardRoot = (editor: Editor) => /\.([A-Z]\w*) variants\.mah$/.exec(getMahState(editor)?.path || '')?.[1];

const WIDTHS: Entry = { sub: 'Width', icon: 'ruler', list: ['view.desktop', 'view.tablet', 'view.mobile', '-', ['view.width', 'Another width…']] };

/** The email itself, where there is no element: what goes in it, how it looks, and where it goes. */
function emailItems(editor: Editor): MenuItem[] {
  // The variants side by side aren't an email.
  if (onBoard(editor)) return tidy([titled('Variants', 'component', boardRoot(editor)), ...commandItems([['edit.find', 'Find text…'], '-', ['view.client', 'See it in an inbox']])]);
  const file = getMahState(editor)?.path.split('/').pop()?.replace(/\.mah$/, '');
  return tidy([
    titled('Email', 'mail', file),
    insertItem(editor, 'Insert at the end'),
    ...commandItems([['edit.paste', 'Paste']]),
    SEP,
    // Nothing selected: Design shows the email's own settings.
    { label: 'Email settings', icon: 'settings', run: () => (editor.select(), getShell(editor)?.setRightOpen(true), getShell(editor)?.setRightTab('design')) },
    ...commandItems([['edit.find', 'Find text…']]),
    { label: 'Select everything', icon: 'layers', run: () => editor.select(kids(editor.getWrapper()!)) },
    SEP,
    ...commandItems([['view.client', 'See it in an inbox'], ['view.data', 'Fill in the data'], '-', { sub: 'Export', icon: 'export', list: [['export.copy', 'Copy HTML'], '-', 'export.html', 'export.vm', 'export.eml', '-', 'export.urls'] }, ['go.send', 'Send test']]),
  ]);
}

/** The grey desk around the email: how it is looked at. */
const deskMenu = (): MenuItem[] =>
  tidy([
    titled('Canvas', 'desktop'),
    choicesOf('view.scale', 'Zoom'),
    ...commandItems([WIDTHS, ['view.client', 'See it in an inbox'], '-', 'view.dark', 'view.outlines', ['view.preview', 'Preview alone']]),
    SEP,
    { label: 'Background', icon: 'grid', items: deskItems() },
  ]);

/** The grips at the sides of the email. */
const widthItems = (editor: Editor): MenuItem[] =>
  tidy([
    titled('Canvas width', 'ruler', `${getCurrentCanvasWidth(editor) || '?'} px`),
    ...commandItems(['view.desktop', 'view.tablet', 'view.mobile']),
    SEP,
    ...WIDTH_PRESETS.map((p) => ({ label: `${p.width} px`, checked: getCurrentCanvasWidth(editor) === p.width, run: () => setCustomWidth(editor, p.width) })),
    ...commandItems([['view.width', 'Another width…']]),
  ]);

/** An inbox drawn in the canvas's place. */
const inboxItems = (editor: Editor): MenuItem[] => {
  const now = getClientPreview(editor);
  return tidy([
    titled(now?.name || 'Inbox', 'inbox', now ? `${now.width} px` : undefined),
    { label: 'Back to editing', icon: 'arrowLeft', run: () => setClientPreview(editor, null) },
    SEP,
    choicesOf('view.client', 'Another inbox'),
    ...commandItems(['view.dark', 'view.images', ['emu.shown', 'Show or hide inboxes'], ['emu.order', 'Change their order']]),
    SEP,
    choicesOf('view.scale', 'Zoom'),
    ...commandItems([['go.compat', 'What it supports'], ['go.send', 'Send test']]),
  ]);
};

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
  if (at.frame && !inEmail) return inboxItems(editor);
  if (at.path.some((e) => e.matches('.mjml-frame-grip'))) return widthItems(editor);
  const now = editing(editor);
  const writing = now?.view?.el;
  if (now && writing && (writing.contains(at.target) || (inEmail && at.keyboard))) return writingItems(now);
  if (at.path.some((e) => e.matches('.gjs-rte-toolbar'))) return now ? writingItems(now) : null;
  const root = editor.getWrapper();
  // Its toolbar and grips, and the menu key, are about what is selected.
  const onTools = overIt || (!inEmail && at.path.some((e) => e.matches('.mj-path, .gjs-toolbar, .gjs-badge, .mah-ov-badge, .gjs-resizer, [class*="grip"]:not(.mjml-frame-grip), button')));
  if (at.keyboard) placeAt(editor, at);
  // Between two columns: about both.
  const between = at.path.some((e) => e.matches('.mah-ov-grip, .mah-ov-gap')) && closest(editor.getSelected(), (c) => kindOf(c) === 'row');
  if (between) return gripItems(editor, between);
  const cmp = onTools || at.keyboard ? editor.getSelected() : inEmail ? select(editor, at) : null;
  return cmp && cmp !== root && !cmp.get('mahFrozen') ? elementItems(editor, cmp, at) : inEmail ? emailItems(editor) : deskMenu();
}
