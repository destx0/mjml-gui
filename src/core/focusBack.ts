/**
 * Remembers what has the focus, and gives it back later: for what opens over
 * the page for a moment (the palette, a right-click menu). Text being written
 * in the canvas gets its caret back too.
 */
export function rememberFocus(): (() => void) | null {
  let el = document.activeElement as HTMLElement | null;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement;
  if (!el || el === document.body) return null;
  const was = el;
  const doc = was.tagName === 'IFRAME' ? (was as HTMLIFrameElement).contentDocument : null;
  const text = doc?.activeElement as HTMLElement | null | undefined;
  const sel = text?.isContentEditable ? doc!.getSelection() : null;
  const range = sel?.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  return () => {
    if (!was.isConnected) return;
    if (was.tagName !== 'IFRAME') return was.focus({ preventScroll: true });
    (was as HTMLIFrameElement).contentWindow?.focus();
    if (!range || !text?.isConnected || !text.isContentEditable) return;
    text.focus({ preventScroll: true });
    const now = doc!.getSelection();
    now?.removeAllRanges();
    now?.addRange(range);
  };
}
