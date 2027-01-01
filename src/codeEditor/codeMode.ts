/** Which code view an editor has, and whether the code fills the page: light, so every page can ask. */
import type { Editor } from 'grapesjs';
import { cmdCodeDock, cmdPreview } from '../core/contracts';
import type { CodeDockHandle } from './dockTypes';

export { cmdCodeDock };

/** Fired whenever a stylesheet is opened or closed inside the code dock. */
export const evCodeStylesheet = 'mjml:code:stylesheet';

const docks = new WeakMap<Editor, CodeDockHandle>();
const dockGetters = new WeakMap<Editor, () => CodeDockHandle>();

/** The code dock instance for `editor` (if created). */
export const getCodeDock = (editor: Editor): CodeDockHandle | null => docks.get(editor) ?? null;

/** The code view makes and removes itself; who asks for it needn't load it. */
export const provideCodeDock = (editor: Editor, get: () => CodeDockHandle) => void dockGetters.set(editor, get);
export const setCodeDock = (editor: Editor, dock: CodeDockHandle | null) => void (dock ? docks.set(editor, dock) : docks.delete(editor));

/** Ensure the code dock exists and return it (without opening if not yet open). */
export const ensureCodeDock = (editor: Editor): CodeDockHandle | null => dockGetters.get(editor)?.() ?? null;

/** Editors whose code sidebar was hidden before the code took the page. */
const wasHidden = new WeakSet<Editor>();

/** The code fills the page and the canvas is out of sight. */
export const isCodeMode = (editor: Editor) => !!getCodeDock(editor)?.isFullscreen();

/**
 * Code over the whole page, or back to the canvas with the sidebar as it was.
 * Edits that aren't applied keep the sidebar open, so they stay in sight.
 */
export function setCodeMode(editor: Editor, on: boolean) {
  const { Commands } = editor;
  if (on === isCodeMode(editor)) return;
  if (on) {
    [cmdPreview, 'core:canvas-move'].forEach((id) => Commands.isActive(id) && editor.stopCommand(id));
    // Text being typed on the canvas goes into the email first.
    void (editor.getEditing?.() as any)?.view?.disableEditing?.();
    const hidden = !Commands.isActive(cmdCodeDock);
    wasHidden[hidden ? 'add' : 'delete'](editor);
    const dock = ensureCodeDock(editor);
    // Over the canvas before it opens: beside it, it would take the canvas's room first.
    dock?.setFullscreen(true);
    hidden && editor.runCommand(cmdCodeDock);
    // Out of the canvas's frame first: Firefox keeps the keys there otherwise.
    if (document.activeElement?.tagName === 'IFRAME') {
      (document.activeElement as HTMLElement).blur();
      window.focus();
    }
    dock?.focus();
    return;
  }
  const dock = getCodeDock(editor)!;
  // Closing it ends full screen too, without a sidebar in between.
  if (wasHidden.has(editor) && !dock.hasEdits()) editor.stopCommand(cmdCodeDock);
  dock.setFullscreen(false);
  // The canvas has the keys again (select, delete, Space+Tab).
  editor.Canvas.getWindow?.()?.focus();
}
