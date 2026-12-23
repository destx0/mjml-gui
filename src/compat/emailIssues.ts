/** What the open email uses that may break: the one list behind the status bar, Export and the Compatibility page. */
import type { Editor } from 'grapesjs';
import { templateSource } from '../mah/editor';
import { isMahActive } from '../mah/editor/state';
import { getWebFonts } from '../webFonts';
import { compatData } from './data';
import { type CompatIssue, diagnose } from './diagnose';
import { compatSettings } from './settings';

/** The email with its components and stylesheets in place; empty until the compatibility data is loaded. */
export function emailIssues(editor: Editor): CompatIssue[] {
  if (!compatData()) return [];
  let src = '';
  try {
    src = templateSource(editor);
  } catch {
    return [];
  }
  return diagnose(src, { families: compatSettings().families, webFonts: getWebFonts(editor).map((f) => f.family), mah: isMahActive(editor) });
}
