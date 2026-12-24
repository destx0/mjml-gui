/**
 * The right panel's "Inspector" tab: Chrome's Elements and Styles on the
 * canvas itself (`canvas.ts`, loaded the first time the tab is shown).
 */
import type { Editor } from 'grapesjs';
import { cmdInspectPick } from '../../../core/contracts';
import { lazy } from '../../../core/lazy';
import { h } from '../../../inspector/fields';
import { uiIcon } from '../../../icons';
import { type Shell, evShellReady, getShell } from '../../../ui/shell';
import type { CanvasInspector } from './canvas';

const load = lazy(() => import('./canvas'));

export default function loadInspectorTab(editor: Editor) {
  const mount = (shell: Shell) => {
    const panel = h('div', { class: 'mjf-tabpanel mah-insp', 'aria-label': 'Inspector' });
    let inspector: CanvasInspector | null = null;
    let shown = false;
    let gone = false;
    let picking = false;
    const arrow = h('button', { type: 'button', class: 'mjf-tabs-act', 'aria-label': 'Pick an element to inspect', title: 'Pick an element on the canvas to inspect (Ctrl+Shift+C)', 'aria-pressed': 'false' }, uiIcon('inspect'));
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setPicking(false);
    };
    /** On: the next click on the canvas picks what is under it. */
    const setPicking = (on: boolean) => {
      if (on === picking) return;
      picking = on;
      arrow.setAttribute('aria-pressed', String(on));
      const keys = [document, editor.Canvas.getDocument()];
      keys.forEach((d) => d?.[on ? 'addEventListener' : 'removeEventListener']('keydown', onKey as EventListener, true));
      inspector?.pick(on);
      if (!on) return;
      shell.setRightOpen(true);
      shell.setRightTab('inspector');
    };
    arrow.addEventListener('click', () => setPicking(!picking));
    shell.addRightAction(arrow);
    editor.Commands.add(cmdInspectPick, () => setPicking(!picking));
    const show = async () => {
      shown = true;
      const { createCanvasInspector } = await load();
      if (gone || !shown) return;
      inspector ??= createCanvasInspector(editor, panel, () => setPicking(false));
      inspector.start();
      inspector.pick(picking);
    };
    const hide = () => {
      shown = false;
      setPicking(false);
      inspector?.stop();
    };
    shell.addRightTab('inspector', 'Inspector', panel, () => void show(), { order: 4, onHide: hide, followsSelection: true });
    editor.on('destroy', () => {
      gone = true;
      setPicking(false);
      inspector?.dispose();
    });
  };
  editor.onReady(() => {
    const shell = getShell(editor);
    shell ? mount(shell) : editor.once(evShellReady, mount);
  });
}
