/** The email editor: GrapesJS, the .mah plugin and what the workspace puts around them. Loaded when an email opens. */
import grapesjs from 'grapesjs';
import plugin from '..';
import { evShellReady, getShell } from '../ui/shellRef';
import { mountEditorParts } from '../workspace/editorParts';
import { handOver } from './appEditor';
import type { OpenEditor } from './start';

export const openEditor: OpenEditor = (editor, app, options) =>
  new Promise((done) => {
    grapesjs.init({
      into: editor,
      onModules: handOver,
      height: '100%',
      noticeOnUnload: false,
      container: editor.getContainer() as HTMLElement,
      plugins: [(ed) => plugin(ed, options)],
    });
    const mount = () => {
      mountEditorParts(editor, app, getShell(editor)!);
      done();
    };
    editor.onReady(() => (getShell(editor) ? mount() : editor.once(evShellReady, mount)));
  });
