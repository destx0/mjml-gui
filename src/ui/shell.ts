/**
 * Figma-like editor shell:
 *
 *   ┌──────────────────────────── top bar ────────────────────────────┐
 *   │ [Layers|Code]              brand                     ↶ ↷ … Export │
 *   ├──────────┬───────────────────────────────────────┬──────────────┤
 *   │ layers   │                                       │ Design |     │
 *   │ or code  │               canvas                  │ Elements |…  │
 *   ├──────────┼───────────────────────────────────────┼──────────────┤
 *   │ branch,  │   viewport: device, width, scale      │ Clients  ☾ VM│
 *   │ file,code│                                       │              │
 *   └──────────┴──────────── status bar ─────────────────┴──────────────┘
 *
 * Left: Layers or the code view. Its Layers | Code switch sits at the left
 * of the top bar, so the panel itself starts with content (Code widens the
 * panel and adds one row: the code tabs and actions). Right: the
 * Design panel (`inspector/`), Elements (blocks) and, with the workspace,
 * History. Bottom: one full-width status bar, split along the panes above
 * it: where you are (branch, file) and the code view's status under the
 * left panel, the viewport centred under the canvas, the preview lenses
 * (clients, dark, VM) under the right panel. Core panels still provide the
 * top bar buttons; the old right-hand views panel is hidden.
 */
import type { Component, Editor } from 'grapesjs';
import { RequiredPluginOptions } from '..';
import { uiIcon, UiIconName } from '../icons';
import { cmdCodeDock } from '../codeEditor/toggleCodeDock';
import { createDesignPanel, typeMeta } from '../inspector';
import { CLS, h } from '../inspector/fields';
import { getLayout } from './layout';
import { mountImageHandles } from './imageHandles';
import { mountCanvasInspector } from './canvasInspector';
import mountCanvasToolbar from './canvasToolbar';
import { mountSpacerHandle } from './spacerHandle';
import { mountRowControls } from './rowControls';
import { mountAutoColumns } from '../layout/autoColumns';
import mountLayerSummaries from './layerSummaries';
import { evMahState } from '../mah/editor/state';
import { isBlockForFormat } from '../mah/editor/blocks';
import { attachSplitter } from './splitter';
import { ensureUiStyles } from './styles';
import { CANVAS_THEME_CSS, syncFrameAccent } from './theme';

export const LEFT_WIDTH_KEY = 'mjml-left-width';
export const LEFT_TAB_KEY = 'mjml-left-tab';
const LEFT_MIN = 180;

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

/** Layer icons per MJML type (shown in Layers and the canvas badge). */
function setLayerIcons(editor: Editor) {
  const { Components } = editor;
  const types = (Components as any).getTypes?.() || [];
  types.forEach((def: any) => {
    const id = def.id as string;
    if (!/^(?:mj|mah)-|^mjml$/.test(id)) return;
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

/** Figma-style shortcuts on top of the core ones. */
function addShortcuts(editor: Editor) {
  const km = editor.Keymaps as any;
  if (!km?.add) return;
  const selected = () => editor.getSelected() as Component | undefined;
  km.add('mjml:select-parent', 'esc', () => {
    const sel = selected();
    const parent = sel?.parent();
    if (parent && !['wrapper', 'mjml'].includes(String(parent.get('type')))) editor.select(parent);
    else if (sel) editor.select(undefined as any);
  });
  km.add(
    'mjml:enter',
    'enter',
    () => {
      const sel = selected();
      if (!sel) return;
      // Text-like: start editing; containers: select the first child.
      if (sel.get('editable')) sel.trigger('active');
      else {
        const first = sel.components().at(0);
        first && editor.select(first);
      }
    },
    { prevent: true },
  );
  km.add('mjml:duplicate', '⌘+d, ctrl+d', () => selected() && editor.runCommand('tlb-clone'), { prevent: true });
}

const shells = new WeakMap<Editor, Shell>();
/** The mounted shell (left/right panels), for modules that add to it. */
export const getShell = (editor: Editor) => shells.get(editor);
export const evShellReady = 'mjml:shell:ready';

export const LEFT_CODE_WIDTH_KEY = 'mjml-left-code-width';
export const RIGHT_TAB_KEY = 'mjml-right-tab';
/** Left panel width while the Code tab is open, when nothing was resized. */
const CODE_DEFAULT_WIDTH = 640;
const CODE_MIN = 320;

export type LeftTab = 'layers' | 'code';

export interface RightTabOptions {
  onHide?: () => void;
  /** Display order in the right tab strip (Design=0, Elements=1, History=2, Data=3). */
  order?: number;
}

export interface Shell {
  left: HTMLElement;
  right: HTMLElement;
  /** The Code tab's panel: the code view mounts here. */
  codeHost: HTMLElement;
  /** Show Layers or Code (Code runs the code view command). `insert` opens Elements. */
  setLeftTab(tab: LeftTab | 'insert'): void;
  /** Called by the code view as it opens and closes. */
  showCode(open: boolean): void;
  /** Put the code view's tabs and actions in a row at the top of the left panel (shown while Code is open). */
  mountCodeToolbar(el: HTMLElement): void;
  /** Code over the whole editor below the top bar. */
  setCodeFullscreen(on: boolean): void;
  /**
   * The full-width bottom bar, split along the panes above it. Under the
   * left panel: `left` (where you are: branch, file) and `code` (the code
   * view's status, shown while Code is open). Under the canvas, centred:
   * `canvas` (viewport). Under the right panel: `lenses` (preview lenses).
   */
  status: { el: HTMLElement; left: HTMLElement; code: HTMLElement; canvas: HTMLElement; lenses: HTMLElement };
  getLeftTab(): LeftTab;
  setRightTab(id: string): void;
  getRightTab(): string;
  /** Add a tab to the right panel (Design | Elements | History | Data). */
  addRightTab(id: string, label: string, panel: HTMLElement, onShow?: () => void, opts?: RightTabOptions): void;
}

/** Tab strip helper: buttons + panels, one visible. */
function tabStrip(host: HTMLElement, onChange: (id: string) => void) {
  const bar = h('div', { class: 'mjf-tabs', role: 'tablist' });
  host.appendChild(bar);
  const tabs: { id: string; btn: HTMLElement; panel: HTMLElement; order: number; onShow?: () => void; onHide?: () => void }[] = [];
  let active = '';
  const select = (id: string) => {
    const tab = tabs.find((t) => t.id === id);
    if (!tab) return;
    const prev = active && active !== id ? tabs.find((t) => t.id === active) : undefined;
    active = id;
    prev?.onHide?.();
    tabs.forEach((t) => {
      t.btn.setAttribute('aria-selected', String(t.id === id));
      t.btn.tabIndex = t.id === id ? 0 : -1;
      t.panel.hidden = t.id !== id;
    });
    tab.onShow?.();
  };
  const add = (id: string, label: string, panel: HTMLElement, onShow?: () => void, opts?: RightTabOptions) => {
    const order = opts?.order ?? tabs.length;
    const btn = h('button', { type: 'button', role: 'tab', class: 'mjf-tab', 'aria-selected': 'false', 'data-tab': id }, label);
    btn.addEventListener('click', () => onChange(id));
    btn.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const i = tabs.findIndex((t) => t.id === active);
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      onChange(next.id);
      next.btn.focus();
    });
    panel.setAttribute('role', 'tabpanel');
    panel.hidden = true;
    const before = tabs.find((t) => t.order > order);
    if (before) bar.insertBefore(btn, before.btn);
    else bar.appendChild(btn);
    host.appendChild(panel);
    const entry = { id, btn, panel, order, onShow, onHide: opts?.onHide };
    const idx = before ? tabs.indexOf(before) : tabs.length;
    tabs.splice(idx, 0, entry);
    if (!active) select(id);
  };
  return { bar, add, select, active: () => active, has: (id: string) => tabs.some((t) => t.id === id) };
}

export function mountShell(editor: Editor, _opts: RequiredPluginOptions): Shell {
  ensureUiStyles();
  const layout = getLayout(editor);
  const { editorEl } = layout;

  // --- Left panel: Layers | Code ---------------------------------------------
  const left = h('div', { class: 'mjf-panel-host mjf-left', 'aria-label': 'Layers and code' });
  const layersPanel = h('div', { class: 'mjf-tabpanel mjf-layers' });
  const codeHost = h('div', { class: 'mjf-tabpanel mjf-codepanel' });
  let leftTab: LeftTab = 'layers';
  const leftTabs = tabStrip(left, (id) => setLeftTab(id as LeftTab));
  leftTabs.add('layers', 'Layers', layersPanel);
  leftTabs.add('code', 'Code', codeHost);
  leftTabs.bar.querySelector('[data-tab="code"]')?.setAttribute('title', `Code view (${/Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '') ? '⌘' : 'Ctrl'}+\`)`);
  leftTabs.bar.setAttribute('aria-label', 'Left panel');
  // The switch lives at the left of the top bar: the panel starts with its content.
  const topBar = (editor.Panels.getPanel('commands') as any)?.view?.el as HTMLElement | undefined;
  if (topBar) {
    leftTabs.bar.classList.add('mjf-tabs-top');
    topBar.prepend(leftTabs.bar);
  }
  // Code tabs and actions (the code view mounts them): the left panel's first row.
  const codeHead = h('div', { class: 'mjf-codehead' });
  left.prepend(codeHead);

  try {
    const lm = editor.LayerManager as any;
    // The layer root is only set once a layer view first opens — set it here.
    // Root it at <mj-body>, which is what people edit; fall back to the wrapper.
    const body = () => {
      const wrapper = editor.getWrapper();
      let found: Component | undefined;
      wrapper?.onAll((c) => !found && c.get('type') === 'mj-body' && (found = c));
      return found || wrapper;
    };
    const reroot = () => {
      const root = body();
      lm.setRoot?.(root);
      lm.setOpen?.(root, true);
    };
    reroot();
    // The core re-roots on 'load' (which may fire after this): redo it after.
    setTimeout(reroot);
    // A .mah file has no <mj-body>: its canvas root is the wrapper.
    editor.on(evMahState, () => setTimeout(reroot));
    // Imports replace the <mjml> tree: re-root when a new body appears.
    editor.on('component:add', (cmp: Component) => {
      const type = cmp?.get?.('type');
      if (type === 'mjml' || type === 'mj-body') setTimeout(reroot);
    });
    // Selecting re-collapses what selection opened before, the root (Body)
    // included; the root row has no caret, so keep it open.
    editor.on('component:toggled', () =>
      setTimeout(() => {
        const root = lm.getRoot?.();
        root && !lm.isOpen?.(root) && lm.setOpen?.(root, true);
      }),
    );
    const layersEl = lm.render?.();
    layersEl && layersPanel.appendChild(layersEl);
    typeof MutationObserver !== 'undefined' && mountLayerSummaries(editor, layersPanel);
  } catch {
    // headless
  }

  // --- Right panel: Design | Elements (| History, added by the workspace) ----
  const right = h('div', { class: 'mjf-panel-host mjf-right', 'aria-label': 'Design and elements' });
  const designHost = h('div', { class: 'mjf-design-host' });
  const elementsPanel = h('div', { class: 'mjf-tabpanel mjf-insert' });
  const rightTabs = tabStrip(right, (id) => setRightTab(id));

  // Elements: search + block grid.
  const search = h('div', { class: 'mjf-search' });
  const searchBox = h('label', { class: `${CLS}-input` });
  const searchInput = h('input', { type: 'search', placeholder: 'Search elements', 'aria-label': 'Search elements' });
  searchBox.append(h('span', { class: `${CLS}-lab ${CLS}-lab-static` }, uiIcon('search')), searchInput);
  search.appendChild(searchBox);
  elementsPanel.appendChild(search);
  const blocksHost = h('div', { class: 'mjf-blocks' });
  const noMatch = h('div', { class: 'mjf-empty-search', hidden: '' }, 'No elements match.');
  elementsPanel.append(blocksHost, noMatch);
  const Blocks = editor.Blocks as any;
  try {
    const blocksEl = Blocks.render?.();
    blocksEl && blocksHost.appendChild(blocksEl);
  } catch {
    // headless
  }
  // Elements for the open file's format (.mah or MJML), filtered by the search.
  const paintBlocks = () => {
    const q = searchInput.value.trim().toLowerCase();
    const all = Blocks.getAll().models.filter((b: any) => isBlockForFormat(editor, b.id));
    const matches = q ? all.filter((b: any) => `${b.get('label')} ${b.id}`.toLowerCase().includes(q)) : all;
    try {
      Blocks.render(matches);
    } catch {
      // headless
    }
    noMatch.hidden = matches.length > 0;
  };
  searchInput.addEventListener('input', paintBlocks);
  editor.on(evMahState, () => setTimeout(paintBlocks));
  Blocks.getAll().on?.('add remove reset', () => setTimeout(paintBlocks));
  setTimeout(paintBlocks);

  rightTabs.add('design', 'Design', designHost, undefined, { order: 0 });
  rightTabs.add('elements', 'Elements', elementsPanel, () => setTimeout(() => searchInput.focus()), { order: 1 });

  function setRightTab(id: string) {
    if (!rightTabs.has(id)) return;
    rightTabs.select(id);
    write(RIGHT_TAB_KEY, id);
  }

  // --- Bottom: one status bar across the whole editor -------------------------
  const statusEl = h('footer', { class: 'mjf-status', 'aria-label': 'Status bar' });
  const statusLeft = h('div', { class: 'mjf-status-left' });
  const statusCode = h('div', { class: 'mjf-status-code' });
  const statusPaneL = h('div', { class: 'mjf-status-pane mjf-status-pane-l' });
  statusPaneL.append(statusLeft, h('div', { class: 'mjf-status-spacer' }), statusCode);
  const statusCanvas = h('div', { class: 'mjf-status-pane mjf-status-canvas' });
  const statusLenses = h('div', { class: 'mjf-status-pane mjf-status-lenses' });
  statusEl.append(statusPaneL, statusCanvas, statusLenses);
  layout.root.classList.add('mjf-has-status');

  editorEl.append(left, right, statusEl);
  createDesignPanel(editor, designHost);
  // Selecting something on the canvas (or dropping an element) means designing.
  editor.on('component:toggled', () => editor.getSelected() && rightTabs.active() !== 'design' && setRightTab('design'));

  // --- Left width: one for Layers, a wider one for Code ------------------------
  const widthKey = () => (leftTab === 'code' ? LEFT_CODE_WIDTH_KEY : LEFT_WIDTH_KEY);
  const storedWidth = (tab: LeftTab) => {
    const px = parseInt(read(tab === 'code' ? LEFT_CODE_WIDTH_KEY : LEFT_WIDTH_KEY) || '', 10);
    return px >= (tab === 'code' ? CODE_MIN : LEFT_MIN) ? px : null;
  };
  const applyWidth = () => {
    const px = storedWidth(leftTab);
    layout.setLeftWidth(leftTab === 'code' ? px ?? CODE_DEFAULT_WIDTH : px);
  };
  applyWidth();
  const grip = h('div', { class: 'mjml-left-resize' });
  editorEl.appendChild(grip);
  let startW = 0;
  attachSplitter(
    grip,
    {
      onStart: () => (startW = layout.getLeftWidth()),
      onMove: (dx) => layout.setLeftWidth(Math.max(leftTab === 'code' ? CODE_MIN : LEFT_MIN, Math.min(startW + dx, layout.maxLeftWidth()))),
      onEnd: () => write(widthKey(), String(layout.getLeftWidth())),
      onReset: () => {
        write(widthKey(), null);
        applyWidth();
      },
    },
    { label: 'Resize left panel' },
  );

  /** The code view opened or closed: switch tabs and widths (no command). */
  function setCodeFullscreen(on: boolean) {
    left.classList.toggle('mjf-left-full', on);
    statusEl.classList.toggle('mjf-status-full', on);
    grip.hidden = on;
  }

  function showCode(open: boolean) {
    const tab: LeftTab = open ? 'code' : 'layers';
    if (tab === leftTab && leftTabs.active() === tab) return;
    leftTab = tab;
    leftTabs.select(tab);
    left.classList.toggle('mjf-left-code', open);
    statusEl.classList.toggle('mjf-status-code-on', open);
    write(LEFT_TAB_KEY, tab);
    applyWidth();
  }

  function setLeftTab(tab: LeftTab | 'insert') {
    if (tab === 'insert') return setRightTab('elements');
    // The code view command drives the Code tab (toolbar button + shortcut stay in sync).
    if (tab === 'code') !editor.Commands.isActive(cmdCodeDock) ? editor.runCommand(cmdCodeDock) : showCode(true);
    else editor.Commands.isActive(cmdCodeDock) ? editor.stopCommand(cmdCodeDock) : showCode(false);
  }

  const storedRight = read(RIGHT_TAB_KEY);
  storedRight && storedRight !== 'design' && setTimeout(() => setRightTab(storedRight));
  if (read(LEFT_TAB_KEY) === 'code') setTimeout(() => setLeftTab('code'));

  addShortcuts(editor);
  // Canvas instruments: image + spacer handles, box model, Alt distances, and fluid row controls.
  mountImageHandles(editor);
  mountSpacerHandle(editor);
  mountCanvasInspector(editor);
  mountAutoColumns(editor);
  mountRowControls(editor);
  const shell: Shell = {
    left,
    right,
    codeHost,
    setLeftTab,
    showCode,
    mountCodeToolbar: (el) => {
      el.classList.add('mjf-code-bar');
      codeHead.appendChild(el);
    },
    setCodeFullscreen,
    status: { el: statusEl, left: statusLeft, code: statusCode, canvas: statusCanvas, lenses: statusLenses },
    getLeftTab: () => leftTab,
    setRightTab,
    getRightTab: () => rightTabs.active(),
    addRightTab: (id, label, panel, onShow, opts) => {
      rightTabs.add(id, label, panel, onShow, opts);
      // A tab added later may be the one remembered.
      read(RIGHT_TAB_KEY) === id && setRightTab(id);
    },
  };
  shells.set(editor, shell);
  editor.trigger(evShellReady, shell);
  return shell;
}

export default function loadShell(editor: Editor, opts: RequiredPluginOptions) {
  // Canvas affordances (selection color…) — read by frames when they load.
  const config = editor.getConfig() as any;
  config.canvasCss = `${config.canvasCss || ''}${CANVAS_THEME_CSS}`;
  setLayerIcons(editor);
  // Toolbar icons must be in place before components build their toolbars.
  mountCanvasToolbar(editor);
  // Canvas outlines follow the editor accent (frames can't read our tokens).
  const syncAccent = () => syncFrameAccent(editor.Canvas.getDocument?.());
  editor.on('canvas:frame:load', ({ window: win }: { window?: Window } = {}) => syncFrameAccent(win?.document));
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    new MutationObserver(syncAccent).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mjml-theme'] });
  }
  editor.onReady(() => {
    syncAccent();
    try {
      mountShell(editor, opts);
    } catch (err) {
      // Headless editors (tests) have no panels to mount into.
    }
  });
}
