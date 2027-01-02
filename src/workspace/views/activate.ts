/**
 * Unified multi-view & workspace controller (`activate(viewId)`).
 *
 * Switches views one at a time, in a queue of its own, and coordinates
 * `.mah` parking, multi-instance Studio pooling, multi-folder handle switching,
 * workspace default layouts, URL sync via `replaceState`, and tab/workspace CRUD.
 */
import type { Editor } from 'grapesjs';
import { getCodeDock, isCodeMode, setCodeMode } from '../../codeEditor/codeMode';
import { leaveCompatGuide, isCompatGuideOpen, type GuidePlace } from '../../compat/guideState';
import {
  cmdCompatGuide,
  cmdFinalTouch,
  cmdForensics,
  cmdPngFixer,
  cmdPreview,
  cmdReleases,
  cmdReviewPage,
  cmdSendPanel,
  cmdSettings,
  cmdStudio,
  evCodeMode,
  evCompatGuide,
  evFinalTouch,
  evForensics,
  evPngFixer,
  evPreview,
  evReleases,
  evReviewPage,
  evSendPanel,
  evStudio,
} from '../../core/contracts';
import { applyLayoutById, bindLayoutEditor, setLayoutWorkspaceKey } from '../../layouts/registry';
import { getMahState } from '../../mah/editor/state';
import { parseRoute, routePath } from '../router';
import { type OpenFile, type Session, evState } from '../session';
import type { Home } from '../ui/home';
import { confirm, prompt, toast, undoToast } from '../ui/kit';
import { LIBRARY_ID } from '../workspace';
import { canPickFolder, pickFolder } from '../ui/folderPicker';
import { ensureFolderAccess, findFolderHandleId, getFolderHandle, registerFolderHandle } from './handles';
import { routeToTarget, targetToRoute } from './routeMap';
import type { ViewController, ViewDirtyInfo } from './types';
export type { ViewController, ViewDirtyInfo } from './types';
import {
  type ClosedViewSnapshot,
  type DeletedWorkspaceSnapshot,
  type View,
  type ViewMode,
  type ViewTarget,
  type WorkspaceColor,
  type WorkspaceSet,
  activateView as activateViewState,
  activeSet,
  activeView,
  baseViewLabel,
  closeOtherViews,
  closeView as closeViewState,
  closeViewsToRight,
  createWorkspaceSet,
  deleteWorkspaceSet,
  displayViewLabel,
  duplicateWorkspaceSet,
  findView,
  moveViewToSet,
  mruViews,
  openView as openViewState,
  recolorWorkspaceSet,
  renameView as renameViewState,
  renameWorkspaceSet,
  reorderViews,
  reopenClosedView,
  restoreWorkspaceSet,
  setWorkspaceDefaultLayout,
  switchWorkspaceSet,
  targetKey,
  togglePinView,
  updateView,
} from './model';
import { readViewsPrefs } from './prefs';
import { createViewsStore } from './store';
import { getStudioPool } from './studioPool';

export interface ViewControllerDeps {
  editor: Editor;
  session: Session;
  home: Home;
  /** Optional: prompt/open file dialog in the current project. */
  onOpenEmailPicker?: (anchor?: HTMLElement) => void;
  /** Optional: create a new email in the current project. */
  onNewEmail?: () => Promise<void> | void;
}

const DRAFTS_KEY = 'mahmail.code.drafts';

function hasStoredCodeDraft(project: string, file: { kind: 'email' | 'component'; name: string } | undefined): boolean {
  if (!file) return false;
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(DRAFTS_KEY) || '[]');
    if (!Array.isArray(raw)) return false;
    const suffix = `/${project}/${file.kind === 'email' ? 'emails' : 'components'}/${file.name}`;
    return raw.some((entry) => typeof entry?.[0] === 'string' && entry[0].endsWith(suffix));
  } catch {
    return false;
  }
}

export function createViewController({ editor, session, home, onOpenEmailPicker, onNewEmail }: ViewControllerDeps): ViewController {
  bindLayoutEditor(editor);

  const initialRoute = typeof location !== 'undefined' ? parseRoute(location.pathname, location.search) : { view: 'home' as const };
  const prefs = readViewsPrefs();
  const initialTarget = routeToTarget(initialRoute) ?? undefined;
  const store = createViewsStore({
    fallbackTarget: initialTarget,
    persist: prefs.restoreOnStart,
    onReload: (s) => setLayoutWorkspaceKey(activeSet(s).id),
  });

  const studioPool = getStudioPool(editor);
  let activating = 0;
  /** The tab asked for couldn't be shown. */
  let astray = false;
  let activeRootId: string | undefined;
  const rootIds = new WeakMap<object, Promise<string>>();

  setLayoutWorkspaceKey(activeSet(store.get()).id);

  const currentEditorMode = (): ViewMode => {
    if (editor.Commands.isActive(cmdPreview)) return 'preview';
    return isCodeMode(editor) ? 'code' : 'canvas';
  };

  const setEditorMode = (mode: ViewMode) => {
    if (mode === 'preview') {
      if (!editor.Commands.isActive(cmdPreview)) editor.runCommand(cmdPreview);
      return;
    }
    if (editor.Commands.isActive(cmdPreview)) editor.stopCommand(cmdPreview);
    setCodeMode(editor, mode === 'code');
  };

  const isOverlayActive = () =>
    isCompatGuideOpen() ||
    [cmdStudio, cmdPngFixer, cmdForensics, cmdFinalTouch, cmdReviewPage, cmdSendPanel, cmdSettings, cmdReleases].some((c) => editor.Commands.isActive(c));

  const syncUrlForView = (view: View) => {
    if (typeof history === 'undefined' || typeof location === 'undefined') return;
    // Its address says more than its tab: which review, and where in it.
    if (view.target.kind === 'review' && parseRoute(location.pathname).view === 'review') return;
    const route = targetToRoute(view.target);
    let path = routePath(route);
    if (view.target.kind === 'studio') {
      const studioCount = activeSet(store.get()).views.filter((v) => v.target.kind === 'studio').length;
      if (studioCount > 1) path = routePath({ view: 'studio', viewId: view.id });
    }
    const now = `${location.pathname}${location.search}`;
    if (path !== now) history.replaceState(history.state, '', path);
  };

  const rememberCurrentMode = () => {
    const cur = activeView(store.get());
    if (!cur || (cur.target.kind !== 'email' && cur.target.kind !== 'library')) return;
    if (isOverlayActive() || home.isShown()) return;
    const mode = currentEditorMode();
    if (cur.mode !== mode) {
      store.update((s) => updateView(s, cur.id, { mode }));
    }
  };

  /** While `fn` runs, pages that open and close are its doing: no tab follows them. */
  const quietly = async <T>(fn: () => Promise<T>): Promise<T> => {
    activating++;
    (editor as any).__viewSwitching = true;
    try {
      return await fn();
    } finally {
      activating--;
      if (activating === 0) {
        (editor as any).__viewSwitching = false;
        // A tab's email was gone: what is on screen instead lights up.
        if (astray) onSessionState();
        astray = false;
      }
    }
  };

  const stopOverlaysFor = (nextKind: View['target']['kind']) => {
    if (nextKind !== 'compat' && isCompatGuideOpen()) leaveCompatGuide();
    if (nextKind !== 'png' && editor.Commands.isActive(cmdPngFixer)) editor.stopCommand(cmdPngFixer);
    if (nextKind !== 'forensics' && editor.Commands.isActive(cmdForensics)) editor.stopCommand(cmdForensics);
    if (nextKind !== 'final' && editor.Commands.isActive(cmdFinalTouch)) editor.stopCommand(cmdFinalTouch);
    if (nextKind !== 'review' && editor.Commands.isActive(cmdReviewPage)) editor.stopCommand(cmdReviewPage);
    if (nextKind !== 'send' && editor.Commands.isActive(cmdSendPanel)) editor.stopCommand(cmdSendPanel);
    if (nextKind !== 'releases' && editor.Commands.isActive(cmdReleases)) editor.stopCommand(cmdReleases);
    if (editor.Commands.isActive(cmdSettings)) editor.stopCommand(cmdSettings);
    if (nextKind !== 'studio' && nextKind !== 'checker' && editor.Commands.isActive(cmdStudio)) {
      editor.stopCommand(cmdStudio, { park: true });
    }
  };

  const ensureRootForTarget = async (rootId: string | undefined): Promise<boolean> => {
    if (!rootId || rootId === activeRootId) return true;
    const rec = await getFolderHandle(rootId);
    if (!rec) return true;
    const ok = await ensureFolderAccess(rec);
    if (!ok) return false;
    activeRootId = rec.id;
    session.useWorkspace(rec.handle);
    return true;
  };

  /**
   * Send test sends what is on the canvas: its tab's own email goes there
   * first. False when that email can't be opened (deleted, no folder).
   */
  const openSendTarget = async (target: Extract<ViewTarget, { kind: 'send' }>): Promise<boolean> => {
    if (!target.project || !target.file) return true;
    const file: OpenFile = { kind: target.fileKind ?? 'email', name: target.file };
    const onCanvas = () =>
      !home.isShown() && session.state.project?.id === target.project && session.state.file?.kind === file.kind && session.state.file.name === file.name;
    if (!(await ensureRootForTarget(target.root))) return false;
    if (onCanvas()) return true;
    // Open over another email: it starts again over this one.
    if (editor.Commands.isActive(cmdSendPanel)) editor.stopCommand(cmdSendPanel);
    if (!session.state.workspace) return false;
    await home.open(target.project, file);
    return onCanvas();
  };

  /** Its own queue: a switch opens projects and files, which wait in the session's. */
  let switching: Promise<unknown> = Promise.resolve();
  const inTurn = (fn: () => Promise<void>): Promise<void> => {
    const run = switching.then(fn);
    switching = run.catch(() => undefined);
    return run;
  };
  const activate = (viewId: string): Promise<void> =>
    inTurn(async () => {
      const found = findView(store.get(), viewId);
      if (!found) return;
      const { view, set } = found;
      const prevSetId = store.get().current;

      await quietly(async () => {
        rememberCurrentMode();
        await session.flush();
        if (studioPool.size() > 0) await studioPool.flushAll();

        stopOverlaysFor(view.target.kind);

        switch (view.target.kind) {
          case 'email':
          case 'library': {
            const ok = await ensureRootForTarget(view.target.root);
            if (!ok) return;
            if (session.state.workspace) {
              await home.open(view.target.kind === 'library' ? LIBRARY_ID : view.target.project, view.target.file);
              if (readViewsPrefs().rememberTabMode && view.mode) {
                setEditorMode(view.mode);
              }
            }
            break;
          }
          case 'studio': {
            await Promise.resolve(editor.runCommand(cmdStudio, { mode: view.target.mode, viewId: view.id, force: true }));
            break;
          }
          case 'checker': {
            await Promise.resolve(editor.runCommand(cmdStudio, { viewId: view.id, force: true }));
            break;
          }
          case 'compat': {
            await Promise.resolve(
              editor.runCommand(cmdCompatGuide, {
                slug: view.target.slug || undefined,
                tab: view.target.tab ?? 'features',
                query: view.target.query ?? '',
              }),
            );
            break;
          }
          case 'png': {
            const handle = await Promise.resolve(editor.runCommand(cmdPngFixer));
            if (handle?.ready) await handle.ready;
            break;
          }
          case 'forensics': {
            const handle = await Promise.resolve(editor.runCommand(cmdForensics));
            if (handle?.ready) await handle.ready;
            break;
          }
          case 'final': {
            const handle = await Promise.resolve(editor.runCommand(cmdFinalTouch));
            if (handle?.ready) await handle.ready;
            break;
          }
          case 'review': {
            const handle = await Promise.resolve(editor.runCommand(cmdReviewPage));
            if (handle?.ready) await handle.ready;
            break;
          }
          case 'send': {
            if (!(await openSendTarget(view.target))) {
              astray = true;
              return;
            }
            await Promise.resolve(editor.runCommand(cmdSendPanel));
            break;
          }
          case 'releases': {
            const handle = await Promise.resolve(editor.runCommand(cmdReleases));
            if (handle?.ready) await handle.ready;
            break;
          }
        }

        store.update((s) => activateViewState(s, view.id));
        setLayoutWorkspaceKey(set.id);
        syncUrlForView(view);

        // Switching to another workspace set applies its default layout if set.
        if (set.id !== prevSetId && set.layout) {
          applyLayoutById(set.layout, { silent: true, editor });
        }
      });
    });

  /** Send test over the open file. */
  const sendTarget = (): ViewTarget => {
    const { project, file } = session.state;
    if (!project || !file) return { kind: 'send' };
    return {
      kind: 'send',
      ...(activeRootId ? { root: activeRootId } : {}),
      project: project.id,
      file: file.name,
      ...(file.kind === 'component' ? { fileKind: 'component' } : {}),
    };
  };

  const openTarget = async (
    target: ViewTarget,
    opts: { allowDuplicate?: boolean; label?: string; activate?: boolean } = {},
  ): Promise<View> => {
    // Send test, asked for without an email: the open one, from now on.
    const wanted = target.kind === 'send' && !target.project ? sendTarget() : target;
    const withRoot: ViewTarget =
      (wanted.kind === 'email' || wanted.kind === 'library' || (wanted.kind === 'send' && wanted.project)) && !wanted.root && activeRootId
        ? { ...wanted, root: activeRootId }
        : wanted;
    let createdView!: View;
    store.update((s) => {
      const res = openViewState(s, withRoot, {
        allowDuplicate: opts.allowDuplicate,
        label: opts.label,
        activate: opts.activate !== false,
      });
      createdView = res.view;
      return res.state;
    });
    if (opts.activate !== false) await activate(createdView.id);
    return createdView;
  };

  const openNewStudio = (opts: { mode?: 'input' | 'output' | 'split' } = {}) =>
    openTarget({ kind: 'studio', ...(opts.mode ? { mode: opts.mode } : {}) }, { allowDuplicate: true });

  const cleanupClosedViewResources = (view: View) => {
    if (view.target.kind === 'studio' || view.target.kind === 'checker') {
      studioPool.closeInstance(view.id);
    }
  };

  /** Quiet from the start: the page it leaves would put the email under it in a tab of this workspace. */
  const activateActiveOrHome = () =>
    quietly(async () => {
      const next = activeView(store.get());
      if (next) await activate(next.id);
      else
        await inTurn(async () => {
          stopOverlaysFor('email');
          if (session.state.workspace) await home.show();
        });
    });

  const close = async (viewId: string) => {
    const before = findView(store.get(), viewId);
    if (!before) return;
    const label = displayViewLabel(before.view, before.set.views);
    let closedSnap: ClosedViewSnapshot | null = null;
    store.update((s) => {
      const res = closeViewState(s, viewId);
      closedSnap = res.closed;
      return res.state;
    });
    if (!closedSnap) return;
    const snap = closedSnap as ClosedViewSnapshot;
    store.pushClosed(snap);
    cleanupClosedViewResources(snap.view);
    if (snap.wasActive) await activateActiveOrHome();
    undoToast(`Closed “${label}”`, async () => {
      store.update((s) => reopenClosedView(s, snap));
      await activate(snap.view.id);
    });
  };

  const closeMany = async (closedList: ClosedViewSnapshot[], message: string) => {
    if (!closedList.length) return;
    store.pushClosed(closedList);
    closedList.forEach((snap) => cleanupClosedViewResources(snap.view));
    if (closedList.some((snap) => snap.wasActive)) await activateActiveOrHome();
    undoToast(message, async () => {
      let lastId: string | null = null;
      store.update((s) => {
        let next = s;
        for (const snap of closedList) {
          next = reopenClosedView(next, snap);
          lastId = snap.view.id;
        }
        return next;
      });
      if (lastId) await activate(lastId);
    });
  };

  const closeOthers = async (keepViewId: string) => {
    const found = findView(store.get(), keepViewId);
    if (!found) return;
    const count = found.set.views.filter((v) => v.id !== keepViewId && !v.pinned).length;
    if (!count) return;
    if (count >= 5 && readViewsPrefs().confirmCloseMany) {
      const ok = await confirm(`Close ${count} tabs?`, `Close ${count} unpinned tabs and keep “${baseViewLabel(found.view)}”?`, 'Close tabs');
      if (!ok) return;
    }
    let closedList: ClosedViewSnapshot[] = [];
    store.update((s) => {
      const res = closeOtherViews(s, keepViewId);
      closedList = res.closed;
      return res.state;
    });
    await closeMany(closedList, `Closed ${closedList.length} tab${closedList.length === 1 ? '' : 's'}`);
  };

  const closeToRight = async (fromViewId: string) => {
    const found = findView(store.get(), fromViewId);
    if (!found) return;
    const count = found.set.views.filter((v, i) => i > found.index && !v.pinned).length;
    if (!count) return;
    if (count >= 5 && readViewsPrefs().confirmCloseMany) {
      const ok = await confirm(`Close ${count} tabs to the right?`, `Close ${count} unpinned tabs to the right?`, 'Close tabs');
      if (!ok) return;
    }
    let closedList: ClosedViewSnapshot[] = [];
    store.update((s) => {
      const res = closeViewsToRight(s, fromViewId);
      closedList = res.closed;
      return res.state;
    });
    await closeMany(closedList, `Closed ${closedList.length} tab${closedList.length === 1 ? '' : 's'}`);
  };

  const reopenClosed = async () => {
    const snap = store.reopenLast();
    if (!snap) return;
    await activate(snap.view.id);
  };

  const togglePin = (viewId: string) => {
    store.update((s) => togglePinView(s, viewId));
  };

  const renameTab = async (viewId: string) => {
    const found = findView(store.get(), viewId);
    if (!found) return;
    const next = await prompt('Rename tab', {
      value: found.view.label || baseViewLabel(found.view),
      label: 'Tab label',
      placeholder: baseViewLabel(found.view),
      ok: 'Rename',
    });
    if (next === null) return;
    store.update((s) => renameViewState(s, viewId, next));
  };

  const reorder = (viewId: string, toIndex: number) => {
    store.update((s) => reorderViews(s, viewId, toIndex));
  };

  const moveToWorkspace = async (viewId: string, targetSetId: string) => {
    const before = findView(store.get(), viewId);
    if (!before || before.set.id === targetSetId) return;
    const wasActive = before.set.active === viewId && store.get().current === before.set.id;
    store.update((s) => moveViewToSet(s, viewId, targetSetId));
    if (wasActive) await activateActiveOrHome();
    const targetSet = store.get().sets.find((s) => s.id === targetSetId);
    if (targetSet) toast(`Moved tab to “${targetSet.name}”`, { kind: 'done' });
  };

  const switchWorkspace = async (setId: string) => {
    const prevId = store.get().current;
    if (prevId === setId) return;
    store.update((s) => switchWorkspaceSet(s, setId));
    const set = activeSet(store.get());
    setLayoutWorkspaceKey(set.id);
    if (set.layout) applyLayoutById(set.layout, { silent: true, editor });
    await activateActiveOrHome();
  };

  /** It starts with `viewId`, taken from where it is, or on the projects, to pick its first email. */
  const createWorkspace = async (explicitName?: string, viewId?: string): Promise<WorkspaceSet | null> => {
    const name =
      explicitName ??
      (await prompt('New workspace', {
        label: 'Workspace name',
        placeholder: 'e.g. Client A, Q4 Launch',
        ok: 'Create workspace',
      }));
    if (!name) return null;
    let created: WorkspaceSet | null = null;
    store.update((s) => {
      const res = createWorkspaceSet(s, name, { activate: true });
      created = res.set;
      return viewId ? moveViewToSet(res.state, viewId, res.set.id) : res.state;
    });
    if (created) {
      setLayoutWorkspaceKey((created as WorkspaceSet).id);
      // Not the email of the workspace it was made in.
      await activateActiveOrHome();
      toast(`Workspace “${(created as WorkspaceSet).name}” created`, { kind: 'done' });
    }
    return created;
  };

  const duplicateWorkspace = async (setId: string): Promise<WorkspaceSet | null> => {
    let created: WorkspaceSet | null = null;
    store.update((s) => {
      const res = duplicateWorkspaceSet(s, setId);
      if (!res) return s;
      created = res.set;
      return res.state;
    });
    if (created) {
      setLayoutWorkspaceKey((created as WorkspaceSet).id);
      toast(`Duplicated workspace as “${(created as WorkspaceSet).name}”`, { kind: 'done' });
    }
    return created;
  };

  const renameWorkspace = async (setId: string) => {
    const set = store.get().sets.find((s) => s.id === setId);
    if (!set) return;
    const next = await prompt('Rename workspace', { value: set.name, label: 'Name', ok: 'Rename' });
    if (!next) return;
    store.update((s) => renameWorkspaceSet(s, setId, next));
  };

  const recolorWorkspace = (setId: string, color: WorkspaceColor | undefined) => {
    store.update((s) => recolorWorkspaceSet(s, setId, color));
  };

  const setWorkspaceLayout = (setId: string, layoutId: string | undefined) => {
    store.update((s) => setWorkspaceDefaultLayout(s, setId, layoutId));
  };

  const deleteWorkspace = async (setId: string) => {
    const res = deleteWorkspaceSet(store.get(), setId);
    if (!res.deleted) return;
    const snap: DeletedWorkspaceSnapshot = res.deleted;
    store.set(res.state);
    if (snap.wasCurrent) {
      setLayoutWorkspaceKey(activeSet(store.get()).id);
      await activateActiveOrHome();
    }
    undoToast(`Deleted workspace “${snap.set.name}”`, async () => {
      store.update((s) => restoreWorkspaceSet(s, snap));
      if (snap.wasCurrent) await activateActiveOrHome();
    });
  };

  const dirtyInfo = (view: View): ViewDirtyInfo => {
    if (view.target.kind === 'email' || view.target.kind === 'library') {
      const projectId = view.target.kind === 'library' ? LIBRARY_ID : view.target.project;
      const curProj = session.state.project?.id;
      const curFile = session.state.file;
      const isCurrentDoc =
        curProj === projectId &&
        curFile?.name === view.target.file?.name &&
        curFile?.kind === view.target.file?.kind;
      if (isCurrentDoc) {
        const dock = getCodeDock(editor);
        if (dock?.hasEdits?.()) return { dirty: true, reason: 'Code not applied' };
        if (session.hasPendingEdits()) return { dirty: true, reason: 'Saving edits…' };
      }
      if (hasStoredCodeDraft(projectId, view.target.file)) {
        return { dirty: true, reason: 'Code not applied' };
      }
      return { dirty: false };
    }
    if (view.target.kind === 'studio' || view.target.kind === 'checker') {
      const st = studioPool.getViewState(view.id);
      if (st?.dirty) return { dirty: true, reason: 'Unsaved edits' };
    }
    return { dirty: false };
  };

  const openProjectFolder = async () => {
    if (!canPickFolder()) {
      await home.show();
      return;
    }
    try {
      const handle = await pickFolder({ id: 'mjml-workspace', title: 'Where your projects are' });
      if (!handle) return;
      const rec = await registerFolderHandle(handle, 'folder');
      activeRootId = rec.id;
      session.useWorkspace(handle);
      await home.show();
      toast(`Opened folder “${rec.name}”`, { kind: 'done' });
    } catch (err: any) {
      toast(`Couldn't open folder: ${err?.message || err}`, { kind: 'error' });
    }
  };

  const openEmailPicker = (anchor?: HTMLElement) => {
    if (onOpenEmailPicker && session.state.project) {
      onOpenEmailPicker(anchor);
      return;
    }
    void home.show();
  };

  const createNewEmail = async () => {
    if (onNewEmail && session.state.project) {
      await onNewEmail();
      return;
    }
    if (!session.state.project) {
      await home.show();
      return;
    }
    const name = await prompt('New email', { label: 'Email name', placeholder: 'e.g. Welcome', ok: 'Create email' });
    if (!name) return;
    const filename = await session.state.project.createMahEmail(name);
    session.filesChanged();
    session.refreshStatus();
    await openTarget({
      kind: 'email',
      root: activeRootId,
      project: session.state.project.id,
      file: { kind: 'email', name: filename },
    });
  };

  /** What a tab says of its edits may have changed: written to disk, applied, typed in Studio. */
  const dirtyListeners = new Set<() => void>();
  const onEdits = () => dirtyListeners.forEach((fn) => fn());

  /* ---------------- passive sync from external app navigation ---------------- */
  const syncExternalTarget = (target: ViewTarget | null) => {
    if (activating > 0 || !target) return;
    const cur = activeView(store.get());
    if (cur && targetKey(cur.target) === targetKey(target)) {
      // The same tab, at another place in it (a feature, a search): it comes back there.
      if (target.kind !== 'studio' && JSON.stringify(cur.target) !== JSON.stringify(target)) store.update((s) => updateView(s, cur.id, { target }));
      return;
    }
    store.update((s) => {
      // A tab opened before its folder was known is the same tab: it gets the folder now.
      const root = 'root' in target ? target.root : undefined;
      const early = root && activeSet(s).views.find(({ target: t }) => t.kind === target.kind && !('root' in t && t.root) && targetKey({ ...t, root } as ViewTarget) === targetKey(target));
      return openViewState(early ? updateView(s, early.id, { target }) : s, target, { activate: true }).state;
    });
  };

  const onSessionState = () => {
    const ws = session.state.workspace;
    if (ws?.root) {
      // Asked for once: two at a time would give a new folder two ids, and an email two tabs.
      if (!rootIds.has(ws.root)) {
        rootIds.set(ws.root, findFolderHandleId(ws.root).then(async (id) => id ?? (await registerFolderHandle(ws.root, ws.name === 'mjml-workspace' ? 'opfs' : 'folder')).id));
      }
      void rootIds.get(ws.root)!.then((id) => session.state.workspace?.root === ws.root && (activeRootId = id), () => rootIds.delete(ws.root));
    }
    if (activating > 0 || isOverlayActive() || home.isShown()) return;
    const { project, file } = session.state;
    if (!project) return;
    if (project.id === LIBRARY_ID) {
      syncExternalTarget({
        kind: 'library',
        ...(activeRootId ? { root: activeRootId } : {}),
        ...(file?.kind === 'component' ? { file: { kind: 'component', name: file.name } } : {}),
      });
    } else {
      syncExternalTarget({
        kind: 'email',
        ...(activeRootId ? { root: activeRootId } : {}),
        project: project.id,
        ...(file ? { file: { kind: file.kind, name: file.name } } : {}),
      });
    }
  };

  /**
   * A page was closed (Esc, ✕): its tab stays, and the one now on screen lights
   * up. Once the page that takes its place, if one does, has said so.
   */
  const onPageClosed = () => {
    if (activating > 0) return;
    queueMicrotask(() => {
      if (activating > 0) return;
      const running = (cmd: string) => editor.Commands.isActive(cmd);
      // Send opened from Studio: Studio was under it all along.
      if (isCompatGuideOpen() || running(cmdSettings)) return;
      if (running(cmdSendPanel)) onSendEv(true);
      else if (running(cmdPngFixer)) onPngEv(true);
      else if (running(cmdForensics)) onForensicsEv(true);
      else if (running(cmdFinalTouch)) onFinalEv(true);
      else if (running(cmdReviewPage)) onReviewEv(true);
      else if (running(cmdReleases)) onReleasesEv(true);
      else if (running(cmdStudio)) onStudioEv(true);
      else onSessionState();
    });
  };

  const onStudioEv = (open: boolean) => {
    if (!open) return onPageClosed();
    if (activating > 0) return;
    const poolId = studioPool.activeId();
    if (poolId && findView(store.get(), poolId)) {
      store.update((s) => activateViewState(s, poolId));
      return;
    }
    syncExternalTarget({ kind: 'studio' });
    // Without this the tab would build a second Studio the first time it is picked.
    const tab = activeView(store.get());
    if (tab?.target.kind === 'studio') studioPool.adopt(tab.id);
  };
  const onGuideEv = (place: GuidePlace | null) => {
    if (!place) return onPageClosed();
    if (activating > 0) return;
    syncExternalTarget({ kind: 'compat', tab: place.tab, slug: place.slug || undefined, query: place.query || undefined });
  };
  const onPngEv = (open: boolean) => (open ? syncExternalTarget({ kind: 'png' }) : onPageClosed());
  const onForensicsEv = (open: boolean) => (open ? syncExternalTarget({ kind: 'forensics' }) : onPageClosed());
  const onFinalEv = (open: boolean) => (open ? syncExternalTarget({ kind: 'final' }) : onPageClosed());
  const onReviewEv = (open: boolean) => (open ? syncExternalTarget({ kind: 'review' }) : onPageClosed());
  const onSendEv = (open: boolean) => {
    if (!open) return onPageClosed();
    if (activating > 0) return;
    syncExternalTarget(sendTarget());
  };
  const onReleasesEv = (open: boolean) => (open ? syncExternalTarget({ kind: 'releases' }) : onPageClosed());
  const onModeChange = () => {
    if (activating > 0) return;
    rememberCurrentMode();
  };

  editor.on(evState, onSessionState);
  editor.on(evState, onEdits);
  editor.on(evStudio, onStudioEv);
  editor.on(evCompatGuide, onGuideEv);
  editor.on(evPngFixer, onPngEv);
  editor.on(evForensics, onForensicsEv);
  editor.on(evFinalTouch, onFinalEv);
  editor.on(evReviewPage, onReviewEv);
  editor.on(evSendPanel, onSendEv);
  editor.on(evReleases, onReleasesEv);
  editor.on(evCodeMode, onModeChange);
  editor.on(evPreview, onModeChange);

  // Also ensure any open email doc's initial mahState is recognized.
  if (getMahState(editor)) onSessionState();

  const destroy = () => {
    editor.off(evState, onSessionState);
    editor.off(evState, onEdits);
    dirtyListeners.clear();
    editor.off(evStudio, onStudioEv);
    editor.off(evCompatGuide, onGuideEv);
    editor.off(evPngFixer, onPngEv);
    editor.off(evForensics, onForensicsEv);
    editor.off(evFinalTouch, onFinalEv);
    editor.off(evReviewPage, onReviewEv);
    editor.off(evSendPanel, onSendEv);
    editor.off(evReleases, onReleasesEv);
    editor.off(evCodeMode, onModeChange);
    editor.off(evPreview, onModeChange);
    store.destroy();
    bindLayoutEditor(null);
  };

  return {
    store,
    getState: () => store.get(),
    getActiveSet: () => activeSet(store.get()),
    getActiveView: () => activeView(store.get()),
    subscribe: (fn) => store.subscribe(fn),
    onEdits: (fn) => {
      dirtyListeners.add(fn);
      return () => void dirtyListeners.delete(fn);
    },
    activate,
    openTarget,
    openNewStudio,
    close,
    closeOthers,
    closeToRight,
    reopenClosed,
    canReopen: () => store.canReopen(),
    togglePin,
    renameTab,
    reorder,
    moveToWorkspace,
    switchWorkspace,
    createWorkspace,
    duplicateWorkspace,
    renameWorkspace,
    recolorWorkspace,
    setWorkspaceLayout,
    deleteWorkspace,
    dirtyInfo,
    openProjectFolder,
    openEmailPicker,
    createNewEmail,
    mru: (allWorkspaces) => mruViews(store.get(), { allWorkspaces: allWorkspaces ?? readViewsPrefs().switcherAllWorkspaces }),
    currentEditorMode,
    setEditorMode,
    isOverlayActive,
    destroy,
  };
}
