/**
 * Builder & launcher for the upgraded Workspace & View Switcher.
 * Connects `src/ui/switcher.ts` to the active `ViewController` and Saved Layouts.
 */
import { openPalette } from '../../core/palette';
import { applyLayoutById } from '../../layouts/registry';
import { getActiveLayoutId, listLayouts } from '../../layouts/store';
import { viewIcon } from '../../workspace/views/kinds';
import { WORKSPACE_COLORS, displayViewLabel, viewContextName } from '../../workspace/views/model';
import { openSwitcher, type SwitcherItem, type SwitcherOptions } from '../switcher';
import { getActiveViewController } from './bridge';

/** Build rich options (MRU open views, workspaces, layouts) from the active ViewController. */
export function buildWorkspaceSwitcherOptions(opts: { immediate?: boolean } = {}): SwitcherOptions | undefined {
  const ctrl = getActiveViewController();
  if (!ctrl) return undefined;

  const st = ctrl.getState();
  const activeSetId = st.current;
  const activeViewId = ctrl.getActiveView()?.id;
  const multiWs = st.sets.length > 1;

  const views = ctrl.mru().map(({ view, set }) => {
    const color = WORKSPACE_COLORS.find((c) => c.id === set.color)?.swatch;
    const dirty = ctrl.dirtyInfo(view).dirty;
    return {
      id: view.id,
      label: displayViewLabel(view, set.views),
      detail: viewContextName(view) || undefined,
      icon: viewIcon(view),
      workspace: multiWs ? set.name : undefined,
      workspaceColor: color,
      active: view.id === activeViewId && set.id === activeSetId,
      pinned: !!view.pinned,
      dirty,
    };
  });

  const workspaces = st.sets.map((s) => ({
    id: s.id,
    name: s.name,
    color: WORKSPACE_COLORS.find((c) => c.id === s.color)?.swatch,
    active: s.id === activeSetId,
    count: s.views.length,
  }));

  const activeLayoutId = getActiveLayoutId();
  const layouts = listLayouts().map((l) => ({
    id: l.id,
    name: l.name,
    builtIn: l.builtIn,
    active: l.id === activeLayoutId,
  }));

  return {
    immediate: opts.immediate,
    views,
    onPickView: (id) => void ctrl.activate(id),
    onCloseView: (id) => void ctrl.close(id),
    onNewView: () => openPalette('>', 'New view'),
    workspaces,
    onPickWorkspace: (setId) => void ctrl.switchWorkspace(setId),
    layouts,
    onPickLayout: (layoutId) => void applyLayoutById(layoutId),
  };
}

/** Open the Workspace & View Switcher directly (from a button or Command Palette). */
export function openWorkspaceSwitcher(): void {
  const ctrl = getActiveViewController();
  const opts = buildWorkspaceSwitcherOptions({ immediate: true });
  if (!ctrl || !opts) return;

  const showModes = !ctrl.isOverlayActive();
  const curMode = ctrl.currentEditorMode();
  const allModes: SwitcherItem[] = showModes
    ? [
        { id: 'canvas', label: 'Canvas', icon: 'mail' },
        { id: 'code', label: 'Code', icon: 'code' },
        { id: 'preview', label: 'Preview', icon: 'eye' },
      ]
    : [];
  // Put current mode first so modes row mirrors Space+Tab order.
  const orderedModes = allModes.sort((a, b) => (a.id === curMode ? -1 : b.id === curMode ? 1 : 0));

  openSwitcher(orderedModes, (modeId) => ctrl.setEditorMode(modeId as 'canvas' | 'code' | 'preview'), opts);
}
