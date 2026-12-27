/**
 * The docks with what keeps them: saved layouts, workspaces, what the docks
 * replaced (widths and tabs kept apart), a settings file, and panels off their rail.
 */
import grapesjs, { type Editor } from 'grapesjs';
import mahmail from '../../src';
import { applyLayoutById, bindLayoutEditor, captureCurrentLayout, setLayoutWorkspaceKey } from '../../src/layouts/registry';
import { _resetLayoutsStoreForTests, saveCustomLayout } from '../../src/layouts/store';
import { exportedSettings, importSettings } from '../../src/settings/snapshot';
import type { DockHost } from '../../src/ui/dock/host';
import { layoutKey } from '../../src/ui/dock/store';
import { tabStore } from '../../src/ui/tabs/tabOrder';
import { mountShell, type Shell } from '../../src/ui/shell';

const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const rail = (host: DockHost, side: 'left' | 'right' | 'bottom') => Array.from(host.getRailEl(side).querySelectorAll<HTMLElement>('[data-panel]')).map((b) => b.dataset.panel);
const kept = (ws = 'default') => JSON.parse(localStorage.getItem(layoutKey('editor', ws)) || 'null');

describe('the docks and what keeps them', () => {
  let editor: Editor;
  let shell: Shell;
  let host: DockHost;
  const start = async () => {
    document.body.innerHTML = '<div id="gjs"></div>';
    Object.defineProperty(window, 'innerWidth', { value: 1600, configurable: true, writable: true });
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    await new Promise<void>((done) => editor.on('change:readyLoad', () => done()));
    shell = mountShell(editor, {} as any);
    host = shell.dockHost;
    ['history', 'data', 'classes'].forEach((id) => host.registerPanel({ id, label: id, icon: 'layers', el: document.createElement('div'), home: 'right' }));
    await wait();
  };
  beforeEach(async () => {
    localStorage.clear();
    tabStore('right').set({ order: [], hidden: [] });
    _resetLayoutsStoreForTests();
    await start();
  });
  afterEach(() => {
    bindLayoutEditor(null);
    setLayoutWorkspaceKey(null);
    editor.destroy();
  });

  test('a saved layout has every panel’s place, each rail’s edge and the sizes, and Undo goes back', () => {
    bindLayoutEditor(editor);
    host.movePanel('history', 'bottom');
    host.movePanel('classes', 'left');
    host.setRailSide('right', 'top');
    host.setRailSide('bottom', 'bottom');
    host.setSideSize('right', 360);
    const { layout } = saveCustomLayout('Mine', captureCurrentLayout());

    host.resetLayout();
    expect(host.getPanelSide('history')).toBe('right');
    applyLayoutById(layout.id);
    expect(host.getPanelSide('history')).toBe('bottom');
    expect(host.getPanelSide('classes')).toBe('left');
    expect(host.getRailSide('right')).toBe('top');
    expect(host.getRailSide('bottom')).toBe('bottom');
    expect(host.getSideSize('right')).toBe(360);
    expect(kept().right.size).toBe(360);

    Array.from(document.querySelectorAll<HTMLButtonElement>('.mjws-toast-action')).pop()!.click();
    expect(host.getPanelSide('history')).toBe('right');
    expect(host.getRailSide('right')).toBe('right');
  });

  test('the built-in layouts show what they say', () => {
    bindLayoutEditor(editor);
    applyLayoutById('focus', { silent: true });
    expect((['left', 'right', 'bottom'] as const).some((s) => host.isSideOpen(s))).toBe(false);
    applyLayoutById('default', { silent: true });
    expect(host.getActivePanel('right')).toBe('design');
    expect(host.isSideOpen('left')).toBe(false);
    applyLayoutById('review', { silent: true });
    expect(host.isSideOpen('right')).toBe(true);
    expect(host.getActivePanel('right')).toBe('history');
  });

  test('panels in groups of their own all open from the one rail', () => {
    host.applyPreset('design');
    expect(rail(host, 'right')).toContain('elements');
    host.activatePanel('elements');
    expect(host.isPanelVisible('elements')).toBe(true);
    expect(host.isPanelVisible('design')).toBe(false);
  });

  test('each workspace has its own; a new one starts as the one before it', () => {
    bindLayoutEditor(editor);
    setLayoutWorkspaceKey('a');
    host.movePanel('history', 'bottom');
    setLayoutWorkspaceKey('b');
    expect(host.getPanelSide('history')).toBe('bottom');
    host.movePanel('history', 'left');
    setLayoutWorkspaceKey('a');
    expect(host.getPanelSide('history')).toBe('bottom');
    expect(kept('b').left.groups[0].tabs).toContain('history');
  });

  test('off the rail and back; the last one closes its dock; opened by name it shows', () => {
    host.hidePanel('data');
    expect(rail(host, 'right')).not.toContain('data');
    host.activatePanel('data');
    expect(host.isPanelVisible('data')).toBe(true);
    host.activatePanel('design');
    expect(rail(host, 'right')).not.toContain('data');
    // A place on the rail counts those hidden too.
    host.reorderPanel('right', 'design', 1);
    expect(rail(host, 'right').slice(0, 2)).toEqual(['elements', 'design']);

    host.movePanel('history', 'left');
    host.hidePanel('history');
    expect(host.isSideOpen('left')).toBe(false);
    host.setSideOpen('left', true);
    expect(host.isPanelVisible('history')).toBe(true);
    host.resetLayout();
    expect(rail(host, 'right')).toContain('data');
  });

  test('a drop on an open dock ends the drag', () => {
    host.movePanel('history', 'bottom');
    const btn = host.getRailEl('right').querySelector<HTMLElement>('[data-panel="classes"]')!;
    btn.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
    const zone = (side: string) => document.querySelector<HTMLElement>(`[data-drop-side="${side}"]`)!;
    expect([zone('left').hidden, zone('right').hidden, zone('bottom').hidden]).toEqual([false, true, true]);
    shell.bottom.querySelector('.mj-dock-panels')!.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    expect(host.getPanelSide('classes')).toBe('bottom');
    expect(document.documentElement.classList.contains('mjml-dock-dragging')).toBe(false);
  });

  test('the width, the open tab and a closed panel from before the docks', async () => {
    editor.destroy();
    localStorage.clear();
    localStorage.setItem('mjml-views-width', '350');
    localStorage.setItem('mjml-right-tab', 'elements');
    await start();
    expect(host.getSideSize('right')).toBe(350);
    expect(host.getActivePanel('right')).toBe('elements');
    host.setSideSize('right', 400);
    editor.destroy();
    // Now the layout says so, whatever is left of the old.
    localStorage.setItem('mjml-right-open', 'closed');
    await start();
    expect(host.getSideSize('right')).toBe(400);
    expect(host.isSideOpen('right')).toBe(true);
    host.resetLayout();
    expect(localStorage.getItem('mjml-views-width')).toBeNull();
    expect(localStorage.getItem('mjml-right-open')).toBeNull();
  });

  test('a settings file has the layouts, looks and tabs, never drafts; the docks follow it at once', async () => {
    host.movePanel('history', 'bottom');
    const names = ['mahmail.views', 'mahmail.layouts', 'mahmail.look', 'mahmail.iconPack'];
    names.forEach((k) => localStorage.setItem(k, '{}'));
    localStorage.setItem('mahmail.code.drafts', '[["a",{"text":"secret","base":""}]]');
    const out = exportedSettings();
    expect(Object.keys(out)).toEqual(expect.arrayContaining([...names, layoutKey('editor')]));
    expect(JSON.stringify(out)).not.toContain('secret');

    host.resetLayout();
    const file = { text: async () => JSON.stringify({ storage: { [layoutKey('editor')]: out[layoutKey('editor')], 'mahmail.code.drafts': '[]' } }) } as File;
    await importSettings(file);
    expect(host.getPanelSide('history')).toBe('bottom');
    expect(localStorage.getItem('mahmail.code.drafts')).toContain('secret');
  });
});
