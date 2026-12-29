/**
 * The settings a part of a component stands for, beside it after a double
 * click: a colour, a link, a choice. Words are typed in place and pictures have
 * a pop-up of their own (pictureEdit.ts), so what is here is all the rest. The
 * fields are the Design panel's.
 */
import type { Component, Editor } from 'grapesjs';
import { type Field, h } from '../../inspector/fields';
import { linkField } from '../../inspector/links';
import { rowOf } from '../../inspector/sections';
import { leave } from '../../ui/feel';
import { type Place, besides } from '../../ui/place';
import { componentPropSpecs } from '../include';
import { createMahBinding } from './binding';
import { ownerOf } from './componentEdit';
import { T } from './convert';
import { componentTargetOf } from './extract';
import { propField } from './propFields';
import { propsOfPart } from './propOfPart';
import { getMahState } from './state';

/** Typed in place, or chosen in the picture pop-up. */
const ELSEWHERE = new Set(['text', 'textarea', 'image']);
/** Lists and menus a field of it opens are over it, not outside. */
const OVER = '.mjf-brand-pop, .mjml-menu, .mjws-menu, .mah-token-pop, [role="menu"], [role="listbox"], [role="dialog"]';

let close: (() => void) | undefined;
export const closePartPopup = () => close?.();

/** The use in the email itself this is a part of. */
export function outerUse(c: Component): Component | undefined {
  let use = ownerOf(c);
  for (let o = use; o; o = ownerOf(o)) use = o;
  return use;
}

type Row = [label: string, make: () => Field];

/** What a double click on `part` offers besides its words and its picture. */
export function settingsOf(editor: Editor, part: Component): Row[] {
  const use = outerUse(part);
  // A button of the email itself: its words are typed, its link is here.
  if (!use) return part.get('type') === T.btn ? [['Link', () => linkField(createMahBinding(editor, part), { newTab: true })]] : [];
  const state = getMahState(editor);
  const specsOf = (c: Component) => {
    const path = state && componentTargetOf(c, state).path;
    return path ? componentPropSpecs(state.files[path] || '') : [];
  };
  const specs = specsOf(use);
  const names = propsOfPart(part, use);
  // Passed on to a component in it, it reads as text there: what it is, the inner one's file says.
  const near = ownerOf(part)!;
  const inner = near === use ? [] : propsOfPart(part, near);
  const nearSpecs = inner.length === names.length ? specsOf(near) : [];
  const b = createMahBinding(editor, use);
  return names.flatMap((name, i): Row[] => {
    const own = specs.find((s) => s.name === name);
    const from = own?.kind === 'text' ? nearSpecs.find((s) => s.name === inner[i]) : undefined;
    const spec = own && from ? { ...own, kind: from.kind, options: from.options } : own;
    return spec && !ELSEWHERE.has(spec.kind) ? [[spec.kind === 'boolean' ? '' : name, () => propField(editor, b, spec, use)]] : [];
  });
}

/** `focus: false` while the part's words are being typed: the pop-up waits beside them. */
export function openPartPopup(editor: Editor, part: Component, place: Place, { focus }: { focus: boolean }): boolean {
  closePartPopup();
  const rows = settingsOf(editor, part);
  if (!rows.length) return false;
  const pop = h('div', { class: 'mah-part-pop', 'data-ds': 'pop', role: 'dialog', 'aria-label': 'Settings of this part' });
  const fields: Field[] = [];
  rows.forEach(([label, make]) => pop.appendChild(rowOf(label, fields, make())));
  document.body.appendChild(pop);
  const settle = () => {
    const at = besides(place, pop);
    pop.style.left = `${at.left}px`;
    pop.style.top = `${at.top}px`;
  };
  settle();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    clearTimeout(timer);
    timer = setTimeout(() => fields.forEach((f) => f.update()), 30);
  };
  // The words typed so far count, before a setting draws the component again.
  const typed = () => void (editor.getEditing() as unknown as { getView?: () => { disableEditing?: () => unknown } } | undefined)?.getView?.()?.disableEditing?.();
  const outside = (e: Event) => {
    const to = e.target as Element | null;
    if (pop.contains(to) || to?.closest?.(OVER) || part.getEl?.()?.contains(to)) return;
    close?.();
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || document.querySelector('.mjf-brand-pop:not([data-leaving])')) return;
    const inside = pop.contains(document.activeElement);
    // While typing it is the text's Escape as well.
    if (inside) {
      e.preventDefault();
      e.stopImmediatePropagation();
      (document.activeElement as HTMLElement | null)?.blur();
    }
    close?.();
    if (inside) editor.Canvas.getWindow()?.focus();
  };
  const views = [window, editor.Canvas.getWindow()].filter(Boolean) as Window[];
  close = () => {
    close = undefined;
    clearTimeout(timer);
    views.forEach((w) => (w.removeEventListener('pointerdown', outside, true), w.removeEventListener('keydown', esc, true)));
    editor.off('component:update undo redo', update);
    editor.off('destroy', closePartPopup);
    leave(pop, {}, 80);
  };
  pop.addEventListener('focusin', typed);
  pop.addEventListener('keydown', (e) => e.stopPropagation());
  views.forEach((w) => (w.addEventListener('pointerdown', outside, true), w.addEventListener('keydown', esc, true)));
  editor.on('component:update undo redo', update);
  editor.on('destroy', closePartPopup);
  if (focus) pop.querySelector<HTMLElement>('input:not([type="color"]):not([type="checkbox"]), select, button')?.focus();
  return true;
}
