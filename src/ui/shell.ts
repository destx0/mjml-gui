/**
 * Figma-like editor shell:
 *
 *   ┌──────────────────────────── top bar ────────────────────────────┐
 *   │ </>  │           [Mobile|Tablet|Desktop] [↔ 600 ▾] [⊟]      ↶ ↷ … Export │
 *   ├──────────┬───────────────────────────────────────┬──────────────┤
 *   │ Layers   │                                       │ Design       │
 *   │ Insert   │               canvas                  │ (inspector)  │
 *   └──────────┴───────────────────────────────────────┴──────────────┘
 *
 * The left panel hosts the core Layer Manager and Block Manager (tabs), the
 * right one the Design panel (`inspector/`). Core panels still provide the
 * top bar buttons; the old right-hand views panel is hidden.
 */
import type { Component, Editor } from 'grapesjs';
import { RequiredPluginOptions } from '..';
import { uiIcon, UiIconName } from '../icons';
import { createDesignPanel, typeMeta } from '../inspector';
import { CLS, h } from '../inspector/fields';
import { getLayout } from './layout';
import { mountImageHandles } from './imageHandles';
import mountLayerSummaries from './layerSummaries';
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
    if (!/^mj-|^mjml$/.test(id)) return;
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

export interface Shell {
  left: HTMLElement;
  right: HTMLElement;
  setLeftTab(tab: 'layers' | 'insert'): void;
}

export function mountShell(editor: Editor, _opts: RequiredPluginOptions): Shell {
  ensureUiStyles();
  const layout = getLayout(editor);
  const { editorEl } = layout;

  // --- Left panel: Layers / Insert -----------------------------------------
  const left = h('div', { class: 'mjf-panel-host mjf-left', 'aria-label': 'Layers and blocks' });
  const tabs = h('div', { class: 'mjf-tabs', role: 'tablist' });
  const tabLayers = h('button', { type: 'button', role: 'tab', class: 'mjf-tab', 'aria-selected': 'true' }, 'Layers');
  const tabInsert = h('button', { type: 'button', role: 'tab', class: 'mjf-tab', 'aria-selected': 'false' }, 'Insert');
  tabs.append(tabLayers, tabInsert);
  const layersPanel = h('div', { class: 'mjf-tabpanel mjf-layers', role: 'tabpanel' });
  const insertPanel = h('div', { class: 'mjf-tabpanel mjf-insert', role: 'tabpanel', hidden: '' });
  left.append(tabs, layersPanel, insertPanel);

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

  // Insert: search + block grid.
  const search = h('div', { class: 'mjf-search' });
  const searchBox = h('label', { class: `${CLS}-input` });
  const searchInput = h('input', { type: 'search', placeholder: 'Search blocks', 'aria-label': 'Search blocks' });
  searchBox.append(h('span', { class: `${CLS}-lab ${CLS}-lab-static` }, uiIcon('search')), searchInput);
  search.appendChild(searchBox);
  insertPanel.appendChild(search);
  const blocksHost = h('div', { class: 'mjf-blocks' });
  const noMatch = h('div', { class: 'mjf-empty-search', hidden: '' }, 'No blocks match.');
  insertPanel.append(blocksHost, noMatch);
  const Blocks = editor.Blocks as any;
  try {
    const blocksEl = Blocks.render?.();
    blocksEl && blocksHost.appendChild(blocksEl);
  } catch {
    // headless
  }
  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim().toLowerCase();
    const all = Blocks.getAll().models;
    const matches = q ? all.filter((b: any) => `${b.get('label')} ${b.id}`.toLowerCase().includes(q)) : all;
    Blocks.render(matches);
    noMatch.hidden = matches.length > 0;
  });

  const setLeftTab = (tab: 'layers' | 'insert') => {
    const layers = tab === 'layers';
    tabLayers.setAttribute('aria-selected', String(layers));
    tabInsert.setAttribute('aria-selected', String(!layers));
    layersPanel.hidden = !layers;
    insertPanel.hidden = layers;
    write(LEFT_TAB_KEY, tab);
    if (!layers) setTimeout(() => searchInput.focus());
  };
  tabLayers.addEventListener('click', () => setLeftTab('layers'));
  tabInsert.addEventListener('click', () => setLeftTab('insert'));
  if (read(LEFT_TAB_KEY) === 'insert') setLeftTab('insert');
  // Dropping a block: go back to Layers so the new item is visible in context.
  editor.on('block:drag:stop', (cmp: Component) => cmp && setLeftTab('layers'));

  // --- Right panel: Design ---------------------------------------------------
  const right = h('div', { class: 'mjf-panel-host mjf-right', 'aria-label': 'Design' });
  editorEl.append(left, right);
  createDesignPanel(editor, right);

  // --- Left panel resize ------------------------------------------------------
  const stored = parseInt(read(LEFT_WIDTH_KEY) || '', 10);
  if (stored >= LEFT_MIN) layout.setLeftWidth(stored);
  const grip = h('div', { class: 'mjml-left-resize' });
  editorEl.appendChild(grip);
  let startW = 0;
  attachSplitter(
    grip,
    {
      onStart: () => (startW = layout.getLeftWidth()),
      onMove: (dx) => layout.setLeftWidth(Math.max(LEFT_MIN, Math.min(startW + dx, layout.maxLeftWidth()))),
      onEnd: () => write(LEFT_WIDTH_KEY, String(layout.getLeftWidth())),
      onReset: () => {
        layout.setLeftWidth(null);
        write(LEFT_WIDTH_KEY, null);
      },
    },
    { label: 'Resize layers panel' },
  );

  addShortcuts(editor);
  mountImageHandles(editor);
  const shell = { left, right, setLeftTab };
  shells.set(editor, shell);
  editor.trigger(evShellReady, shell);
  return shell;
}

export default function loadShell(editor: Editor, opts: RequiredPluginOptions) {
  // Canvas affordances (selection color…) — read by frames when they load.
  const config = editor.getConfig() as any;
  config.canvasCss = `${config.canvasCss || ''}${CANVAS_THEME_CSS}`;
  setLayerIcons(editor);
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
