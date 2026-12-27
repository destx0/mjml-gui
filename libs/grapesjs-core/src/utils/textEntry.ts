/** mahMail: what the keyboard is for. */

/** `<input>`s nothing is typed in. */
const NO_TEXT = /^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/i;
/** Parts of the app whose keys are the canvas's: a list of what is in the email (Layers). */
const CANVAS_KEYS = '[data-canvas-keys]';

/** Whether typing goes into this element: a text field, a list to choose from, an editable, a code editor. */
export function isTextEntry(el: Element | null | undefined): boolean {
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'input') return !NO_TEXT.test(el.getAttribute('type') || '');
  if (tag === 'textarea' || tag === 'select' || (el as HTMLElement).isContentEditable) return true;
  // Monaco types through an EditContext <div>.
  if (el.closest('.monaco-editor, [role="textbox"], [role="searchbox"]')) return true;
  const editable = el.closest('[contenteditable]');
  return !!editable && editable.getAttribute('contenteditable') !== 'false';
}

/** The focused element of a document, inside web components too (the file tree is one). */
export function focusedIn(doc: Document | null | undefined): Element | null {
  let el = doc?.activeElement ?? null;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

/** Whether nothing of the app around the canvas has the focus. */
export const isOnCanvas = (el: Element | null, canvas: Element | null | undefined): boolean =>
  !el || el.ownerDocument !== document || el === document.body || el === document.documentElement || !!canvas?.contains(el) || !!el.closest(CANVAS_KEYS);
