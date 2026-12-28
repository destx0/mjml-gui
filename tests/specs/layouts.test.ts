/**
 * Saved Layouts system: built-in presets, custom CRUD + persistence,
 * export/import validation, viewport width clamping (>= 320px canvas),
 * and apply + Undo restoration.
 */
import { BUILT_IN_LAYOUTS, isBuiltInLayout } from '../../src/layouts/builtIn';
import {
  type Layout,
  type StudioLayoutSnapshot,
  clampLayoutWidths,
  exportLayoutJson,
  importLayoutJson,
  validateLayout,
} from '../../src/layouts/model';
import { applyLayoutById, registerStudioLayoutAdapter } from '../../src/layouts/registry';
import {
  LAYOUTS_STORAGE_KEY,
  _resetLayoutsStoreForTests,
  deleteCustomLayout,
  getActiveLayoutId,
  hasSessionLayoutOverride,
  importCustomLayout,
  listCustomLayouts,
  listLayouts,
  reloadLayoutsStore,
  renameCustomLayout,
  restoreCustomLayout,
  saveCustomLayout,
} from '../../src/layouts/store';
import { CENTER_MIN } from '../../src/ui/dock/model';

beforeEach(() => {
  localStorage.removeItem(LAYOUTS_STORAGE_KEY);
  document.querySelectorAll('.mjws-toasts').forEach((n) => n.remove());
  _resetLayoutsStoreForTests();
});

test('a layout file’s icon is one of ours, or none', () => {
  const file = (icon: unknown) => JSON.stringify({ v: 1, name: 'Desk', icon, editor: { leftOpen: true, rightOpen: true } });
  const icon = (value: unknown) => (importLayoutJson(file(value), []) as { layout: Layout }).layout.icon;
  expect(icon('eye')).toBe('eye');
  for (const bad of ['"><img src=x onerror=alert(1)>', 'eye"', ' eye ', 'constructor', '__proto__', '', 7, null, ['eye']]) expect(icon(bad), String(bad)).toBeUndefined();
});

describe('Saved Layouts model, clamping & import/export', () => {
  test('ships all 6 built-in presets including Blender and prevents overwriting or deleting them', () => {
    const names = BUILT_IN_LAYOUTS.map((l) => l.name);
    expect(names).toEqual(['Default', 'Focus', 'Code first', 'Design and preview', 'Review', 'Blender']);

    expect(renameCustomLayout('focus', 'Hacked')).toBeNull();
    expect(deleteCustomLayout('review')).toBeNull();
    expect(deleteCustomLayout('blender')).toBeNull();

    const blender = BUILT_IN_LAYOUTS.find((l) => l.id === 'blender')!;
    expect(blender.editor?.dock?.left.open).toBe(true);
    expect(blender.editor?.dock?.right.open).toBe(true);
    expect(blender.editor?.dock?.right.railSide).toBe('left');
    expect(blender.editor?.dock?.bottom.open).toBe(true);
    expect(blender.studio?.clientsPlace).toBe('right');
    expect(blender.studio?.inspectorOpen).toBe(true);

    // Saving over a built-in name creates a custom copy instead of mutating the built-in.
    const res = saveCustomLayout('Focus', { editor: { leftOpen: false, rightOpen: false } }, { overwriteId: 'focus' });
    expect(res.createdCopy).toBe(true);
    expect(isBuiltInLayout(res.layout.id)).toBe(false);
    expect(res.layout.name).toBe('Focus copy');
    expect(listLayouts().find((l) => l.id === 'focus')?.name).toBe('Focus');
  });

  test('custom layouts persist in localStorage and support overwrite, rename, delete + undo', () => {
    const saved = saveCustomLayout('Morning desk', {
      editor: { mode: 'canvas', leftOpen: true, leftWidth: 440, rightOpen: true, rightWidth: 280 },
    });
    expect(saved.createdCopy).toBe(false);
    expect(listCustomLayouts()).toHaveLength(1);

    // Overwrite in place.
    const updated = saveCustomLayout(
      'Morning desk',
      { editor: { mode: 'code', leftOpen: true, leftWidth: 520, rightOpen: false } },
      { overwriteId: saved.layout.id },
    );
    expect(updated.layout.id).toBe(saved.layout.id);
    expect(updated.layout.editor?.mode).toBe('code');

    // Rename.
    const renamed = renameCustomLayout(saved.layout.id, 'Afternoon code');
    expect(renamed?.name).toBe('Afternoon code');

    // Reload from localStorage simulates next browser session.
    reloadLayoutsStore();
    expect(listCustomLayouts()).toHaveLength(1);
    expect(listCustomLayouts()[0].name).toBe('Afternoon code');
    expect(listCustomLayouts()[0].editor?.mode).toBe('code');

    // Delete + undo restore.
    const deleted = deleteCustomLayout(saved.layout.id);
    expect(deleted).not.toBeNull();
    expect(listCustomLayouts()).toHaveLength(0);
    restoreCustomLayout(deleted!);
    expect(listCustomLayouts()).toHaveLength(1);
    expect(listCustomLayouts()[0].id).toBe(saved.layout.id);
  });

  test('export/import validates schema version, strips builtIn, and assigns fresh id', () => {
    const json = exportLayoutJson(BUILT_IN_LAYOUTS[4]);
    const parsed = JSON.parse(json);
    expect(parsed.v).toBe(1);
    expect(parsed.builtIn).toBeUndefined();

    const imported = importLayoutJson(json, ['review']);
    expect('layout' in imported).toBe(true);
    if ('layout' in imported) {
      expect(imported.layout.id).not.toBe('review');
      expect(imported.layout.builtIn).toBeUndefined();
      expect(imported.layout.name).toBe('Review');
    }

    // Store import avoids name clash with built-in "Review" too.
    const inStore = importCustomLayout(json);
    expect('layout' in inStore).toBe(true);
    if ('layout' in inStore) {
      expect(inStore.layout.name).toBe('Review copy');
      expect(listCustomLayouts().some((l) => l.id === inStore.layout.id)).toBe(true);
    }

    // Rejects wrong version & malformed JSON.
    expect('error' in importLayoutJson('{broken', [])).toBe(true);
    expect('error' in importLayoutJson(JSON.stringify({ v: 2, name: 'Bad', editor: { leftOpen: false, rightOpen: true } }), [])).toBe(true);
    expect(validateLayout({ v: 1, id: 'x', name: 'Empty' })).toBeNull();
  });

  test('clampLayoutWidths always preserves >= 320px canvas room', () => {
    const wide: Layout = {
      v: 1,
      id: 'wide',
      name: 'Wide',
      editor: { mode: 'canvas', leftOpen: true, leftWidth: 700, rightOpen: true, rightWidth: 500 },
      studio: { view: 'both', drawerOpen: true, drawerWidth: 320, leftWidth: 900, rightOpen: true, clientsPlace: 'right', clientsWidth: 300 },
    };

    const clamped1280 = clampLayoutWidths(wide, 1280);
    const edLeft = clamped1280.editor!.leftOpen ? clamped1280.editor!.leftWidth! : 0;
    const edRight = clamped1280.editor!.rightOpen ? clamped1280.editor!.rightWidth! : 0;
    expect(1280 - edLeft - edRight).toBeGreaterThanOrEqual(CENTER_MIN);

    // Very narrow viewport closes right panel first so canvas stays >= 320px.
    const clamped800 = clampLayoutWidths(wide, 800);
    const edLeft8 = clamped800.editor!.leftOpen ? clamped800.editor!.leftWidth! : 0;
    const edRight8 = clamped800.editor!.rightOpen ? clamped800.editor!.rightWidth! : 0;
    expect(800 - edLeft8 - edRight8).toBeGreaterThanOrEqual(CENTER_MIN);
    expect(clamped800.editor!.rightOpen).toBe(false);
  });

  test('applyLayoutById applies to Studio adapter, sets session override, and Undo toast restores previous state', () => {
    let currentStudio: StudioLayoutSnapshot = {
      view: 'both',
      mode: 'input',
      drawerOpen: true,
      drawerView: 'files',
      drawerWidth: 236,
      leftWidth: 560,
      rightOpen: true,
      clientsPlace: 'float',
    };

    const off = registerStudioLayoutAdapter({
      capture: () => ({ ...currentStudio }),
      apply: (snap) => {
        currentStudio = { ...currentStudio, ...snap };
      },
    });

    try {
      expect(hasSessionLayoutOverride()).toBe(false);
      expect(applyLayoutById('review')).toBe(true);
      expect(hasSessionLayoutOverride()).toBe(true);
      expect(getActiveLayoutId()).toBe('review');
      expect(currentStudio.mode).toBe('split');
      expect(currentStudio.drawerView).toBe('changes');

      // Toast shows "Layout: Review" with an Undo button that restores previous state.
      const toastEl = document.querySelector<HTMLElement>('.mjws-toast');
      expect(toastEl?.textContent).toContain('Layout: Review');
      const undoBtn = toastEl?.querySelector<HTMLButtonElement>('.mjws-toast-action');
      expect(undoBtn?.textContent).toBe('Undo');
      undoBtn!.click();

      expect(currentStudio.mode).toBe('input');
      expect(currentStudio.drawerView).toBe('files');
      expect(getActiveLayoutId()).toBeNull();
    } finally {
      off();
    }
  });
});
