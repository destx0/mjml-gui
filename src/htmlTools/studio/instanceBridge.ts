/**
 * Per-instance lifecycle & Saved Layouts adapter for Studio.
 * Allows up to 2–4 live Studio instances to stay mounted in the DOM (inactive
 * ones `hidden` + `inert`) while only the active instance registers its layout
 * adapter and answers shortcuts/paste/drop.
 */
import type { CodePaneHandle } from '../../codeEditor/codePane';
import { type StudioLayoutSnapshot } from '../../layouts/model';
import { registerStudioLayoutAdapter } from '../../layouts/registry';
import type { createEventsController } from './eventsController';
import type { createFolderController } from './folderController';
import type { createLayoutController } from './layoutController';
import type { createOutlineController } from './outlineController';
import { DRAWER_VIEWS, type DrawerView } from './types';
import type { StudioUi } from './ui.svelte';

export interface StudioInstanceBridgeDeps {
  ui: StudioUi;
  code: CodePaneHandle;
  layoutCtrl: ReturnType<typeof createLayoutController>;
  outlineCtrl: ReturnType<typeof createOutlineController>;
  folderCtrl: ReturnType<typeof createFolderController>;
  eventsCtrl: ReturnType<typeof createEventsController>;
  persistPrefs: () => void;
  /** Gives back the memory of previews that aren't on screen. */
  trimPreviews: () => void;
}

/** Out of sight this long: going back and forth between two tabs stays instant. */
const TRIM_AFTER_MS = 20_000;

export function createStudioInstanceBridge(deps: StudioInstanceBridgeDeps) {
  const { ui, code, layoutCtrl, outlineCtrl, folderCtrl, eventsCtrl, persistPrefs, trimPreviews } = deps;
  const { prefs } = ui;

  const adapter = {
    capture(): StudioLayoutSnapshot {
      const insp = eventsCtrl.getInspector();
      return {
        view: layoutCtrl.view(),
        mode: prefs.mode,
        drawerOpen: ui.drawerOn,
        drawerView: prefs.drawerView,
        drawerWidth: prefs.drawerW,
        drawerRail: prefs.drawerRail,
        leftWidth: prefs.leftW,
        splitWidth: prefs.splitW,
        rightOpen: prefs.right,
        clientsPlace: prefs.clientsPlace,
        clientsWidth: prefs.clientsW,
        inspectorOpen: insp ? insp.isOpen() : prefs.inspectorOpen,
        inspectorHeight: prefs.inspectorH,
      };
    },
    apply(snap: StudioLayoutSnapshot) {
      if (snap.view === 'canvas') {
        prefs.left = false;
        prefs.codeFull = false;
      } else if (snap.view === 'code') {
        prefs.left = true;
        prefs.codeFull = true;
      } else if (snap.view === 'both') {
        prefs.left = true;
        prefs.codeFull = false;
      }
      if (snap.mode) {
        prefs.mode = snap.mode;
        if (code.getMode() !== snap.mode) code.setMode(snap.mode);
      }
      ui.drawerOn = snap.drawerOpen;
      if (snap.drawerView && (DRAWER_VIEWS as readonly string[]).includes(snap.drawerView)) {
        prefs.drawerView = snap.drawerView as DrawerView;
        outlineCtrl.paintDrawerView();
      }
      if (typeof snap.drawerWidth === 'number') prefs.drawerW = snap.drawerWidth;
      if (snap.drawerRail) prefs.drawerRail = snap.drawerRail;
      if (typeof snap.leftWidth === 'number') prefs.leftW = snap.leftWidth;
      if (typeof snap.splitWidth === 'number') prefs.splitW = snap.splitWidth;
      prefs.right = snap.rightOpen;
      if (snap.clientsPlace) prefs.clientsPlace = snap.clientsPlace;
      if (typeof snap.clientsWidth === 'number') prefs.clientsW = snap.clientsWidth;
      if (typeof snap.inspectorOpen === 'boolean') {
        prefs.inspectorOpen = snap.inspectorOpen;
        const insp = eventsCtrl.getInspector();
        if (insp) {
          if (snap.inspectorOpen && !insp.isOpen()) insp.open();
          else if (!snap.inspectorOpen && insp.isOpen()) insp.close();
        }
      }
      if (typeof snap.inspectorHeight === 'number') prefs.inspectorH = snap.inspectorHeight;
      persistPrefs();
      layoutCtrl.paintLayout();
    },
  };

  let unregister: (() => void) | null = registerStudioLayoutAdapter(adapter);

  let trimTimer: ReturnType<typeof setTimeout> | undefined;

  const setVisible = (visible: boolean) => {
    clearTimeout(trimTimer);
    if (!visible) trimTimer = setTimeout(trimPreviews, TRIM_AFTER_MS);
    const root = ui.els.root;
    if (root) {
      root.hidden = !visible;
      root.inert = !visible;
    }
    if (visible) {
      if (!unregister) unregister = registerStudioLayoutAdapter(adapter);
      layoutCtrl.paintLayout();
    } else {
      unregister?.();
      unregister = null;
    }
  };

  const getViewState = () => ({
    folder: folderCtrl.getFolder()?.name || undefined,
    doc: folderCtrl.getCurrent()?.path || undefined,
    dirty: folderCtrl.hasDirtyOrPending(),
  });

  const dispose = () => {
    clearTimeout(trimTimer);
    unregister?.();
    unregister = null;
  };

  return { setVisible, getViewState, dispose };
}
