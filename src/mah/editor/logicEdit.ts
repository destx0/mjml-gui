/**
 * An `#if` or `#foreach` is several lines, but one thing to whoever edits it:
 * deleting, copying or duplicating one of its lines does it to all of them.
 * An `#else` or `#elseif` is deleted with what it shows.
 */
import type { Component, Editor } from 'grapesjs';
import { branchRange, directiveKind, wholeLogic } from './logic';
import { T } from './convert';
import { isMahActive } from './state';

const isDirective = (c: Component) => c.get('type') === T.directive;

/** What goes when `list` is deleted. */
export function deleted(list: Component[]): Component[] {
  const out = new Set<Component>();
  list.forEach((c) => {
    const kind = isDirective(c) ? directiveKind(String(c.get('mahValue') || '')) : '';
    const part = kind === 'else' || kind === 'elseif' ? branchRange(c) : [];
    (part.length ? part : wholeLogic([c])).forEach((x) => out.add(x));
  });
  // Those inside others go with them.
  return Array.from(out).filter((c) => {
    for (let p = c.parent(); p; p = p.parent()) if (out.has(p)) return false;
    return true;
  });
}

/** Siblings that follow each other, as runs. */
function runs(list: Component[]): Component[][] {
  const by = new Map<Component, Component[]>();
  list.forEach((c) => c.parent() && by.set(c.parent()!, [...(by.get(c.parent()!) || []), c]));
  return Array.from(by.values()).flatMap((own) => {
    const out: Component[][] = [];
    own.sort((a, b) => a.index() - b.index()).forEach((c) => {
      const last = out[out.length - 1];
      if (last && last[last.length - 1].index() === c.index() - 1) last.push(c);
      else out.push([c]);
    });
    return out;
  });
}

export default function loadLogicEdit(editor: Editor): void {
  const em = editor.getModel() as any;
  editor.on('command:run:before:core:component-delete', ({ options }: any) => {
    if (!isMahActive(editor)) return;
    const list = ([] as Component[]).concat(options.component || (editor.getSelectedAll() as Component[])).filter(Boolean);
    if (list.some(isDirective)) options.component = deleted(list);
  });
  editor.on('command:run:core:copy', () => {
    const list = (em.get('clipboard') as Component[] | null) || [];
    if (isMahActive(editor) && list.some(isDirective)) em.set('clipboard', wholeLogic(list));
  });
  // Pasted on itself (Duplicate): after its `#end`, not after the line that is selected.
  editor.on('command:run:before:core:paste', ({ options }: any) => {
    const list = ((em.get('clipboard') as Component[] | null) || []).filter((c) => c.collection);
    const selected = editor.getSelectedAll() as Component[];
    if (!isMahActive(editor) || !list.some(isDirective) || !selected.length || !selected.every((c) => list.includes(c))) return;
    options.abort = true;
    editor.UndoManager.group(() =>
      runs(list).forEach((run) => {
        const last = run[run.length - 1];
        const added = last.parent()!.components().add(run.map((c) => c.clone()) as any, { at: last.index() + 1, action: options.action || 'paste-component' } as any) as unknown as Component[];
        added.forEach((c) => editor.trigger('component:paste', c));
      }),
    );
  });
}
