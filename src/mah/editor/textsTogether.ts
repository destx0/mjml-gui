/**
 * Writing in several texts at once: with two or more selected, Enter edits the
 * first of them and the others show the same as it is typed. One step to undo.
 * Texts that differ start with all of the first one selected, so nothing is
 * overwritten before something is typed.
 */
import type { Component, Editor } from 'grapesjs';
import { showHint } from '../../ui/hint';
import { T } from './convert';
import { contentOf } from './drag/kinds';

const isWritten = (c: Component) => (c.get('type') === T.text || c.get('type') === T.btn) && !!c.get('editable') && !c.get('mahFrozen');

/** The selected texts, in the email's order, when there are at least two. */
export function textsOf(editor: Editor): Component[] {
  const list = (editor.getSelectedAll() as Component[]).filter(isWritten);
  if (list.length < 2) return [];
  const place = (c: Component) => c.view?.el;
  return list.slice().sort((a, b) => {
    const [x, y] = [place(a), place(b)];
    return x && y && x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1;
  });
}

export function editTogether(editor: Editor): boolean {
  const [first, ...others] = textsOf(editor);
  if (!first) return false;
  const was = contentOf(first);
  const same = others.every((c) => contentOf(c) === was);
  let typed = false;

  const mirror = (c?: Component) => {
    if (c !== first || !first.view) return;
    typed = true;
    const html = first.view.el.innerHTML;
    // Only what is seen; the blocks themselves follow at the end.
    others.forEach((o) => o.view?.el && (o.view.el.innerHTML = html));
  };
  const end = () => {
    editor.off('component:input', mirror);
    if (!typed) return;
    const now = contentOf(first);
    const live = others.filter((o) => o.collection);
    if (now === was) return void live.forEach((o) => o.view?.render());
    editor.UndoManager.extend(() =>
      live.forEach((o) => {
        o.set('content', '');
        o.components(now);
        o.view?.render();
      }),
    );
  };

  editor.once('rte:enable', (view: { model?: Component; el: HTMLElement }) => {
    if (view?.model !== first) return;
    const sel = view.el.ownerDocument.getSelection();
    sel?.selectAllChildren(view.el);
    same && sel?.collapseToEnd();
    showHint(`Writing in ${others.length + 1} texts at once`, { ms: 2200 });
  });
  editor.on('component:input', mirror);
  // The model's own event comes once what was typed is in it.
  (first as any).once('rte:disable', end);
  first.trigger('active');
  return true;
}
