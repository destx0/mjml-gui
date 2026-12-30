/** The Design panel's section about the inbox over the canvas (view/Panel.svelte keeps it up to date, without drawing the panel again). */
import type { Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { CLS, h } from '../inspector/fields';
import { mountComponent } from '../ui/kit/mount';
import { evClientFindings, evClientPreview, getClientDrawing } from '.';
import Panel from './view/Panel.svelte';

export function clientPreviewSection(editor: Editor): HTMLElement | null {
  const drawing = getClientDrawing(editor);
  if (!drawing) return null;
  const sec = h('section', { class: `${CLS}-sec` });
  const title = h('span', { class: `${CLS}-sec-title`, title: 'The email as this inbox draws it (Hyper Elements client models). Pick another inbox in the status bar; Edit returns to the canvas.' });
  const head = h('div', { class: `${CLS}-sec-head` });
  const body = h('div', { class: `${CLS}-sec-body` });
  head.append(title);
  sec.append(head, body);
  const view = mountComponent(Panel, { drawing }, body);

  const paint = () => {
    title.innerHTML = `${uiIcon('mail')}<span></span>`;
    title.lastElementChild!.textContent = drawing.variant.name;
  };
  const events = `${evClientPreview} ${evClientFindings}`;
  // The panel throws its sections away when it is drawn again.
  const onChange = () => {
    if (sec.isConnected) return paint();
    editor.off(events, onChange);
    view.destroy();
  };
  editor.on(events, onChange);
  paint();
  return sec;
}
