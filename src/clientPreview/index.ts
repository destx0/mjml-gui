/**
 * Email client previews: the email as Classic Outlook, Outlook.com, Gmail,
 * Apple Mail, Yahoo and AOL draw it, from the Hyper Elements client models.
 *
 * - On the canvas (the default): picking a client in the viewport dock lays a
 *   read-only render of the compiled email over the canvas. It redraws after
 *   each edit; the dark toggle draws the client's dark mode where it was
 *   measured. Edit (or Esc) goes back to the editable canvas.
 * - Full screen (`cmdClientPreview`): one client at a time, or all of them
 *   side by side (command.ts, page.ts).
 * - What the client removed or changed, and what the render found, are in
 *   the Design panel (panel.ts).
 * - Classic Outlook can also be a real render (Word or Outlook on a Windows
 *   worker, realOutlook.ts) where the server has one.
 */
import type { Editor } from 'grapesjs';
import { cmdClientPreview, evClientFindings, evClientPreview } from '../core/contracts';
import { syncCanvasCovered } from '../ui/canvasCover';
import { type Mounted, mountComponent } from '../ui/kit/mount';
import { CLIENT_VARIANTS, type ClientVariant, DEFAULT_VARIANT, variantById } from './clients';
import { Drawing } from './drawing.svelte';
import { arrange, shownId } from './emulators';
import { previewHtml } from './source';
import { ensureClientPreviewStyles } from './ui';
import Stage from './view/Stage.svelte';
import './workerHost';

export { CLIENT_GROUPS, CLIENT_VARIANTS, variantById } from './clients';
export type { ClientVariant } from './clients';
export { capturedChecks, fitScale } from './ui';
export { cmdClientPreview, evClientFindings, evClientPreview };

const LAST_KEY = 'mah-client-preview';

const stages = new WeakMap<Editor, { drawing: Drawing; view: Mounted<{ redraw: (now?: boolean) => void }> }>();

export const isClientPreview = (editor: Editor) => stages.has(editor);
export const getClientPreview = (editor: Editor): ClientVariant | null => stages.get(editor)?.drawing.variant ?? null;
/** What is drawn over the canvas, and what was found in it. */
export const getClientDrawing = (editor: Editor): Drawing | null => stages.get(editor)?.drawing ?? null;

/** The client last previewed (the dock's quick pick). */
export function lastClientId(): string {
  try {
    const id = globalThis.localStorage?.getItem(LAST_KEY);
    if (id && variantById(id)) return shownId(CLIENT_VARIANTS, id);
  } catch {
    // storage unavailable
  }
  return shownId(CLIENT_VARIANTS, DEFAULT_VARIANT);
}

function storeLast(id: string) {
  try {
    globalThis.localStorage?.setItem(LAST_KEY, id);
  } catch {
    // storage unavailable
  }
}

/** Turn the canvas preview on with `id`, switch client, or turn it off (`null`). */
export function setClientPreview(editor: Editor, id: string | null) {
  const stage = stages.get(editor);
  if (!id) {
    if (!stage) return;
    stages.delete(editor);
    stage.view.destroy();
    stage.drawing.destroy();
    covered(editor);
    editor.trigger(evClientPreview, null);
    return;
  }
  const variant = variantById(id);
  if (!variant) return;
  storeLast(id);
  if (stage) {
    if (stage.drawing.variant.id === id) return;
    stage.drawing.show(variant);
    stage.view.exports.redraw(true);
  } else {
    ensureClientPreviewStyles();
    const drawing: Drawing = new Drawing(editor, variant, async () => (await previewHtml(editor)) || '', () => editor.trigger(evClientFindings, drawing));
    const view = mountComponent(Stage, { editor, drawing, onstep: (by: number) => stepClient(editor, by), onleave: () => setClientPreview(editor, null) }, editor.Canvas?.getElement?.() || document.body);
    stages.set(editor, { drawing, view: view as Mounted<{ redraw: (now?: boolean) => void }> });
    covered(editor);
  }
  editor.trigger(evClientPreview, variant);
}

/** The stage came or went: what lies over the canvas, and where things are, changed. */
function covered(editor: Editor) {
  syncCanvasCovered();
  editor.trigger('mjml:layout');
}

/** Previous/next client (keyboard). */
function stepClient(editor: Editor, step: number) {
  const cur = getClientPreview(editor);
  if (!cur) return;
  const shown = arrange(CLIENT_VARIANTS);
  setClientPreview(editor, shown[(Math.max(0, shown.indexOf(cur)) + step + shown.length) % shown.length].id);
}

export default function loadClientPreview(editor: Editor) {
  editor.on('destroy', () => setClientPreview(editor, null));
}
