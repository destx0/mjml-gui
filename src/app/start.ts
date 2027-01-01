/**
 * Starts the app: its pages, Projects and the address bar. GrapesJS and the
 * .mah editor (`editor.ts`) come when an email opens, in this same object.
 */
import type { Editor } from 'grapesjs';
import { lazy } from '../core/lazy';
import { canWarm } from '../core/warm';
import type { PluginOptions } from '../types';
import { type WorkspaceApp, startWorkspace } from '../workspace/start';
import { createAppEditor, isAppOnly } from './appEditor';
import loadPages, { applyAppearance } from './pages';

export type OpenEditor = (editor: Editor, app: WorkspaceApp, options: PluginOptions) => Promise<void>;

export interface StartOptions extends PluginOptions {
  container: HTMLElement;
  /** The chunk with the email editor in it. */
  loadEditor: () => Promise<{ openEditor: OpenEditor }>;
}

export function startApp({ container, loadEditor, ...options }: StartOptions): Editor {
  // One of the email's own commands, from a page: the email first.
  const editor = createAppEditor(container, async (id, opts) => {
    await app.session.showCanvas();
    return isAppOnly(editor) ? undefined : editor.runCommand(id, opts as never);
  });
  applyAppearance(options.theme);
  loadPages(editor);
  const open = lazy(async () => (await loadEditor()).openEditor(editor, app, options));
  canWarm('editor', loadEditor);
  const app = startWorkspace(editor, { loadEditor: open });
  return editor;
}
