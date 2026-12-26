/** To a setting of the selected block: the Design panel opens, its group too, and the field has the cursor. */
import type { Editor } from 'grapesjs';
import { getShell } from './shell';

const fieldIn = (attr: string) =>
  Array.from(document.querySelectorAll<HTMLElement>('.mjf-panel [data-attr]')).find((f) => f.dataset.attr === attr);

/** Resolves with whether there was such a field. `focus: false`: it is only shown, the keys stay with the block. */
export async function showField(editor: Editor, attr: string, { focus = true }: { focus?: boolean } = {}): Promise<boolean> {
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
  row.setAttribute('data-shown', '');
  row.scrollIntoView?.({ block: 'nearest' });
  setTimeout(() => row.removeAttribute('data-shown'), 900);
  if (!focus) return true;
  const input = field.querySelector<HTMLInputElement>('input:not([type="color"]):not([type="checkbox"]), textarea') || field.querySelector<HTMLElement>('select, button, input');
  input?.focus({ preventScroll: true });
  if (input && 'select' in input) (input as HTMLInputElement).select();
  return true;
}
