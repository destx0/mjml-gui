/**
 * Figma-like editor shell:
 *
 *   ┌──────────────────────────── top bar ────────────────────────────┐
 *   │                            brand                     ↶ ↷ … Export │
 *   ├──────────┬───────────────────────────────────────┬──────────────┤
 *   │ code     │                                       │ Design |     │
 *   │          │               canvas                  │ Elements |…  │
 *   ├──────────┼───────────────────────────────────────┼──────────────┤
 *   │▯ branch  │  viewport: device, width, scale · ✉ ☾ │ ● 0 ◆ 0 ✓   ▯│
 *   └──────────┴──────────── status bar ─────────────────┴──────────────┘
 *
 * Left: the code view (its first row: the code tabs and actions). Right:
 * the Design panel (`inspector/`), Elements (blocks) and, with the
 * workspace, History. Both sides can be hidden from the status bar: the
 * sidebar toggle at its far left, the Design panel toggle at its far
 * right. Bottom: one full-width status bar, split along the panes above
 * it: the branch under the left panel, the viewport and the preview lenses
 * (clients, dark) centred under the canvas, the code view's status
 * (problems, compatibility) and the Design panel toggle under the right
 * panel. The open file and the files you came from sit in the top bar's
 * centre. Core panels still provide the
 * top bar buttons; the old right-hand views panel is hidden.
 */
import type { Component, Editor } from 'grapesjs';
import type { RequiredPluginOptions } from '../types';
import { uiIcon, UiIconName } from '../icons';
import { cmdCodeDock } from '../core/contracts';
import { matchesWords, searchWords } from '../inspector/panelSearch';
import { blockWords } from '../mah/editor/blocks';
import { insertBlock } from '../mah/editor/keys';
import { createDesignPanel, typeMeta } from '../inspector';
import { CLS, h } from '../inspector/fields';
import { getLayout } from './layout';
import { mountCanvasInspector } from './canvasInspector';
import mountCanvasToolbar from './canvasToolbar';
import { evMahState } from '../mah/editor/state';
import { isBlockForFormat } from '../mah/editor/blocks';
import { attachSplitter } from './splitter';
import { readStoredViewsWidth } from '../panelsResize';
import { ensureUiStyles } from './styles';
import { pref } from '../settings/preferences';
import { CANVAS_THEME_CSS, syncFrameAccent } from './theme';

/** 'closed' when the code sidebar was hidden; open otherwise. */
export const LEFT_TAB_KEY = 'mjml-left-tab';
/** 'closed' when the Design panel was hidden; open otherwise. */
export const RIGHT_OPEN_KEY = 'mjml-right-open';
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

/** Figma-style shortcuts on top of the core ones. */
function addShortcuts(editor: Editor) {
  const km = editor.Keymaps as any;
  if (!km?.add) return;
  const selected = () => editor.getSelected() as Component | undefined;
  km.add('mjml:select-parent', 'esc', () => {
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
/** Code sidebar width when nothing was resized. */
const CODE_DEFAULT_WIDTH = 640;
const CODE_MIN = 320;

export interface RightTabOptions {
  onHide?: () => void;
  /** Display order in the right tab strip (Design=0, Elements=1, History=2, Data=3). */
  order?: number;
}

export interface Shell {
  left: HTMLElement;
  right: HTMLElement;
  /** The left panel's body: the code view mounts here. */
  codeHost: HTMLElement;
  /** Show or hide the code sidebar (runs the code view command). */
  setCodeOpen(open: boolean): void;
  /** Called by the code view as it opens and closes. */
  showCode(open: boolean): void;
  /** Put the code view's tabs and actions in a row at the top of the left panel. */
  mountCodeToolbar(el: HTMLElement): void;
  /** Code over the whole editor below the top bar. */
  setCodeFullscreen(on: boolean): void;
  /**
   * The full-width bottom bar, split along the panes above it. Under the
   * left panel: `views` (the code sidebar's view buttons, by its toggle)
   * and `left` (the branch). Under the canvas, centred: `canvas`
   * (viewport), then `lenses` (preview lenses: clients, dark). At the
   * right end: `code` (the code view's status; it and `views` show while
   * Code is open).
   */
  status: { el: HTMLElement; left: HTMLElement; views: HTMLElement; code: HTMLElement; canvas: HTMLElement; lenses: HTMLElement };
  isCodeOpen(): boolean;
  /** Show or hide the right (Design) panel. */
  setRightOpen(open: boolean): void;
  isRightOpen(): boolean;
  setRightTab(id: string): void;
  /** Put the cursor in the Design panel's search. */
  searchDesign(): void;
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

  // --- Left panel: the code view -------------------------------------------
  const left = h('div', { class: 'mjf-panel-host mjf-left', 'aria-label': 'Code', hidden: '' });
  const codeHost = h('div', { class: 'mjf-codepanel' });
  // Code tabs and actions (the code view mounts them): the left panel's first row.
  const codeHead = h('div', { class: 'mjf-codehead' });
  left.append(codeHead, codeHost);
  let codeOpen = false;
  // The code view closes as the editor is torn down: don't remember that as hidden.
  let tearingDown = false;
  editor.on('destroy', () => (tearingDown = true));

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
  const noMatch = h('div', { class: 'mjf-empty-search', hidden: '' }, 'No elements match');
  elementsPanel.append(blocksHost, noMatch);
  const Blocks = editor.Blocks as any;
  try {
    const blocksEl = Blocks.render?.();
    blocksEl && blocksHost.appendChild(blocksEl);
  } catch {
    // headless
  }
  // Elements for the open file, filtered by the search.
  const paintBlocks = () => {
    const words = searchWords(searchInput.value);
    const all = Blocks.getAll().models.filter((b: any) => isBlockForFormat(editor, b.id));
    const matches = words.length ? all.filter((b: any) => matchesWords(blockWords(b), words)) : all;
    try {
      Blocks.render(matches);
    } catch {
      // headless
    }
    noMatch.hidden = matches.length > 0;
  };
  searchInput.addEventListener('input', paintBlocks);
  searchInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      if (!searchInput.value) return searchInput.blur();
      searchInput.value = '';
      paintBlocks();
    } else if (e.key === 'Enter' && searchInput.value.trim()) {
      // The first one that matches goes in after the selection.
      const first = blocksHost.querySelector<HTMLElement>('[data-mah-block]');
      first && insertBlock(editor, first.dataset.mahBlock!);
    }
  });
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
  // Panel toggles at the bar's two ends, under the panels they show and hide.
  const panelToggle = (icon: UiIconName, onClick: () => void) => {
    const btn = h('button', { type: 'button', class: 'mjf-status-toggle', 'aria-pressed': 'false' }, uiIcon(icon));
    btn.addEventListener('click', onClick);
    return btn;
  };
  const codeToggle = panelToggle('panelLeft', () => setCodeOpen(!codeOpen));
  const rightToggle = panelToggle('panelRight', () => setRightOpen(!rightOpen));
  const statusPaneL = h('div', { class: 'mjf-status-pane mjf-status-pane-l' });
  // The code sidebar's views (Files, Changes, Graph) right by its toggle.
  const statusViews = h('div', { class: 'mjf-status-views' });
  statusPaneL.append(codeToggle, statusViews, statusLeft);
  // Under the canvas, centred: the viewport, then the preview lenses.
  const statusPaneC = h('div', { class: 'mjf-status-pane mjf-status-canvas' });
  const statusCanvas = h('div', { class: 'mjf-status-slot mjf-status-viewport' });
  const statusLenses = h('div', { class: 'mjf-status-slot mjf-status-lens' });
  statusPaneC.append(statusCanvas, statusLenses);
  const statusPaneR = h('div', { class: 'mjf-status-pane mjf-status-lenses' });
  // The code view's status (sync, problems, compatibility) at the bar's right end.
  statusPaneR.append(h('div', { class: 'mjf-status-spacer' }), statusCode, rightToggle);
  statusEl.append(statusPaneL, statusPaneC, statusPaneR);
  layout.root.classList.add('mjf-has-status');

  editorEl.append(left, right, statusEl);
  const design = createDesignPanel(editor, designHost);
  // Selecting something on the canvas (or dropping an element) means designing.
  editor.on('component:toggled', () => editor.getSelected() && rightTabs.active() !== 'design' && setRightTab('design'));

  // --- Right panel shown or hidden (status bar toggle) -------------------------
  let rightOpen = true;
  function setRightOpen(open: boolean) {
    if (open === rightOpen) return;
    rightOpen = open;
    right.hidden = !open;
    editorEl.classList.toggle('mjf-right-off', !open);
    statusEl.classList.toggle('mjf-status-right-off', !open);
    rightToggle.setAttribute('aria-pressed', String(open));
    rightToggle.title = open ? 'Hide Design panel' : 'Show Design panel';
    layout.setViewsWidth(open ? readStoredViewsWidth() : 0);
    write(RIGHT_OPEN_KEY, open ? null : 'closed');
  }
  rightToggle.setAttribute('aria-pressed', 'true');
  rightToggle.title = 'Hide Design panel';
  const rightAtStart = pref('canvasDesign');
  if (rightAtStart === 'closed' || (rightAtStart === 'last' && read(RIGHT_OPEN_KEY) === 'closed')) setTimeout(() => setRightOpen(false));

  // --- Code sidebar width ------------------------------------------------------
  const storedWidth = () => {
    const px = parseInt(read(LEFT_CODE_WIDTH_KEY) || '', 10);
    return px >= CODE_MIN ? px : null;
  };
  const applyWidth = () => layout.setLeftWidth(codeOpen ? storedWidth() ?? CODE_DEFAULT_WIDTH : 0);
  applyWidth();
  const grip = h('div', { class: 'mjml-left-resize', hidden: '' });
  editorEl.appendChild(grip);
  let startW = 0;
  attachSplitter(
    grip,
    {
      onStart: () => (startW = layout.getLeftWidth()),
      onMove: (dx) => layout.setLeftWidth(Math.max(CODE_MIN, Math.min(startW + dx, layout.maxLeftWidth()))),
      onEnd: () => write(LEFT_CODE_WIDTH_KEY, String(layout.getLeftWidth())),
      onReset: () => {
        write(LEFT_CODE_WIDTH_KEY, null);
        applyWidth();
      },
    },
    { label: 'Resize code sidebar' },
  );

  function setCodeFullscreen(on: boolean) {
    left.classList.toggle('mjf-left-full', on);
    statusEl.classList.toggle('mjf-status-full', on);
    grip.hidden = on || !codeOpen;
  }

  const codeKeys = `${isMac() ? '⌘' : 'Ctrl'}+\``;
  /** The code view opened or closed: show or hide the sidebar (no command). */
  function showCode(open: boolean) {
    codeOpen = open;
    left.hidden = !open;
    grip.hidden = !open || left.classList.contains('mjf-left-full');
    statusEl.classList.toggle('mjf-status-code-on', open);
    codeToggle.setAttribute('aria-pressed', String(open));
    codeToggle.title = `${open ? 'Hide' : 'Show'} code sidebar (${codeKeys})`;
    tearingDown || write(LEFT_TAB_KEY, open ? null : 'closed');
    applyWidth();
  }
  codeToggle.title = `Show code sidebar (${codeKeys})`;

  /** The code view command drives the sidebar (toolbar, shortcut and menu stay in sync). */
  function setCodeOpen(open: boolean) {
    if (open) !editor.Commands.isActive(cmdCodeDock) ? editor.runCommand(cmdCodeDock) : showCode(true);
    else editor.Commands.isActive(cmdCodeDock) ? editor.stopCommand(cmdCodeDock) : showCode(false);
  }

  const storedRight = read(RIGHT_TAB_KEY);
  storedRight && storedRight !== 'design' && setTimeout(() => setRightTab(storedRight));
  // The code sidebar is open unless it was hidden.
  const codeAtStart = pref('canvasCode');
  if (codeAtStart === 'open' || (codeAtStart === 'last' && read(LEFT_TAB_KEY) !== 'closed')) setTimeout(() => tearingDown || setCodeOpen(true));

  addShortcuts(editor);
  // Canvas instruments: box model and Alt distances.
  mountCanvasInspector(editor);
  const shell: Shell = {
    left,
    right,
    codeHost,
    setCodeOpen,
    showCode,
    mountCodeToolbar: (el) => {
      el.classList.add('mjf-code-bar');
      codeHead.appendChild(el);
    },
    setCodeFullscreen,
    status: { el: statusEl, left: statusLeft, views: statusViews, code: statusCode, canvas: statusCanvas, lenses: statusLenses },
    isCodeOpen: () => codeOpen,
    setRightOpen,
    isRightOpen: () => rightOpen,
    setRightTab,
    searchDesign: () => design.search(),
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
    const themeObserver = new MutationObserver(syncAccent);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mjml-theme', 'data-mjml-palette'] });
    // A destroyed editor has no Canvas left to sync.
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
