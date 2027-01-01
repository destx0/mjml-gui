/**
 * Layout runtime registry: captures current editor & Studio layouts, applies
 * any built-in or saved layout (clamping widths so canvas keeps >= 320 px),
 * provides Undo toasts on apply, and handles `.mahlayout.json` export/import.
 */
import type { Editor } from 'grapesjs';
import { isCodeMode, setCodeMode } from '../codeEditor/codeMode';
import { cmdPreview } from '../core/contracts';
import { pickFiles } from '../core/pickFiles';
import { getDockHost } from '../ui/dock/host';
import { isAppOnly } from '../app/appEditor';
import { saveLayout, setLayoutWorkspace } from '../ui/dock/store';
import { getLayout } from '../ui/layout';
import { evShellReady, getShell } from '../ui/shellRef';
import { toast, undoToast } from '../workspace/ui/kit';
import {
  type EditorLayoutSnapshot,
  type Layout,
  type LayoutPayload,
  type StudioLayoutSnapshot,
  clampLayoutWidths,
  exportLayoutJson,
  layoutFileName,
} from './model';
import {
  getActiveLayoutId,
  getLayoutById,
  importCustomLayout,
  markSessionLayoutOverride,
  setActiveLayoutId,
} from './store';

/** Hook registered by the currently active Studio instance so layouts can capture & apply Studio panes. */
export interface StudioLayoutAdapter {
  capture(): StudioLayoutSnapshot;
  apply(snap: StudioLayoutSnapshot): void;
}

let activeEditor: Editor | null = null;
let activeWorkspaceKey: string | null = null;
let studioAdapter: StudioLayoutAdapter | null = null;

export function bindLayoutEditor(editor: Editor | null): void {
  activeEditor = editor;
  if (editor && activeWorkspaceKey) getDockHost(editor)?.setWorkspaceKey(activeWorkspaceKey);
}

/** Layouts are kept per workspace: the docks go to the one of `key`. */
export function setLayoutWorkspaceKey(key: string | null): void {
  activeWorkspaceKey = key;
  setLayoutWorkspace(key);
  if (activeEditor) getDockHost(activeEditor)?.setWorkspaceKey(key);
}

/** Register the active Studio instance's layout adapter; returns an unregister callback. */
export function registerStudioLayoutAdapter(adapter: StudioLayoutAdapter): () => void {
  studioAdapter = adapter;
  return () => {
    if (studioAdapter === adapter) studioAdapter = null;
  };
}

function viewportWidth(): number {
  if (typeof window !== 'undefined' && Number.isFinite(window.innerWidth) && window.innerWidth > 0) {
    return window.innerWidth;
  }
  return 1600;
}

/** Applied before the editor was there: it opens with this one. */
const waiting = new WeakMap<Editor, EditorLayoutSnapshot>();

/** Capture current editor pane state; none before the editor is there. */
export function captureEditorLayout(editor: Editor | null = activeEditor): EditorLayoutSnapshot | undefined {
  if (!editor) return undefined;
  if (isAppOnly(editor)) return waiting.get(editor);
  const shell = getShell(editor);
  const layout = getLayout(editor);
  const previewOn = !!editor.Commands?.isActive?.(cmdPreview);
  const mode = previewOn ? 'preview' : isCodeMode(editor) ? 'code' : 'canvas';
  // Where every panel is, each rail's edge and the sizes: as saved, not as a narrow window shows them.
  const dock = getDockHost(editor)?.captureState();
  // Over the canvas the code has no width of its own.
  const codeWidth = shell?.isCodeOpen() && mode !== 'code' ? layout.getLeftWidth() : undefined;
  return {
    mode,
    leftOpen: shell ? shell.isCodeOpen() : false,
    leftWidth: codeWidth,
    rightOpen: dock ? dock.right.open : true,
    rightWidth: dock?.right.open ? dock.right.size : undefined,
    rightTab: shell?.getRightTab() || 'design',
    ...(dock ? { dock } : {}),
  };
}

/** Capture the combined current editor + Studio layout snapshot. */
export function captureCurrentLayout(editor: Editor | null = activeEditor): LayoutPayload {
  const edSnap = captureEditorLayout(editor);
  const stSnap = studioAdapter?.capture();
  return {
    ...(edSnap ? { editor: edSnap } : {}),
    ...(stSnap ? { studio: stSnap } : {}),
    ...(stSnap
      ? {
          placement: {
            ...(stSnap.clientsPlace ? { clientsPlace: stSnap.clientsPlace } : {}),
            ...(stSnap.drawerRail ? { drawerRail: stSnap.drawerRail } : {}),
          },
        }
      : {}),
  };
}

/** Apply an editor layout snapshot directly (no toast). */
export function applyEditorSnapshot(editor: Editor | null, snap: EditorLayoutSnapshot | undefined): void {
  if (!editor || !snap) return;
  if (isAppOnly(editor)) {
    const first = !waiting.has(editor);
    waiting.set(editor, snap);
    if (snap.dock) saveLayout('editor', activeWorkspaceKey, snap.dock);
    // Once its docks are up, and the code view after them.
    if (first) editor.once(evShellReady, () => setTimeout(() => applyEditorSnapshot(editor, waiting.get(editor))));
    return;
  }
  const shell = getShell(editor);
  const layout = getLayout(editor);

  // First, so the code that opens after it finds the docks it has to fit beside.
  const host = getDockHost(editor);
  if (snap.dock && host) host.applyState(snap.dock);
  else if (snap.dock) saveLayout('editor', activeWorkspaceKey, snap.dock);

  // Mode: canvas | code | preview
  const previewActive = !!editor.Commands?.isActive?.(cmdPreview);
  if (snap.mode === 'preview') {
    if (isCodeMode(editor)) setCodeMode(editor, false);
    if (!previewActive) editor.runCommand(cmdPreview);
  } else {
    if (previewActive) editor.stopCommand(cmdPreview);
    if (snap.mode === 'code') {
      setCodeMode(editor, true);
    } else if (snap.mode === 'canvas') {
      if (isCodeMode(editor)) setCodeMode(editor, false);
    }
  }

  if (shell) {
    if (snap.mode !== 'code') {
      shell.setCodeOpen(snap.leftOpen);
    }
    if (snap.leftOpen && typeof snap.leftWidth === 'number') {
      shell.setCodeWidth(snap.leftWidth);
    }
    if (!snap.dock) {
      // Saved before there were docks.
      if (snap.rightTab) shell.setRightTab(snap.rightTab);
      if (typeof snap.rightWidth === 'number') host?.setSideSize('right', snap.rightWidth);
      shell.setRightOpen(snap.rightOpen);
    }
    shell.fitBesideCode();
  }
  layout.refresh();
}

/** Apply a raw layout payload (used for undo restoration too). */
export function applyLayoutPayload(payload: LayoutPayload, editor: Editor | null = activeEditor): void {
  const clamped = clampLayoutWidths({ v: 1, id: '_tmp', name: '_tmp', ...payload }, viewportWidth());
  // The docks fit themselves to the window, and keep the sizes for a wider one.
  const dock = payload.editor?.dock;
  applyEditorSnapshot(editor, clamped.editor && dock ? { ...clamped.editor, dock } : clamped.editor);
  if (clamped.studio) {
    if (clamped.studio.dock) saveLayout('studio', activeWorkspaceKey, clamped.studio.dock);
    studioAdapter?.apply(clamped.studio);
  }
}

export interface ApplyLayoutOptions {
  /** Skip the Undo toast (e.g. when auto-applying a workspace's default layout). */
  silent?: boolean;
  editor?: Editor | null;
}

/**
 * Apply a built-in or custom layout by id.
 * Captures the previous state first and shows an Undo toast (`Layout: <name>`)
 * that restores the exact previous layout snapshot.
 */
export function applyLayoutById(id: string, opts: ApplyLayoutOptions = {}): boolean {
  const found = getLayoutById(id);
  if (!found) return false;

  const ed = opts.editor !== undefined ? opts.editor : activeEditor;
  const beforePayload = captureCurrentLayout(ed);
  const beforeActiveId = getActiveLayoutId();

  markSessionLayoutOverride(true);
  applyLayoutPayload(found, ed);
  setActiveLayoutId(found.id);

  if (!opts.silent) {
    undoToast(`Layout: ${found.name}`, () => {
      applyLayoutPayload(beforePayload, ed);
      setActiveLayoutId(beforeActiveId);
    });
  }
  return true;
}

/** Trigger an offline download of `<name>.mahlayout.json`. */
export function downloadLayout(layout: Layout): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  const blob = new Blob([exportLayoutJson(layout)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = layoutFileName(layout.name);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Exported layout “${layout.name}”`, { kind: 'done' });
}

/** Open a file picker to import a `.mahlayout.json` file. */
export function pickAndImportLayout(onImported?: (layout: Layout) => void): void {
  pickFiles({ accept: '.json,.mahlayout.json,application/json', multiple: false }, async (files) => {
    const file = files[0];
    if (!file) return;
    const text = await file.text();
    const res = importCustomLayout(text);
    if ('error' in res) {
      toast(`Couldn't import layout: ${res.error}`, { kind: 'error' });
      return;
    }
    toast(`Imported layout “${res.layout.name}”`, { kind: 'done' });
    onImported?.(res.layout);
  });
}
