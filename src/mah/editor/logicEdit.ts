/**
 * An `#if` or `#foreach` is several lines, but one thing to whoever edits it:
 * deleting, copying or duplicating one of its lines does it to all of them.
 * An `#else` or `#elseif` is deleted with what it shows.
 */
import type { Component, Editor } from 'grapesjs';
import { losesBlocks, sayOnlyVariants } from './boardGuard';
import { openConditions } from './conditions';
import { branchRange, directiveKind, evSaveCondition, wholeLogic } from './logic';
import { T } from './convert';
import { isMahActive } from './state';

export const cmdCut = 'mah-cut';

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
  // Pasted or duplicated: what came is selected, not what it was made from. A condition by its first line.
  let made: Component[] = [];
  const selectMade = () => {
    const list = made.filter((c) => c?.collection && c.get('selectable') !== false);
    made = [];
    list.length && editor.select(isDirective(list[0]) ? list[0] : list.length > 1 ? list : list[0]);
  };
  editor.on('command:run:before:core:paste', () => (made = []));
  editor.on('component:paste', (c: Component) => isMahActive(editor) && made.push(c));
  editor.on('command:run:core:paste', selectMade);
  editor.on(evSaveCondition, (code: string, done: () => void) => openConditions(editor, { add: true, code, onDone: done }));
  // Deleted after it was copied: a copy of it is what will be pasted.
  const keepCopies = (gone: Component[]) => {
    const list = (em.get('clipboard') as Component[] | null) || [];
    const isGone = (c?: Component): boolean => !!c && (gone.includes(c) || isGone(c.parent()));
    if (list.some((c) => c.collection && isGone(c))) em.set('clipboard', list.map((c) => c.clone()));
  };
  editor.Commands.add(cmdCut, (ed: Editor) => {
    ed.runCommand('core:copy');
    ed.runCommand('core:component-delete');
  });
  editor.Keymaps.add('mah:cut', '⌘+x, ctrl+x', cmdCut, { prevent: true });
  editor.on('command:run:before:core:component-delete', ({ options }: any) => {
    if (!isMahActive(editor)) return;
    const list = ([] as Component[]).concat(options.component || (editor.getSelectedAll() as Component[])).filter(Boolean);
    if (list.some(isDirective)) options.component = deleted(list);
    keepCopies(options.component ? ([] as Component[]).concat(options.component) : list);
  });
  editor.on('command:run:core:copy', () => {
    const list = (em.get('clipboard') as Component[] | null) || [];
    if (isMahActive(editor) && list.some(isDirective)) em.set('clipboard', wholeLogic(list));
  });
  editor.on('command:run:before:core:paste', ({ options }: any) => {
    if (options.abort || !(editor.getSelectedAll() as Component[]).some((c) => losesBlocks(editor, c.parent()))) return;
    options.abort = true;
    sayOnlyVariants();
  });
  // Pasted on itself (Duplicate): after its `#end`, not after the line that is selected.
  editor.on('command:run:before:core:paste', ({ options }: any) => {
    if (options.abort) return;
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
    selectMade();
  });
}
