/** Our own Inspector in its panel: it follows the selection and what is changed anywhere. */
import type { Component, Editor } from 'grapesjs';
import { InspectSession } from '../../../inspect/session.svelte';
import InspectorView from '../../../inspect/view/Inspector.svelte';
import { mountComponent } from '../../../ui/kit';
import { evMahState } from '../state';
import type { CanvasInspector } from './canvas';
import { canvasHost } from './host';
import { chooseBlock } from './writer';

export function createOwnInspector(editor: Editor, panel: HTMLElement, onPicked: () => void): CanvasInspector {
  let on = false;
  let choosing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const again = () => on && session.refresh();
  const session: InspectSession = new InspectSession(
    canvasHost(editor, {
      again,
      choose(c: Component | null) {
        choosing = true;
        c ? chooseBlock(editor, c) : editor.select(undefined as never);
        choosing = false;
      },
    }),
  );
  const view = mountComponent(InspectorView as never, { s: session, bare: true }, panel);
  const follow = () => {
    if (!on || choosing) return;
    const c = editor.getSelected();
    const el = c?.getEl();
    // Already on a word in it.
    if (session.el && el?.contains(session.el) && session.node && el !== session.el && session.host.nodeOf(session.el) === session.node && String(session.node.key).startsWith(`${c!.cid}/`)) return;
    if (!el) return session.pick(null, null, true);
    session.refresh();
    session.pickEl(el, true);
  };
  const soon = () => {
    clearTimeout(timer);
    if (on) timer = setTimeout(again, 120);
  };
  const drawn = () => on && setTimeout(() => (session.redrawn(), session.rebind()), 260);
  editor.on('component:selected component:deselected', follow);
  editor.on(`update undo redo component:update ${evMahState}`, soon);
  editor.on('change:device canvas:frame:load', drawn);
  // The canvas made wider or narrower by hand.
  const wide = () => drawn();
  let win: Window | null | undefined;

  const stopPicking = $effect.root(() => {
    let was = false;
    $effect(() => {
      const now = session.picking;
      if (was && !now) onPicked();
      was = now;
    });
  });
  return {
    start() {
      if (on) return;
      on = true;
      win = editor.Canvas.getWindow();
      win?.addEventListener('resize', wide);
      session.refresh();
      follow();
    },
    stop() {
      if (!on) return;
      on = false;
      clearTimeout(timer);
      win?.removeEventListener('resize', wide);
      session.stop();
    },
    pick: (now) => session.setPicking(now),
    current: () => session.el,
    dispose() {
      on = false;
      clearTimeout(timer);
      editor.off('component:selected component:deselected', follow);
      editor.off(`update undo redo component:update ${evMahState}`, soon);
      editor.off('change:device canvas:frame:load', drawn);
      stopPicking();
      session.dispose();
      view.destroy();
    },
  };
}
