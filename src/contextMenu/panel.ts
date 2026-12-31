/** Right-click in the right panel: a value in Design, a group of them, an element or a group in Elements. */
import type { Component, Editor } from 'grapesjs';
import { cmdCompatGuide } from '../core/contracts';
import { type MenuAt, type MenuItem, SEP, tidy, titled } from '../core/contextMenu';
import type { UiIconName } from '../icons';
import type { Binding } from '../inspector/binding';
import { RAIL_EDGES } from '../inspector/rail';
import { railLabelsItem } from '../ui/railLabels';
import { resetOf, setFold, soloFold } from '../inspector/sections';
import { canReplaceWith, replaceWith } from '../mah/editor/arrange';
import { STYLE_PREFIX, createMahBinding, readAttr, setAttrs } from '../mah/editor/binding';
import { blockKindLabel } from '../mah/editor/blockDefaults';
import { bodyBinding } from '../mah/editor/design/email';
import { insertBlock } from '../mah/editor/keys';
import { rootOf } from '../mah/variants';
import { showVariants } from '../mah/editor/variants';
import { evEditComponent, getMahState } from '../mah/editor/state';
import { appPreferences } from '../settings/preferences';
import { GROUPS, listElements } from '../ui/elements/catalog';
import { toast } from '../workspace/ui/kit';
import { commandItems } from './commands';
import { iconOf, lookItem } from './element';
import { placeItems } from './places';
import { copyText, editableAt, readClipboard } from './text';

/* ---------- Elements ---------- */

const VIEWS: { id: 'compact' | 'pictures' | 'shelf'; label: string; icon: UiIconName }[] = [
  { id: 'compact', label: 'Compact', icon: 'viewCompact' },
  { id: 'pictures', label: 'Pictures', icon: 'viewPictures' },
  { id: 'shelf', label: 'Shelf', icon: 'viewShelf' },
];
function showAs(): MenuItem {
  const now = appPreferences.get().elementsView;
  return { label: 'Show as', icon: VIEWS.find((v) => v.id === now)?.icon, items: VIEWS.map((v) => ({ label: v.label, icon: v.icon, checked: v.id === now, run: () => void appPreferences.set({ elementsView: v.id }) })) };
}

export function elementsItems(editor: Editor, at: MenuAt): MenuItem[] | null {
  if (!at.path.some((e) => e.hasAttribute('data-elements') || e.hasAttribute('data-mah-block'))) return null;
  const id = at.path.find((e) => e.hasAttribute('data-mah-block'))?.getAttribute('data-mah-block');
  const item = id ? listElements(editor).find((i) => i.id === id) : undefined;
  if (id) {
    const component = item?.component;
    const selected = editor.getSelectedAll().length === 1 ? (editor.getSelected() as Component) : undefined;
    return tidy([
      titled(item?.label || 'Element', component ? 'component' : 'blocks', component ? 'component' : ''),
      { label: selected ? `Insert after ${selected.getName()}` : 'Insert at the end', icon: 'plus', hint: 'Click', run: () => void insertBlock(editor, id) },
      !!selected && canReplaceWith(editor, selected, id) && { label: `Replace ${selected.getName()} with it`, icon: 'swap', run: () => replaceWith(editor, selected, id) },
      SEP,
      // Shared and ready-made ones become the project's own once used.
      !!component && !component.files && { label: 'Edit component', icon: 'component', run: () => void editor.trigger(evEditComponent, { ref: component.path.replace(/^components\//, '') }) },
      !!component && !component.files && { label: 'Variants side by side', icon: 'viewPictures', run: () => showVariants(editor, rootOf(getMahState(editor)?.files || {}, component.tag)) },
      !!component && { label: 'Copy how it is written', icon: 'code', run: () => copyText(`<${component.tag} />`) },
      SEP,
      showAs(),
    ]);
  }
  const group = GROUPS.find((g) => at.path.some((e) => e.getAttribute('data-group') === g.id));
  return tidy([
    titled(group?.label || 'Elements', 'blocks', group && !['content', 'layout', 'code'].includes(group.id) ? 'components' : ''),
    ...commandItems([['edit.insert', 'Insert an element…'], ['view.find.elements', 'Search them'], '-', 'file.newComponent', ['go.library', 'Open the shared library']]),
    SEP,
    showAs(),
  ]);
}

/* ---------- Design ---------- */

/** Which edge the Design panel's icons are on. */
function railPosition(): MenuItem {
  const now = appPreferences.get().designRail;
  return { label: 'Rail position', icon: RAIL_EDGES.find((e) => e.id === now)?.icon, items: RAIL_EDGES.map((e) => ({ label: e.label, icon: e.icon, checked: e.id === now, run: () => void appPreferences.set({ designRail: e.id }) })) };
}

const REPEATED = /^(style:(?!background-image)|gap$|align$|valign$|hover-)/;
/** The others of its kind that don't have this value. */
function others(editor: Editor, cmp: Component, attr: string): Component[] {
  const value = readAttr(cmp, attr) ?? '';
  const tag = cmp.get('mahTag');
  return (editor.getWrapper()?.find('*') || []).filter((c) => c !== cmp && c.get('mahTag') === tag && !c.get('mahFrozen') && (readAttr(c, attr) ?? '') !== value);
}

const labelOf = (row: Element): string => {
  const line = row.closest('.mjf-row');
  const own = row.getAttribute('aria-label') || row.querySelector('[aria-label]')?.getAttribute('aria-label') || row.getAttribute('title');
  // Two values in one row: the row's name is for both.
  const shared = line && line.querySelectorAll('[data-attr]').length > 1;
  const lab = line?.querySelector('.mjf-row-lab')?.textContent?.trim() || '';
  const attr = (row.getAttribute('data-attr') || '').replace(/^(style|mah):/, '').replace(/:sides$/, '');
  const said = (shared ? own : lab || own) || lab;
  // “Width (px): the height follows”
  return said.replace(/\s*[(:].*$/, '') || attr.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
};

const readable = (v: string) => (v.length > 26 ? `${v.slice(0, 25)}…` : v);

async function pasteValue(binding: Binding, attr: string) {
  const text = (await readClipboard())?.text.trim();
  if (!text) return;
  // A paragraph, or some code: no value.
  if (text.length > 200 || /[\n;{}<>]/.test(text)) return toast('What was copied isn’t a value', { kind: 'error' });
  binding.set({ [attr]: text });
}

function valueItems(editor: Editor, at: MenuAt, row: Element): MenuItem[] {
  const cmp = editor.getSelected() as Component | undefined;
  // One side of a padding: the padding.
  const attr = (row.getAttribute('data-attr') || '').replace(/^(style:[\w-]+):.*$/, '$1');
  const writing = !!editableAt(at);
  const variable = writing && at.path.map((e) => e.querySelector<HTMLElement>(':scope > .mah-token-btn')).find(Boolean);
  const binding = !attr || attr.startsWith('mah:') ? null : cmp ? createMahBinding(editor, cmp) : getMahState(editor)?.body ? bodyBinding(editor) : null;
  const value = String(binding?.get(attr).value || '');
  const line = row.closest('.mjf-row');
  const reset = resetOf(line);
  const own = !!line?.querySelector('[data-overridden]');
  const prop = attr.startsWith(STYLE_PREFIX) ? attr.slice(STYLE_PREFIX.length) : '';
  const same = cmp && value && binding?.tier === 'base' && REPEATED.test(attr) && blockKindLabel(cmp) ? others(editor, cmp, attr) : [];
  return tidy([
    titled(labelOf(row), 'settings', readable(value)),
    variable && { label: 'Add variable…', icon: 'data', run: () => variable.click() },
    !writing && !!value && { label: 'Copy the value', icon: 'copy', run: () => copyText(value) },
    !writing && !!binding && { label: 'Paste a value', icon: 'paste', run: () => pasteValue(binding, attr) },
    SEP,
    same.length > 0 && { label: `Same on all ${blockKindLabel(cmp!)}`, icon: 'check', hint: String(same.length + 1), run: () => editor.UndoManager.group(() => same.forEach((c) => setAttrs(c, { [attr]: value }))) },
    !!reset && (own || (!!line?.querySelector('[data-set]') && !attr.startsWith('mah:'))) && { label: own ? 'Back to the inherited value' : 'Clear it', icon: 'reset', run: reset },
    SEP,
    !!prop && { label: 'See which inboxes support it', icon: 'guide', run: () => editor.runCommand(cmdCompatGuide, { query: prop }) },
    ...commandItems([['view.find.design', 'Search the Design panel']]),
  ]);
}

/** In a field of the Design panel, after Cut, Copy, Paste. */
export function fieldItems(editor: Editor, at: MenuAt): MenuItem[] {
  const row = at.path.find((e) => e.hasAttribute('data-attr'));
  if (row) return valueItems(editor, at, row);
  // The number of a size chip: the usual ones.
  if (at.path.some((e) => e.matches('[data-viewport="width"], [data-viewport="scale"]'))) return placeItems(at);
  const variable = at.path.map((e) => e.querySelector<HTMLElement>(':scope > .mah-token-btn')).find(Boolean);
  return variable ? [{ label: 'Add variable…', icon: 'data', run: () => variable.click() }] : [];
}

export function designItems(editor: Editor, at: MenuAt): MenuItem[] | null {
  const panel = at.path.find((e) => e.classList.contains('mjf-panel'));
  if (!panel || at.frame || editableAt(at)) return null;
  if (at.path.some((e) => e.classList.contains('mjf-rail'))) {
    const tab = at.path.find((e) => e.classList.contains('mjf-cat')) as HTMLElement | undefined;
    const name = tab?.getAttribute('aria-label') || 'Settings';
    return tidy([titled(name, 'settings', 'design'), !!tab && { label: 'Go to it', icon: 'target', hint: 'Click', run: () => tab.click() }, SEP, railPosition(), railLabelsItem(), ...commandItems([['view.find.design', 'Search the Design panel']])]);
  }
  const row = at.path.find((e) => e.hasAttribute('data-attr')) || at.path.find((e) => e.classList.contains('mjf-row'))?.querySelector('[data-attr]');
  if (row) return valueItems(editor, at, row);
  const cmp = editor.getSelected() as Component | undefined;
  const find = commandItems([['view.find.design', 'Search the Design panel']]);
  const groups = Array.from(panel.querySelectorAll<HTMLElement>('.mjf-sec-collapsible'));
  const toggle = (open: boolean) => groups.forEach((g) => setFold(g, open));
  const all = groups.length > 1 ? [{ label: 'Open every group', icon: 'fullscreen' as const, run: () => toggle(true) }, { label: 'Close every group', icon: 'shrink' as const, run: () => toggle(false) }] : [];
  const head = at.path.find((e) => e.classList.contains('mjf-sec-head')) as HTMLElement | undefined;
  if (head) {
    const group = head.closest<HTMLElement>('.mjf-sec-collapsible');
    const name = head.querySelector('.mjf-sec-title')?.firstChild?.textContent?.trim() || 'Group';
    return tidy([titled(name, 'settings'), !!group && { label: group.hasAttribute('data-open') ? 'Close it' : 'Open it', icon: group.hasAttribute('data-open') ? 'shrink' : 'fullscreen', run: () => head.click() }, groups.length > 1 && !!group && { label: 'Only this one', icon: 'target', hint: 'Ctrl+Click', run: () => soloFold(group) }, SEP, ...all, SEP, railPosition(), ...find]);
  }
  const several = editor.getSelectedAll().length;
  return tidy([
    several > 1 ? titled(`${several} selected`, 'layers') : cmp ? titled(cmp.getName(), iconOf(cmp), 'design') : titled('Email', 'mail', 'design'),
    ...(cmp ? [lookItem(editor)] : []),
    SEP,
    ...find,
    ...all,
    SEP,
    railPosition(),
  ]);
}
