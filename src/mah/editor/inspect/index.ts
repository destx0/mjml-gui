/**
 * The right panel's "Inspector" tab: Chrome's Elements and Styles on the
 * canvas itself (`canvas.ts`, loaded the first time the tab is shown).
 */
import type { Editor } from 'grapesjs';
import { lazy } from '../../../core/lazy';
import { h } from '../../../inspector/fields';
import { type Shell, evShellReady, getShell } from '../../../ui/shell';
import type { CanvasInspector } from './canvas';

const load = lazy(() => import('./canvas'));

export default function loadInspectorTab(editor: Editor) {
  const mount = (shell: Shell) => {
    const panel = h('div', { class: 'mjf-tabpanel mah-insp', 'aria-label': 'Inspector' });
    let inspector: CanvasInspector | null = null;
    let shown = false;
    let gone = false;
    const show = async () => {
      shown = true;
      const { createCanvasInspector } = await load();
      if (gone || !shown) return;
      inspector ??= createCanvasInspector(editor, panel);
      inspector.start();
    };
    const hide = () => {
      shown = false;
      inspector?.stop();
    };
    shell.addRightTab('inspector', 'Inspector', panel, () => void show(), { order: 4, onHide: hide, followsSelection: true });
    editor.on('destroy', () => {
      gone = true;
      inspector?.dispose();
    });
  };
  editor.onReady(() => {
    const shell = getShell(editor);
    shell ? mount(shell) : editor.once(evShellReady, mount);
  });
}
