import type { Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '../types';
import { cmdCodeDock, cmdGetSource, cmdPreview, evCodeEdits, evCodeMode } from '../core/contracts';
import { createCodeViewsBridge } from '../ui/dock/codeBridge';
import { getLayout } from '../ui/layout';
import { getShell } from '../ui/shell';
import { createCodeDock, CodeDockHandle } from './dock';
import { loadCompat, compatData } from '../compat/data';
import { emailIssues } from '../compat/emailIssues';
import { loadMonaco } from './monacoLoader';
import { mountProblemsPanel } from './problemsPanel';
import { syncSelection } from './selectionSync';
import { compileOpenMahAsync, formatMah, getMahState, loadMahSource, validateMah } from '../mah/editor';
import { onBoard, sayOnlyVariants } from '../mah/editor/boardGuard';
import { projectFiles, renameName } from '../mah/editor/renameName';
import { completionContext } from '../mah/editor/completionContext';
import { evDocRenamed, evEditComponent, evMahState, hostOf } from '../mah/editor/state';
import { componentTarget } from '../mah/include';

export { cmdCodeDock };

/** Fired whenever a stylesheet is opened or closed inside the code dock. */
export const evCodeStylesheet = 'mjml:code:stylesheet';

const docks = new WeakMap<Editor, CodeDockHandle>();
const dockGetters = new WeakMap<Editor, () => CodeDockHandle>();

/** The code dock instance for `editor` (if created). */
export const getCodeDock = (editor: Editor): CodeDockHandle | null => docks.get(editor) ?? null;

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

/** Keyboard shortcut for the code view (keymaster syntax). */
export const CODE_DOCK_KEYS = '⌘+`, ctrl+`';

/** Debounce for canvas → dock sync while the dock is open. */
const CANVAS_SYNC_MS = 300;
/** …and before the email's compatibility is counted again. */
const COMPAT_MS = 900;

export default (editor: Editor, opts: RequiredPluginOptions) => {
  const { Commands } = editor;
  let dock: CodeDockHandle | null = null;

  let selection: ReturnType<typeof syncSelection> | null = null;

  const getDock = () => {
    if (!dock) {
      const layout = getLayout(editor);
      // With the app shell, the code view sits in the left dock alongside standalone side views.
      const shell = getShell(editor);
      const viewsHost = shell ? createCodeViewsBridge(shell.dockHost) : undefined;
      dock = createCodeDock(
        editor,
        {
          width: opts.codeDock?.width,
          side: opts.codeDock?.side ?? 'left',
          tagColorizer: opts.codeDock?.tagColorizer ?? true,
        },
        {
          loadMonaco: () => loadMonaco(opts.codeDock?.cdnUrl),
          componentLinks: {
            resolve: (ref) => {
              const mah = getMahState(editor);
              const path = mah && componentTarget(ref.node, mah.path, hostOf(mah)).path;
              return path && path.startsWith('components/') ? path : undefined;
            },
            open: (path) => editor.trigger(evEditComponent, { ref: path.slice('components/'.length) }),
          },
          files: () => getMahState(editor)?.files ?? {},
          names: {
            path: () => getMahState(editor)?.path,
            files: () => projectFiles(editor),
            rename: (from, to) => renameName(editor, from, to),
            undo: () => void editor.runCommand('core:undo'),
            redo: () => void editor.runCommand('core:redo'),
          },
          onEdits: () => editor.trigger(evCodeEdits),
          readSource: () => Commands.run(cmdGetSource),
          // No file open (an empty project): nothing to compile or check.
          compile: async (src: string) => {
            if (!getMahState(editor)) return { html: '', errors: [] };
            const res = await compileOpenMahAsync(editor, src);
            return { html: res.html, errors: res.errors };
          },
          validate: async (src: string) => (getMahState(editor) ? await validateMah(editor, src) : []),
          completions: () => completionContext(editor),
          format: (src: string) => formatMah(src),
          openDoc: () => getMahState(editor)?.doc ?? null,
          writeSource: (src: string, doc) => {
            const mah = getMahState(editor);
            // Never over another email than the one the code is of.
            if (!mah || mah.doc !== doc) return;
            loadMahSource(editor, { path: mah.path, src, files: mah.files, again: true });
            onBoard(editor) && sayOnlyVariants();
          },
          mountTo: () => shell?.codeHost ?? layout.editorEl,
          maxWidth: () => (shell ? Number.MAX_SAFE_INTEGER : layout.maxDockWidth()),
          onFullscreen: shell
            ? (on) => {
                shell.setCodeFullscreen(on);
                editor.trigger(evCodeMode, on);
              }
            : undefined,
          onFullscreenRequest: shell ? (on) => setCodeMode(editor, on) : undefined,
          onLayout: ({ open, width, side }) => (shell ? shell.showCode(open) : layout.setDockWidth(side, open ? width : 0)),
          // ✕ (and Ctrl/⌘+` inside Monaco) go through the command so the
          // toolbar toggle stays in sync.
          onCloseRequest: () => editor.stopCommand(cmdCodeDock),
          onOpenRequest: () => editor.runCommand(cmdCodeDock),
          emailIssues: () => (compatData() && getMahState(editor) ? emailIssues(editor) : null),
          // Selection sync: code cursor → canvas, reloads → re-highlight.
          onCursorOffset: (offset) => selection?.onCursor(offset),
          onContentReset: () => selection?.refresh(),
          viewsHost,
        },
      );
      selection = syncSelection(editor, dock);
      // Re-measure Monaco whenever any dock moves or resizes.
      const onDockLayout = () => dock?.layout();
      editor.on('mjml:layout', onDockLayout);
      // The code tabs and actions: the first row of the left panel.
      shell?.mountCodeToolbar(dock.toolbar);
      // Its status (sync state, problems, compatibility): the app's bottom
      // bar; the view buttons (Files, Changes, Graph) at the bar's far left.
      shell?.status.code.appendChild(dock.statusBar);
      const views = dock.statusBar.querySelector('.mjml-dock-activity');
      views && shell?.status.views.appendChild(views);
      docks.set(editor, dock);
      const offProblems = shell && mountProblemsPanel(editor, shell, {
        source: () => Commands.run(cmdGetSource) as string,
        validate: (src) => validateMah(editor, src),
        reveal: (path, start, end) => {
          Commands.isActive(cmdCodeDock) || editor.runCommand(cmdCodeDock);
          dock?.openPlace(path, start, end);
        },
      });

      // Keep the dock in step with canvas edits (auto-reload when clean,
      // conflict bar when the code has unsaved edits).
      let timer: ReturnType<typeof setTimeout> | null = null;
      const onCanvasUpdate = () => {
        if (!dock?.isOpen() && !dock?.isViewShown('layers')) return;
        timer && clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          dock?.notifyCanvasChanged();
        }, CANVAS_SYNC_MS);
      };
      editor.on('update', onCanvasUpdate);
      // Another email: its code at once, as soon as it is on the canvas.
      let doc = getMahState(editor)?.doc;
      const onDoc = () => {
        const now = getMahState(editor)?.doc;
        if (now === doc) return;
        doc = now;
        queueMicrotask(() => dock?.notifyCanvasChanged());
      };
      editor.on(evMahState, onDoc);
      const onRenamed = ({ from, to }: { from: string; to: string }) => {
        if (doc === from) doc = to;
        dock?.renameDoc(from, to);
      };
      editor.on(evDocRenamed, onRenamed);
      // The email's compatibility, in the bottom bar with the code open or not.
      let compatTimer: ReturnType<typeof setTimeout> | null = null;
      const onEmail = () => {
        compatTimer && clearTimeout(compatTimer);
        compatTimer = setTimeout(() => {
          compatTimer = null;
          // No email open: nothing to check, no data to load.
          if (!getMahState(editor)) return dock?.paintCompat();
          loadCompat().then(() => dock?.paintCompat(), () => undefined);
        }, COMPAT_MS);
      };
      const emailEvents = `update ${evMahState}`;
      editor.on(emailEvents, onEmail);

      const prevDestroy = dock.destroy.bind(dock);
      dock.destroy = () => {
        timer && clearTimeout(timer);
        editor.off('update', onCanvasUpdate);
        editor.off(evMahState, onDoc);
        editor.off(evDocRenamed, onRenamed);
        compatTimer && clearTimeout(compatTimer);
        editor.off(emailEvents, onEmail);
        editor.off('mjml:layout', onDockLayout);
        offProblems?.();
        viewsHost?.destroy();
        selection?.destroy();
        selection = null;
        prevDestroy();
        docks.delete(editor);
        dock = null;
      };
      editor.on('destroy', () => dock?.destroy());
    }
    return dock;
  };
  dockGetters.set(editor, getDock);

  Commands.add(cmdCodeDock, {
    run() {
      getDock().open();
      selection?.reveal();
    },
    stop() {
      dock?.close();
    },
  });

  // One code view: "view code" commands open the dock.
  const openDock = { run: () => !Commands.isActive(cmdCodeDock) && editor.runCommand(cmdCodeDock) };
  Commands.add('core:open-code', openDock);
  Commands.add('export-template', openDock);

  // Ctrl/⌘+` toggles the code view (outside text inputs — Monaco binds its own).
  const toggle = () => (Commands.isActive(cmdCodeDock) ? editor.stopCommand(cmdCodeDock) : editor.runCommand(cmdCodeDock));
  editor.Keymaps?.add?.('mjml:toggle-code-dock', CODE_DOCK_KEYS, toggle, { prevent: true } as any);

  if (opts.codeDock?.startOpen) {
    // After the shell mounted (also on ready), so it opens as the Code tab.
    editor.onReady(() => setTimeout(() => editor.runCommand(cmdCodeDock)));
  }
};
