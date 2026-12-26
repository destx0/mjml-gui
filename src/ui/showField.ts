/** To a setting of the selected block: the Design panel opens, its group too, and the field has the cursor. */
import type { Editor } from 'grapesjs';
import { getShell } from './shell';

const fieldIn = (attr: string) =>
  Array.from(document.querySelectorAll<HTMLElement>('.mjf-panel [data-attr]')).find((f) => f.dataset.attr === attr);

/** Resolves with whether there was such a field. */
export async function showField(editor: Editor, attr: string): Promise<boolean> {
  const shell = getShell(editor);
  shell?.setRightOpen(true);
  shell?.setRightTab('design');
  // The panel is drawn after the selection.
  let field = fieldIn(attr);
  for (let i = 0; i < 20 && !field?.isConnected; i++) {
    await new Promise((r) => setTimeout(r, 30));
    field = fieldIn(attr);
  }
  if (!field) return false;
  const group = field.closest('.mjf-sec-collapsible');
  if (group && !group.hasAttribute('data-open')) group.querySelector<HTMLElement>('.mjf-sec-head')?.click();
  const row = field.closest<HTMLElement>('.mjf-row') || field;
  row.scrollIntoView?.({ block: 'nearest' });
  const input = field.querySelector<HTMLInputElement>('input:not([type="color"]):not([type="checkbox"]), textarea') || field.querySelector<HTMLElement>('select, button, input');
  input?.focus({ preventScroll: true });
  if (input && 'select' in input) (input as HTMLInputElement).select();
  row.setAttribute('data-shown', '');
  setTimeout(() => row.removeAttribute('data-shown'), 900);
  return true;
}
