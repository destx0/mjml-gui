/**
 * A page (Studio, Settings, Projects…) lies over the editor: it's inert, so no
 * key press, focus or shortcut reaches the email nobody sees.
 */
import type { Editor } from 'grapesjs';

const covers = new WeakMap<Editor, Set<string>>();
const inFrame = new WeakSet<Editor>();

export function setCovered(editor: Editor, by: string, on: boolean): void {
  const root = editor.getContainer?.() as HTMLElement | undefined;
  if (!root) return;
  const set = covers.get(editor) || new Set<string>();
  covers.set(editor, set);
  if (set.has(by) === on) return;
  on ? set.add(by) : set.delete(by);
  const covered = set.size > 0;
  if (covered === root.hasAttribute('inert')) return;
  const active = document.activeElement as HTMLElement | null;
  if (covered) {
    (editor.getEditing?.() as any)?.getView?.()?.disableEditing?.();
    if (active?.tagName === 'IFRAME' && root.contains(active)) inFrame.add(editor);
    else inFrame.delete(editor);
    root.contains(active) && active!.blur();
  }
  root.toggleAttribute('inert', covered);
  // Back on the canvas: its shortcuts go on where they were.
  if (!covered && inFrame.has(editor)) setTimeout(() => !root.hasAttribute('inert') && document.activeElement === document.body && editor.Canvas?.getWindow?.()?.focus());
}
