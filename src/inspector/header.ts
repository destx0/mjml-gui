/** The Design panel's first line: what is selected, where it is, and what can be done with it. */
import type { Component, Editor } from 'grapesjs';
import { altKeyHint, keyHint } from '../core/dom';
import { type UiIconName, uiIcon } from '../icons';
import { getLibraryActions } from '../library/context';
import { createMahComponentFrom, extractRange } from '../mah/editor/extract';
import { namesOf } from '../mah/editor/severalSections';
import { CLS, escapeHtml, h } from './fields';
import { libraryHeaderActions } from './library';

const TYPE_META: Record<string, { label: string; icon: UiIconName }> = {
  'mahl-box': { label: 'Box', icon: 'card' },
  'mahl-row': { label: 'Row', icon: 'rowCols' },
  'mahl-col': { label: 'Column', icon: 'tColumn' },
  'mahl-btn': { label: 'Button', icon: 'tButton' },
  'mahl-include': { label: 'Component', icon: 'component' },
  'mahl-slot': { label: 'Content area', icon: 'layout' },
  'mahl-directive': { label: 'Velocity', icon: 'logic' },
  'mahl-comment': { label: 'Note', icon: 'info' },
  'mahl-text': { label: 'Text', icon: 'tText' },
  'mahl-el': { label: 'Element', icon: 'blocks' },
};

/** Blocks of one type drawn with their own icon. */
const TAG_ICONS: Record<string, UiIconName> = { section: 'layout', img: 'tImage', a: 'link', h1: 'tText' };

export const typeMeta = (type: string) => TYPE_META[type] || { label: type.replace(/^mahl?-/, ''), icon: 'blocks' as UiIconName };

/** The icon a block goes by. */
export const iconOfBlock = (cmp: Component): UiIconName => TAG_ICONS[String(cmp.get('mahTag') || '')] || typeMeta(String(cmp.get('type'))).icon;

type Act = (icon: UiIconName, label: string, fn: () => void, disabled?: boolean) => void;

/** Icon, name, a quieter word or two, then the actions. */
function line(icon: UiIconName, name: string, about: HTMLElement | string, title = '') {
  const el = h('div', { class: `${CLS}-head` });
  el.appendChild(h('div', { class: `${CLS}-head-title`, title: title || undefined }, `<span class="${CLS}-head-ico">${uiIcon(icon)}</span><span class="${CLS}-head-name">${escapeHtml(name)}</span>`));
  const type = h('div', { class: `${CLS}-head-type` });
  type.append(about);
  el.appendChild(type);
  const actions = h('div', { class: `${CLS}-head-actions` });
  const act: Act = (ico, label, fn, disabled = false) => {
    const btn = h('button', { type: 'button', class: `${CLS}-icon-btn`, title: label, 'aria-label': label }, uiIcon(ico));
    btn.disabled = disabled;
    btn.addEventListener('click', fn);
    actions.appendChild(btn);
  };
  el.appendChild(actions);
  return { el, type, act };
}

export const emailHeader = (about: string): HTMLElement => line('tBody', 'Email', about).el;

/** Several blocks: what they are, and what can be done with them together. */
export function headerOfSeveral(editor: Editor, list: Component[]): HTMLElement {
  const names = namesOf(list);
  const { el, type, act } = line('layers', `${list.length} blocks`, names);
  type.title = names;
  if (getLibraryActions(editor)?.createMahComponent) {
    const ok = !!extractRange(list);
    act('component', ok ? `Create one component from these (${altKeyHint('K')})` : 'Blocks of one column or section can become a component together', () => createMahComponentFrom(editor, list), !ok);
  }
  act('trash', 'Delete (⌫)', () => editor.runCommand('core:component-delete'));
  return el;
}

export function headerOf(editor: Editor, cmp: Component): HTMLElement {
  const kind = String(cmp.get('type'));
  const meta = typeMeta(kind);
  const tag = String(cmp.get('mahTag') || '');
  const parent = cmp.parent();
  const inside = !!parent && String(parent.get('type')) !== 'wrapper';
  const selectable = inside && parent.get('selectable') !== false;
  // Its type when it was given another name, else where it is ("in Icon card").
  let about: HTMLElement | string = '';
  if (cmp.getName() !== meta.label && !kind.startsWith('mahl-')) about = meta.label;
  else if (inside) {
    // A component's content area: the component is what people know.
    const owner = String(parent.get('type')) === 'mahl-slot' ? parent.closestType('mahl-include') : undefined;
    const name = (owner || parent).getName();
    about = h('span', { title: `in ${name}` }, 'in ');
    if (selectable) {
      const link = h('button', { type: 'button', class: `${CLS}-link ${CLS}-head-parent`, title: 'Select parent (Esc)' }, escapeHtml(name));
      link.addEventListener('click', () => editor.select(parent));
      about.appendChild(link);
    } else about.append(name);
  }
  const { el, act } = line(iconOfBlock(cmp), cmp.getName(), about, tag && `<${tag}>`);
  act('arrowUp', 'Select parent (Esc)', () => parent && editor.select(parent), !selectable);
  act('copy', `Duplicate (${keyHint('D')})`, () => editor.runCommand('tlb-clone'), cmp.get('copyable') === false);
  act('trash', 'Delete (⌫)', () => editor.runCommand('core:component-delete'), cmp.get('removable') === false);
  libraryHeaderActions(editor, cmp, act);
  return el;
}
