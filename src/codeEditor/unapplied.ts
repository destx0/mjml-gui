/**
 * Code that was typed but isn't in the email yet: Preview, exports and tests show the last
 * applied one, and say so instead of passing it off as what is on screen.
 */
import type { Editor } from 'grapesjs';
import { getMahState } from '../mah/editor/state';
import { showHint } from '../ui/hint';
import { hasDraft } from './dockDrafts';
import { getCodeDock, setCodeMode } from './toggleCodeDock';

export interface Unapplied {
  /** Errors that keep it from being applied, as far as they are known. */
  errors: number;
}

/** The open email's unapplied code, also when it is kept from before a reload; null when there is none. */
export function unappliedCode(editor: Editor): Unapplied | null {
  const here = getCodeDock(editor)?.unapplied();
  if (here !== undefined) return here;
  const doc = getMahState(editor)?.doc;
  return doc && hasDraft(doc) ? { errors: 0 } : null;
}

/** "Code has unapplied changes (1 error)" */
export const unappliedText = ({ errors }: Unapplied): string => `Code has unapplied changes${errors ? ` (${errors} error${errors === 1 ? '' : 's'})` : ''}`;

/** Said when the email goes out without them. True when there were some. */
export function warnUnapplied(editor: Editor): boolean {
  const left = unappliedCode(editor);
  if (left) showHint(`${unappliedText(left)}: this is the last applied email`, { ms: 5000 });
  return !!left;
}

/** The code with those edits, over the whole page. */
export const showUnapplied = (editor: Editor): void => setCodeMode(editor, true);
