/**
 * Ctrl+click on a part of a component selects that part at once, not the
 * component first. While other whole components are selected it still adds one
 * more; Shift+click always adds.
 */
import type { Component, Editor } from 'grapesjs';
import { ownerOf } from './componentEdit';
import { T } from './convert';
import { isMahActive } from './state';

export interface CanvasPick {
  model: Component;
  event?: MouseEvent;
  /** Set when the click was dealt with. */
  done?: boolean;
}

export function selectPart(editor: Editor, part: Component): boolean {
  const owners: Component[] = [];
  for (let o = ownerOf(part); o; o = ownerOf(o)) owners.unshift(o);
  if (!owners.length) return false;
  // Selecting a component frees its parts: from the outside in.
  owners.forEach((o) => editor.select(o));
  let pick: Component | undefined = part;
  while (pick && !pick.get('selectable')) pick = pick.parent();
  pick && editor.select(pick);
  return true;
}

export default function loadDeepSelect(editor: Editor): void {
  editor.on('canvas:pick', (pick: CanvasPick) => {
    const { model, event } = pick;
    if (!event || !(event.ctrlKey || event.metaKey) || event.shiftKey || !isMahActive(editor)) return;
    const owners: Component[] = [];
    for (let o = ownerOf(model); o; o = ownerOf(o)) owners.push(o);
    if (!owners.length) return;
    const now = editor.getSelectedAll() as Component[];
    // Its parts are open and one is selected already: another is added.
    if (!model.get('mahFrozen') && !now.some((c) => owners.includes(c))) return;
    if (now.some((c) => c.get('type') === T.include && !owners.includes(c))) return;
    pick.done = selectPart(editor, model);
  });
}
