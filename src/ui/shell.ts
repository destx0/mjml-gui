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
import { createDesignPanel, typeMeta } from '../inspector';
import { h } from '../inspector/fields';
import { closesPopup } from './popupKeys';
import { getLayout } from './layout';
import { mountCanvasInspector } from './canvasInspector';
import { mountElements } from './elements';
import mountCanvasToolbar from './canvasToolbar';
import { editTogether } from '../mah/editor/textsTogether';
import { attachSplitter } from './splitter';
import { readStoredViewsWidth } from '../panelsResize';
import { ensureUiStyles } from './styles';
import { arrangeTabs, tabsDots } from './tabs';
import { pref } from '../settings/preferences';
import { CANVAS_THEME_CSS, syncFrameAccent } from './theme';

/** 'open' when the code sidebar was open; closed otherwise. */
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
      // Text-like: start editing; containers: select the first child.
      if (sel.get('editable')) {
        editor.once('rte:enable', (view: any) => view?.model === sel && caretToEnd(view.el));
        sel.trigger('active');
      }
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
/** Code sidebar width when nothing was resized: narrower on a laptop, so the email isn't tiny. */
const codeDefaultWidth = () => Math.max(CODE_MIN, Math.min(640, Math.round(innerWidth * 0.44)));
const CODE_MIN = 320;
/** Narrower than this, the code and the Design panel together leave the email too small to read. */
const TWO_PANELS = 1400;

export interface RightTabOptions {
  onHide?: () => void;
  /** Display order in the right tab strip (Design=0, Elements=1, History=2, Data=3, Inspector=4). */
  order?: number;
  /** Shows what is selected itself: selecting on the canvas doesn't lead to Design. */
  followsSelection?: boolean;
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
   * right end: `code` (the code view's status).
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
  /** Add a tab to the right panel (Design | Elements | History | Data | Inspector). */
  addRightTab(id: string, label: string, panel: HTMLElement, onShow?: () => void, opts?: RightTabOptions): void;
  /** A button before the right panel's tabs. */
  addRightAction(button: HTMLElement): void;
}

/** Tab strip helper: buttons + panels, one visible. */
function tabStrip(host: HTMLElement, onChange: (id: string) => void) {
  const bar = h('div', { class: 'mjf-tablist', role: 'tablist' });
  const head = h('div', { class: 'mjf-tabs' });
  head.append(bar);
  host.appendChild(head);
  const tabs: { id: string; label: string; btn: HTMLElement; panel: HTMLElement; order: number; onShow?: () => void; onHide?: () => void; followsSelection?: boolean }[] = [];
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
    arranged.paint();
  };
  const dots = tabsDots('right');
  head.append(dots);
  const arranged = arrangeTabs(
    'right',
    bar,
    { tabs: () => tabs.filter((t) => !t.btn.hidden).map(({ id, label }) => ({ id, label })), active: () => active, go: onChange },
    () => {
      const others = Array.from(head.children).reduce((n, c) => n + (c === bar ? 0 : (c as HTMLElement).offsetWidth), 0);
      return head.clientWidth - 6 - others;
    },
  );
  // Another width, a tab that comes with a project: other tabs fit.
  const watch = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => arranged.paint());
  watch?.observe(head);
  watch?.observe(bar);
  const add = (id: string, label: string, panel: HTMLElement, onShow?: () => void, opts?: RightTabOptions) => {
    const order = opts?.order ?? tabs.length;
    const btn = h('button', { type: 'button', role: 'tab', class: 'mjf-tab', 'aria-selected': 'false', 'data-tab': id, 'data-st': id }, label);
    btn.addEventListener('click', () => onChange(id));
    btn.addEventListener('keydown', (e: KeyboardEvent) => {
      const seen = Array.from(bar.children).flatMap((b) => tabs.filter((t) => t.btn === b && !b.hasAttribute('data-off') && !t.btn.hidden));
      const i = seen.findIndex((t) => t.id === active);
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1 + seen.length, Home: 0, End: seen.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const next = seen[to % seen.length];
      onChange(next.id);
      next.btn.focus();
    });
    panel.setAttribute('role', 'tabpanel');
    panel.hidden = true;
    const before = tabs.find((t) => t.order > order);
    if (before) bar.insertBefore(btn, before.btn);
    else bar.appendChild(btn);
    host.appendChild(panel);
    const entry = { id, label, btn, panel, order, onShow, onHide: opts?.onHide, followsSelection: opts?.followsSelection };
    const idx = before ? tabs.indexOf(before) : tabs.length;
    tabs.splice(idx, 0, entry);
    if (!active) select(id);
    arranged.paint();
  };
  const destroy = () => (watch?.disconnect(), arranged.destroy());
  return { head, add, select, destroy, paint: arranged.paint, active: () => active, followsSelection: () => active === 'design' || !!tabs.find((t) => t.id === active)?.followsSelection, has: (id: string) => tabs.some((t) => t.id === id) };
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

  editor.on('destroy', rightTabs.destroy);

  const elements = mountElements(editor, elementsPanel);

  rightTabs.add('design', 'Design', designHost, undefined, { order: 0 });
  rightTabs.add('elements', 'Elements', elementsPanel, elements.show, { order: 1, onHide: elements.hide });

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
  editor.on('component:toggled', () => editor.getSelected() && !rightTabs.followsSelection() && setRightTab('design'));

  // --- Right panel shown or hidden (status bar toggle) -------------------------
  let rightOpen = true;
  /** Hidden to give the canvas room beside the code (a laptop); back when the code closes. */
  let madeRoom = false;
  function setRightOpen(open: boolean, forRoom = false) {
    if (open === rightOpen) return;
    rightOpen = open;
    madeRoom = forRoom && !open;
    right.hidden = !open;
    editorEl.classList.toggle('mjf-right-off', !open);
    statusEl.classList.toggle('mjf-status-right-off', !open);
    rightToggle.setAttribute('aria-pressed', String(open));
    rightToggle.title = open ? 'Hide Design panel' : 'Show Design panel';
    layout.setViewsWidth(open ? readStoredViewsWidth() : 0);
    forRoom || write(RIGHT_OPEN_KEY, open ? null : 'closed');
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
  const applyWidth = () => layout.setLeftWidth(codeOpen ? storedWidth() ?? codeDefaultWidth() : 0);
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
    // The code lies over it: Tab doesn't go there.
    right.inert = on;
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
    tearingDown || write(LEFT_TAB_KEY, open ? 'open' : null);
    if (open && innerWidth < TWO_PANELS) setRightOpen(false, true);
    else if (!open && madeRoom) setRightOpen(true, true);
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
  // The canvas has the room until the code is asked for; then the code comes back as it was left.
  const codeAtStart = pref('canvasCode');
  if (codeAtStart === 'open' || (codeAtStart === 'last' && read(LEFT_TAB_KEY) === 'open')) setTimeout(() => tearingDown || setCodeOpen(true));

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
    setRightOpen: (open) => setRightOpen(open),
    isRightOpen: () => rightOpen,
    setRightTab,
    searchDesign: () => design.search(),
    addRightAction: (button) => rightTabs.head.prepend(button),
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
