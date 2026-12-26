/** The Classes tab of the right panel. */
import type { Editor } from 'grapesjs';
import { getCodeDock } from '../../codeEditor/toggleCodeDock';
import { cmdClasses } from '../../core/contracts';
import { h } from '../../inspector/fields';
import { renameName } from '../../mah/editor/renameName';
import { evMahState } from '../../mah/editor/state';
import { confirm, toast } from '../../workspace/ui/kit';
import { mountComponent } from '../kit';
import { type Shell, evShellReady, getShell } from '../shell';
import ClassesPanel from './ClassesPanel.svelte';
import { keepClass, keptClass, mountClassLight } from './light';
import { deleteClasses } from './model';

type Api = { refresh: () => void; reveal: (name: string) => Promise<void> };

export default function loadClasses(editor: Editor): void {
  mountClassLight(editor);
  const mount = (shell: Shell) => {
    const panel = h('div', { class: 'mjf-tabpanel', 'aria-label': 'Classes' });
    const shown = () => shell.isRightOpen() && shell.getRightTab() === 'classes';
    const remove = async (names: string[]) => {
      const many = names.length > 1;
      if (many && !(await confirm(`Delete ${names.length} unused classes?`, `Nothing in the project names them: ${names.slice(0, 12).map((n) => `.${n}`).join(', ')}${names.length > 12 ? '…' : ''}`, 'Delete them', true))) return;
      const why = await deleteClasses(editor, names);
      if (why) return void toast(why, { kind: 'error' });
      names.includes(keptClass(editor) || '') && keepClass(editor, null);
      toast(many ? `Deleted ${names.length} classes` : `Deleted .${names[0]}`, { kind: 'done', action: 'Undo', onAction: () => editor.UndoManager.undo() });
    };
    const view = mountComponent(ClassesPanel as never, {
      editor,
      open: (path: string, start: number, end: number) => {
        shell.setCodeOpen(true);
        getCodeDock(editor)?.openPlace(path, start, end);
      },
      rename: (name: string, to: string) => renameName(editor, { kind: 'class', name }, to),
      remove,
    } as never, panel);
    const api = view.exports as unknown as Api;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => shown() && api.refresh(), 250);
    };
    shell.addRightTab('classes', 'Classes', panel, () => api.refresh(), { order: 5, onHide: () => keepClass(editor, null) });
    editor.Commands.add(cmdClasses, (_ed: Editor, _s: unknown, { name }: { name?: string } = {}) => {
      shell.setRightOpen(true);
      shell.setRightTab('classes');
      if (name) void api.reveal(name);
    });
    editor.on(`update undo redo ${evMahState}`, soon);
    editor.on('destroy', () => {
      clearTimeout(timer);
      view.destroy();
    });
  };
  const shell = getShell(editor);
  shell ? mount(shell) : editor.once(evShellReady, mount);
}
