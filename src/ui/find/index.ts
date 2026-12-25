/** Find and replace over the canvas: one bar for each editor. */
import type { Editor } from 'grapesjs';
import { getClientPreview } from '../../clientPreview';
import { isCodeMode } from '../../codeEditor/toggleCodeDock';
import { undoToast } from '../../workspace/ui/kit';
import { type Mounted, mountComponent } from '../kit';
import FindBar from './FindBar.svelte';

type Api = { open: (query: string, replace: boolean) => void; step: (by: number) => void };
const bars = new WeakMap<Editor, Mounted<Api>>();
const last = { query: '', by: '', matchCase: false };

export const isFinding = (editor: Editor) => bars.has(editor);
export const lastFound = () => last.query;

/** The words selected in the text being written. */
function selectedWords(editor: Editor): string {
  const text = editor.getEditing() ? editor.Canvas.getWindow()?.getSelection()?.toString() || '' : '';
  return text.length < 200 && !/\n/.test(text.trim()) ? text.trim() : '';
}

export function openFind(editor: Editor, opts: { replace?: boolean; step?: number } = {}): void {
  const words = selectedWords(editor);
  // What is being written counts as written.
  void (editor.getEditing() as unknown as { getView?: () => { disableEditing?: () => unknown } } | undefined)?.getView?.()?.disableEditing?.();
  let bar = bars.get(editor);
  if (!bar) {
    const close = () => {
      bars.get(editor)?.destroy();
      bars.delete(editor);
    };
    bar = mountComponent(FindBar as never, { editor, last, close, hidden: () => !!editor.getContainer()?.hasAttribute('inert') || isCodeMode(editor) || !!getClientPreview(editor), said: (n: number) => undoToast(n === 1 ? 'Replaced it in 1 place' : `Replaced in ${n} places`, () => editor.runCommand('core:undo')) } as never) as unknown as Mounted<Api>;
    bars.set(editor, bar);
    editor.once('destroy', close);
  } else if (opts.step) return bar.exports.step(opts.step);
  bar.exports.open(words || last.query, !!opts.replace);
}
