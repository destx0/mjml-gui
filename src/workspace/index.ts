/** The workspace on an editor that is already there (the app itself: `app/start.ts`). */
import type { Editor } from 'grapesjs';
import { Shell, evShellReady, getShell } from '../ui/shellRef';
import { mountEditorParts } from './editorParts';
import { type WorkspaceOptions, startWorkspace } from './start';

export type WorkspacePluginOptions = WorkspaceOptions;

export default function workspacePlugin(editor: Editor, opts: WorkspacePluginOptions = {}) {
  if (typeof document === 'undefined') return;
  editor.onReady(() => {
    const app = startWorkspace(editor, opts);
    const mount = (shell: Shell) => mountEditorParts(editor, app, shell);
    const shell = getShell(editor);
    shell ? mount(shell) : editor.once(evShellReady, mount);
  });
}
