/**
 * Multi-workspace & multi-view state machine, overflow partitioning,
 * persistence/migration/corrupt recovery, route mapping, and rich switcher.
 */
import {
  activateView,
  activeSet,
  activeView,
  closeOtherViews,
  closeView,
  closeViewsToRight,
  createInitialState,
  createWorkspaceSet,
  deleteWorkspaceSet,
  displayViewLabel,
  duplicateWorkspaceSet,
  moveViewToSet,
  mruViews,
  openView,
  partitionOverflow,
  recolorWorkspaceSet,
  renameView,
  renameWorkspaceSet,
  reopenClosedView,
  reorderViews,
  restoreWorkspaceSet,
  setWorkspaceDefaultLayout,
  switchWorkspaceSet,
  togglePinView,
} from '../../src/workspace/views/model';
import {
  VIEWS_BROKEN_KEY,
  VIEWS_STORAGE_KEY,
  createViewsStore,
  loadViewsState,
  mergeCrossTabState,
  saveViewsState,
} from '../../src/workspace/views/store';
import { parseRoute, routePath } from '../../src/workspace/router';
import { type SwitcherViewEntry, cancelSwitcher, isSwitcherOpen, openSwitcher, releaseSwitcher, switcherKey } from '../../src/ui/switcher';

describe('multi-view & workspace model', () => {
  test('openView deduplicates same target key unless allowDuplicate is set', () => {
    let st = createInitialState({ kind: 'email', project: 'acme', file: { kind: 'email', name: 'Welcome.mah' } }, 100);
    const firstId = activeView(st)!.id;

    // Opening the exact same target focuses existing view instead of duplicating.
    const dup = openView(st, { kind: 'email', project: 'acme', file: { kind: 'email', name: 'Welcome.mah' } }, { now: 200 });
    expect(dup.created).toBe(false);
    expect(dup.view.id).toBe(firstId);
    expect(dup.view.usedAt).toBe(200);
    st = dup.state;
    expect(activeSet(st).views).toHaveLength(1);

    // Studio with allowDuplicate creates a second independent tab.
    const s1 = openView(st, { kind: 'studio' }, { now: 300 });
    const s2 = openView(s1.state, { kind: 'studio' }, { allowDuplicate: true, now: 400 });
    expect(s1.created).toBe(true);
    expect(s2.created).toBe(true);
    expect(s1.view.id).not.toBe(s2.view.id);
    expect(activeSet(s2.state).views).toHaveLength(3);
  });

  test('disambiguates tabs sharing the same filename across projects', () => {
    let st = createInitialState({ kind: 'email', project: 'acme', file: { kind: 'email', name: 'Welcome.mah' } }, 10);
    st = openView(st, { kind: 'email', project: 'beta', file: { kind: 'email', name: 'Welcome.mah' } }, { now: 20 }).state;
    const views = activeSet(st).views;
    expect(displayViewLabel(views[0], views)).toBe('Welcome · acme');
    expect(displayViewLabel(views[1], views)).toBe('Welcome · beta');

    // Custom rename overrides disambiguation.
    st = renameView(st, views[0].id, 'VIP Welcome');
    expect(displayViewLabel(activeSet(st).views[0], activeSet(st).views)).toBe('VIP Welcome');
  });

  test('pinning keeps pinned tabs first and reorder stays within pinned/unpinned sections', () => {
    let st = createInitialState({ kind: 'email', project: 'p', file: { kind: 'email', name: 'A.mah' } }, 1);
    const b = openView(st, { kind: 'email', project: 'p', file: { kind: 'email', name: 'B.mah' } }, { now: 2 });
    const c = openView(b.state, { kind: 'email', project: 'p', file: { kind: 'email', name: 'C.mah' } }, { now: 3 });
    st = c.state;
    const [va, vb, vc] = activeSet(st).views;

    // Pin C -> moves to index 0.
    st = togglePinView(st, vc.id);
    expect(activeSet(st).views.map((v) => v.id)).toEqual([vc.id, va.id, vb.id]);

    // Attempting to drag unpinned B to index 0 clamps behind pinned C (index 1).
    st = reorderViews(st, vb.id, 0);
    expect(activeSet(st).views.map((v) => v.id)).toEqual([vc.id, vb.id, va.id]);

    // Unpinning C moves it after pinned tabs.
    st = togglePinView(st, vc.id);
    expect(activeSet(st).views.every((v) => !v.pinned)).toBe(true);
  });

  test('closeView returns undo snapshot; closeOthers and closeToRight skip pinned tabs', () => {
    let st = createInitialState({ kind: 'email', project: 'p', file: { kind: 'email', name: 'A.mah' } }, 10);
    st = openView(st, { kind: 'email', project: 'p', file: { kind: 'email', name: 'B.mah' } }, { now: 20 }).state;
    st = openView(st, { kind: 'email', project: 'p', file: { kind: 'email', name: 'C.mah' } }, { now: 30 }).state;
    st = openView(st, { kind: 'email', project: 'p', file: { kind: 'email', name: 'D.mah' } }, { now: 40 }).state;
    const [va, vb, vc, vd] = activeSet(st).views;

    // Close active D -> activates MRU C, then reopen restores D.
    const closedD = closeView(st, vd.id, 50);
    expect(closedD.closed?.view.id).toBe(vd.id);
    expect(activeView(closedD.state)?.id).toBe(vc.id);
    st = reopenClosedView(closedD.state, closedD.closed!, 60);
    expect(activeSet(st).views.map((v) => v.id)).toEqual([va.id, vb.id, vc.id, vd.id]);
    expect(activeView(st)?.id).toBe(vd.id);

    // Pin A, close others keeping B -> A (pinned) and B remain.
    st = togglePinView(st, va.id);
    const others = closeOtherViews(st, vb.id, 70);
    expect(others.closed.map((c) => c.view.id)).toEqual([vc.id, vd.id]);
    expect(activeSet(others.state).views.map((v) => v.id)).toEqual([va.id, vb.id]);

    // Reopen C and D, then close to right of B -> C and D close, pinned A and B stay.
    let st2 = reopenClosedView(others.state, others.closed[0], 80);
    st2 = reopenClosedView(st2, others.closed[1], 90);
    const right = closeViewsToRight(st2, vb.id, 100);
    expect(right.closed.map((c) => c.view.id)).toEqual([vc.id, vd.id]);
    expect(activeSet(right.state).views.map((v) => v.id)).toEqual([va.id, vb.id]);
  });

  test('workspace sets: create, duplicate, switch, rename, recolor, default layout, move view, delete + restore', () => {
    let st = createInitialState({ kind: 'studio' }, 10);
    const ws1 = activeSet(st).id;
    const view1 = activeView(st)!.id;

    // Cannot delete the last remaining workspace.
    expect(deleteWorkspaceSet(st, ws1).deleted).toBeNull();

    const created = createWorkspaceSet(st, 'Client X', { color: 'blue', layout: 'review' });
    st = created.state;
    const ws2 = created.set.id;
    expect(st.current).toBe(ws2);
    expect(activeSet(st).color).toBe('blue');
    expect(activeSet(st).layout).toBe('review');

    st = renameWorkspaceSet(st, ws2, 'Client X Launch');
    st = recolorWorkspaceSet(st, ws2, 'green');
    st = setWorkspaceDefaultLayout(st, ws2, 'focus');
    expect(activeSet(st).name).toBe('Client X Launch');
    expect(activeSet(st).color).toBe('green');
    expect(activeSet(st).layout).toBe('focus');

    // Move view1 from ws1 into ws2.
    st = moveViewToSet(st, view1, ws2, 25);
    expect(st.sets.find((s) => s.id === ws1)!.views).toHaveLength(0);
    expect(st.sets.find((s) => s.id === ws2)!.views).toHaveLength(1);

    // Duplicate ws2.
    const dup = duplicateWorkspaceSet(st, ws2, 30)!;
    st = dup.state;
    expect(st.sets).toHaveLength(3);
    expect(dup.set.name).toBe('Client X Launch copy');

    // Switch back to ws1, delete ws2, then restore it.
    st = switchWorkspaceSet(st, ws1, 40);
    expect(st.current).toBe(ws1);
    const del = deleteWorkspaceSet(st, ws2);
    expect(del.deleted?.set.id).toBe(ws2);
    expect(del.state.sets).toHaveLength(2);
    st = restoreWorkspaceSet(del.state, del.deleted!);
    expect(st.sets).toHaveLength(3);

    // MRU across all workspaces orders newest first.
    const allMru = mruViews(activateView(st, view1, 999), { allWorkspaces: true });
    expect(allMru[0].view.id).toBe(view1);
  });

  test('partitionOverflow keeps active tab visible when tight', () => {
    const widths = [120, 120, 120, 120, 120];
    // Total = 608px; available = 320px; active is index 4 (last tab).
    const res = partitionOverflow(widths, 320, 4, 68, 2);
    expect(res.visible).toContain(4);
    expect(res.overflow.length).toBeGreaterThan(0);
    expect(res.visible.length + res.overflow.length).toBe(5);
  });
});

describe('views persistence, corrupt recovery, cross-tab sync, and /studio?view route', () => {
  beforeEach(() => {
    localStorage.removeItem(VIEWS_STORAGE_KEY);
    localStorage.removeItem(VIEWS_BROKEN_KEY);
  });

  test('persists state and recovers corrupt localStorage payload into mahmail.views.broken', () => {
    localStorage.setItem(VIEWS_STORAGE_KEY, '{not valid json');
    const loaded = loadViewsState({ kind: 'studio' }, 100);
    expect(loaded.recovered).toBe(true);
    expect(localStorage.getItem(VIEWS_BROKEN_KEY)).toBe('{not valid json');
    expect(activeView(loaded.state)?.target.kind).toBe('studio');

    // Save valid state and reload cleanly.
    saveViewsState(loaded.state);
    const again = loadViewsState(undefined, 200);
    expect(again.recovered).toBe(false);
    expect(again.migrated).toBe(false);
    expect(again.state).toEqual(loaded.state);
  });

  test('mergeCrossTabState keeps local active view when another browser tab updates storage', () => {
    let base = createInitialState({ kind: 'email', project: 'p', file: { kind: 'email', name: 'A.mah' } }, 10);
    const b = openView(base, { kind: 'email', project: 'p', file: { kind: 'email', name: 'B.mah' } }, { now: 20 });
    base = b.state;
    const idA = activeSet(base).views[0].id;
    const idB = activeSet(base).views[1].id;

    const localTab = activateView(base, idA, 30);
    const remoteTab = openView(activateView(base, idB, 35), { kind: 'png' }, { now: 40 }).state;
    const merged = mergeCrossTabState(localTab, remoteTab);

    // Local tab keeps A active while receiving the new PNG fixer tab from remote.
    expect(activeView(merged)?.id).toBe(idA);
    expect(activeSet(merged).views).toHaveLength(3);
  });

  test('createViewsStore reopenLast restores closed tabs in LIFO order', () => {
    const store = createViewsStore({ persist: false, fallbackTarget: { kind: 'studio' } });
    const v1 = activeView(store.get())!;
    let v2Id = '';
    store.update((s) => {
      const r = openView(s, { kind: 'png' }, { now: 20 });
      v2Id = r.view.id;
      return r.state;
    });
    const res = closeView(store.get(), v2Id, 30);
    store.set(res.state);
    store.pushClosed(res.closed!);
    expect(store.canReopen()).toBe(true);
    expect(activeSet(store.get()).views.map((v) => v.id)).toEqual([v1.id]);

    const reopened = store.reopenLast(40);
    expect(reopened?.view.id).toBe(v2Id);
    expect(activeSet(store.get()).views).toHaveLength(2);
    store.destroy();
  });

  test('router round-trips /studio?view=<id> while keeping plain /studio clean', () => {
    expect(parseRoute('/studio')).toEqual({ view: 'studio' });
    expect(routePath({ view: 'studio' })).toBe('/studio');
    expect(parseRoute('/studio', '?view=v_abc')).toEqual({ view: 'studio', viewId: 'v_abc' });
    expect(routePath({ view: 'studio', viewId: 'v_abc' })).toBe('/studio?view=v_abc');
  });
});

describe('upgraded Space+Tab workspace switcher', () => {
  afterEach(cancelSwitcher);

  test('quick Space+Tab still flips modes; typing fuzzy-filters views; Delete closes highlighted view', () => {
    const pickMode = vi.fn();
    const pickView = vi.fn();
    const closeViewCb = vi.fn();
    const pickLayout = vi.fn();

    openSwitcher(
      [
        { id: 'canvas', label: 'Canvas', icon: 'mail' },
        { id: 'code', label: 'Code', icon: 'code' },
        { id: 'preview', label: 'Preview', icon: 'eye' },
      ],
      pickMode,
      {
        views: [
          { id: 'v1', label: 'Welcome.mah', detail: 'acme', icon: 'mail', active: true },
          { id: 'v2', label: 'Studio · Promo', detail: 'promo', icon: 'studio' },
          { id: 'v3', label: 'PNG fixer', icon: 'tImage' },
        ],
        onPickView: pickView,
        onCloseView: closeViewCb,
        layouts: [{ id: 'focus', name: 'Focus', builtIn: true }],
        onPickLayout: pickLayout,
      },
    );

    // Quick Space+Tab starts on Code (index 1) and releasing Space flips immediately.
    expect(isSwitcherOpen()).toBe(true);
    releaseSwitcher();
    expect(pickMode).toHaveBeenCalledWith('code');
    expect(pickView).not.toHaveBeenCalled();

    // Open again and fuzzy-filter to "png", then press Enter to pick it.
    openSwitcher(
      [
        { id: 'canvas', label: 'Canvas', icon: 'mail' },
        { id: 'code', label: 'Code', icon: 'code' },
      ],
      pickMode,
      {
        views: [
          { id: 'v1', label: 'Welcome.mah', icon: 'mail', active: true },
          { id: 'v2', label: 'PNG fixer', icon: 'tImage' },
        ],
        onPickView: pickView,
        onCloseView: closeViewCb,
      },
    );
    switcherKey(new KeyboardEvent('keydown', { key: 'p' }), false);
    switcherKey(new KeyboardEvent('keydown', { key: 'n' }), false);
    switcherKey(new KeyboardEvent('keydown', { key: 'g' }), false);
    switcherKey(new KeyboardEvent('keydown', { key: 'Enter' }), false);
    expect(pickView).toHaveBeenCalledWith('v2');

    // Open again, filter to "wel", press Delete to close highlighted tab.
    openSwitcher(
      [{ id: 'canvas', label: 'Canvas', icon: 'mail' }],
      pickMode,
      {
        immediate: true,
        views: [
          { id: 'v1', label: 'Welcome.mah', icon: 'mail' },
          { id: 'v2', label: 'Studio', icon: 'studio' },
        ],
        onPickView: pickView,
        onCloseView: closeViewCb,
      },
    );
    switcherKey(new KeyboardEvent('keydown', { key: 'w' }), false);
    switcherKey(new KeyboardEvent('keydown', { key: 'e' }), false);
    switcherKey(new KeyboardEvent('keydown', { key: 'l' }), false);
    switcherKey(new KeyboardEvent('keydown', { key: 'Delete' }), false);
    expect(closeViewCb).toHaveBeenCalledWith('v1');
  });

  test('on a page without modes a quick press goes to the tab before; the projects page stays', () => {
    const pick = vi.fn();
    const close = vi.fn();
    const views = [
      { id: 'compat', label: 'Compatibility', icon: 'guide' as const, active: true },
      { id: 'mail', label: 'Welcome.mah', icon: 'mail' as const },
      { id: 'projects', label: 'Projects', icon: 'folder' as const, fixed: true },
    ];
    const open = (list: SwitcherViewEntry[] = views) => openSwitcher([], vi.fn(), { views: list, onPickView: pick, onCloseView: close });
    open();
    releaseSwitcher();
    expect(pick).toHaveBeenLastCalledWith('mail');
    // Settings lies over the tab one came from: that one is first.
    open(views.map((v) => ({ ...v, active: false })));
    releaseSwitcher();
    expect(pick).toHaveBeenLastCalledWith('compat');
    open();
    switcherKey(new KeyboardEvent('keydown', { key: 'Tab' }), false);
    switcherKey(new KeyboardEvent('keydown', { key: 'Delete' }), false);
    expect(close).not.toHaveBeenCalled();
    releaseSwitcher();
    expect(pick).toHaveBeenLastCalledWith('projects');
    // Back round to where one is: nothing to do.
    pick.mockClear();
    open([views[0]]);
    releaseSwitcher();
    expect(pick).not.toHaveBeenCalled();
  });
});
