/**
 * The Elements panel (Svelte): the editor's blocks to drag or click, shown
 * all at once, as pictures, or in groups that open over the canvas. Dragging
 * and inserting are the editor's own: anything with `data-mah-block` starts
 * them (mah/editor/drag, mah/editor/keys).
 */
import type { Component, Editor } from 'grapesjs';
import { createPrefStore } from '../../core/storage';
import { onIconPackChange } from '../../icons';
import { T } from '../../mah/editor/convert';
import { componentTargetOf } from '../../mah/editor/extract';
import { evMahState, getMahState } from '../../mah/editor/state';
import { mountComponent } from '../kit';
import ElementsPanel from './ElementsPanel.svelte';
import { listElements } from './catalog';
import { ownKeys } from './portal';
import { previewsOf } from './peek';
import { ElementsState } from './state.svelte';

export const RECENT_KEY = 'mahmail.elements.recent';
const RECENT_MAX = 12;
const recents = createPrefStore<{ ids: string[] }>(RECENT_KEY, () => ({ ids: [] }), (raw) => ({
  ids: (Array.isArray(raw.ids) ? raw.ids : []).filter((id): id is string => typeof id === 'string').slice(0, RECENT_MAX),
}));

/** Once used, a shared or ready-made component is the project's own. */
const ownId = (id: string) => id.replace(/^mahb-(?:lib|ready)-(.+?)(?:\.mah)?$/, 'mahb-inc-$1');

export interface ElementsPanelHandle {
  show(): void;
  hide(): void;
  destroy(): void;
}

export function mountElements(editor: Editor, host: HTMLElement): ElementsPanelHandle {
  const state = new ElementsState();
  const previews = previewsOf(editor);
  let gone = false;

  const count = () => {
    const doc = getMahState(editor);
    const used = new Map<string, number>();
    const walk = (c: Component) => {
      if (c.get('type') === T.include) {
        const { path } = componentTargetOf(c, doc!);
        path && used.set(path, (used.get(path) || 0) + 1);
      }
      c.components().forEach(walk);
    };
    const root = editor.getWrapper();
    doc && root && walk(root);
    state.used = used;
  };
  const refresh = () => {
    if (gone) return;
    if (previews.refresh()) state.drawn++;
    state.items = listElements(editor);
    state.visible && count();
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = (fn: () => void, ms = 0) => {
    clearTimeout(timer);
    timer = setTimeout(() => !gone && fn(), ms);
  };
  const soon = () => later(refresh);
  const recount = () => state.visible && later(refresh, 400);

  state.recent = recents.get().ids;
  const onUse = (cmp: unknown, block: any) => {
    const id = ownId(String(block?.id || ''));
    if (!cmp || !id) return;
    state.recent = recents.set({ ids: [id, ...recents.get().ids.filter((x) => x !== id)] }).ids;
  };
  editor.on('block:drag:stop', onUse);
  editor.on(evMahState, soon);
  (editor.Blocks.getAll() as any).on?.('add remove reset', soon);
  editor.on('component:add component:remove', recount);
  const offIcons = onIconPackChange(soon);
  soon();

  // Around the panel, so its own keys (Enter in the search) come first.
  const release = ownKeys(host);
  const panel = mountComponent<any, { focus: () => void; close: () => void }>(ElementsPanel, { state, previews }, host);
  const destroy = () => {
    if (gone) return;
    gone = true;
    clearTimeout(timer);
    offIcons();
    panel.destroy();
    release();
  };
  editor.on('destroy', destroy);

  return {
    show() {
      state.visible = true;
      refresh();
      // Not when the arrow keys walk over the tabs: they go on from the tab.
      setTimeout(() => !gone && !document.activeElement?.matches('[role="tab"]:focus-visible') && panel.exports.focus());
    },
    hide() {
      state.visible = false;
      gone || panel.exports.close();
    },
    destroy,
  };
}
