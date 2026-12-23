/**
 * Canvas | Code | Preview in the top bar: the canvas with its panels, the code
 * over the whole page (the same switch as Space+Tab, `code.full` in the
 * palette), or the email alone with its test data.
 */
import type { Editor } from 'grapesjs';
import { isCodeMode, setCodeMode } from '../../codeEditor/toggleCodeDock';
import { cmdPreview, evCodeMode, evPreview } from '../../core/contracts';
import { commandInfo } from '../../palette/catalog';
import { chordText, keysFor, onKeys } from '../../palette/keys';
import { el, W } from './kit';

type Mode = 'canvas' | 'code' | 'preview';

const isPreview = (editor: Editor) => editor.Commands.isActive(cmdPreview);

function setMode(editor: Editor, mode: Mode) {
  if (mode === 'preview') return void (isPreview(editor) || editor.runCommand(cmdPreview));
  isPreview(editor) && editor.stopCommand(cmdPreview);
  setCodeMode(editor, mode === 'code');
}

export function modeSwitch(editor: Editor): HTMLElement {
  const root = el('div', { class: `${W}-mode`, role: 'radiogroup', 'aria-label': 'Canvas, code or preview' });
  const modes = (
    [
      { mode: 'canvas', label: 'Canvas', title: 'Show the canvas', key: 'code.full' },
      { mode: 'code', label: 'Code', title: 'Code on the whole page, canvas hidden', key: 'code.full' },
      { mode: 'preview', label: 'Preview', title: 'The email alone, with its test data', key: 'view.preview' },
    ] as const
  ).map((m) => {
    const btn = el('button', { type: 'button', role: 'radio' }, m.label) as HTMLButtonElement;
    btn.addEventListener('click', () => setMode(editor, m.mode));
    root.append(btn);
    return { ...m, btn };
  });
  let preview = isPreview(editor);
  const paint = () => {
    const now: Mode = preview ? 'preview' : isCodeMode(editor) ? 'code' : 'canvas';
    modes.forEach(({ btn, mode, title, key }) => {
      const keys = chordText(keysFor(key, commandInfo(key)?.keys)[0] || '');
      btn.setAttribute('aria-checked', String(mode === now));
      btn.title = keys ? `${title} (${keys})` : title;
    });
  };
  editor.on(evCodeMode, paint);
  // Sent as it turns: the command itself still counts as running then.
  editor.on(evPreview, (on: boolean) => ((preview = on), paint()));
  editor.on('destroy', onKeys(paint));
  paint();
  return root;
}
