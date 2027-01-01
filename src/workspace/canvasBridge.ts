/**
 * What the session asks of the email editor: a file on the canvas, and back.
 * `canvasDocs.ts` answers; it comes with the editor, which loads when an
 * email opens.
 */
import type { Editor } from 'grapesjs';

export interface CanvasFile {
  path: string;
  src: string;
  files: Record<string, string>;
  /** `docKey` of it. */
  doc?: string;
}

export interface CanvasDocs {
  load(editor: Editor, file: CanvasFile): Promise<void>;
  /** An empty canvas: no file is open. */
  clear(editor: Editor): void;
  updateFiles(editor: Editor, files: Record<string, string>): void;
  /** Every variant of a component in one document. */
  board(files: Record<string, string>, tag: string): string;
  /** Open files next to the one on the canvas keep their undo, selection and scroll. */
  park(editor: Editor, diskText: string): void;
  adopt(editor: Editor, key: string, src: string, files: Record<string, string>): 'adopted' | 'disk-changed' | 'miss';
  evict(editor: Editor, key: string): void;
  renameParked(editor: Editor, from: string, to: string, path: string): void;
}

let docs: CanvasDocs | null = null;
export const provideCanvasDocs = (next: CanvasDocs) => void (docs = next);
export const canvasDocs = () => docs;
