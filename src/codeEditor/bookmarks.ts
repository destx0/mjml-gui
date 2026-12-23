/**
 * Bookmarks (pins) on lines of code, for every screen with the code editor:
 * Ctrl+Alt+B (or a click in the gutter) pins a line, Ctrl+Alt+L / J go to the
 * next / previous, and the Layers view lists them by file. The screen says
 * which files there are and keeps them (`changed`).
 */
import type { EditorOps } from './editorOps';
import { Pin, createPinsList, pinText, reanchor, stepPin, togglePin } from './pins';
import { EDITOR_CLS, Say } from './sections';

export interface BookmarksOptions {
  code: () => EditorOps;
  /** The Layers view: the list sits above its tree. */
  outlineEl: HTMLElement;
  /** The file whose source is on screen (null: none, or something else is shown). */
  current: () => { key: string; text: string } | null;
  /** Every file that can have bookmarks, by key: the list shows them in this order, the open one first. */
  files: () => Array<{ key: string; name: string }>;
  /** Bookmarks changed: keep them. */
  changed: () => void;
  /** Open a file at a line. */
  open: (key: string, line: number) => void;
  say: Say;
}

export function createBookmarks(opts: BookmarksOptions) {
  const { code, current, say } = opts;
  const byKey = new Map<string, Pin[]>();
  const of = (key: string | undefined) => (key && byKey.get(key)) || [];
  const same = (a: Pin[], b: Pin[]) => JSON.stringify(a) === JSON.stringify(b);

  const paint = () => {
    const open = current()?.key;
    list.paint(
      opts
        .files()
        .filter((f) => byKey.has(f.key))
        .sort((a, b) => (a.key === open ? -1 : b.key === open ? 1 : 0))
        .map((f) => ({ key: f.key, name: f.name, current: f.key === open, pins: of(f.key) })),
    );
  };

  const set = (key: string, pins: Pin[]) => {
    pins.length ? byKey.set(key, pins) : byKey.delete(key);
    opts.changed();
    paint();
  };

  /** Puts the open file's bookmarks in the editor, where their lines are now. */
  const apply = () => {
    const file = current();
    if (!file) return;
    const pins = of(file.key);
    if (!pins.length) return code().setPins([]);
    const lines = file.text.split(/\r?\n/);
    const fixed = reanchor(pins, lines);
    // One whose line is gone shows where it was, but isn't kept there: the text may not be this file's yet.
    const found = fixed.length === pins.length && pins.every((p) => fixed.some((f) => f.text === p.text));
    if (found && !same(fixed, pins)) set(file.key, fixed);
    code().setPins(fixed.map((p) => p.line));
  };

  const goToLine = (line: number) => {
    const at = code().offsetOfLine(line);
    code().revealOffset(at, at);
  };

  const toggle = (line: number) => {
    const file = current();
    if (!file) return;
    const pins = togglePin(of(file.key), line, code().lineText(line));
    set(file.key, pins);
    code().setPins(pins.map((p) => p.line));
    say(pins.some((p) => p.line === line) ? `Pinned line ${line} (Ctrl+Alt+L / J: next / previous)` : `Unpinned line ${line}`);
  };

  const step = (dir: 1 | -1) => {
    const file = current();
    if (!file) return;
    const p = stepPin(of(file.key), code().getCursorLine(), dir);
    if (!p) return say('No pins in this file: Ctrl+Alt+B pins the cursor’s line');
    goToLine(p.line);
  };

  /** The text was edited: the bookmarks moved with it. */
  const follow = () => {
    const file = current();
    if (!file || !byKey.has(file.key)) return;
    const pins = code()
      .getPins()
      .map((line) => ({ line, text: pinText(code().lineText(line)) }));
    if (!same(pins, of(file.key))) set(file.key, pins);
  };

  const list = createPinsList({
    cls: EDITOR_CLS,
    open: (key, pin) => (key === current()?.key ? goToLine(pin.line) : opts.open(key, pin.line)),
    remove: (key, pin) => {
      set(key, of(key).filter((p) => p.line !== pin.line));
      if (key === current()?.key) apply();
    },
  });
  opts.outlineEl.insertBefore(list.el, opts.outlineEl.querySelector(`.${EDITOR_CLS}-outline-list`));

  return { byKey, of, set, apply, toggle, step, follow, paint, goToLine };
}

export type Bookmarks = ReturnType<typeof createBookmarks>;
