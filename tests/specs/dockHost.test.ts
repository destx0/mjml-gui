/**
 * Editor 3-dock workbench host, 4-edge Blender icon rails, drag-and-drop &
 * context-menu panel moves, standalone side views, presets, persistence,
 * canvas >= 320 px protection, and live icon-pack reactivity.
 */
import grapesjs, { type Editor } from 'grapesjs';
import mahmail from '../../src';
import { applyIconPack, DEFAULT_ICON_PACK, ICON_PACKS, loadIconPack } from '../../src/icons';
import { createCodeViewsBridge } from '../../src/ui/dock/codeBridge';
import { createDockHost, getDockHost, reparentPreserve } from '../../src/ui/dock/host';
import { CENTER_MIN, type DockSide, type RailSide, createDockState } from '../../src/ui/dock/model';
import { DOCK_PRESETS } from '../../src/ui/dock/presets';
import { layoutKey, saveLayout } from '../../src/ui/dock/store';
import { getLayout } from '../../src/ui/layout';
import { mountShell, type Shell } from '../../src/ui/shell';

// A pack is fetched when it is first used: here they are all there.
beforeAll(() => Promise.all(ICON_PACKS.map((p) => loadIconPack(p.id))));

const flush = () => new Promise((r) => setTimeout(r, 20));

function makeStubEditor(width = 1600, height = 900) {
  const root = document.createElement('div');
  root.className = 'gjs-editor-cont';
  const editorEl = document.createElement('div');
  editorEl.className = 'gjs-editor';
  root.appendChild(editorEl);
  document.body.appendChild(root);
  let curW = width;
  let curH = height;
  Object.defineProperty(root, 'clientWidth', { configurable: true, get: () => curW });
  Object.defineProperty(root, 'clientHeight', { configurable: true, get: () => curH });
  const handlers: Record<string, ((...a: any[]) => void)[]> = {};
  const editor: any = {
    getContainer: () => root,
    getEl: () => editorEl,
    refresh: vi.fn(),
    trigger: (ev: string, ...args: any[]) => (handlers[ev] || []).forEach((h) => h(...args)),
    on: (evs: string, h: (...a: any[]) => void) => evs.split(' ').forEach((ev) => (handlers[ev] = [...(handlers[ev] || []), h])),
    off: (evs: string, h: (...a: any[]) => void) => evs.split(' ').forEach((ev) => (handlers[ev] = (handlers[ev] || []).filter((x) => x !== h))),
    destroy: () => {
      editor.trigger('destroy');
      root.remove();
    },
  };
  return {
    editor: editor as Editor,
    root,
    editorEl,
    setSize: (w: number, h = curH) => {
      curW = w;
      curH = h;
    },
  };
}

function makeContainers(overlayHost: HTMLElement) {
  const left = document.createElement('div');
  const right = document.createElement('div');
  const bottom = document.createElement('div');
  overlayHost.append(left, right, bottom);
  return { left, right, bottom, overlayHost };
}

function makePanelEl(text: string) {
  const el = document.createElement('div');
  el.textContent = text;
  return el;
}

describe('DockHost: 3-dock workbench, 4-edge Blender rails & persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    applyIconPack(DEFAULT_ICON_PACK, false);
  });

  afterEach(() => {
    document.querySelectorAll('.mjml-menu').forEach((m) => m.remove());
    applyIconPack(DEFAULT_ICON_PACK, false);
  });

  test('on a phone a dock lies over the canvas: only once asked for, one at a time, and nothing of it is kept', () => {
    const stub = makeStubEditor(360, 740);
    const host = createDockHost({ editor: stub.editor, containers: makeContainers(stub.editorEl), workspaceKey: 'ws-phone' });
    host.registerPanel({ id: 'design', label: 'Design', icon: 'settings', el: makePanelEl('Design'), home: 'right' });
    host.registerPanel({ id: 'files', label: 'Files', icon: 'folder', el: makePanelEl('Files'), home: 'left' });
    const before = JSON.stringify(host.captureState());
    const open = () => (['left', 'right', 'bottom'] as DockSide[]).filter((s) => host.isSideOpen(s));
    expect(open()).toEqual([]);
    host.setSideOpen('right', true);
    expect(open()).toEqual(['right']);
    host.setSideOpen('left', true);
    expect(open()).toEqual(['left']);
    host.setSideOpen('left', false);
    expect(open()).toEqual([]);
    expect(JSON.stringify(host.captureState())).toBe(before);
    host.destroy();
    stub.editor.destroy();
  });

  test('moves History, Classes, Files, and Changes across Left, Right, and Bottom with DOM reparenting and persistence across reload', () => {
    const first = makeStubEditor(1600, 900);
    const containers = makeContainers(first.editorEl);
    const host = createDockHost({ editor: first.editor, containers, workspaceKey: 'ws-move' });

    const historyEl = makePanelEl('History body');
    const classesEl = makePanelEl('Classes body');
    const filesEl = makePanelEl('Files body');
    const changesEl = makePanelEl('Changes body');
    const designEl = makePanelEl('Design body');

    const shownLog: string[] = [];
    const hiddenLog: string[] = [];

    host.registerPanel({ id: 'design', label: 'Design', icon: 'settings', el: designEl, home: 'right', onShow: () => shownLog.push('design'), onHide: () => hiddenLog.push('design') });
    host.registerPanel({ id: 'history', label: 'History', icon: 'history', el: historyEl, home: 'right', onShow: () => shownLog.push('history'), onHide: () => hiddenLog.push('history') });
    host.registerPanel({ id: 'classes', label: 'Classes', icon: 'style', el: classesEl, home: 'right', onShow: () => shownLog.push('classes'), onHide: () => hiddenLog.push('classes') });
    host.registerPanel({ id: 'files', label: 'Files', icon: 'folder', el: filesEl, home: 'left', onShow: () => shownLog.push('files'), onHide: () => hiddenLog.push('files') });
    host.registerPanel({ id: 'changes', label: 'Changes', icon: 'branch', el: changesEl, home: 'left', onShow: () => shownLog.push('changes'), onHide: () => hiddenLog.push('changes') });

    // Move History to Bottom dock -> Bottom opens, DOM reparented into bottom container.
    host.movePanel('history', 'bottom');
    expect(host.getPanelSide('history')).toBe('bottom');
    expect(host.isSideOpen('bottom')).toBe(true);
    expect(containers.bottom.contains(historyEl)).toBe(true);
    expect(host.isPanelVisible('history')).toBe(true);

    // Move Classes to Left dock -> Left opens, DOM reparented into left container.
    host.movePanel('classes', 'left');
    expect(host.getPanelSide('classes')).toBe('left');
    expect(host.isSideOpen('left')).toBe(true);
    expect(containers.left.contains(classesEl)).toBe(true);

    // Move Files to Right dock and Changes to Bottom dock.
    host.movePanel('files', 'right');
    host.movePanel('changes', 'bottom');
    expect(containers.right.contains(filesEl)).toBe(true);
    expect(containers.bottom.contains(changesEl)).toBe(true);
    expect(shownLog).toContain('history');
    expect(shownLog).toContain('classes');
    expect(shownLog).toContain('files');
    expect(shownLog).toContain('changes');
    expect(hiddenLog).toContain('history'); // replaced by changes on bottom

    // Reload: tear down and recreate DockHost with the same localStorage + lazy panel registration.
    host.destroy();
    first.editor.destroy();

    const second = makeStubEditor(1600, 900);
    const containers2 = makeContainers(second.editorEl);
    const host2 = createDockHost({ editor: second.editor, containers: containers2, workspaceKey: 'ws-move' });
    // Register panels lazily (same as app startup).
    const h2 = makePanelEl('History 2');
    const c2 = makePanelEl('Classes 2');
    const f2 = makePanelEl('Files 2');
    const g2 = makePanelEl('Changes 2');
    const d2 = makePanelEl('Design 2');
    host2.registerPanel({ id: 'design', label: 'Design', icon: 'settings', el: d2, home: 'right' });
    host2.registerPanel({ id: 'history', label: 'History', icon: 'history', el: h2, home: 'right' });
    host2.registerPanel({ id: 'classes', label: 'Classes', icon: 'style', el: c2, home: 'right' });
    host2.registerPanel({ id: 'files', label: 'Files', icon: 'folder', el: f2, home: 'left' });
    host2.registerPanel({ id: 'changes', label: 'Changes', icon: 'branch', el: g2, home: 'left' });

    expect(host2.getPanelSide('history')).toBe('bottom');
    expect(host2.getPanelSide('changes')).toBe('bottom');
    expect(host2.getPanelSide('classes')).toBe('left');
    expect(host2.getPanelSide('files')).toBe('right');
    expect(containers2.bottom.contains(h2)).toBe(true);
    expect(containers2.bottom.contains(g2)).toBe(true);
    expect(containers2.left.contains(c2)).toBe(true);
    expect(containers2.right.contains(f2)).toBe(true);
    expect(host2.isSideOpen('bottom')).toBe(true);
    expect(host2.isSideOpen('left')).toBe(true);
    expect(host2.isSideOpen('right')).toBe(true);

    host2.destroy();
    second.editor.destroy();
  });

  test('drag-and-drop from Blender rail onto drop-zone overlay moves panel and reorders within rail', () => {
    const stub = makeStubEditor(1600, 900);
    const containers = makeContainers(stub.editorEl);
    const host = createDockHost({ editor: stub.editor, containers });
    const designEl = makePanelEl('Design');
    const elementsEl = makePanelEl('Elements');
    const historyEl = makePanelEl('History');
    host.registerPanel({ id: 'design', label: 'Design', icon: 'settings', el: designEl, home: 'right' });
    host.registerPanel({ id: 'elements', label: 'Elements', icon: 'blocks', el: elementsEl, home: 'right' });
    host.registerPanel({ id: 'history', label: 'History', icon: 'history', el: historyEl, home: 'right' });

    // Drag History button from Right rail onto Bottom drop-zone overlay.
    const rightRail = host.getRailEl('right');
    const historyBtn = rightRail.querySelector<HTMLButtonElement>('[data-panel="history"]')!;
    expect(historyBtn).toBeTruthy();

    historyBtn.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
    expect(document.documentElement.classList.contains('mjml-dock-dragging')).toBe(true);

    const bottomZone = stub.editorEl.querySelector<HTMLElement>('.mj-dock-dropzone--bottom')!;
    bottomZone.dispatchEvent(new Event('dragover', { bubbles: true, cancelable: true }));
    expect(bottomZone.classList.contains('is-over')).toBe(true);

    bottomZone.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    expect(host.getPanelSide('history')).toBe('bottom');
    expect(containers.bottom.contains(historyEl)).toBe(true);
    expect(document.documentElement.classList.contains('mjml-dock-dragging')).toBe(false);

    // Reorder Elements before Design within Right rail via dragover/drop on rail button.
    const elementsBtn = rightRail.querySelector<HTMLButtonElement>('[data-panel="elements"]')!;
    const designBtn = rightRail.querySelector<HTMLButtonElement>('[data-panel="design"]')!;
    elementsBtn.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
    designBtn.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    const orderAfter = Array.from(rightRail.querySelectorAll<HTMLElement>('[data-panel]')).map((b) => b.dataset.panel);
    expect(orderAfter[0]).toBe('elements');

    host.destroy();
    stub.editor.destroy();
  });

  test('right-click context menu on a Blender rail icon moves panels, changes rail edge, hides, and resets layout', () => {
    const stub = makeStubEditor(1600, 900);
    const containers = makeContainers(stub.editorEl);
    const host = createDockHost({ editor: stub.editor, containers });
    host.registerPanel({ id: 'design', label: 'Design', icon: 'settings', el: makePanelEl('Design'), home: 'right' });
    host.registerPanel({ id: 'history', label: 'History', icon: 'history', el: makePanelEl('History'), home: 'right' });

    const rightRail = host.getRailEl('right');
    const historyBtn = rightRail.querySelector<HTMLButtonElement>('[data-panel="history"]')!;
    historyBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 120 }));

    const menu = document.querySelector<HTMLElement>('.mjml-menu')!;
    expect(menu).toBeTruthy();
    const clickItem = (label: string) => {
      const btn = Array.from(document.querySelectorAll<HTMLButtonElement>('.mjml-menu button')).find((b) => b.textContent?.trim() === label);
      expect(btn).toBeTruthy();
      btn!.click();
    };

    // Move History to Left via context menu.
    clickItem('Move to Left');
    expect(host.getPanelSide('history')).toBe('left');
    expect(host.isSideOpen('left')).toBe(true);

    // Right-click History in Left rail -> change Left rail edge to Bottom.
    const leftRail = host.getRailEl('left');
    leftRail.querySelector<HTMLButtonElement>('[data-panel="history"]')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    clickItem('Bottom');
    expect(host.getRailSide('left')).toBe('bottom');
    expect(leftRail.getAttribute('aria-orientation')).toBe('horizontal');

    // Right-click again -> Reset layout.
    leftRail.querySelector<HTMLButtonElement>('[data-panel="history"]')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    clickItem('Reset layout');
    expect(host.getPanelSide('history')).toBe('right');
    expect(host.getRailSide('left')).toBe('left');

    host.destroy();
    stub.editor.destroy();
  });

  test('no title over a panel: the dock’s menu and close stand at the far end of its rail, on every edge', () => {
    const stub = makeStubEditor(1600, 900);
    const containers = makeContainers(stub.editorEl);
    const host = createDockHost({ editor: stub.editor, containers });
    host.registerPanel({ id: 'design', label: 'Design', icon: 'settings', el: makePanelEl('Fields'), home: 'right' });
    host.registerPanel({ id: 'history', label: 'History', icon: 'history', el: makePanelEl('Versions'), home: 'right' });
    const pick = document.createElement('button');
    host.addRailAction(pick, 'history');

    const slot = host.getSlotEl('right');
    const rail = host.getRailEl('right');
    // The panel starts at the top; its name is for screen readers, and in the icon's tooltip.
    expect(Array.from(slot.querySelector('.mj-dock-body')!.children, (c) => c.className)).toEqual(['mj-dock-panels']);
    expect(slot.querySelector('.mj-dock-body')!.textContent).toBe('FieldsVersions');
    expect(slot.querySelector('[data-dock-panel="design"]')!.getAttribute('aria-label')).toBe('Design');

    const tail = rail.querySelector('.mj-dock-rail-tail')!;
    const [menu, close] = Array.from(tail.querySelectorAll<HTMLButtonElement>('.mj-dock-rail-tool'));
    for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
      host.setRailSide('right', edge);
      expect(rail.lastElementChild).toBe(tail);
    }
    // Not tabs: the arrow keys go from icon to icon, Tab gets to these.
    expect(rail.querySelector('[role="tablist"]')!.contains(tail)).toBe(false);
    expect([menu, close].map((b) => [b.tabIndex, !!b.title, b.getAttribute('aria-label')])).toEqual([
      [0, true, 'Right dock options'],
      [0, true, 'Hide right dock'],
    ]);

    // A panel's own tool is there while the panel is, and moves with it.
    expect([tail.contains(pick), pick.hidden]).toEqual([true, true]);
    host.activatePanel('history');
    expect(pick.hidden).toBe(false);
    host.movePanel('history', 'left');
    expect(host.getRailEl('left').contains(pick)).toBe(true);

    const labels = () => Array.from(document.querySelectorAll('.mjml-menu button'), (b) => b.textContent!.trim());
    menu.click();
    expect(labels()).toEqual(expect.arrayContaining(['Move to Bottom', 'Top', 'Hide panel', 'Reset layout']));
    document.querySelector('.mjml-menu')!.remove();
    // A right-click between the icons, too.
    rail.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(labels()).toContain('Reset layout');
    document.querySelector('.mjml-menu')!.remove();

    close.click();
    expect(host.isSideOpen('right')).toBe(false);
    host.destroy();
    stub.editor.destroy();
  });

  test('every dock rail supports all 4 edges with proper ARIA orientation, keyboard navigation, and persistence', () => {
    const stub = makeStubEditor(1600, 900);
    const containers = makeContainers(stub.editorEl);
    const host = createDockHost({ editor: stub.editor, containers, workspaceKey: 'ws-rails' });
    host.registerPanel({ id: 'design', label: 'Design', icon: 'settings', el: makePanelEl('Design'), home: 'right' });
    host.registerPanel({ id: 'elements', label: 'Elements', icon: 'blocks', el: makePanelEl('Elements'), home: 'right' });
    host.registerPanel({ id: 'history', label: 'History', icon: 'history', el: makePanelEl('History'), home: 'right' });

    const rail = host.getRailEl('right');
    const slot = host.getSlotEl('right');
    const checkEdge = (edge: RailSide, expectedOrientation: 'vertical' | 'horizontal', nextKey: string, prevKey: string) => {
      host.setRailSide('right', edge);
      expect(host.getRailSide('right')).toBe(edge);
      expect(slot.dataset.railSide).toBe(edge);
      expect(rail.dataset.edge).toBe(edge);
      expect(rail.getAttribute('aria-orientation')).toBe(expectedOrientation);

      host.activatePanel('design');
      const designBtn = rail.querySelector<HTMLButtonElement>('[data-panel="design"]')!;
      designBtn.focus();
      designBtn.dispatchEvent(new KeyboardEvent('keydown', { key: nextKey, bubbles: true, cancelable: true }));
      expect(host.getActivePanel('right')).toBe('elements');

      const elementsBtn = rail.querySelector<HTMLButtonElement>('[data-panel="elements"]')!;
      elementsBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
      expect(host.getActivePanel('right')).toBe('history');

      const historyBtn = rail.querySelector<HTMLButtonElement>('[data-panel="history"]')!;
      historyBtn.dispatchEvent(new KeyboardEvent('keydown', { key: prevKey, bubbles: true, cancelable: true }));
      expect(host.getActivePanel('right')).toBe('elements');

      elementsBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
      expect(host.getActivePanel('right')).toBe('design');
    };

    checkEdge('left', 'vertical', 'ArrowDown', 'ArrowUp');
    checkEdge('right', 'vertical', 'ArrowDown', 'ArrowUp');
    checkEdge('top', 'horizontal', 'ArrowRight', 'ArrowLeft');
    checkEdge('bottom', 'horizontal', 'ArrowRight', 'ArrowLeft');

    // Persist bottom edge for right dock, top for left dock, right for bottom dock.
    host.setRailSide('left', 'top');
    host.setRailSide('bottom', 'right');
    host.destroy();
    stub.editor.destroy();

    const stub2 = makeStubEditor(1600, 900);
    const host2 = createDockHost({ editor: stub2.editor, containers: makeContainers(stub2.editorEl), workspaceKey: 'ws-rails' });
    expect([host2.getRailSide('left'), host2.getRailSide('right'), host2.getRailSide('bottom')]).toEqual(['top', 'bottom', 'right']);
    host2.destroy();
    stub2.editor.destroy();
  });

  test('dock presets, reset layout, canvas >= 320px protection without clobbering saved state, and external saveLayout sync', () => {
    const stub = makeStubEditor(1600, 900);
    const containers = makeContainers(stub.editorEl);
    const host = createDockHost({ editor: stub.editor, containers, workspaceKey: 'ws-presets' });
    const ids: Array<[string, DockSide]> = [
      ['files', 'left'], ['layers', 'left'], ['search', 'left'], ['changes', 'left'], ['graph', 'left'],
      ['design', 'right'], ['elements', 'right'], ['data', 'right'], ['classes', 'right'], ['history', 'right'],
      ['inspector', 'bottom'], ['problems', 'bottom'],
    ];
    ids.forEach(([id, home]) => host.registerPanel({ id, label: id, icon: 'layers', el: makePanelEl(id), home }));

    // Apply every preset cleanly.
    DOCK_PRESETS.forEach(({ id }) => {
      host.applyPreset(id);
      if (id === 'zen') {
        expect(host.isSideOpen('left')).toBe(false);
        expect(host.isSideOpen('right')).toBe(false);
        expect(host.isSideOpen('bottom')).toBe(false);
      }
      if (id === 'review') {
        expect(host.isSideOpen('left')).toBe(true);
        expect(host.getActivePanel('left')).toBe('changes');
        expect(host.isSideOpen('bottom')).toBe(true);
      }
    });

    // “Default” and “Reset panel layout” are one and the same.
    const arranged = () => JSON.stringify(host.getState());
    host.applyPreset('review');
    host.resetLayout();
    const reset = arranged();
    host.applyPreset('zen');
    host.applyPreset('default');
    expect(arranged()).toBe(reset);

    // Open both Left (340px) and Right (340px), then shrink viewport to 620px:
    // Canvas must keep >= 320px (so Right auto-hides), WITHOUT overwriting savedState in localStorage!
    host.applyPreset('default');
    host.setSideOpen('left', true);
    host.setSideOpen('right', true);
    host.setSideSize('left', 340);
    host.setSideSize('right', 340);
    expect(host.getState().right.open).toBe(true);

    stub.setSize(620, 700);
    window.dispatchEvent(new Event('resize'));
    const disp = host.getDisplayState();
    const taken = (disp.left.open ? disp.left.size : 0) + (disp.right.open ? disp.right.size : 0);
    expect(620 - taken).toBeGreaterThanOrEqual(CENTER_MIN);
    expect(host.isAutoHidden('right')).toBe(true);
    // Saved layout in localStorage STILL has right.open === true!
    const stored = JSON.parse(localStorage.getItem(layoutKey('editor', 'ws-presets')) || 'null');
    expect(stored.right.open).toBe(true);

    // Growing viewport back restores Right automatically!
    stub.setSize(1600, 900);
    window.dispatchEvent(new Event('resize'));
    expect(host.isSideOpen('right')).toBe(true);
    expect(host.isAutoHidden('right')).toBe(false);

    // External saveLayout (as Saved Layouts calls) applies live to DockHost.
    const external = createDockState({ left: { groups: [['files']], open: true }, right: { groups: [['design']], open: false }, bottom: { groups: [['history']], open: true } });
    saveLayout('editor', 'ws-presets', external);
    expect(host.getPanelSide('history')).toBe('bottom');
    expect(host.isSideOpen('bottom')).toBe(true);
    expect(host.isSideOpen('right')).toBe(false);

    // Reset layout restores default and clears storage.
    host.resetLayout();
    expect(localStorage.getItem(layoutKey('editor', 'ws-presets'))).toBeNull();
    expect(host.isSideOpen('right')).toBe(true);
    expect(host.isSideOpen('left')).toBe(false);
    expect(host.isSideOpen('bottom')).toBe(false);

    host.destroy();
    stub.editor.destroy();
  });

  test('reparentPreserve uses moveBefore() when available and icons update live on icon pack change', () => {
    const parentA = document.createElement('div');
    const parentB = document.createElement('div');
    const child = document.createElement('div');
    document.body.append(parentA, parentB);
    parentA.appendChild(child);

    const moveBeforeSpy = vi.fn((node: Node, before: Node | null) => parentB.insertBefore(node, before));
    (parentB as any).moveBefore = moveBeforeSpy;
    reparentPreserve(parentB, child);
    expect(moveBeforeSpy).toHaveBeenCalledWith(child, null);
    expect(parentB.contains(child)).toBe(true);

    // Live icon pack change updates rail buttons.
    const stub = makeStubEditor(1600, 900);
    const host = createDockHost({ editor: stub.editor, containers: makeContainers(stub.editorEl) });
    host.registerPanel({ id: 'design', label: 'Design', icon: 'settings', el: makePanelEl('Design'), home: 'right' });
    const svgBefore = host.getRailEl('right').querySelector('svg')?.outerHTML;
    applyIconPack('solid', false);
    const svgAfter = host.getRailEl('right').querySelector('svg')?.outerHTML;
    expect(svgBefore).toBeTruthy();
    expect(svgAfter).toBeTruthy();
    expect(svgAfter).not.toBe(svgBefore);

    host.destroy();
    stub.editor.destroy();
  });

  test('standalone Files, Changes, and Search open via CodeViewsBridge WITHOUT opening Code editor', () => {
    const stub = makeStubEditor(1600, 900);
    const containers = makeContainers(stub.editorEl);
    const host = createDockHost({ editor: stub.editor, containers });
    const bridge = createCodeViewsBridge(host);
    const activity = document.createElement('div');
    document.body.appendChild(activity);

    const filesEl = makePanelEl('Files tree');
    const changesEl = makePanelEl('Git changes');
    const searchEl = makePanelEl('Project search');
    const onShowFiles = vi.fn();

    bridge.mountViews(
      [
        { id: 'files', label: 'Files', icon: '', el: filesEl, onShow: onShowFiles },
        { id: 'changes', label: 'Changes', icon: '', el: changesEl },
        { id: 'search', label: 'Search', icon: '', el: searchEl },
      ],
      activity,
    );

    // Initially closed.
    expect(host.isSideOpen('left')).toBe(false);
    expect(bridge.getView()).toBeNull();

    // Clicking Files activity button opens Left dock standalone!
    activity.querySelector<HTMLButtonElement>('[data-view="files"]')!.click();
    expect(host.isSideOpen('left')).toBe(true);
    expect(bridge.getView()).toBe('files');
    expect(onShowFiles).toHaveBeenCalledTimes(1);

    // Badge updates both status bar button and Blender rail badge.
    bridge.setViewBadge('changes', 4);
    expect(activity.querySelector('[data-view="changes"] .mjml-dock-act-badge')?.textContent).toBe('4');
    expect(host.getRailEl('left').querySelector('[data-panel="changes"] .mj-dock-rail-badge')?.textContent).toBe('4');

    // Move Changes to Bottom dock and open Search via setView.
    host.movePanel('changes', 'bottom');
    expect(host.isSideOpen('bottom')).toBe(true);
    expect(containers.bottom.contains(changesEl)).toBe(true);

    bridge.setView('search');
    expect(host.isPanelVisible('search')).toBe(true);

    bridge.destroy();
    host.destroy();
    stub.editor.destroy();
  });
});

describe('Full Editor Shell + 3-Dock integration', () => {
  let editor: Editor;
  let shell: Shell;

  beforeAll(() => new Promise<void>((done) => {
    localStorage.clear();
    document.body.innerHTML = '<div id="gjs"></div>';
    Object.defineProperty(window, 'innerWidth', { value: 1600, configurable: true, writable: true });
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => {
      shell = mountShell(editor, {} as any);
      flush().then(() => done());
    });
  }));

  afterAll(() => {
    editor.destroy();
  });

  test('mounts Left, Right, and Bottom docks with Blender rails and vertical bottom splitter', () => {
    expect(getDockHost(editor)).toBe(shell.dockHost);
    expect(shell.right.querySelector('.mj-dock-rail')).toBeTruthy();
    expect(shell.left.querySelector('.mj-dock-rail')).toBeTruthy();
    expect(shell.bottom.querySelector('.mj-dock-rail')).toBeTruthy();
    expect(shell.bottom.hidden).toBe(true);

    // Move Elements to Bottom dock -> Bottom opens, --mjml-bottom-h > 0, and Code stays closed!
    shell.dockHost.movePanel('elements', 'bottom');
    expect(shell.bottom.hidden).toBe(false);
    expect(shell.isBottomOpen()).toBe(true);
    expect(shell.isCodeOpen()).toBe(false);
    expect(getLayout(editor).getBottomHeight()).toBeGreaterThanOrEqual(120);

    // Vertical bottom splitter resizes bottom dock via ArrowUp.
    const bottomHandle = getLayout(editor).editorEl.querySelector<HTMLElement>('.mjml-bottom-resize')!;
    expect(bottomHandle.getAttribute('aria-orientation')).toBe('horizontal');
    const beforeH = getLayout(editor).getBottomHeight();
    bottomHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    expect(getLayout(editor).getBottomHeight()).toBe(beforeH + 16);

    // Standalone left panel opens Left dock WITHOUT opening Code editor!
    const customFiles = makePanelEl('Standalone Files');
    shell.registerPanel({ id: 'files', label: 'Files', icon: 'folder', el: customFiles, home: 'left' });
    shell.dockHost.activatePanel('files');
    expect(shell.left.hidden).toBe(false);
    expect(shell.isCodeOpen()).toBe(false);
    expect(getLayout(editor).getLeftWidth()).toBeGreaterThanOrEqual(180);

    shell.dockHost.resetLayout();
    expect(shell.isBottomOpen()).toBe(false);
    expect(shell.dockHost.isSideOpen('left')).toBe(false);
    expect(shell.isRightOpen()).toBe(true);
  });
});
