/**
 * Space held for a shortcut (Space+Tab) has already typed itself in the code:
 * remembers the text before it, and takes it back.
 */
import { isRepeat } from '../palette/keys';

export function createSpaceBack() {
  /** The text before the Space being held (or a Tab just before it). */
  let at: { ed: any; version: number } | null = null;
  return {
    watch(ed: any) {
      ed.onKeyDown?.((e: any) => {
        const key: KeyboardEvent | undefined = e.browserEvent;
        if (!key || isRepeat(key) || (key.key !== ' ' && key.key !== 'Tab')) return;
        ed.pushUndoStop?.();
        at = { ed, version: ed.getModel?.()?.getAlternativeVersionId() };
      });
    },
    drop() {
      const was = at;
      at = null;
      const model = was?.ed.getModel?.();
      if (!was || !model || !was.ed.hasTextFocus?.()) return;
      // Its own undo step (watch), so this is the space alone; the cap is for safety.
      for (let i = 0; i < 3 && model.getAlternativeVersionId() !== was.version; i++) was.ed.trigger('mode', 'undo', null);
    },
  };
}
