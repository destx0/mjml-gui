/**
 * Changing a number of the email by dragging or scrolling (`core/scrub.ts`):
 * Esc puts the source back as it was, letter for letter, and however long it
 * was, it is one step to undo.
 */
import type { Editor } from 'grapesjs';
import { type Drag, type ScrubOptions, scrubOn as scrubNumber } from '../../core/scrub';
import { snapshotOf } from '../../mah/editor/snapshot';

export type { Drag };

export function scrubOn(handle: HTMLElement, { editor, ...o }: Omit<ScrubOptions, 'keep'> & { editor: Editor }): void {
  scrubNumber(handle, { ...o, keep: () => snapshotOf(editor) });
}
