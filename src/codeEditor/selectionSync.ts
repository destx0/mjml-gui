/**
 * Canvas ↔ code selection sync for the open .mah document: the source map
 * (`mah/editor/sourceMap`) pairs canvas components with source ranges.
 */
import type { Component, Editor } from 'grapesjs';
import type { CodeDockHandle } from './dock';
import { isMahActive } from '../mah/editor/state';
import { componentAtOffset, rangeOfComponent } from '../mah/editor/sourceMap';

/** Wire a code dock to the editor selection. Returns an unsubscribe. */
export function syncSelection(editor: Editor, dock: CodeDockHandle) {
  let fromCode = false;

  const paint = (reveal: boolean) => {
    if (!dock.isOpen() || !isMahActive(editor)) return;
    const sel = editor.getSelected() as Component | undefined;
    let range = null;
    try {
      range = sel ? rangeOfComponent(editor, dock.getSource(), sel) : null;
    } catch {
      // code mid-edit and not parseable: no highlight
    }
    dock.highlightRange(range, { reveal });
  };

  const onToggled = () => {
    const reveal = !fromCode;
    // Let the selection settle (multi-select toggles fire per component).
    setTimeout(() => paint(reveal));
  };
  editor.on('component:toggled', onToggled);

  let cursorTimer: ReturnType<typeof setTimeout> | null = null;
  const onCursor = (offset: number) => {
    cursorTimer && clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => {
      cursorTimer = null;
      if (!isMahActive(editor)) return;
      let found: Component | null = null;
      try {
        found = componentAtOffset(editor, dock.getSource(), offset);
      } catch {
        return;
      }
      found && pick(found);
    }, 120);
  };

  const pick = (cmp: Component) => {
    if (cmp === editor.getSelected()) return paint(false);
    fromCode = true;
    editor.select(cmp);
    // Scroll the canvas to it, like clicking a layer.
    try {
      (editor.Canvas as any).scrollTo?.(cmp, { behavior: 'smooth', block: 'nearest' });
    } catch {
      // older core
    }
    setTimeout(() => (fromCode = false));
  };

  return {
    onCursor,
    /** Text reloaded: re-apply without scrolling. */
    refresh: () => paint(false),
    /** Dock opened: show the selection. */
    reveal: () => paint(true),
    destroy() {
      editor.off('component:toggled', onToggled);
      cursorTimer && clearTimeout(cursorTimer);
    },
  };
}
