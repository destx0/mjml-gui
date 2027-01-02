/**
 * Monaco-powered Code Pane (Option B): `Input` | `Minify` | `Split`
 * with bidirectional Input <-> Final Output cursor/line synchronization
 * and per-file undo history across 50+ open templates.
 *
 * Falls back cleanly to a plain `<textarea>` / `<pre>` until Monaco loads
 * (or in headless test environments where CDN scripts aren't loaded).
 */
import type { CodePaneMode } from './codePaneMode';
import { loadMonaco } from './monacoLoader';
import { defineMahTheme, monacoThemeName, registerMahLanguage } from './mahLanguage';
import { enableVmHighlight } from './vmHighlight';
import { SyncIndex, buildSyncIndex, findInputForOutput, findOutputForInput } from './lineSync';
import { DiffRange, diffForSplit } from './splitDiff';
import { registerStudioHtml } from './htmlLanguage';
import { createSpaceBack } from './spaceBack';
import { editorActions } from './editorActions';
import { EditorKeys, EditorOps, addEditorKeys, createEditorOps } from './editorOps';
import { appPreferences, monacoPrefsOptions } from '../settings/preferences';

export type { CodePaneMode };

export interface CodePaneOptions extends EditorKeys {
  initialMode?: CodePaneMode;
  initialWrap?: boolean;
  onChange: (value: string) => void;
  onSave: () => void;
  onModeChange?: (mode: CodePaneMode) => void;
  /** The input's cursor moved (its offset). */
  onCursor?: (offset: number) => void;
  /** The input scrolled (Monaco only). */
  onScroll?: () => void;
  /** The mouse is over the input's text at this offset (null: off it). Monaco only. */
  onHover?: (offset: number | null) => void;
  /** Monaco is ready: extras for the input editor. What it returns runs when the pane goes. */
  onEditor?: (monaco: any, inputEditor: any) => () => void;
}

export interface CodePaneHandle extends EditorOps {
  el: HTMLElement;
  /** `language`: Monaco's ('html' by default; test data opens as 'xml'). */
  setFile: (fileId: string | null, input: string, output: string, language?: string) => void;
  setInputValue: (input: string, opts?: { preserveCursor?: boolean }) => void;
  setOutputValue: (output: string) => void;
  setMode: (mode: CodePaneMode) => void;
  /** Lights up places in both (Final Touch: what one tool did); null: none. Monaco only. */
  spotlight: (places: { input: DiffRange[]; output: DiffRange[] } | null) => void;
  /** Brings a place in each to the middle; without one of the output, where the input's is in it. */
  reveal: (places: { input?: DiffRange; output?: DiffRange }) => void;
  getMode: () => CodePaneMode;
  setWrap: (wrap: boolean) => void;
  getWrap: () => boolean;
  layout: () => void;
  focus: () => void;
  /** Take back the space just typed (Space was held for a shortcut). */
  dropSpace: () => void;
  dispose: () => void;
}

const MAX_MODELS = 60;
/** The model shown while no file is open. */
const NO_FILE = '__empty__';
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
  let spotIn: string[] = [];
  let spotOut: string[] = [];
  let diffTimer = 0;
  let suppressChange = false;
  const spaceBack = createSpaceBack();
  let syncingCursor = false;
  /** Velocity tints follow the input's model (one per file). */
  let vmOff: () => void = () => undefined;
  let vmOutOff: () => void = () => undefined;
  let extrasOff: () => void = () => undefined;
  let keysOff: () => void = () => undefined;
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
        if (k === (currentFileId || NO_FILE)) continue;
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

        // Without a file there is one model too, kept with the others: it is used again and goes with the pane.
        const initialModel = getOrCreateInputModel(currentFileId || NO_FILE, currentInput)!.model;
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

        spaceBack.watch(inputEd);
        spaceBack.watch(outputEd);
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
        const save = { id: 'mahmail.save', label: 'Save', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS], run: () => opts.onSave() };
        const [inputKeys, outputKeys] = [editorActions(inputEd), editorActions(outputEd)];
        inputKeys.add(save);
        inputKeys.own(addEditorKeys(monaco, inputEd, opts));
        outputKeys.add(save);
        keysOff = () => (inputKeys.dispose(), outputKeys.dispose());

        layout();
        scheduleDiff();
        ops.ready();
        if (opts.onEditor) extrasOff = opts.onEditor(monaco, inputEd);
      })
      .catch(() => {
        // Offline / CDN blocked: fallback textarea & pre stay active.
      });
  }

  applyModeDom();
  applyWrapDom();

  const ops = createEditorOps({
    get monaco() {
      return monacoApi;
    },
    get editor() {
      return inputEd;
    },
    area: fallbackInput,
    get text() {
      return currentInput;
    },
    edited(value) {
      currentInput = value;
      syncDirty = true;
      opts.onChange(currentInput);
    },
  });

  const unsubPrefs = appPreferences.subscribe((p) => {
    const next = monacoPrefsOptions(p);
    // Wrapping is the pane's own (its Wrap button); Settings changes it for the panes opened after.
    inputEd?.updateOptions?.({ ...next, wordWrap: wrap ? 'on' : 'off' });
    outputEd?.updateOptions?.({ ...next, wordWrap: wrap ? 'on' : 'off', ...OUTPUT_ONLY });
  });

  return {
    ...ops,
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
        const entry = getOrCreateInputModel(fileId || NO_FILE, input);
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

    setMode(next) {
      if (next === mode) return;
      mode = next;
      clearSyncHighlights();
      applyModeDom();
      scheduleDiff();
      opts.onModeChange?.(mode);
      if (mode === 'split') setTimeout(() => syncFromInputCursor(), 40);
    },
    spotlight(places) {
      const inModel = inputEd?.getModel?.();
      if (!inModel || !outputEd) return;
      const color = 'rgba(219, 188, 127, 0.9)';
      spotIn = inputEd.deltaDecorations(spotIn, places ? marks(inModel, places.input, 'mhw-spot', color) : []);
      spotOut = outputEd.deltaDecorations(spotOut, places ? marks(outputModel, places.output, 'mhw-spot', color) : []);
    },
    reveal(places) {
      for (const [ed, at] of [[inputEd, places.input], [outputEd, places.output]] as const) {
        const model = ed?.getModel?.();
        if (model && at) ed.revealPositionInCenter?.(model.getPositionAt(at.start));
      }
      const from = places.input && !places.output && inputEd?.getModel?.()?.getPositionAt(places.input.start);
      const span = from && findOutputForInput(ensureSyncIndex(), from.lineNumber, from.column);
      if (span) outputEd?.revealPositionInCenter?.({ lineNumber: span.startLine, column: span.startCol });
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
      else outputEd?.focus();
    },
    dropSpace: spaceBack.drop,
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(diffTimer);
      ops.dispose();
      ro?.disconnect();
      unsubPrefs();
      try {
        vmOff();
        vmOutOff();
        extrasOff();
        keysOff();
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
