/**
 * The lines that differ from the last version: their line numbers are
 * coloured (new, changed, a line taken out), what was there shows on resting
 * the pointer on one, and a right-click puts it back. The same in a project's
 * code view and in Studio; the screen says what the last version had.
 */
import { type LineChange, lineChanges, splitLines } from '../core/lineDiff';
import { appPreferences, pref } from '../settings/preferences';
import { editorActions } from './editorActions';

export type ChangeKind = 'added' | 'modified' | 'deleted';

/** A change as the editor marks it: its lines (1-based) and what was there. */
export interface ChangeMark {
  kind: ChangeKind;
  first: number;
  last: number;
  was: string;
}

/** What the marks need of the editor (editorOps.ts). */
export interface MarkedCode {
  getInputValue: () => string;
  setChanges: (marks: ChangeMark[]) => void;
  applySourceEdit: (start: number, end: number, text: string) => boolean;
  getCursorLine: () => number;
  offsetOfLine: (line: number) => number;
  selectOffsets: (start: number, end: number) => void;
  revealOffset: (start: number, end: number) => void;
}

export interface ChangeMarksOptions {
  code: () => MarkedCode;
  /** The file on screen, as the repository calls it (null: not versioned, or no source shown). */
  current: () => string | null;
  /** What the last version had of it (null: it wasn't in it, or nothing is to be marked). */
  base: (path: string) => Promise<string | null>;
  /** Shows the file's changes. */
  show: (path: string) => void;
}

export interface ChangeMarks {
  /** Another file is on screen, or there is another last version: read it again. */
  reset: () => void;
  /** The text was edited. */
  soon: () => void;
  /** The change on a line. */
  at: (line: number) => ChangeMark | null;
  any: () => boolean;
  putBack: (line: number) => void;
  step: (dir: 1 | -1) => void;
  show: () => void;
  dispose: () => void;
}

/** The marks of a Monaco editor, for its menu and keys. */
const byEditor = new WeakMap<object, ChangeMarks>();
export const changeMarksOf = (ed: object) => byEditor.get(ed);

export const markOf = (c: LineChange, old: string[], count: number): ChangeMark => {
  const was = old.slice(c.was, c.wasEnd).join('\n');
  if (c.now === c.nowEnd) {
    // Nothing is left of it: the line above says so (the first one, at the top).
    const line = Math.min(count, Math.max(1, c.now));
    return { kind: 'deleted', first: line, last: line, was };
  }
  return { kind: c.was === c.wasEnd ? 'added' : 'modified', first: c.now + 1, last: c.nowEnd, was };
};

export function createChangeMarks(o: ChangeMarksOptions): ChangeMarks {
  let path: string | null = null;
  let old: string[] | null = null;
  let changes: LineChange[] = [];
  let marks: ChangeMark[] = [];
  let timer = 0;
  let seq = 0;
  let shown = false;

  const paint = () => {
    clearTimeout(timer);
    timer = 0;
    if (!old) {
      changes = [];
      marks = [];
    } else {
      const now = splitLines(o.code().getInputValue());
      const was = old;
      changes = lineChanges(was, now);
      marks = changes.map((c) => markOf(c, was, now.length));
    }
    if (!marks.length && !shown) return;
    shown = !!marks.length;
    o.code().setChanges(marks);
  };

  const reset = () => {
    const at = ++seq;
    const next = pref('codeChanges') ? o.current() : null;
    // Another file: the old one's marks don't wait for it.
    if (next !== path) {
      path = next;
      old = null;
      paint();
    }
    if (!next) return;
    void o
      .base(next)
      .catch(() => null)
      .then((text) => {
        if (at !== seq) return;
        old = text === null ? null : splitLines(text);
        paint();
      });
  };

  const indexAt = (line: number) => marks.findIndex((m) => line >= m.first && line <= m.last);
  const off = appPreferences.subscribe(reset);

  return {
    reset,
    soon() {
      if (!old) return;
      clearTimeout(timer);
      timer = window.setTimeout(paint, 150);
    },
    at: (line) => marks[indexAt(line)] ?? null,
    any: () => marks.length > 0,
    putBack(line) {
      if (timer) paint();
      const c = changes[indexAt(line)];
      if (!c || !old) return;
      const code = o.code();
      const text = code.getInputValue();
      const now = splitLines(text);
      const next = [...now.slice(0, c.now), ...old.slice(c.was, c.wasEnd), ...now.slice(c.nowEnd)].join(text.includes('\r\n') ? '\r\n' : '\n');
      // Only what differs is edited: the cursor, the pins and the folds beside it stay.
      let start = 0;
      while (start < text.length && start < next.length && text[start] === next[start]) start++;
      let end = text.length;
      let to = next.length;
      while (end > start && to > start && text[end - 1] === next[to - 1]) {
        end--;
        to--;
      }
      code.applySourceEdit(start, end, next.slice(start, to));
      paint();
    },
    step(dir) {
      if (!marks.length) return;
      const line = o.code().getCursorLine();
      const list = dir > 0 ? marks : [...marks].reverse();
      const next = list.find((m) => (dir > 0 ? m.first > line : m.last < line)) ?? list[0];
      const at = o.code().offsetOfLine(next.first);
      o.code().selectOffsets(at, at);
      o.code().revealOffset(at, at);
    },
    show: () => void (path && o.show(path)),
    dispose() {
      seq++;
      clearTimeout(timer);
      off();
    },
  };
}

/** The keys of the marks in an editor (VS Code's), and its menu's way to them. What it returns takes them away. */
export function addChangeKeys(monaco: any, ed: any, marks: ChangeMarks): () => void {
  byEditor.set(ed, marks);
  const { add, dispose } = editorActions(ed);
  add({ id: 'mah.change.next', label: 'Next Change', keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.F3], run: () => marks.step(1) });
  add({ id: 'mah.change.prev', label: 'Previous Change', keybindings: [monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.F3], run: () => marks.step(-1) });
  return dispose;
}
