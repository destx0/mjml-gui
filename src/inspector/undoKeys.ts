import type { Editor } from 'grapesjs';

/**
 * Ctrl+Z in a field: takes back what is being typed. With nothing typed since
 * the field was entered or its value applied, it undoes the email's last
 * change, as everywhere else.
 */
export function undoFromFields(editor: Editor, el: HTMLElement): () => void {
  let typed = false;
  const clean = () => void (typed = false);
  const onInput = (e: Event) => void (typed = (e.target as HTMLElement).matches('input:not([type="checkbox"], [type="color"]), textarea'));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') return void queueMicrotask(clean);
    const field = e.target as HTMLElement;
    if (typed || e.altKey || !(e.ctrlKey || e.metaKey) || !field.matches('input, textarea, select')) return;
    const key = e.key.toLowerCase();
    const redo = key === 'y' || (key === 'z' && e.shiftKey);
    if (!redo && key !== 'z') return;
    e.preventDefault();
    e.stopPropagation();
    // A focused field keeps what it shows: out of it while the panel follows the email, then back.
    field.blur();
    editor.runCommand(redo ? 'core:redo' : 'core:undo');
    requestAnimationFrame(() => requestAnimationFrame(() => document.activeElement === document.body && field.isConnected && field.focus()));
  };
  const events: [string, (e: any) => void][] = [['focusin', clean], ['change', clean], ['input', onInput], ['keydown', onKey]];
  events.forEach(([name, fn]) => el.addEventListener(name, fn));
  return () => events.forEach(([name, fn]) => el.removeEventListener(name, fn));
}
