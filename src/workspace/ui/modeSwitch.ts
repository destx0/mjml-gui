/**
 * Canvas | Code in the top bar: the canvas with its panels, or the code over
 * the whole page. The same switch as Space+Tab (`code.full` in the palette).
 */
import type { Editor } from 'grapesjs';
import { isCodeMode, setCodeMode } from '../../codeEditor/toggleCodeDock';
import { evCodeMode } from '../../core/contracts';
import { commandInfo } from '../../palette/catalog';
import { chordText, keysFor, onKeys } from '../../palette/keys';
import { el, W } from './kit';

export function modeSwitch(editor: Editor): HTMLElement {
  const root = el('div', { class: `${W}-mode`, role: 'radiogroup', 'aria-label': 'Canvas or code' });
  const modes = [
    { code: false, label: 'Canvas', title: 'Show the canvas' },
    { code: true, label: 'Code', title: 'Code on the whole page, canvas hidden' },
  ].map((m) => {
    const btn = el('button', { type: 'button', role: 'radio' }, m.label) as HTMLButtonElement;
    btn.addEventListener('click', () => setCodeMode(editor, m.code));
    root.append(btn);
    return { ...m, btn };
  });
  const paint = () => {
    const on = isCodeMode(editor);
    const keys = chordText(keysFor('code.full', commandInfo('code.full')?.keys)[0] || '');
    modes.forEach(({ btn, code, title }) => {
      btn.setAttribute('aria-checked', String(code === on));
      btn.title = keys ? `${title} (${keys})` : title;
    });
  };
  editor.on(evCodeMode, paint);
  editor.on('destroy', onKeys(paint));
  paint();
  return root;
}
