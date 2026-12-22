/**
 * Monaco-powered Code Pane (Option B): `Input` | `Minify` | `Split`
 * with bidirectional Input <-> Final Output cursor/line synchronization
 * and per-file undo history across 50+ open templates.
 *
 * Falls back cleanly to a plain `<textarea>` / `<pre>` until Monaco loads
 * (or in headless test environments where CDN scripts aren't loaded).
 */
import { loadMonaco } from '../codeEditor/monacoLoader';
import { defineMahTheme, monacoThemeName, registerMahLanguage } from '../codeEditor/mahLanguage';
import { enableVmHighlight } from '../codeEditor/vmHighlight';
import { SyncIndex, buildSyncIndex, findInputForOutput, findOutputForInput } from './lineSync';
import { DiffRange, diffForSplit } from './splitDiff';
import { registerStudioHtml } from './monacoStudio';
import { appPreferences, monacoPrefsOptions } from '../settings/preferences';

export type CodePaneMode = 'input' | 'output' | 'split';

export interface CodePaneOptions {
  initialMode?: CodePaneMode;
  initialWrap?: boolean;
  onChange: (value: string) => void;
  onSave: () => void;
  onModeChange?: (mode: CodePaneMode) => void;
  /** Shift+Alt+F (and Format in the editor's menu): the page formats the input. */
  onFormat?: () => void;
  /** The input's cursor moved (its offset). */
  onCursor?: (offset: number) => void;
  /** The input scrolled (Monaco only). */
  onScroll?: () => void;
  /** The mouse is over the input's text at this offset (null: off it). Monaco only. */
  onHover?: (offset: number | null) => void;
  /** Ctrl+Alt+B: pin (or unpin) this line of the input. */
  onPinToggle?: (line: number) => void;
  /** Ctrl+Alt+L / Ctrl+Alt+J: the next / previous pin. */
  onPinStep?: (dir: 1 | -1) => void;
  /** Ctrl+Alt+R: make the selected lines (or the block at the cursor) a section of your own. */
  onSectionWrap?: () => void;
  /** Ctrl+Alt+PageDown / PageUp: the next / previous section. */
  onSectionStep?: (dir: 1 | -1) => void;
  /** Monaco is ready: extras for the input editor. What it returns runs when the pane goes. */
  onEditor?: (monaco: any, inputEditor: any) => () => void;
}

/** A line where a section of your own starts or ends (marked in the code). */
export interface SectionLine {
  line: number;
  kind: 'open' | 'close';
  label: string;
}

export interface CodePaneHandle {
  el: HTMLElement;
  /** `language`: Monaco's ('html' by default; test data opens as 'xml'). */
  setFile: (fileId: string | null, input: string, output: string, language?: string) => void;
  setInputValue: (input: string, opts?: { preserveCursor?: boolean }) => void;
  setOutputValue: (output: string) => void;
  getInputValue: () => string;
  /**
   * Replaces `start`…`end` of the input with `text` as an edit (Ctrl+Z / ⌘Z
   * undoes it), firing `onChange` like typing does. The Inspector's
   * write-back.
   */
  applySourceEdit: (start: number, end: number, text: string) => boolean;
  /** Several edits, each against the text the one before left, as one undo step. */
  applySourceEdits: (edits: Array<{ start: number; end: number; text: string }>) => boolean;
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
   * Wraps whole lines `start`…`end` in `<!-- #region name -->` …
   * `<!-- #endregion name -->` as one undo step, with the name selected (typing
   * renames both). False without Monaco's snippets: the page does it itself.
   */
  wrapLinesAsSection: (start: number, end: number, name: string) => boolean;
  /** Marks the lines where your own sections start and end. */
  setSectionLines: (lines: SectionLine[]) => void;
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
  setMode: (mode: CodePaneMode) => void;
  getMode: () => CodePaneMode;
  setWrap: (wrap: boolean) => void;
  getWrap: () => boolean;
  layout: () => void;
  focus: () => void;
  dispose: () => void;
}

const MAX_MODELS = 60;
/** Email HTML (Velocity is tinted on top). */
const LANGUAGE = 'html';
const isHeadlessTest = () =>
  typeof navigator !== 'undefined' && /happy-dom|jsdom/i.test(navigator.userAgent || '');

const monacoTheme = () => monacoThemeName();
/** The output is read, not written: no current line, a thin cursor. */
const OUTPUT_ONLY = { renderLineHighlight: 'none' as const, cursorStyle: 'line-thin' as const, occurrencesHighlight: 'off' as const };

export function createCodePane(opts: CodePaneOptions): CodePaneHandle {
  const el = document.createElement('div');
  el.className = 'mhw-code-split';

  const inputWrap = document.createElement('div');
  inputWrap.className = 'mhw-editor-box mhw-input-box';
  const inputHost = document.createElement('div');
  inputHost.className = 'mhw-monaco-host';
  const fallbackInput = document.createElement('textarea');
  fallbackInput.className = 'mhw-fallback-input';
  fallbackInput.spellcheck = false;
  fallbackInput.setAttribute('aria-label', 'Source HTML');
  inputWrap.append(inputHost, fallbackInput);

  const outputWrap = document.createElement('div');
  outputWrap.className = 'mhw-editor-box mhw-output-box';
  const outputSub = document.createElement('div');
  outputSub.className = 'mhw-out-sub';
  const outputSubLabel = document.createElement('span');
  outputSubLabel.className = 'mhw-out-sub-label';
  outputSubLabel.textContent = 'Minify';
  const outputCopyBtn = document.createElement('button');
  outputCopyBtn.type = 'button';
  outputCopyBtn.className = 'mhw-btn mhw-btn-xs';
  outputCopyBtn.textContent = 'Copy';
  outputSub.append(outputSubLabel, outputCopyBtn);
  const outputHost = document.createElement('div');
  outputHost.className = 'mhw-monaco-host';
  const fallbackOutput = document.createElement('pre');
  fallbackOutput.className = 'mhw-fallback-output';
  fallbackOutput.setAttribute('aria-label', 'Final output HTML');
  outputWrap.append(outputSub, outputHost, fallbackOutput);

  el.append(inputWrap, outputWrap);

  let mode: CodePaneMode = opts.initialMode ?? 'input';
  let wrap = opts.initialWrap ?? true;
  let disposed = false;
  let currentFileId: string | null = null;
  let currentInput = '';
  let currentOutput = '';
  let syncIndex: SyncIndex | null = null;
  let syncDirty = true;

  // Monaco instances & per-file models (preserves undo stack across 50+ files).
  let monacoApi: any = null;
  let inputEd: any = null;
  let outputEd: any = null;
  let outputModel: any = null;
  const inputModels = new Map<string, { model: any; viewState: any; usedAt: number }>();
  let modelTick = 0;
  let inputDecos: string[] = [];
  let outputDecos: string[] = [];
  /** Split's diff marks: removed (input) and added (output). */
  let diffInDecos: string[] = [];
  let diffOutDecos: string[] = [];
  let diffTimer = 0;
  /** The Inspector's mark on the tag it picked. */
  let revealDecos: string[] = [];
  let revealTimer = 0;
  let suppressChange = false;
  let syncingCursor = false;
  /** Velocity tints follow the input's model (one per file). */
  let vmOff: () => void = () => undefined;
  let vmOutOff: () => void = () => undefined;
  let extrasOff: () => void = () => undefined;
  const vmOn = () => {
    vmOff();
    vmOff = monacoApi && inputEd ? enableVmHighlight(monacoApi, inputEd) : () => undefined;
  };

  const ensureSyncIndex = (): SyncIndex => {
    if (syncDirty || !syncIndex) {
      syncIndex = buildSyncIndex(currentInput, currentOutput);
      syncDirty = false;
    }
    return syncIndex;
  };

  const clearDiff = () => {
    clearTimeout(diffTimer);
    if (inputEd && diffInDecos.length) diffInDecos = inputEd.deltaDecorations(diffInDecos, []);
    if (outputEd && diffOutDecos.length) diffOutDecos = outputEd.deltaDecorations(diffOutDecos, []);
  };
  const marks = (model: any, ranges: DiffRange[], cls: string, color: string) =>
    ranges.map((r) => {
      const a = model.getPositionAt(r.start);
      const b = model.getPositionAt(r.end);
      return {
        range: new monacoApi.Range(a.lineNumber, a.column, b.lineNumber, b.column),
        options: { inlineClassName: cls, overviewRuler: { color, position: monacoApi.editor.OverviewRulerLane.Full } },
      };
    });
  /** Mark what the tools removed and added; only in Split, a moment after things settle. */
  const scheduleDiff = () => {
    clearTimeout(diffTimer);
    if (mode !== 'split' || !inputEd || !outputEd || !monacoApi) return clearDiff();
    diffTimer = window.setTimeout(() => {
      if (disposed || mode !== 'split') return;
      const inModel = inputEd.getModel?.();
      if (!inModel || inModel.getValue() !== currentInput || outputModel.getValue() !== currentOutput) return;
      const d = currentOutput ? diffForSplit(currentInput, currentOutput) : null;
      diffInDecos = inputEd.deltaDecorations(diffInDecos, d ? marks(inModel, d.removed, 'mhw-diff-del', 'rgba(230, 126, 128, 0.7)') : []);
      diffOutDecos = outputEd.deltaDecorations(diffOutDecos, d ? marks(outputModel, d.added, 'mhw-diff-add', 'rgba(167, 192, 128, 0.8)') : []);
    }, 160);
  };

  const applyModeDom = () => {
    el.dataset.mode = mode;
    inputWrap.hidden = mode === 'output';
    outputWrap.hidden = mode === 'input';
    outputSub.hidden = mode !== 'split';
    requestAnimationFrame(() => layout());
  };

  const applyWrapDom = () => {
    const wordWrap = wrap ? 'on' : 'off';
    fallbackInput.wrap = wrap ? 'soft' : 'off';
    fallbackOutput.classList.toggle('is-nowrap', !wrap);
    inputEd?.updateOptions?.({ wordWrap });
    outputEd?.updateOptions?.({ wordWrap });
  };

  const layout = () => {
    if (disposed) return;
    try {
      if (!inputWrap.hidden) inputEd?.layout?.();
      if (!outputWrap.hidden) outputEd?.layout?.();
    } catch {
      // hidden or detached
    }
  };

  const clearSyncHighlights = () => {
    if (inputEd && inputDecos.length) inputDecos = inputEd.deltaDecorations(inputDecos, []);
    if (outputEd && outputDecos.length) outputDecos = outputEd.deltaDecorations(outputDecos, []);
  };

  const syncFromInputCursor = () => {
    if (syncingCursor || mode !== 'split' || !inputEd || !outputEd || !monacoApi) return;
    const pos = inputEd.getPosition?.();
    if (!pos) return;
    const idx = ensureSyncIndex();
    const outSpan = findOutputForInput(idx, pos.lineNumber, pos.column);
    if (!outSpan) return;
    syncingCursor = true;
    try {
      const range = new monacoApi.Range(outSpan.startLine, outSpan.startCol, outSpan.endLine, outSpan.endCol);
      outputDecos = outputEd.deltaDecorations(outputDecos, [
        {
          range,
          options: {
            inlineClassName: 'mhw-sync-span',
            className: 'mhw-sync-line',
            isWholeLine: false,
          },
        },
      ]);
      outputEd.revealRangeInCenterIfOutsideViewport?.(range);
      // Clear stale input deco since user is actively positioned in input.
      if (inputDecos.length) inputDecos = inputEd.deltaDecorations(inputDecos, []);
    } finally {
      syncingCursor = false;
    }
  };

  const syncFromOutputCursor = () => {
    if (syncingCursor || mode !== 'split' || !inputEd || !outputEd || !monacoApi) return;
    const pos = outputEd.getPosition?.();
    if (!pos) return;
    const idx = ensureSyncIndex();
    const inSpan = findInputForOutput(idx, pos.lineNumber, pos.column);
    if (!inSpan) return;
    syncingCursor = true;
    try {
      const range = new monacoApi.Range(inSpan.startLine, inSpan.startCol, inSpan.endLine, inSpan.endCol);
      inputDecos = inputEd.deltaDecorations(inputDecos, [
        {
          range,
          options: {
            className: 'mhw-sync-line',
            isWholeLine: true,
          },
        },
      ]);
      inputEd.revealRangeInCenterIfOutsideViewport?.(range);
      if (outputDecos.length) outputDecos = outputEd.deltaDecorations(outputDecos, []);
    } finally {
      syncingCursor = false;
    }
  };

  let currentLang = LANGUAGE;
  const getOrCreateInputModel = (fileId: string, value: string, lang = currentLang) => {
    if (!monacoApi) return null;
    const existing = inputModels.get(fileId);
    if (existing) {
      existing.usedAt = ++modelTick;
      if (existing.model.getLanguageId?.() !== lang) monacoApi.editor.setModelLanguage?.(existing.model, lang);
      if (existing.model.getValue() !== value) {
        suppressChange = true;
        existing.model.setValue(value);
        suppressChange = false;
      }
      return existing;
    }
    const model = monacoApi.editor.createModel(value, lang);
    const entry = { model, viewState: null as any, usedAt: ++modelTick };
    inputModels.set(fileId, entry);
    if (inputModels.size > MAX_MODELS) {
      let oldestKey: string | null = null;
      let oldestTick = Infinity;
      for (const [k, v] of Array.from(inputModels)) {
        if (k === currentFileId) continue;
        if (v.usedAt < oldestTick) {
          oldestTick = v.usedAt;
          oldestKey = k;
        }
      }
      if (oldestKey) {
        inputModels.get(oldestKey)?.model?.dispose?.();
        inputModels.delete(oldestKey);
      }
    }
    return entry;
  };

  fallbackInput.addEventListener('input', () => {
    if (suppressChange) return;
    currentInput = fallbackInput.value;
    syncDirty = true;
    opts.onChange(currentInput);
  });

  fallbackInput.addEventListener('keydown', (ev) => {
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 's') {
      ev.preventDefault();
      opts.onSave();
    }
  });

  outputCopyBtn.addEventListener('click', () => {
    navigator.clipboard?.writeText?.(currentOutput).then(() => {
      outputCopyBtn.textContent = 'Copied';
      setTimeout(() => {
        if (!disposed) outputCopyBtn.textContent = 'Copy';
      }, 1200);
    }).catch(() => {});
  });

  // Live theme sync for Monaco.
  let themeObserver: MutationObserver | null = null;
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    themeObserver = new MutationObserver(() => {
      try {
        monacoApi?.editor?.setTheme?.(monacoTheme());
      } catch {
        // ignore
      }
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mjml-theme', 'data-mjml-palette'] });
  }

  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => layout());
    ro.observe(el);
  }

  // Lazy-init Monaco in browser environments (skip CDN fetch in headless unit tests).
  if (!isHeadlessTest()) {
    loadMonaco()
      .then((monaco) => {
        if (disposed) return;
        monacoApi = monaco;
        registerMahLanguage(monaco);
        defineMahTheme(monaco);
        registerStudioHtml(monaco);

        const prefOpts = monacoPrefsOptions();
        const commonOpts = {
          theme: monacoTheme(),
          ...prefOpts,
          glyphMargin: false,
          lineNumbersMinChars: 3,
          lineDecorationsWidth: 8,
          wordWrap: wrap ? ('on' as const) : ('off' as const),
          automaticLayout: false,
          padding: { top: 8, bottom: 12 },
        };

        const initialModel = currentFileId
          ? getOrCreateInputModel(currentFileId, currentInput)!.model
          : monaco.editor.createModel(currentInput, LANGUAGE);
        outputModel = monaco.editor.createModel(currentOutput, LANGUAGE);

        inputEd = monaco.editor.create(inputHost, {
          ...commonOpts,
          model: initialModel,
          // Studio pins the blocks you're in itself (stickyHeader.ts): Monaco's shows only a wrapped line's first piece.
          stickyScroll: { enabled: false },
          // Bookmarks (pins) show in the glyph margin.
          glyphMargin: true,
        });
        outputEd = monaco.editor.create(outputHost, {
          ...commonOpts,
          model: outputModel,
          readOnly: true,
          domReadOnly: true,
          ...OUTPUT_ONLY,
        });

        fallbackInput.hidden = true;
        fallbackOutput.hidden = true;
        vmOn();
        vmOutOff = enableVmHighlight(monaco, outputEd);

        inputEd.onDidChangeModelContent(() => {
          if (suppressChange) return;
          currentInput = inputEd.getValue();
          syncDirty = true;
          opts.onChange(currentInput);
        });

        inputEd.onDidChangeCursorPosition(() => {
          if (inputEd.hasTextFocus?.()) syncFromInputCursor();
          const m = inputEd.getModel?.();
          const p = inputEd.getPosition?.();
          if (m && p) opts.onCursor?.(m.getOffsetAt(p));
        });
        inputEd.onDidScrollChange?.((e: any) => {
          if (e.scrollTopChanged) opts.onScroll?.();
        });
        if (opts.onHover) {
          const TEXT = monaco.editor?.MouseTargetType?.CONTENT_TEXT ?? 6;
          inputEd.onMouseMove?.((e: any) => {
            const m = inputEd.getModel?.();
            const p = e.target?.position;
            opts.onHover!(m && p && e.target.type === TEXT ? m.getOffsetAt(p) : null);
          });
          inputEd.onMouseLeave?.(() => opts.onHover!(null));
        }

        outputEd.onDidChangeCursorPosition(() => {
          if (outputEd.hasTextFocus?.()) syncFromOutputCursor();
        });

        inputEd.onDidChangeModel?.(() => scheduleDiff());
        inputEd.addCommand?.(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => opts.onSave());
        if (opts.onFormat) {
          inputEd.addAction?.({
            id: 'mahmail.format',
            label: 'Format (Velocity-safe)',
            keybindings: [monaco.KeyMod.Shift | monaco.KeyMod.Alt | monaco.KeyCode.KeyF],
            contextMenuGroupId: '1_modification',
            contextMenuOrder: 1,
            run: () => opts.onFormat?.(),
          });
        }
        if (opts.onPinToggle) {
          const K = monaco.KeyMod;
          const C = monaco.KeyCode;
          inputEd.addAction?.({
            id: 'mahmail.pin',
            label: 'Toggle Bookmark (pin this line)',
            keybindings: [K.CtrlCmd | K.Alt | C.KeyB],
            contextMenuGroupId: 'navigation',
            contextMenuOrder: 9,
            run: () => opts.onPinToggle?.(inputEd.getPosition?.()?.lineNumber ?? 1),
          });
          // A click in the gutter's pin column pins (or unpins) that line.
          const GLYPH = monaco.editor?.MouseTargetType?.GUTTER_GLYPH_MARGIN ?? 2;
          inputEd.onMouseDown?.((e: any) => {
            if (e.target?.type === GLYPH && e.target.position && e.event?.leftButton !== false) opts.onPinToggle?.(e.target.position.lineNumber);
          });
          inputEd.addAction?.({ id: 'mahmail.pin.next', label: 'Next Bookmark', keybindings: [K.CtrlCmd | K.Alt | C.KeyL], run: () => opts.onPinStep?.(1) });
          inputEd.addAction?.({ id: 'mahmail.pin.prev', label: 'Previous Bookmark', keybindings: [K.CtrlCmd | K.Alt | C.KeyJ], run: () => opts.onPinStep?.(-1) });
        }
        if (opts.onSectionWrap) {
          const K = monaco.KeyMod;
          const C = monaco.KeyCode;
          inputEd.addAction?.({
            id: 'mahmail.section.wrap',
            label: 'Mark as Section (start and end comments)',
            keybindings: [K.CtrlCmd | K.Alt | C.KeyR],
            contextMenuGroupId: 'navigation',
            contextMenuOrder: 10,
            run: () => opts.onSectionWrap?.(),
          });
          inputEd.addAction?.({ id: 'mahmail.section.next', label: 'Next Section', keybindings: [K.CtrlCmd | K.Alt | C.PageDown], run: () => opts.onSectionStep?.(1) });
          inputEd.addAction?.({ id: 'mahmail.section.prev', label: 'Previous Section', keybindings: [K.CtrlCmd | K.Alt | C.PageUp], run: () => opts.onSectionStep?.(-1) });
        }
        outputEd.addCommand?.(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => opts.onSave());

        layout();
        scheduleDiff();
        if (pendingPins) setPins(pendingPins);
        if (pendingSections) setSectionLines(pendingSections);
        if (opts.onEditor) extrasOff = opts.onEditor(monaco, inputEd);
      })
      .catch(() => {
        // Offline / CDN blocked: fallback textarea & pre stay active.
      });
  }

  applyModeDom();
  applyWrapDom();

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
    const m = inputEd?.getModel?.();
    if (!m || !monacoApi) {
      pendingPins = lines;
      return;
    }
    pendingPins = null;
    const n = m.getLineCount();
    const decos = Array.from(new Set(lines.filter((l) => l >= 1 && l <= n))).map((l) => ({
      range: new monacoApi.Range(l, 1, l, 1),
      options: {
        isWholeLine: true,
        stickiness: monacoApi.editor.TrackedRangeStickiness?.NeverGrowsWhenTypingAtEdges ?? 1,
        glyphMarginClassName: 'mhw-pin-glyph',
        glyphMarginHoverMessage: { value: 'Bookmark · Ctrl+Alt+B removes it · Ctrl+Alt+L / J: next / previous' },
        overviewRuler: { color: 'rgba(167, 192, 128, 0.9)', position: monacoApi.editor.OverviewRulerLane?.Left ?? 1 },
      },
    }));
    pinIds.set(m, m.deltaDecorations(pinIds.get(m) || [], decos));
  };
  /** Your own sections' start and end lines, by input model. */
  const sectionIds = new WeakMap<object, string[]>();
  let pendingSections: SectionLine[] | null = null;
  const setSectionLines = (lines: SectionLine[]) => {
    const m = inputEd?.getModel?.();
    if (!m || !monacoApi) {
      pendingSections = lines;
      return;
    }
    pendingSections = null;
    const n = m.getLineCount();
    const decos = lines
      .filter((l) => l.line >= 1 && l.line <= n)
      .map((l) => ({
        range: new monacoApi.Range(l.line, 1, l.line, 1),
        options: {
          isWholeLine: true,
          className: l.kind === 'open' ? 'mhw-section-open' : 'mhw-section-close',
          stickiness: monacoApi.editor.TrackedRangeStickiness?.NeverGrowsWhenTypingAtEdges ?? 1,
          overviewRuler: l.kind === 'open' ? { color: 'rgba(127, 187, 179, 0.9)', position: monacoApi.editor.OverviewRulerLane?.Right ?? 4 } : undefined,
        },
      }));
    sectionIds.set(m, m.deltaDecorations(sectionIds.get(m) || [], decos));
  };
  const getPins = (): number[] => {
    const m = inputEd?.getModel?.();
    if (!m) return [];
    const out = (pinIds.get(m) || []).map((id) => m.getDecorationRange(id)?.startLineNumber).filter((l: number | undefined): l is number => !!l);
    return Array.from(new Set(out)).sort((a, b) => a - b);
  };

  const applySourceEdits = (edits: Array<{ start: number; end: number; text: string }>): boolean => {
    if (disposed || !edits.length) return false;
    const model = inputEd?.getModel?.();
    if (model && monacoApi) {
      const modelVal = model.getValue();
      const sameExact = modelVal === currentInput;
      if (!sameExact && normEol(modelVal) !== normEol(currentInput)) return false;
      let src = currentInput;
      inputEd.pushUndoStop?.();
      for (const e of edits) {
        const a = sameExact ? model.getPositionAt(e.start) : offsetToLineCol(src, e.start);
        const b = sameExact ? model.getPositionAt(e.end) : offsetToLineCol(src, e.end);
        src = src.slice(0, e.start) + e.text + src.slice(e.end);
        // Fires onDidChangeModelContent → onChange, as typing does.
        inputEd.executeEdits('mahmail-inspector', [{ range: new monacoApi.Range(a.lineNumber, a.column, b.lineNumber, b.column), text: e.text, forceMoveMarkers: true }]);
      }
      inputEd.pushUndoStop?.();
      return true;
    }
    // No Monaco (loading, or tests): the textarea (which normalizes \r\n to \n).
    if (normEol(fallbackInput.value) !== normEol(currentInput)) return false;
    let value = currentInput;
    for (const e of edits) value = value.slice(0, e.start) + e.text + value.slice(e.end);
    fallbackInput.value = value;
    currentInput = value;
    syncDirty = true;
    opts.onChange(currentInput);
    return true;
  };

  const unsubPrefs = appPreferences.subscribe((p) => {
    const next = monacoPrefsOptions(p);
    // Wrapping is the pane's own (its Wrap button); Settings changes it for the panes opened after.
    inputEd?.updateOptions?.({ ...next, wordWrap: wrap ? 'on' : 'off' });
    outputEd?.updateOptions?.({ ...next, wordWrap: wrap ? 'on' : 'off', ...OUTPUT_ONLY });
  });

  return {
    el,
    setFile(fileId, input, output, language = LANGUAGE) {
      currentLang = language;
      if (currentFileId && inputEd && inputModels.has(currentFileId)) {
        inputModels.get(currentFileId)!.viewState = inputEd.saveViewState?.();
      }
      currentFileId = fileId;
      currentInput = input;
      currentOutput = output;
      syncDirty = true;
      clearSyncHighlights();

      suppressChange = true;
      fallbackInput.value = input;
      fallbackOutput.textContent = output;
      if (inputEd && monacoApi) {
        const entry = getOrCreateInputModel(fileId || '__empty__', input);
        if (entry) {
          if (inputEd.getModel() !== entry.model) {
            inputEd.setModel(entry.model);
            vmOn();
          }
          if (entry.viewState) inputEd.restoreViewState?.(entry.viewState);
        }
      }
      if (outputModel) outputModel.setValue(output);
      suppressChange = false;
      clearDiff();
      scheduleDiff();
      layout();
    },
    setInputValue(input, { preserveCursor = true } = {}) {
      currentInput = input;
      syncDirty = true;
      suppressChange = true;
      fallbackInput.value = input;
      if (inputEd) {
        const model = inputEd.getModel?.();
        if (model && model.getValue() !== input) {
          const pos = preserveCursor ? inputEd.getPosition?.() : null;
          model.setValue(input);
          if (pos) inputEd.setPosition?.(pos);
        }
      }
      suppressChange = false;
    },
    setOutputValue(output) {
      currentOutput = output;
      syncDirty = true;
      fallbackOutput.textContent = output;
      if (outputModel && outputModel.getValue() !== output) {
        outputModel.setValue(output);
      }
      scheduleDiff();
      if (mode === 'split' && inputEd?.hasTextFocus?.()) {
        syncFromInputCursor();
      }
    },
    getInputValue: () => currentInput,
    applySourceEdit: (start, end, text) => applySourceEdits([{ start, end, text }]),
    applySourceEdits,
    setPins,
    getPins,
    getCursorLine: () => inputEd?.getPosition?.()?.lineNumber ?? 1,
    getSelectionLines() {
      const sel = inputEd?.getSelection?.();
      if (!sel) {
        const at = currentInput.slice(0, fallbackInput.selectionStart || 0).split('\n').length;
        const to = currentInput.slice(0, fallbackInput.selectionEnd || 0).split('\n').length;
        return { start: at, end: to, empty: at === to && fallbackInput.selectionStart === fallbackInput.selectionEnd };
      }
      let end = sel.endLineNumber;
      // A selection ending at the very start of a line doesn't take that line.
      if (end > sel.startLineNumber && sel.endColumn === 1) end--;
      return { start: sel.startLineNumber, end, empty: !!sel.isEmpty?.() };
    },
    wrapLinesAsSection(start, end, name) {
      const m = inputEd?.getModel?.();
      const snippets = inputEd?.getContribution?.('snippetController2');
      if (!m || !monacoApi || !snippets?.insert || inputEd.getOption?.(monacoApi.editor.EditorOption?.readOnly)) return false;
      const n = m.getLineCount();
      const a = Math.max(1, Math.min(n, start));
      const b = Math.max(a, Math.min(n, end));
      const body = m.getValueInRange(new monacoApi.Range(a, 1, b, m.getLineMaxColumn(b)));
      const indent = /^[ \t]*/.exec(m.getLineContent(a))![0];
      const esc = (t: string) => t.replace(/[\\$}]/g, '\\$&');
      const eol = m.getEOL?.() || '\n';
      const safe = esc(name);
      // The name once, mirrored at the end: typing renames both.
      const snippet = `${esc(indent)}<!-- #region \${1:${safe}} -->${eol}${esc(body)}${eol}${esc(indent)}<!-- #endregion \${1:${safe}} -->`;
      inputEd.focus?.();
      inputEd.setSelection?.(new monacoApi.Range(a, 1, b, m.getLineMaxColumn(b)));
      inputEd.pushUndoStop?.();
      snippets.insert(snippet, { undoStopBefore: true, undoStopAfter: true, adjustWhitespace: false });
      inputEd.revealLineInCenterIfOutsideViewport?.(a);
      return true;
    },
    setSectionLines,
    getVisibleLines() {
      const ranges = inputEd?.getVisibleRanges?.() || [];
      if (!ranges.length) return { first: 0, last: 0 };
      return { first: ranges[0].startLineNumber, last: ranges[ranges.length - 1].endLineNumber };
    },
    selectOffsets(start, end) {
      const m = inputEd?.getModel?.();
      if (!m || !monacoApi) {
        try {
          fallbackInput.focus();
          fallbackInput.setSelectionRange(start, end);
        } catch {
          // detached
        }
        return;
      }
      const a = m.getPositionAt(start);
      const b = m.getPositionAt(end);
      inputEd.focus?.();
      inputEd.setSelection?.(new monacoApi.Range(a.lineNumber, a.column, b.lineNumber, b.column));
      inputEd.revealRangeInCenterIfOutsideViewport?.(new monacoApi.Range(a.lineNumber, a.column, b.lineNumber, b.column), 0);
    },
    getSelectionText: () => {
      const sel = inputEd?.getSelection?.();
      return sel && !sel.isEmpty?.() ? (inputEd.getModel?.()?.getValueInRange(sel) ?? '') : '';
    },
    lineText: (line) => {
      const m = inputEd?.getModel?.();
      if (m) return line >= 1 && line <= m.getLineCount() ? m.getLineContent(line) : '';
      return currentInput.split(/\r?\n/)[line - 1] ?? '';
    },
    getCursorOffset() {
      const m = inputEd?.getModel?.();
      const p = inputEd?.getPosition?.();
      if (m && p) return m.getOffsetAt(p);
      return fallbackInput.selectionStart || 0;
    },
    toggleFoldAt(offset) {
      const m = inputEd?.getModel?.();
      if (!m) return;
      const p = m.getPositionAt(offset);
      inputEd.setPosition({ lineNumber: p.lineNumber, column: m.getLineFirstNonWhitespaceColumn(p.lineNumber) || 1 });
      inputEd.getAction?.('editor.toggleFold')?.run();
      inputEd.revealLineInCenterIfOutsideViewport?.(p.lineNumber);
    },
    getTopLine() {
      if (!inputEd?.getModel?.()) return 0;
      const top = inputEd.getScrollTop();
      const ranges = inputEd.getVisibleRanges?.() || [];
      let line = ranges[0]?.startLineNumber || 1;
      // Lines can wrap or fold: step to the one whose box holds the top.
      while (line > 1 && inputEd.getTopForLineNumber(line) > top) line--;
      const max = inputEd.getModel().getLineCount();
      while (line < max && inputEd.getTopForLineNumber(line + 1) <= top) line++;
      const a = inputEd.getTopForLineNumber(line);
      const b = line < max ? inputEd.getTopForLineNumber(line + 1) : a + 18;
      return line + (b > a ? Math.min(1, Math.max(0, (top - a) / (b - a))) : 0);
    },
    setTopLine(line) {
      const m = inputEd?.getModel?.();
      if (!m) return;
      const max = m.getLineCount();
      const n = Math.min(max, Math.max(1, Math.floor(line)));
      const a = inputEd.getTopForLineNumber(n);
      const b = n < max ? inputEd.getTopForLineNumber(n + 1) : a;
      inputEd.setScrollTop(a + (b - a) * (line - n), 1 /* immediate */);
    },
    lineOfOffset(offset) {
      const m = inputEd?.getModel?.();
      if (m) return m.getPositionAt(offset).lineNumber;
      return currentInput.slice(0, offset).split('\n').length;
    },
    offsetOfLine(line) {
      const m = inputEd?.getModel?.();
      if (m) return m.getOffsetAt({ lineNumber: Math.max(1, line), column: 1 });
      const lines = currentInput.split('\n');
      return lines.slice(0, Math.max(0, line - 1)).reduce((n, l) => n + l.length + 1, 0);
    },
    replaceInputKeepingCursor(text) {
      const model = inputEd?.getModel?.();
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
      const pos = model && inputEd.getPosition?.();
      const before = model && pos ? nonWs(model.getValue(), model.getOffsetAt(pos)) : 0;
      if (!applySourceEdits([{ start: 0, end: currentInput.length, text }])) return false;
      if (model && pos) {
        const p = model.getPositionAt(atNonWs(model.getValue(), before));
        inputEd.setPosition?.(p);
        inputEd.revealPositionInCenterIfOutsideViewport?.(p);
      }
      return true;
    },
    revealOffset(start, end) {
      if (disposed) return;
      const model = inputEd?.getModel?.();
      if (!model || !monacoApi) {
        try {
          fallbackInput.setSelectionRange(start, end);
          const line = fallbackInput.value.slice(0, start).split('\n').length;
          fallbackInput.scrollTop = Math.max(0, (line - 4) * 18);
        } catch {
          // detached
        }
        return;
      }
      const a = model.getPositionAt(start);
      const b = model.getPositionAt(end);
      const range = new monacoApi.Range(a.lineNumber, a.column, b.lineNumber, b.column);
      inputEd.revealRangeInCenterIfOutsideViewport?.(range, 0);
      inputEd.setSelection?.(new monacoApi.Range(a.lineNumber, a.column, a.lineNumber, a.column));
      revealDecos = inputEd.deltaDecorations(revealDecos, [
        { range, options: { inlineClassName: 'mhw-inspect-tag', overviewRuler: { color: 'rgba(219, 188, 127, 0.9)', position: monacoApi.editor.OverviewRulerLane.Center } } },
      ]);
      clearTimeout(revealTimer);
      revealTimer = window.setTimeout(() => {
        if (!disposed && inputEd) revealDecos = inputEd.deltaDecorations(revealDecos, []);
      }, 2400);
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      clearSyncHighlights();
      applyModeDom();
      scheduleDiff();
      opts.onModeChange?.(mode);
      if (mode === 'split') setTimeout(() => syncFromInputCursor(), 40);
    },
    getMode: () => mode,
    setWrap(next) {
      wrap = next;
      applyWrapDom();
    },
    getWrap: () => wrap,
    layout,
    focus() {
      if (inputEd && !inputWrap.hidden) inputEd.focus();
      else if (!inputWrap.hidden) fallbackInput.focus();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(diffTimer);
      clearTimeout(revealTimer);
      ro?.disconnect();
      themeObserver?.disconnect();
      unsubPrefs();
      try {
        vmOff();
        vmOutOff();
        extrasOff();
        inputEd?.dispose?.();
        outputEd?.dispose?.();
        outputModel?.dispose?.();
        for (const entry of Array.from(inputModels.values())) entry.model?.dispose?.();
      } catch {
        // ignore
      }
      inputModels.clear();
    },
  };
}
