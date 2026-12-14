/**
 * Which .mah document the editor has open, and the project files it needs
 * (components, stylesheets) to expand includes and compile styles.
 *
 * The canvas edits the `<body>` content; everything before it (leading
 * Velocity lines, `<head>`) and after it is kept as parsed nodes and put
 * back unchanged on save.
 */
import type { Editor } from 'grapesjs';
import type { MahAttr, MahNode } from '../ast';

export interface MahDocState {
  /** Project-relative path, e.g. `emails/Retirement.mah`. */
  path: string;
  /** Project text files by path: `components/*.mah`, `styles/*`, `emails/*.mah`. */
  files: Record<string, string>;
  /** Nodes before the canvas content (leading directives, `<head>`). */
  prefix: MahNode[];
  /** `<body>` attributes, or null when the file has no `<body>` (components). */
  body: MahAttr[] | null;
  /** Body was written `<body …>` after a blank line in the source. */
  bodyBlank: boolean;
  /** Nodes after `</body>`. */
  suffix: MahNode[];
}

const states = new WeakMap<Editor, MahDocState>();

export const evMahState = 'mah:state';

export function getMahState(editor: Editor): MahDocState | undefined {
  return states.get(editor);
}

export function setMahState(editor: Editor, state: MahDocState | undefined): void {
  if (state) states.set(editor, state);
  else states.delete(editor);
  editor.trigger(evMahState, state);
}

/** True while a .mah file is open. */
export const isMahActive = (editor: Editor) => states.has(editor);

/** Files a host can read synchronously (the compiler's `MahHost`). */
export const hostOf = (state: MahDocState) => ({ readFile: (p: string) => state.files[p] });

/** Open a component's file in the editor: `{ ref: 'Footer.mah' }`. */
export const evEditComponent = 'mah:component:edit';
