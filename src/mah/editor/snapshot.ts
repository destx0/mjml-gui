/**
 * The open email as it is this moment, to go back to exactly: every block's
 * attributes, the email's `<style>` and its `<body>`. A drag that is called off
 * leaves the source as it was, letter for letter; one that isn't is one step.
 */
import { type Editor, batch, drawNow } from 'grapesjs';
import { getMahState } from './state';

/** Where the email's own `<style>` is kept for undo (`MAH_STYLE_PROP`, responsive.ts). */
const STYLE_PROP = 'mahHeadStyle';
const QUIET = { avoidStore: true };

export function snapshotOf(editor: Editor | undefined): () => void {
  const wrapper = editor?.getWrapper?.();
  if (!editor || !wrapper) return () => {};
  const state = getMahState(editor);
  const attrs = new Map<any, unknown>();
  wrapper.onAll((c) => void attrs.set(c, c.get('mahAttrs')));
  const css = wrapper.get(STYLE_PROP);
  const prefix = state?.prefix.slice();
  // Edits put other nodes in the head; those that were there aren't written on.
  const kids = prefix?.map((n) => (n.type === 'element' ? n.children.slice() : undefined));
  const body = state?.body?.map((a) => ({ ...a }));

  return () => {
    batch(() => {
      attrs.forEach((was, c) => c.get('mahAttrs') !== was && c.set('mahAttrs', was, QUIET));
      if (wrapper.get(STYLE_PROP) !== css) wrapper.set(STYLE_PROP, css, QUIET);
      if (!state || !prefix) return;
      state.prefix.splice(0, state.prefix.length, ...prefix);
      prefix.forEach((n, i) => n.type === 'element' && n.children.splice(0, n.children.length, ...kids![i]!));
      state.body = body ?? state.body;
    });
    // What is measured next is measured as it was.
    drawNow();
  };
}
