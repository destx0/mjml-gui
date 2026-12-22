/**
 * Space held for a shortcut has already typed itself where the cursor was:
 * remembers the text at its first press, and puts it back.
 */

/** Called as Space goes down; the result undoes what it types. The code editors keep their own (dock.dropSpace). */
export function beforeTyping(e: KeyboardEvent): (() => void) | null {
  const t = (e.composedPath?.()[0] || e.target) as HTMLElement | null;
  if (!t || typeof t.closest !== 'function') return null;
  if (t.closest('.monaco-editor') && !t.closest('.find-widget, .rename-box')) return null;

  if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') {
    const field = t as HTMLInputElement;
    const { value } = field;
    let caret: [number | null, number | null] | null = null;
    try {
      caret = [field.selectionStart, field.selectionEnd];
    } catch {
      // numbers, colours: no caret to keep
    }
    return () => {
      if (field.value === value) return;
      field.value = value;
      caret && caret[0] !== null && field.setSelectionRange(caret[0], caret[1]);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    };
  }

  const text = t.closest<HTMLElement>('[contenteditable=""], [contenteditable="true"]');
  if (!text) return null;
  const doc = text.ownerDocument;
  const before = (text.textContent || '').length;
  const selected = doc.getSelection()?.isCollapsed === false;
  return () => {
    const typed = (text.textContent || '').length - before;
    // Written over a selection: only undo has that text.
    if (selected) typed && doc.execCommand('undo');
    else for (let i = 0; i < Math.min(typed, 60); i++) doc.execCommand('delete');
  };
}
