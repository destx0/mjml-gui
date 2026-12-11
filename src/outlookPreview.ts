/**
 * Outlook desktop preview: the canvas as Word renders the email.
 *
 * - The base tier only: the Desktop device, with the tier preview rules
 *   (media-query overrides) switched off. Outlook reads the inlined base
 *   styles and the `<!--[if mso]>` tables, at the email's width.
 * - No CSS border-radius (only VML buttons keep their round corners) and
 *   no box-shadow.
 * - What `mso-hide: all` hides is gone (elements hidden on Desktop too).
 *
 * Switching device turns it off; turning it off restores the device.
 */
import type { Editor } from 'grapesjs';
import { getResponsive } from './responsive';

export const evOutlookPreview = 'mjml:outlook-preview';
const STYLE_ID = 'mah-outlook-preview';
const TIER_STYLE_ID = 'mjml-responsive-preview';

export const OUTLOOK_PREVIEW_CSS = `
html.mah-outlook body *:not(.mjtpl):not(.mjtpl *):not([data-gjs-type="mj-button"] *) { border-radius: 0 !important; box-shadow: none !important; }
html.mah-outlook .mah-hide-desktop,
html.mah-outlook [style*="mso-hide:all"],
html.mah-outlook [style*="mso-hide: all"] { display: none !important; }
`;

interface State {
  /** Device to go back to. */
  device?: string;
  /** The device the preview picked (selecting it again doesn't end the preview). */
  target?: string;
}
const states = new WeakMap<Editor, State>();
export const isOutlookPreview = (editor: Editor) => states.has(editor);

/** Apply (or undo) the preview inside the canvas frame. */
export function syncOutlookPreview(editor: Editor) {
  const doc = editor.Canvas?.getDocument?.();
  if (!doc?.head) return;
  const on = isOutlookPreview(editor);
  doc.documentElement.classList.toggle('mah-outlook', on);
  let style = doc.getElementById(STYLE_ID);
  if (on && !style) {
    style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = OUTLOOK_PREVIEW_CSS;
    doc.head.appendChild(style);
  }
  // Media-query overrides don't exist in Outlook desktop.
  const tierStyle = doc.getElementById(TIER_STYLE_ID) as HTMLStyleElement | null;
  if (tierStyle) on ? tierStyle.setAttribute('media', 'not all') : tierStyle.removeAttribute('media');
}

export function setOutlookPreview(editor: Editor, on: boolean) {
  if (on === isOutlookPreview(editor)) return;
  if (on) {
    const state: State = { device: editor.getDevice?.() };
    states.set(editor, state);
    getResponsive(editor).setTier('desktop');
    state.target = editor.getDevice?.();
  } else {
    const state = states.get(editor)!;
    states.delete(editor);
    if (state.device && state.device !== editor.getDevice?.()) editor.setDevice(state.device);
  }
  syncOutlookPreview(editor);
  editor.trigger(evOutlookPreview, on);
}

/** Keep the preview across frame reloads; the user picking a device ends it. */
export default function loadOutlookPreview(editor: Editor) {
  editor.on('canvas:frame:load frame:load mjml:responsive:update', () => syncOutlookPreview(editor));
  editor.on('device:select', () => {
    const state = states.get(editor);
    if (!state || !state.target || editor.getDevice?.() === state.target) return syncOutlookPreview(editor);
    states.delete(editor);
    syncOutlookPreview(editor);
    editor.trigger(evOutlookPreview, false);
  });
}
