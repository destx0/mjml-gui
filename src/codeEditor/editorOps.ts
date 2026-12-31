/**
 * What the code editor can do beyond Monaco, for every screen that has one:
 * the project's code view (dock.ts) and Studio (codePane.ts). Edits as one
 * undo step, bookmarks and section marks that move with the text, going to an
 * offset or a line, and the keys for them.
 *
 * It works on whichever editor and model are open (they are read each time),
 * and on the plain textarea until Monaco is there.
 */

import { type ChangeMark, type ChangeMarks, addChangeKeys } from './changeMarks';
import { editorActions } from './editorActions';
import { MARKER } from './markers';

/** A line where a section of your own starts or ends (marked in the code). */
export interface SectionLine {
  line: number;
  kind: 'open' | 'close';
  label: string;
}

export interface EditorOps {
  getInputValue: () => string;
  /**
   * Replaces `start`…`end` of the input with `text` as an edit (Ctrl+Z / ⌘Z
   * undoes it), firing `onChange` like typing does. The Inspector's
   * write-back.
   */
  applySourceEdit: (start: number, end: number, text: string) => boolean;
  /** Several edits, each against the text the one before left, as one undo step. */
  applySourceEdits: (edits: Array<{ start: number; end: number; text: string }>) => boolean;
  /** One step back or forward, as Ctrl+Z in the code. */
  undo: () => void;
  redo: () => void;
  /**
   * Replaces the whole input with `text` (whitespace changes only, as Format
   * makes) as one undo step; the cursor stays on the same code.
   */
  replaceInputKeepingCursor: (text: string) => boolean;
  /** Scrolls the input to `start`…`end` and marks it for a moment (cleared by the next reveal or edit). */
  revealOffset: (start: number, end: number) => void;
  /** The input's pinned lines (marked in the gutter and the scrollbar); they move with edits. */
  setPins: (lines: number[]) => void;
  /** Where the pins are now (after edits moved them). */
  getPins: () => number[];
  /** The input's cursor line (1-based). */
  getCursorLine: () => number;
  /** The selected lines (1-based; the cursor's line when nothing is selected). */
  getSelectionLines: () => { start: number; end: number; empty: boolean };
  /**
   * Wraps whole lines `start`…`end` in a section's
   * START and END markers (markers.ts) as one undo step, with the name selected (typing
   * renames both). False without Monaco's snippets: the page does it itself.
   */
  wrapLinesAsSection: (start: number, end: number, name: string) => boolean;
  /** Marks the lines where your own sections start and end. */
  setSectionLines: (lines: SectionLine[]) => void;
  /** Colours the line numbers of what differs from the last version (changeMarks.ts). */
  setChanges: (marks: ChangeMark[]) => void;
  /** The first and last line on screen (1-based; 0 without Monaco). */
  getVisibleLines: () => { first: number; last: number };
  /** Selects `start`…`end` of the input and focuses it. */
  selectOffsets: (start: number, end: number) => void;
  /** What is selected in the input ('' when nothing). */
  getSelectionText: () => string;
  /** A line of the input (1-based), as text. */
  lineText: (line: number) => string;
  /** The input's cursor, as an offset. */
  getCursorOffset: () => number;
  /** Folds (or unfolds) the block that starts on `offset`'s line. */
  toggleFoldAt: (offset: number) => void;
  /** The input's top visible line, with the fraction of it scrolled past (1-based; 0 without Monaco). */
  getTopLine: () => number;
  /** Scrolls the input so `line` (fractional, 1-based) is at its top. */
  setTopLine: (line: number) => void;
  /** Line (1-based) of an offset in the input, and back. */
  lineOfOffset: (offset: number) => number;
  offsetOfLine: (line: number) => number;
}

/** The editor the operations work on, as it is now. */
export interface EditorOpsHost {
  readonly monaco: any;
  readonly editor: any;
  /** Stands in until Monaco loads (and in tests). */
  readonly area: HTMLTextAreaElement;
  readonly text: string;
  /** The textarea was edited here. */
  edited: (value: string) => void;
}

export function createEditorOps(o: EditorOpsHost): EditorOps & { ready: () => void; dispose: () => void } {
  let disposed = false;
  let revealDecos: string[] = [];
  let revealTimer = 0;
  const normEol = (s: string) => s.replace(/\r\n/g, '\n');

  const offsetToLineCol = (text: string, offset: number): { lineNumber: number; column: number } => {
    const end = Math.min(text.length, Math.max(0, offset));
    let lineNumber = 1;
    let column = 1;
    for (let i = 0; i < end; i++) {
      const c = text.charCodeAt(i);
      if (c === 13 && text.charCodeAt(i + 1) === 10) continue;
      if (c === 10 || c === 13) {
        lineNumber++;
        column = 1;
      } else {
        column++;
      }
    }
    return { lineNumber, column };
  };

  /** Pin decorations, by input model (each file keeps its own). */
  const pinIds = new WeakMap<object, string[]>();
  let pendingPins: number[] | null = null;
  const setPins = (lines: number[]) => {
    const m = o.editor?.getModel?.();
    if (!m || !o.monaco) {
      pendingPins = lines;
      return;
    }
    pendingPins = null;
    const n = m.getLineCount();
    const decos = Array.from(new Set(lines.filter((l) => l >= 1 && l <= n))).map((l) => ({
      range: new o.monaco.Range(l, 1, l, 1),
      // Not the whole line: a wrapped one would show it on every row.
      options: {
        stickiness: o.monaco.editor.TrackedRangeStickiness?.NeverGrowsWhenTypingAtEdges ?? 1,
        glyphMarginClassName: 'mhw-pin-glyph',
        glyphMarginHoverMessage: { value: 'Bookmark · Ctrl+Alt+B removes it · Ctrl+Alt+L / J: next / previous' },
        overviewRuler: { color: 'rgba(167, 192, 128, 0.9)', position: o.monaco.editor.OverviewRulerLane?.Left ?? 1 },
      },
    }));
    pinIds.set(m, m.deltaDecorations(pinIds.get(m) || [], decos));
  };
  /** Your own sections' start and end lines, by input model. */
  const sectionIds = new WeakMap<object, string[]>();
  let pendingSections: SectionLine[] | null = null;
  const setSectionLines = (lines: SectionLine[]) => {
    const m = o.editor?.getModel?.();
    if (!m || !o.monaco) {
      pendingSections = lines;
      return;
    }
    pendingSections = null;
    const n = m.getLineCount();
    const decos = lines
      .filter((l) => l.line >= 1 && l.line <= n)
      .map((l) => ({
        range: new o.monaco.Range(l.line, 1, l.line, 1),
        options: {
          isWholeLine: true,
          className: l.kind === 'open' ? 'mhw-section-open' : 'mhw-section-close',
          stickiness: o.monaco.editor.TrackedRangeStickiness?.NeverGrowsWhenTypingAtEdges ?? 1,
          overviewRuler: l.kind === 'open' ? { color: 'rgba(127, 187, 179, 0.9)', position: o.monaco.editor.OverviewRulerLane?.Right ?? 4 } : undefined,
        },
      }));
    sectionIds.set(m, m.deltaDecorations(sectionIds.get(m) || [], decos));
  };
  /** Changed lines, by input model. */
  const changeIds = new WeakMap<object, string[]>();
  let pendingChanges: ChangeMark[] | null = null;
  const RULER = { added: 'rgba(167, 192, 128, 0.7)', modified: 'rgba(219, 188, 127, 0.7)', deleted: 'rgba(230, 126, 128, 0.7)' };
  const ABOUT = { added: 'New since the last version', modified: 'Changed since the last version. Before:', deleted: 'Taken out here since the last version:' };
  const setChanges = (marks: ChangeMark[]) => {
    const m = o.editor?.getModel?.();
    if (!m || !o.monaco) {
      pendingChanges = marks;
      return;
    }
    pendingChanges = null;
    const n = m.getLineCount();
    const decos = marks
      .filter((c) => c.first <= n)
      .map((c) => {
        const was = c.was.split('\n');
        const shown = was.slice(0, 12).join('\n') + (was.length > 12 ? `\n… ${was.length - 12} more lines` : '');
        return {
          range: new o.monaco.Range(c.first, 1, Math.min(c.last, n), 1),
          options: {
            isWholeLine: true,
            stickiness: o.monaco.editor.TrackedRangeStickiness?.NeverGrowsWhenTypingAtEdges ?? 1,
            lineNumberClassName: `mah-changed-line mah-changed-line-${c.kind}`,
            lineNumberHoverMessage: [{ value: ABOUT[c.kind] }, ...(c.kind === 'added' ? [] : [{ value: `\`\`\`\`${m.getLanguageId?.() ?? ''}\n${shown}\n\`\`\`\`` }])],
            overviewRuler: { color: RULER[c.kind], position: o.monaco.editor.OverviewRulerLane?.Left ?? 1 },
          },
        };
      });
    changeIds.set(m, m.deltaDecorations(changeIds.get(m) || [], decos));
  };
  const getPins = (): number[] => {
    const m = o.editor?.getModel?.();
    if (!m) return [];
    const out = (pinIds.get(m) || []).map((id) => m.getDecorationRange(id)?.startLineNumber).filter((l: number | undefined): l is number => !!l);
    return Array.from(new Set(out)).sort((a, b) => a - b);
  };

  const applySourceEdits = (edits: Array<{ start: number; end: number; text: string }>): boolean => {
    if (disposed || !edits.length) return false;
    const model = o.editor?.getModel?.();
    if (model && o.monaco) {
      const modelVal = model.getValue();
      const sameExact = modelVal === o.text;
      if (!sameExact && normEol(modelVal) !== normEol(o.text)) return false;
      let src = o.text;
      o.editor.pushUndoStop?.();
      for (const e of edits) {
        const a = sameExact ? model.getPositionAt(e.start) : offsetToLineCol(src, e.start);
        const b = sameExact ? model.getPositionAt(e.end) : offsetToLineCol(src, e.end);
        src = src.slice(0, e.start) + e.text + src.slice(e.end);
        // Fires onDidChangeModelContent → onChange, as typing does.
        o.editor.executeEdits('mahmail-inspector', [{ range: new o.monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column), text: e.text, forceMoveMarkers: true }]);
      }
      o.editor.pushUndoStop?.();
      return true;
    }
    // No Monaco (loading, or tests): the textarea (which normalizes \r\n to \n).
    if (normEol(o.area.value) !== normEol(o.text)) return false;
    let value = o.text;
    for (const e of edits) value = value.slice(0, e.start) + e.text + value.slice(e.end);
    o.area.value = value;
    o.edited(value);
    return true;
  };

  return {
    getInputValue: () => o.text,
    applySourceEdit: (start, end, text) => applySourceEdits([{ start, end, text }]),
    applySourceEdits,
    undo: () => void o.editor?.getModel?.()?.undo?.(),
    redo: () => void o.editor?.getModel?.()?.redo?.(),
    setPins,
    setChanges,
    getPins,
    getCursorLine: () => o.editor?.getPosition?.()?.lineNumber ?? 1,
    getSelectionLines() {
      const sel = o.editor?.getSelection?.();
      if (!sel) {
        const at = o.text.slice(0, o.area.selectionStart || 0).split('\n').length;
        const to = o.text.slice(0, o.area.selectionEnd || 0).split('\n').length;
        return { start: at, end: to, empty: at === to && o.area.selectionStart === o.area.selectionEnd };
      }
      let end = sel.endLineNumber;
      // A selection ending at the very start of a line doesn't take that line.
      if (end > sel.startLineNumber && sel.endColumn === 1) end--;
      return { start: sel.startLineNumber, end, empty: !!sel.isEmpty?.() };
    },
    wrapLinesAsSection(start, end, name) {
      const m = o.editor?.getModel?.();
      const snippets = o.editor?.getContribution?.('snippetController2');
      if (!m || !o.monaco || !snippets?.insert || o.editor.getOption?.(o.monaco.editor.EditorOption?.readOnly)) return false;
      const n = m.getLineCount();
      const a = Math.max(1, Math.min(n, start));
      const b = Math.max(a, Math.min(n, end));
      const body = m.getValueInRange(new o.monaco.Range(a, 1, b, m.getLineMaxColumn(b)));
      const indent = /^[ \t]*/.exec(m.getLineContent(a))![0];
      const esc = (t: string) => t.replace(/[\\$}]/g, '\\$&');
      const eol = m.getEOL?.() || '\n';
      const safe = esc(name);
      // The name once, mirrored at the end: typing renames both.
      const snippet = `${esc(indent)}${MARKER.before}\${1:${safe}}${MARKER.start}${eol}${esc(body)}${eol}${esc(indent)}${MARKER.before}\${1:${safe}}${MARKER.end}`;
      o.editor.focus?.();
      o.editor.setSelection?.(new o.monaco.Range(a, 1, b, m.getLineMaxColumn(b)));
      o.editor.pushUndoStop?.();
      snippets.insert(snippet, { undoStopBefore: true, undoStopAfter: true, adjustWhitespace: false });
      o.editor.revealLineInCenterIfOutsideViewport?.(a);
      return true;
    },
    setSectionLines,
    getVisibleLines() {
      const ranges = o.editor?.getVisibleRanges?.() || [];
      if (!ranges.length) return { first: 0, last: 0 };
      return { first: ranges[0].startLineNumber, last: ranges[ranges.length - 1].endLineNumber };
    },
    selectOffsets(start, end) {
      const m = o.editor?.getModel?.();
      if (!m || !o.monaco) {
        try {
          o.area.focus();
          o.area.setSelectionRange(start, end);
        } catch {
          // detached
        }
        return;
      }
      const a = m.getPositionAt(start);
      const b = m.getPositionAt(end);
      o.editor.focus?.();
      o.editor.setSelection?.(new o.monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column));
      o.editor.revealRangeInCenterIfOutsideViewport?.(new o.monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column), 0);
    },
    getSelectionText: () => {
      const sel = o.editor?.getSelection?.();
      return sel && !sel.isEmpty?.() ? (o.editor.getModel?.()?.getValueInRange(sel) ?? '') : '';
    },
    lineText: (line) => {
      const m = o.editor?.getModel?.();
      if (m) return line >= 1 && line <= m.getLineCount() ? m.getLineContent(line) : '';
      return o.text.split(/\r?\n/)[line - 1] ?? '';
    },
    getCursorOffset() {
      const m = o.editor?.getModel?.();
      const p = o.editor?.getPosition?.();
      if (m && p) return m.getOffsetAt(p);
      return o.area.selectionStart || 0;
    },
    toggleFoldAt(offset) {
      const m = o.editor?.getModel?.();
      if (!m) return;
      const p = m.getPositionAt(offset);
      o.editor.setPosition({ lineNumber: p.lineNumber, column: m.getLineFirstNonWhitespaceColumn(p.lineNumber) || 1 });
      o.editor.getAction?.('editor.toggleFold')?.run();
      o.editor.revealLineInCenterIfOutsideViewport?.(p.lineNumber);
    },
    getTopLine() {
      if (!o.editor?.getModel?.()) return 0;
      const top = o.editor.getScrollTop();
      const ranges = o.editor.getVisibleRanges?.() || [];
      let line = ranges[0]?.startLineNumber || 1;
      // Lines can wrap or fold: step to the one whose box holds the top.
      while (line > 1 && o.editor.getTopForLineNumber(line) > top) line--;
      const max = o.editor.getModel().getLineCount();
      while (line < max && o.editor.getTopForLineNumber(line + 1) <= top) line++;
      const a = o.editor.getTopForLineNumber(line);
      const b = line < max ? o.editor.getTopForLineNumber(line + 1) : a + 18;
      return line + (b > a ? Math.min(1, Math.max(0, (top - a) / (b - a))) : 0);
    },
    setTopLine(line) {
      const m = o.editor?.getModel?.();
      if (!m) return;
      const max = m.getLineCount();
      const n = Math.min(max, Math.max(1, Math.floor(line)));
      const a = o.editor.getTopForLineNumber(n);
      const b = n < max ? o.editor.getTopForLineNumber(n + 1) : a;
      o.editor.setScrollTop(a + (b - a) * (line - n), 1 /* immediate */);
    },
    lineOfOffset(offset) {
      const m = o.editor?.getModel?.();
      if (m) return m.getPositionAt(offset).lineNumber;
      return o.text.slice(0, offset).split('\n').length;
    },
    offsetOfLine(line) {
      const m = o.editor?.getModel?.();
      if (m) return m.getOffsetAt({ lineNumber: Math.max(1, line), column: 1 });
      const lines = o.text.split('\n');
      return lines.slice(0, Math.max(0, line - 1)).reduce((n, l) => n + l.length + 1, 0);
    },
    replaceInputKeepingCursor(text) {
      const model = o.editor?.getModel?.();
      // The cursor's place counted in code (not whitespace), found again in the new text.
      const nonWs = (s: string, end: number) => {
        let n = 0;
        for (let i = 0; i < end; i++) if (!/[ \t\n\r\f]/.test(s[i])) n++;
        return n;
      };
      const atNonWs = (s: string, n: number) => {
        let i = 0;
        for (; i < s.length && n > 0; i++) if (!/[ \t\n\r\f]/.test(s[i])) n--;
        while (i < s.length && /[ \t\n\r\f]/.test(s[i])) i++;
        return i;
      };
      const pos = model && o.editor.getPosition?.();
      const before = model && pos ? nonWs(model.getValue(), model.getOffsetAt(pos)) : 0;
      if (!applySourceEdits([{ start: 0, end: o.text.length, text }])) return false;
      if (model && pos) {
        const p = model.getPositionAt(atNonWs(model.getValue(), before));
        o.editor.setPosition?.(p);
        o.editor.revealPositionInCenterIfOutsideViewport?.(p);
      }
      return true;
    },
    revealOffset(start, end) {
      if (disposed) return;
      const model = o.editor?.getModel?.();
      if (!model || !o.monaco) {
        try {
          o.area.setSelectionRange(start, end);
          const line = o.area.value.slice(0, start).split('\n').length;
          o.area.scrollTop = Math.max(0, (line - 4) * 18);
        } catch {
          // detached
        }
        return;
      }
      const a = model.getPositionAt(start);
      const b = model.getPositionAt(end);
      const range = new o.monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column);
      o.editor.revealRangeInCenterIfOutsideViewport?.(range, 0);
      o.editor.setSelection?.(new o.monaco.Range(a.lineNumber, a.column, a.lineNumber, a.column));
      revealDecos = o.editor.deltaDecorations(revealDecos, [
        { range, options: { inlineClassName: 'mhw-inspect-tag', overviewRuler: { color: 'rgba(219, 188, 127, 0.9)', position: o.monaco.editor.OverviewRulerLane.Center } } },
      ]);
      clearTimeout(revealTimer);
      revealTimer = window.setTimeout(() => {
        if (!disposed && o.editor) revealDecos = o.editor.deltaDecorations(revealDecos, []);
      }, 2400);
    },
    /** Monaco is there now: the bookmarks and section marks set before it go in. */
    ready() {
      if (pendingPins) setPins(pendingPins);
      if (pendingSections) setSectionLines(pendingSections);
      if (pendingChanges) setChanges(pendingChanges);
    },
    dispose() {
      disposed = true;
      clearTimeout(revealTimer);
    },
  };
}

export interface EditorKeys {
  /** What differs from the last version: Alt+F3 / Shift+Alt+F3 step through it. */
  changes?: () => ChangeMarks | null;
  /** Shift+Alt+F (and Format in the editor's menu): the page formats the input. */
  onFormat?: () => void;
  /** Ctrl+Alt+B: pin (or unpin) this line of the input. */
  onPinToggle?: (line: number) => void;
  /** Ctrl+Alt+L / Ctrl+Alt+J: the next / previous pin. */
  onPinStep?: (dir: 1 | -1) => void;
  /** Ctrl+Alt+R: make the selected lines (or the block at the cursor) a section of your own. */
  onSectionWrap?: () => void;
  /** Ctrl+Alt+PageDown / PageUp: the next / previous section. */
  onSectionStep?: (dir: 1 | -1) => void;
}

/** The keys (and the editor's menu entries) of the operations above. What it returns takes them away; they go with the editor too. */
export function addEditorKeys(monaco: any, ed: any, on: EditorKeys): () => void {
  const { add, own, dispose } = editorActions(ed);
  const changes = on.changes?.();
  if (changes) own(addChangeKeys(monaco, ed, changes));
  if (on.onFormat) {
    add({
      id: 'mahmail.format',
      label: 'Format (Velocity-safe)',
      keybindings: [monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF],
      contextMenuGroupId: '1_modification',
      contextMenuOrder: 1,
      run: () => on.onFormat?.(),
    });
  }
  if (on.onPinToggle) {
    const K = monaco.KeyMod;
    const C = monaco.KeyCode;
    add({
      id: 'mahmail.pin',
      label: 'Toggle Bookmark (pin this line)',
      keybindings: [K.CtrlCmd | K.Alt | C.KeyB],
      contextMenuGroupId: 'navigation',
      contextMenuOrder: 9,
      run: () => on.onPinToggle?.(ed.getPosition?.()?.lineNumber ?? 1),
    });
    // A click in the gutter's pin column pins (or unpins) that line.
    const GLYPH = monaco.editor?.MouseTargetType?.GUTTER_GLYPH_MARGIN ?? 2;
    own(
      ed.onMouseDown?.((e: any) => {
        if (e.target?.type === GLYPH && e.target.position && e.event?.leftButton !== false) on.onPinToggle?.(e.target.position.lineNumber);
      }),
    );
    add({ id: 'mahmail.pin.next', label: 'Next Bookmark', keybindings: [K.CtrlCmd | K.Alt | C.KeyL], run: () => on.onPinStep?.(1) });
    add({ id: 'mahmail.pin.prev', label: 'Previous Bookmark', keybindings: [K.CtrlCmd | K.Alt | C.KeyJ], run: () => on.onPinStep?.(-1) });
  }
  if (on.onSectionWrap) {
    const K = monaco.KeyMod;
    const C = monaco.KeyCode;
    add({
      id: 'mahmail.section.wrap',
      label: 'Mark as Section (start and end comments)',
      keybindings: [K.CtrlCmd | K.Alt | C.KeyR],
      contextMenuGroupId: 'navigation',
      contextMenuOrder: 10,
      run: () => on.onSectionWrap?.(),
    });
    add({ id: 'mahmail.section.next', label: 'Next Section', keybindings: [K.CtrlCmd | K.Alt | C.PageDown], run: () => on.onSectionStep?.(1) });
    add({ id: 'mahmail.section.prev', label: 'Previous Section', keybindings: [K.CtrlCmd | K.Alt | C.PageUp], run: () => on.onSectionStep?.(-1) });
  }
  return dispose;
}
