/**
 * VS Code / Blender-inspired 3-dock editor shell:
 *
 *   ┌──────────────────────────── top bar ────────────────────────────┐
 *   │                            brand                     ↶ ↷ … Export │
 *   ├──────────┬───────────────────────────────────────┬──────────────┤
 *   │ [rail]   │                                       │     [rail]   │
 *   │ left     │               canvas                  │  right dock  │
 *   │ dock /   │            (min 320 px)               │  (Design, …) │
 *   │ code     ├───────────────────────────────────────┤              │
 *   │          │  [rail] bottom dock (collapsed def.)  │              │
 *   ├──────────┴───────────────────────────────────────┴──────────────┤
 *   │▯ views · branch │ viewport · ✉ ☾       │ ● 0 ◆ 0 ✓  [bot] [rgt] │
 *   └─────────────────┴────── status bar ────┴────────────────────────┘
 *
 * Every dock (Left, Right, Bottom) has a unified 4-edge Blender-style icon
 * rail (`left | right | top | bottom`), drag-and-drop panel reparenting,
 * right-click context menus, presets, and browser persistence via `DockHost`.
 */
import type { Component, Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '../types';
import { UiIconName, onIconPackChange, uiIcon } from '../icons';
import { cmdCodeDock } from '../core/contracts';
import { createDesignPanel, typeMeta } from '../inspector';
import { h } from '../inspector/fields';
import { closesPopup } from './popupKeys';
import { getLayout } from './layout';
import { mountCanvasInspector } from './canvasInspector';
import { mountElements } from './elements';
import mountCanvasToolbar from './canvasToolbar';
import { editTogether } from '../mah/editor/textsTogether';
import { attachSplitter } from './splitter';
import { VIEWS_WIDTH_KEY, readStoredViewsWidth } from '../panelsResize';
import { ensureUiStyles } from './styles';
import { pref } from '../settings/preferences';
import { CANVAS_THEME_CSS, syncFrameAccent } from './theme';
import { DockHost, PanelDef, createDockHost } from './dock/host';
import { onLayoutStored } from './dock/store';
import { type DockSide, SIZE_LIMITS } from './dock/model';
import { barLabel, keepBarLabelsFit } from './barLabels';
import { labelsRoom } from './railLabels';

/** 'open' when the code sidebar was open; closed otherwise. */
export const LEFT_TAB_KEY = 'mjml-left-tab';
/** 'closed' when the Design panel was hidden; open otherwise. */
export const RIGHT_OPEN_KEY = 'mjml-right-open';
const LEFT_SIDE_SPLIT_KEY = 'mjml-left-side-w';
const isMac = () => /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');

const read = (key: string) => {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    value === null ? globalThis.localStorage?.removeItem(key) : globalThis.localStorage?.setItem(key, value);
  } catch {
    // storage unavailable
  }
};

/** Icons per .mah type (shown in the canvas badge). */
function setLayerIcons(editor: Editor) {
  const { Components } = editor;
  const types = (Components as any).getTypes?.() || [];
  types.forEach((def: any) => {
    const id = def.id as string;
    if (!/^mahl?-/.test(id)) return;
    const icon = uiIcon(typeMeta(id).icon as UiIconName);
    try {
      const proto = def.model.prototype;
      const defaults = proto.defaults || {};
      if (defaults.icon) return;
      Components.addType(id, { model: { defaults: { icon } } } as any);
    } catch {
      // type without a model — skip
    }
  });
}

/** Writing goes on after the text, not before it. */
function caretToEnd(el: HTMLElement) {
  const sel = el.ownerDocument.getSelection();
  sel?.selectAllChildren(el);
  sel?.collapseToEnd();
}

/** Figma-style shortcuts on top of the core ones. */
function addShortcuts(editor: Editor) {
  const km = editor.Keymaps as any;
  if (!km?.add) return;
  const selected = () => editor.getSelected() as Component | undefined;
  km.add('mjml:select-parent', 'esc', (_ed: Editor, _sender: unknown, opts: { event?: Event }) => {
    if (closesPopup(opts?.event)) return;
    const sel = selected();
    const parent = sel?.parent();
    if (parent && String(parent.get('type')) !== 'wrapper') editor.select(parent);
    else if (sel) editor.select(undefined as any);
  });
  km.add(
    'mjml:enter',
    'enter',
    () => {
      const sel = selected();
      if (!sel || editTogether(editor)) return;
      if (sel.get('editable')) {
        editor.once('rte:enable', (view: any) => view?.model === sel && caretToEnd(view.el));
        sel.trigger('active');
      } else {
        const first = sel.components().at(0);
        first && editor.select(first);
      }
    },
    { prevent: true },
  );
  km.add('mjml:duplicate', '⌘+d, ctrl+d', () => selected() && editor.runCommand('tlb-clone'), { prevent: true });
}

const shells = new WeakMap<Editor, Shell>();
/** The mounted shell (left/right/bottom docks), for modules that add to it. */
export const getShell = (editor: Editor) => shells.get(editor);
export const evShellReady = 'mjml:shell:ready';

export const LEFT_CODE_WIDTH_KEY = 'mjml-left-code-width';
export const RIGHT_TAB_KEY = 'mjml-right-tab';
/** Code sidebar width when nothing was resized: narrower on a laptop, so the email isn't tiny. */
const codeDefaultWidth = () => Math.max(CODE_MIN, Math.min(640, Math.round(innerWidth * 0.44)));
const CODE_MIN = 320;
/** Narrower than this, the code and the Design panel together leave the email too small to read. */
const TWO_PANELS = 1400;

const PANEL_ICONS: Record<string, UiIconName> = {
  design: 'settings',
  elements: 'blocks',
  history: 'history',
  data: 'data',
  classes: 'style',
  inspector: 'inspect',
  problems: 'alert',
  files: 'folder',
  layers: 'layers',
  outline: 'layers',
  search: 'search',
  changes: 'branch',
  graph: 'history',
};

const PANEL_HOME: Record<string, DockSide> = {
  files: 'left',
  layers: 'left',
  outline: 'left',
  search: 'left',
  changes: 'left',
  graph: 'left',
  inspector: 'bottom',
  problems: 'bottom',
};

export interface RightTabOptions {
  onHide?: () => void;
  /** Display order in the panel strip (Design=0, Elements=1, History=2, Data=3, Inspector=4, Classes=5). */
  order?: number;
  /** Shows what is selected itself: selecting on the canvas doesn't lead to Design. */
  followsSelection?: boolean;
  /** Optional icon override for the Blender rail. */
  icon?: UiIconName;
  /** Optional default dock side override. */
  home?: DockSide;
}

export interface Shell {
  left: HTMLElement;
  right: HTMLElement;
  bottom: HTMLElement;
  /** Unified 3-dock host (Left, Right, Bottom + 4-edge Blender icon rails). */
  dockHost: DockHost;
  /** Register any movable panel directly into the 3-dock workbench. */
  registerPanel(def: PanelDef): () => void;
  /** Whether a registered panel is currently visible in any dock. */
  isPanelVisible(id: string): boolean;
  /** The left panel's code body: the code view mounts here. */
  codeHost: HTMLElement;
  /** The dockable Problems panel host (default home: bottom dock). */
  problemsHost: HTMLElement;
  /** Show or hide the code sidebar (runs the code view command). */
  setCodeOpen(open: boolean): void;
  /** Called by the code view as it opens and closes. */
  showCode(open: boolean): void;
  /** Put the code view's tabs and actions in a row at the top of the code pane. */
  mountCodeToolbar(el: HTMLElement): void;
  /** Code over the whole editor below the top bar. */
  setCodeFullscreen(on: boolean): void;
  /**
   * The full-width bottom bar, split along the panes above it.
   */
  status: { el: HTMLElement; left: HTMLElement; views: HTMLElement; code: HTMLElement; canvas: HTMLElement; lenses: HTMLElement };
  isCodeOpen(): boolean;
  /** How wide the code pane is, remembered; `null`: as it comes. */
  setCodeWidth(px: number | null): void;
  /** On a laptop, with the code open: the right dock out of its way until it closes. */
  fitBesideCode(): void;
  /** Show or hide the right dock. */
  setRightOpen(open: boolean): void;
  isRightOpen(): boolean;
  /** Show or hide the bottom dock. */
  setBottomOpen(open: boolean): void;
  isBottomOpen(): boolean;
  /** Activate a panel by id (opens whichever dock currently hosts it). */
  setRightTab(id: string): void;
  /** Put the cursor in the Design panel's search. */
  searchDesign(): void;
  getRightTab(): string;
  /** Backwards-compatible wrapper over `registerPanel` for Design/Elements/History/Data/Classes/Inspector/plugins. */
  addRightTab(id: string, label: string, panel: HTMLElement, onShow?: () => void, opts?: RightTabOptions): void;
  /** A panel's own tool on its dock's rail (the Inspector's element picker). */
  addRightAction(button: HTMLElement): void;
}

export function mountShell(editor: Editor, _opts: RequiredPluginOptions): Shell {
  ensureUiStyles();
  const layout = getLayout(editor);
  const { editorEl } = layout;

  // --- Left container: Left dock slot + split grip + Code pane -------------
  const left = h('div', { class: 'mjf-panel-host mjf-left', 'aria-label': 'Code and project panels', hidden: '' });
  const leftSplitGrip = h('div', { class: 'mj-left-split-grip', hidden: '' });
  const codeWrap = h('div', { class: 'mjf-codewrap', hidden: '' });
  const codeHost = h('div', { class: 'mjf-codepanel' });
  const codeHead = h('div', { class: 'mjf-codehead' });
  codeWrap.append(codeHead, codeHost);
  left.append(leftSplitGrip, codeWrap);

  let codeOpen = false;
  let tearingDown = false;
  editor.on('destroy', () => (tearingDown = true));

  // --- Right container & Bottom container ----------------------------------
  const right = h('div', { class: 'mjf-panel-host mjf-right', 'aria-label': 'Design and tools' });
  const bottom = h('div', { class: 'mjf-panel-host mjf-bottom', 'aria-label': 'Bottom panel', hidden: '' });

  // --- Bottom status bar ---------------------------------------------------
  const statusEl = h('footer', { class: 'mjf-status', 'aria-label': 'Status bar' });
  const statusLeft = h('div', { class: 'mjf-status-left' });
  const statusCode = h('div', { class: 'mjf-status-code' });
  const panelToggle = (icon: UiIconName, word: string, name: string, cls: string, onClick: () => void) => {
    const btn = h('button', { type: 'button', class: cls, 'aria-label': name, 'aria-pressed': 'false' }, uiIcon(icon) + barLabel(word));
    btn.addEventListener('click', onClick);
    return btn;
  };
  const codeToggle = panelToggle('panelLeft', 'Code', 'Code sidebar', 'mjf-status-toggle', () => setCodeOpen(!codeOpen));
  const bottomToggle = panelToggle('panelBottom', 'Bottom', 'Bottom dock', 'mjf-status-bottom-toggle', () => setBottomOpen(!isBottomOpen()));
  const rightToggle = panelToggle('panelRight', 'Design', 'Design panel', 'mjf-status-toggle', () => setRightOpen(!isRightOpen()));
  const statusPaneL = h('div', { class: 'mjf-status-pane mjf-status-pane-l' });
  const statusViews = h('div', { class: 'mjf-status-views' });
  statusPaneL.append(codeToggle, statusViews, statusLeft);
  const statusPaneC = h('div', { class: 'mjf-status-pane mjf-status-canvas' });
  const statusCanvas = h('div', { class: 'mjf-status-slot mjf-status-viewport' });
  const statusLenses = h('div', { class: 'mjf-status-slot mjf-status-lens' });
  statusPaneC.append(statusCanvas, statusLenses);
  const statusPaneR = h('div', { class: 'mjf-status-pane mjf-status-lenses' });
  statusPaneR.append(h('div', { class: 'mjf-status-spacer' }), statusCode, bottomToggle, rightToggle);
  statusEl.append(statusPaneL, statusPaneC, statusPaneR);
  layout.root.classList.add('mjf-has-status');
  const offBarLabels = keepBarLabelsFit(statusEl, [statusPaneL, statusPaneR, statusLenses, statusCanvas]);

  const offStatusIcons = onIconPackChange(() => {
    codeToggle.innerHTML = uiIcon('panelLeft') + barLabel('Code');
    bottomToggle.innerHTML = uiIcon('panelBottom') + barLabel('Bottom');
    rightToggle.innerHTML = uiIcon('panelRight') + barLabel('Design');
  });

  editorEl.append(left, right, bottom, statusEl);

  // --- Splitters (Left outer, Left inner side-vs-code, Bottom vertical) ----
  const grip = h('div', { class: 'mjml-left-resize', hidden: '' });
  const bottomGrip = h('div', { class: 'mjml-bottom-resize', hidden: '' });
  editorEl.append(grip, bottomGrip);

  /** True when full-screen code covers the canvas (skip canvas relayouts). */
  let covered = false;
  let lastLeftW: number | null = null;
  let lastRightW: number | null = null;
  let lastBottomH = 0;

  const storedCodeWidth = () => {
    const px = parseInt(read(LEFT_CODE_WIDTH_KEY) || '', 10);
    return px >= CODE_MIN ? px : null;
  };

  const applyLeftSideSplit = (px: number) => {
    const clamped = Math.round(Math.max(170, Math.min(420, px)));
    left.style.setProperty('--mj-left-side-w', `${clamped}px`);
    return clamped;
  };
  const savedSideSplit = parseInt(read(LEFT_SIDE_SPLIT_KEY) || '', 10);
  if (Number.isFinite(savedSideSplit) && savedSideSplit >= 170) applyLeftSideSplit(savedSideSplit);

  const syncShellLayout = () => {
    const leftDockOpen = dockHost.isSideOpen('left');
    const rightOpen = dockHost.isSideOpen('right');
    const bottomOpen = dockHost.isSideOpen('bottom');
    const leftVisible = codeOpen || leftDockOpen;

    left.hidden = !leftVisible;
    codeWrap.hidden = !codeOpen;
    left.classList.toggle('has-both', codeOpen && leftDockOpen);
    leftSplitGrip.hidden = !(codeOpen && leftDockOpen);
    grip.hidden = !leftVisible || covered;
    statusEl.classList.toggle('mjf-status-code-on', leftVisible);
    codeToggle.setAttribute('aria-pressed', String(codeOpen));
    const leftAutoHidden = dockHost.isAutoHidden('left');
    codeToggle.dataset.reopen = String(leftAutoHidden);

    right.hidden = !rightOpen;
    editorEl.classList.toggle('mjf-right-off', !rightOpen);
    statusEl.classList.toggle('mjf-status-right-off', !rightOpen);
    rightToggle.setAttribute('aria-pressed', String(rightOpen));
    const rightAutoHidden = dockHost.isAutoHidden('right');
    rightToggle.dataset.reopen = String(rightAutoHidden);
    rightToggle.title = rightAutoHidden ? 'Reopen Right panel (hidden to fit canvas)' : rightOpen ? 'Hide Design panel' : 'Show Design panel';

    bottom.hidden = !bottomOpen;
    bottomGrip.hidden = !bottomOpen || covered;
    bottomToggle.setAttribute('aria-pressed', String(bottomOpen));
    bottomToggle.title = bottomOpen ? 'Hide Bottom dock' : 'Show Bottom dock';

    if (covered) return;

    const targetLeftW = codeOpen
      ? storedCodeWidth() ?? codeDefaultWidth()
      : leftDockOpen
        ? dockHost.getSideSize('left')
        : 0;
    if (targetLeftW !== lastLeftW) {
      lastLeftW = targetLeftW;
      layout.setLeftWidth(targetLeftW);
    }

    const targetRightW = rightOpen ? dockHost.getSideSize('right') + labelsRoom() : 0;
    // Room that comes free first, so the left one isn't held to what is left beside the old width.
    if (targetRightW < layout.getViewsWidth()) lastRightW = layout.setViewsWidth(targetRightW);
    if (targetRightW !== lastRightW) {
      lastRightW = targetRightW;
      layout.setViewsWidth(targetRightW);
    }

    const targetBottomH = bottomOpen ? dockHost.getSideSize('bottom') : 0;
    if (targetBottomH !== lastBottomH) {
      lastBottomH = targetBottomH;
      layout.setBottomHeight(targetBottomH);
    }
  };

  const dockHost = createDockHost({
    editor,
    containers: { left, right, bottom, overlayHost: editorEl },
  });
  // The width from before the docks came.
  const oldRightWidth = readStoredViewsWidth();
  if (oldRightWidth && !dockHost.hasStoredLayout()) dockHost.syncSideSize('right', oldRightWidth, false);
  dockHost.onChange(syncShellLayout);
  syncShellLayout();
  // The canvas took its room in a smaller window: the panels are as wide as they were again.
  const relayout = () => {
    lastLeftW = lastRightW = null;
    lastBottomH = -1;
    syncShellLayout();
  };
  globalThis.addEventListener?.('resize', relayout);
  // Back to how it starts: what was kept beside the layout goes too.
  const offReset = onLayoutStored((surface, _workspace, state) => {
    if (surface !== 'editor' || state) return;
    [VIEWS_WIDTH_KEY, RIGHT_OPEN_KEY, RIGHT_TAB_KEY, LEFT_CODE_WIDTH_KEY, LEFT_SIDE_SPLIT_KEY].forEach((key) => write(key, null));
    left.style.removeProperty('--mj-left-side-w');
  });

  // --- Core editor panels (Design, Elements, Problems) ---------------------
  const designHost = h('div', { class: 'mjf-design-host' });
  const elementsPanel = h('div', { class: 'mjf-tabpanel mjf-insert' });
  const problemsHost = h('div', { class: 'mj-problems-panel', 'aria-label': 'Problems' });

  const elements = mountElements(editor, elementsPanel);
  const design = createDesignPanel(editor, designHost);

  dockHost.registerPanel({
    id: 'design',
    label: 'Design',
    icon: 'settings',
    el: designHost,
    home: 'right',
    order: 0,
    shortcut: `${isMac() ? '⌘' : 'Ctrl'}+Alt+P`,
    followsSelection: true,
  });
  dockHost.registerPanel({
    id: 'elements',
    label: 'Elements',
    icon: 'blocks',
    el: elementsPanel,
    home: 'right',
    order: 1,
    onShow: elements.show,
    onHide: elements.hide,
  });
  dockHost.registerPanel({
    id: 'problems',
    label: 'Problems',
    icon: 'alert',
    el: problemsHost,
    home: 'bottom',
    order: 1,
  });

  // Selecting something on the canvas switches the right dock back to Design unless the active panel follows selection.
  editor.on('component:toggled', () => {
    if (!editor.getSelected() || dockHost.followsSelection('right')) return;
    if (dockHost.getPanelSide('design') === 'right' && dockHost.isSideOpen('right')) {
      setRightTab('design');
    }
  });

  // --- Splitters wiring ----------------------------------------------------
  let startLeftW = 0;
  const offLeftGrip = attachSplitter(
    grip,
    {
      onStart: () => (startLeftW = layout.getLeftWidth()),
      onMove: (dx) => {
        const minW = codeOpen ? CODE_MIN : SIZE_LIMITS.left.min;
        const next = Math.max(minW, Math.min(startLeftW + dx, layout.maxLeftWidth()));
        lastLeftW = layout.setLeftWidth(next);
        if (!codeOpen && lastLeftW !== null) dockHost.syncSideSize('left', lastLeftW, false);
      },
      onEnd: () => {
        const w = layout.getLeftWidth();
        if (codeOpen) write(LEFT_CODE_WIDTH_KEY, String(w));
        else dockHost.syncSideSize('left', w, true);
      },
      onReset: () => {
        if (codeOpen) {
          write(LEFT_CODE_WIDTH_KEY, null);
          lastLeftW = layout.setLeftWidth(codeDefaultWidth());
        } else {
          const defW = dockHost.getDefaultSize('left');
          lastLeftW = layout.setLeftWidth(defW);
          dockHost.syncSideSize('left', defW, true);
        }
      },
    },
    { label: 'Resize left dock', range: () => ({ min: codeOpen ? CODE_MIN : SIZE_LIMITS.left.min, max: Math.max(CODE_MIN, layout.maxLeftWidth()), now: layout.getLeftWidth(), grows: 1 }) },
  );

  let startInnerSideW = 224;
  const offInnerGrip = attachSplitter(
    leftSplitGrip,
    {
      onStart: () => (startInnerSideW = dockHost.getSlotEl('left').offsetWidth || 224),
      onMove: (dx) => {
        applyLeftSideSplit(startInnerSideW + dx);
        layout.refresh();
      },
      onEnd: () => write(LEFT_SIDE_SPLIT_KEY, String(dockHost.getSlotEl('left').offsetWidth || 224)),
      onReset: () => {
        write(LEFT_SIDE_SPLIT_KEY, null);
        left.style.removeProperty('--mj-left-side-w');
        layout.refresh();
      },
    },
    { label: 'Resize project panel' },
  );

  let startBottomH = 0;
  const offBottomGrip = attachSplitter(
    bottomGrip,
    {
      onStart: () => (startBottomH = layout.getBottomHeight() || dockHost.getSideSize('bottom')),
      onMove: (dy) => {
        const maxH = Math.max(SIZE_LIMITS.bottom.min, layout.maxBottomHeight());
        const next = Math.max(SIZE_LIMITS.bottom.min, Math.min(startBottomH - dy, maxH));
        lastBottomH = layout.setBottomHeight(next);
        dockHost.syncSideSize('bottom', lastBottomH, false);
      },
      onEnd: () => dockHost.syncSideSize('bottom', layout.getBottomHeight(), true),
      onReset: () => {
        const defH = dockHost.getDefaultSize('bottom');
        lastBottomH = layout.setBottomHeight(defH);
        dockHost.syncSideSize('bottom', defH, true);
      },
    },
    {
      axis: 'vertical',
      label: 'Resize bottom dock',
      range: () => ({ min: SIZE_LIMITS.bottom.min, max: Math.max(SIZE_LIMITS.bottom.min, layout.maxBottomHeight()), now: layout.getBottomHeight(), grows: -1 }),
    },
  );

  // --- Right & Bottom dock open/close helpers ------------------------------
  function isRightOpen() {
    return dockHost.isSideOpen('right');
  }
  function setRightOpen(open: boolean, forRoom = false) {
    if (open === isRightOpen()) return;
    dockHost.setSideOpen('right', open, forRoom);
    forRoom || write(RIGHT_OPEN_KEY, open ? null : 'closed');
  }

  function isBottomOpen() {
    return dockHost.isSideOpen('bottom');
  }
  function setBottomOpen(open: boolean) {
    dockHost.setSideOpen('bottom', open);
  }

  function setRightTab(id: string) {
    if (!dockHost.hasPanel(id)) return;
    dockHost.activatePanel(id);
    if (dockHost.getPanelSide(id) === 'right') write(RIGHT_TAB_KEY, id);
  }

  // --- Code pane layout & fullscreen handling ------------------------------
  let laidFor = false;
  function layPanes() {
    if (codeOpen === laidFor) return;
    laidFor = codeOpen;
    fitBesideCode();
    syncShellLayout();
  }
  /** On a laptop the code takes the right dock's room, until it closes; the saved layout keeps the dock open. */
  function fitBesideCode() {
    if (codeOpen && innerWidth < TWO_PANELS) setRightOpen(false, true);
    else if (!codeOpen && dockHost.isAutoHidden('right')) dockHost.setSideOpen('right', true);
  }

  function setCodeFullscreen(on: boolean) {
    const was = covered;
    covered = on;
    left.classList.toggle('mjf-left-full', on);
    statusEl.classList.toggle('mjf-status-full', on);
    grip.hidden = on || !(codeOpen || dockHost.isSideOpen('left'));
    bottomGrip.hidden = on || !dockHost.isSideOpen('bottom');
    right.inert = on;
    bottom.inert = on;
    if (on) return;
    layPanes();
    if (!was) return;
    // Docks opened, closed and sized while the code covered them: nothing was laid out then.
    syncShellLayout();
    // Held to the room there was, not to what there is now.
    if (lastLeftW !== layout.getLeftWidth() || lastRightW !== layout.getViewsWidth()) relayout();
  }

  const codeKeys = `${isMac() ? '⌘' : 'Ctrl'}+\``;
  function showCode(open: boolean) {
    codeOpen = open;
    codeToggle.setAttribute('aria-pressed', String(open));
    codeToggle.title = `${open ? 'Hide' : 'Show'} code sidebar (${codeKeys})`;
    tearingDown || write(LEFT_TAB_KEY, open ? 'open' : null);
    if (covered) {
      left.hidden = !open && !dockHost.isSideOpen('left');
      codeWrap.hidden = !open;
      grip.hidden = true;
      statusEl.classList.toggle('mjf-status-code-on', open || dockHost.isSideOpen('left'));
      return;
    }
    layPanes();
  }
  codeToggle.title = `Show code sidebar (${codeKeys})`;

  function setCodeOpen(open: boolean) {
    if (open) !editor.Commands.isActive(cmdCodeDock) ? editor.runCommand(cmdCodeDock) : showCode(true);
    else editor.Commands.isActive(cmdCodeDock) ? editor.stopCommand(cmdCodeDock) : showCode(false);
  }

  // --- Restore preferences on startup --------------------------------------
  setTimeout(() => {
    if (tearingDown) return;
    const at = pref('canvasDesign');
    const kept = dockHost.hasStoredLayout();
    // From before the docks came: the tab that was open, and whether the panel was.
    const [oldTab, wasClosed] = [read(RIGHT_TAB_KEY), read(RIGHT_OPEN_KEY) === 'closed'];
    if (!kept && oldTab && dockHost.getPanelSide(oldTab) === 'right') setRightTab(oldTab);
    if (at === 'closed' || (at === 'last' && !kept && wasClosed)) setRightOpen(false);
    else if (at === 'open') setRightOpen(true);
  });

  const codeAtStart = pref('canvasCode');
  if (codeAtStart === 'open' || (codeAtStart === 'last' && read(LEFT_TAB_KEY) === 'open')) setTimeout(() => tearingDown || setCodeOpen(true));

  editor.on('destroy', () => {
    offStatusIcons();
    offBarLabels();
    offLeftGrip();
    offInnerGrip();
    offBottomGrip();
    offReset();
    globalThis.removeEventListener?.('resize', relayout);
    dockHost.destroy();
  });

  addShortcuts(editor);
  mountCanvasInspector(editor);

  const shell: Shell = {
    left,
    right,
    bottom,
    dockHost,
    registerPanel: (def) => dockHost.registerPanel(def),
    isPanelVisible: (id) => dockHost.isPanelVisible(id),
    codeHost,
    problemsHost,
    setCodeOpen,
    showCode,
    mountCodeToolbar: (el) => {
      el.classList.add('mjf-code-bar');
      codeHead.appendChild(el);
    },
    setCodeFullscreen,
    status: { el: statusEl, left: statusLeft, views: statusViews, code: statusCode, canvas: statusCanvas, lenses: statusLenses },
    isCodeOpen: () => codeOpen,
    setCodeWidth: (px) => {
      write(LEFT_CODE_WIDTH_KEY, px === null ? null : String(Math.max(CODE_MIN, Math.round(px))));
      syncShellLayout();
    },
    fitBesideCode,
    setRightOpen: (open) => setRightOpen(open),
    isRightOpen,
    setBottomOpen,
    isBottomOpen,
    setRightTab,
    searchDesign: () => {
      dockHost.activatePanel('design');
      design.search();
    },
    addRightAction: (button) => dockHost.addRailAction(button, 'inspector'),
    getRightTab: () => dockHost.getActivePanel('right') || '',
    addRightTab: (id, label, panel, onShow, opts) => {
      dockHost.registerPanel({
        id,
        label,
        icon: opts?.icon ?? PANEL_ICONS[id] ?? 'panelRight',
        el: panel,
        home: opts?.home ?? PANEL_HOME[id] ?? 'right',
        order: opts?.order,
        followsSelection: opts?.followsSelection,
        onShow,
        onHide: opts?.onHide,
      });
    },
  };
  shells.set(editor, shell);
  editor.trigger(evShellReady, shell);
  return shell;
}

export default function loadShell(editor: Editor, opts: RequiredPluginOptions) {
  const config = editor.getConfig() as any;
  config.canvasCss = `${config.canvasCss || ''}${CANVAS_THEME_CSS}`;
  setLayerIcons(editor);
  mountCanvasToolbar(editor);
  const syncAccent = () => syncFrameAccent(editor.Canvas.getDocument?.());
  editor.on('canvas:frame:load', ({ window: win }: { window?: Window } = {}) => syncFrameAccent(win?.document));
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    const themeObserver = new MutationObserver(syncAccent);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mjml-theme', 'data-mjml-palette'] });
    editor.on('destroy', () => themeObserver.disconnect());
  }
  editor.onReady(() => {
    syncAccent();
    try {
      mountShell(editor, opts);
    } catch {
      // Headless editors (tests) have no panels to mount into.
    }
  });
}
