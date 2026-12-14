import type { Editor } from 'grapesjs';
import { RequiredPluginOptions } from '..';
import { cmdExportMjml, cmdGetMjml } from '../commands';
import { mjmlConvert } from '../components/utils';
import { getLayout } from '../ui/layout';
import { getShell } from '../ui/shell';
import { createCodeDock, CodeDockHandle } from './dock';
import { loadMonaco } from './monacoLoader';
import { syncSelection } from './selectionSync';
import { COMPONENT_TAG } from '../library/context';
import { stripEditorComments } from '../compactHtml';
import { formatMjml } from './mjmlLanguage';
import { compileOpenMahAsync, formatMah, getMahState, isMahActive, loadMahSource, mahErrors } from '../mah/editor';
import { hostOf } from '../mah/editor/state';
import { componentTarget } from '../mah/include';
import { evEditComponent } from '../components/LinkedComponent';

/** App tags on top of MJML: expanded before compiling, never "unknown". */
const CUSTOM_TAGS = new Set([COMPONENT_TAG]);

export const cmdCodeDock = 'mjml-code-dock';

/** Fired whenever a stylesheet is opened or closed inside the code dock. */
export const evCodeStylesheet = 'mjml:code:stylesheet';

const docks = new WeakMap<Editor, CodeDockHandle>();
const dockGetters = new WeakMap<Editor, () => CodeDockHandle>();

/** The code dock instance for `editor` (if created). */
export const getCodeDock = (editor: Editor): CodeDockHandle | null => docks.get(editor) ?? null;

/** Ensure the code dock exists and return it (without opening if not yet open). */
export const ensureCodeDock = (editor: Editor): CodeDockHandle | null => dockGetters.get(editor)?.() ?? null;

/** Keyboard shortcut for the code view (keymaster syntax). */
export const CODE_DOCK_KEYS = '⌘+`, ctrl+`';

/** Debounce for canvas → dock sync while the dock is open. */
const CANVAS_SYNC_MS = 300;

export default (editor: Editor, opts: RequiredPluginOptions) => {
  const { Commands } = editor;
  let dock: CodeDockHandle | null = null;

  let selection: ReturnType<typeof syncSelection> | null = null;

  const getDock = () => {
    if (!dock) {
      const layout = getLayout(editor);
      // With the app shell, the code view is the left panel's Code tab.
      const shell = getShell(editor);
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
              const mah = isMahActive(editor) ? getMahState(editor) : null;
              const path = mah && componentTarget(ref.node, mah.path, hostOf(mah)).path;
              return path && path.startsWith('components/') ? path : undefined;
            },
            open: (path) => editor.trigger(evEditComponent, { ref: path.slice('components/'.length) }),
          },
          readMjml: () => Commands.run(cmdGetMjml),
          compileMjml: async (mjml: string) => {
            if (isMahActive(editor)) {
              const res = await compileOpenMahAsync(editor, mjml);
              return { html: res.html, errors: res.errors };
            }
            const result = await mjmlConvert(opts.mjmlParser, mjml, opts.fonts ?? {}, {}, editor);
            return { html: stripEditorComments(result?.html ?? ''), errors: result?.errors ?? [] };
          },
          // Live checks: no library expansion, so validator lines match the code.
          validateMjml: async (mjml: string) =>
            isMahActive(editor)
              ? mahErrors((await compileOpenMahAsync(editor, mjml)).diagnostics)
              : (await mjmlConvert(opts.mjmlParser, mjml, opts.fonts ?? {}, { library: false, validationLevel: 'soft' }, editor))?.errors ?? [],
          isCustomTag: (tag: string) => CUSTOM_TAGS.has(tag),
          format: (src: string) => (isMahActive(editor) ? formatMah(src) : formatMjml(src)),
          dialect: () => (isMahActive(editor) ? 'mah' : 'mjml'),
          writeMjml: (mjml: string) => {
            const mah = getMahState(editor);
            if (mah) return loadMahSource(editor, { path: mah.path, src: mjml, files: mah.files });
            editor.Components.getWrapper()?.set('content', '');
            editor.setComponents(mjml.trim());
          },
          mountTo: () => shell?.codeHost ?? layout.editorEl,
          maxWidth: () => (shell ? Number.MAX_SAFE_INTEGER : layout.maxDockWidth()),
          onFullscreen: shell ? (on) => shell.setCodeFullscreen(on) : undefined,
          onLayout: ({ open, width, side }) => (shell ? shell.showCode(open) : layout.setDockWidth(side, open ? width : 0)),
          // ✕ (and Ctrl/⌘+` inside Monaco) go through the command so the
          // toolbar toggle stays in sync.
          onCloseRequest: () => editor.stopCommand(cmdCodeDock),
          // Selection sync: code cursor → canvas, reloads → re-highlight.
          onCursorOffset: (offset) => selection?.onCursor(offset),
          onContentReset: () => selection?.refresh(),
        },
      );
      selection = syncSelection(editor, dock);
      // The code tabs and actions: the first row of the left panel.
      shell?.mountCodeToolbar(dock.toolbar);
      // Its status (views, sync state, problems): the app's bottom bar.
      shell?.status.code.appendChild(dock.statusBar);
      docks.set(editor, dock);

      // Keep the dock in step with canvas edits (auto-reload when clean,
      // conflict bar when the code has unsaved edits).
      let timer: ReturnType<typeof setTimeout> | null = null;
      const onCanvasUpdate = () => {
        if (!dock?.isOpen()) return;
        timer && clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          dock?.notifyCanvasChanged();
        }, CANVAS_SYNC_MS);
      };
      editor.on('update', onCanvasUpdate);

      const prevDestroy = dock.destroy.bind(dock);
      dock.destroy = () => {
        timer && clearTimeout(timer);
        editor.off('update', onCanvasUpdate);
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
  Commands.add(opts.overwriteExport ? 'export-template' : cmdExportMjml, openDock);

  // Ctrl/⌘+` toggles the code view (outside text inputs — Monaco binds its own).
  const toggle = () => (Commands.isActive(cmdCodeDock) ? editor.stopCommand(cmdCodeDock) : editor.runCommand(cmdCodeDock));
  editor.Keymaps?.add?.('mjml:toggle-code-dock', CODE_DOCK_KEYS, toggle, { prevent: true } as any);

  if (opts.codeDock?.startOpen) {
    // After the shell mounted (also on ready), so it opens as the Code tab.
    editor.onReady(() => setTimeout(() => editor.runCommand(cmdCodeDock)));
  }
};
