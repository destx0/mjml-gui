/**
 * The sections of the open file, for every screen with the code editor (the
 * project's code view and Studio): the Layers view, the header that keeps
 * the blocks you're inside in sight, your own sections (markers.ts)
 * marked in the code, and making, moving and stepping through them.
 */
import type { EditorOps, SectionLine } from './editorOps';
import { outlineOf } from './htmlLanguage';
import { markerName } from './markers';
import { OutlineNode, flatten, lineIndex, moveBlock, pathAt, sectionLines, stepSection, wrapSection } from './outline';
import { createOutlinePanel } from './outlinePanel';
import { createStickyHeader } from './stickyHeader';

export type Say = (msg: string, level?: '' | 'ok' | 'error') => void;

/** The class prefix of the editor's own parts (editorCss.ts). */
export const EDITOR_CLS = 'mhw';

/** The outline waits this long after typing: reading it goes through the whole file. */
const OUTLINE_MS = 150;

export interface SectionsOptions {
  code: () => EditorOps;
  /** The open file has sections (its source is on screen, not data or its output). */
  active: () => boolean;
  /** The code is in sight and can be edited; called before a section is made or moved. */
  editable?: () => void;
  /** Go to a block (default: the code scrolls to it and marks it). */
  reveal?: (node: OutlineNode) => void;
  /** The Layers view is on screen. */
  shown: () => boolean;
  /** Before the Layers view is read: the text may be behind the email (the code was never open). */
  catchUp?: () => void;
  say: Say;
}

export function createSections(opts: SectionsOptions) {
  const { code, active, say } = opts;
  /** The outline as last read, for what asks on every scroll; undefined: read it. */
  let last: OutlineNode[] | null | undefined;
  /** Read from the text as it is now. */
  const nodes = (): OutlineNode[] | null => (last = active() ? outlineOf(code().getInputValue()) : null);
  const lastNodes = () => (last === undefined ? nodes() : active() ? last : null);
  const reveal = opts.reveal ?? ((n: OutlineNode) => code().revealOffset(n.headStart, n.headEnd));

  const move = (n: OutlineNode, target: OutlineNode, where: 'before' | 'after') => {
    opts.editable?.();
    const text = code().getInputValue();
    const r = moveBlock(text, n, target, where);
    if (!r) return say('Only a whole block (its tags and #end inside it) can move, and not into itself', 'error');
    if (!code().applySourceEdits([{ start: 0, end: text.length, text: r.text }])) return say('Couldn’t move it: the code changed meanwhile', 'error');
    code().revealOffset(r.start, r.start);
    say(`Moved ${n.label} ${where} ${target.label} (Ctrl+Z undoes it)`, 'ok');
  };

  /** The selected lines (or the block at the cursor) become a section of your own. */
  const add = () => {
    if (!active()) return say('Open an email to mark a section in it');
    opts.editable?.();
    const text = code().getInputValue();
    const sel = code().getSelectionLines();
    let { start, end } = sel;
    let name = 'Section';
    if (sel.empty) {
      const path = pathAt(outlineOf(text), code().getCursorOffset());
      const n = [...path].reverse().find((x) => x.whole && (x.kind === 'section' || x.kind === 'mso' || x.kind === 'if' || x.kind === 'loop'));
      if (n) {
        const lineOf = lineIndex(text);
        start = lineOf(n.start);
        end = lineOf(Math.max(n.start, n.end - 1));
        if (n.kind === 'section' && !/^<|^(table|tr|td|div)\b/i.test(n.label)) name = n.label.replace(/[^\w .:&'()-]/g, '').trim() || name;
      }
    }
    name = markerName(name);
    ({ start, end } = sectionLines(text, start, end));
    if (!code().wrapLinesAsSection(start, end, name)) {
      const r = wrapSection(text, start, end, name);
      if (!code().applySourceEdits([{ start: 0, end: text.length, text: r.text }])) return say('Couldn’t mark it: the code changed meanwhile', 'error');
      code().selectOffsets(r.nameStart, r.nameEnd);
    }
    say(`Section marked (lines ${start}–${end + 2}): type its name, Tab when done. Ctrl+Alt+PageDown / PageUp step through sections`, 'ok');
  };

  const step = (dir: 1 | -1) => {
    if (!active()) return;
    const n = stepSection(nodes()!, code().getCursorOffset(), dir);
    if (!n) return say('No sections here: Ctrl+Alt+R marks the selected lines as one');
    reveal(n);
  };

  const panel = createOutlinePanel({
    cls: EDITOR_CLS,
    outline: nodes,
    reveal,
    fold: (n) => code().toggleFoldAt(n.headStart),
    move,
    addSection: add,
  });

  /** The lines on screen, tinted in the Layers view. */
  const syncView = () => {
    if (!opts.shown()) return;
    const { first, last } = code().getVisibleLines();
    if (!first) return;
    panel.setView(code().offsetOfLine(first), code().offsetOfLine(last + 1));
  };

  const paintLines = () => {
    const found = nodes();
    if (!found) return code().setSectionLines([]);
    const lineOf = lineIndex(code().getInputValue());
    const marks: SectionLine[] = [];
    for (const n of flatten(found)) {
      if (n.kind !== 'region') continue;
      marks.push({ line: lineOf(n.headStart), kind: 'open', label: n.label });
      if (n.whole) marks.push({ line: lineOf(Math.max(n.headStart, n.end - 1)), kind: 'close', label: n.label });
    }
    code().setSectionLines(marks);
  };

  let timer = 0;
  /** The text changed: a moment later, the outline is read again, and with it the marks, the pinned header and the Layers view. */
  const refreshSoon = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = 0;
      paintLines();
      paintStickySoon();
      if (!opts.shown()) return;
      panel.refresh();
      syncView();
    }, OUTLINE_MS);
  };

  /** The Layers view came on screen. */
  const show = () => {
    opts.catchUp?.();
    panel.refresh();
    if (active()) panel.setCursor(code().getCursorOffset());
    syncView();
  };

  let sticky: ReturnType<typeof createStickyHeader> | null = null;
  const mountSticky = (host: HTMLElement, on: () => boolean = () => true) => {
    sticky = createStickyHeader({
      cls: EDITOR_CLS,
      host,
      outline: () => (on() ? lastNodes() : null),
      topLine: () => code().getTopLine(),
      lineOf: (o) => code().lineOfOffset(o),
      offsetOf: (l) => code().offsetOfLine(l),
      reveal,
    });
  };

  let viewFrame = 0;
  let stickyFrame = 0;
  const paintStickySoon = () => {
    cancelAnimationFrame(stickyFrame);
    // Just typed: it is painted once the outline is read again.
    stickyFrame = requestAnimationFrame(() => timer || sticky?.paint());
  };
  const scrolled = () => {
    paintStickySoon();
    cancelAnimationFrame(viewFrame);
    viewFrame = requestAnimationFrame(syncView);
  };

  return {
    panel,
    add,
    step,
    show,
    refreshSoon,
    scrolled,
    mountSticky,
    paintStickySoon,
    /** Another text is on screen. */
    resetSticky: () => {
      last = undefined;
      sticky?.reset();
    },
    dispose() {
      clearTimeout(timer);
      cancelAnimationFrame(viewFrame);
      cancelAnimationFrame(stickyFrame);
    },
  };
}

export type Sections = ReturnType<typeof createSections>;
