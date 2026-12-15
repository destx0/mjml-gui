/**
 * Error Lens for the code view: live diagnostics as Monaco markers, shown
 * inline like the VS Code extension — tinted line, gutter icon and the
 * message after the line's code.
 *
 * Sources: the .mah compiler and the entity checks (owner `mah`) and Monaco's CSS linter over
 * `<style>` / inline `style=""` (owner `mah-css`). Other owners' markers
 * (Compatibility) share the inline lens.
 */
import { cssShadow, Diagnostic, keepCssMessage, mapErrors, ValidationError, summarizeLine } from './diagnostics';
import { entityDiagnostics } from './entities';
import { MAH_LANGUAGE } from './mahLanguage';
import { IgnoreCheck, ignoreNextLineComment, ignoreRules, ruleOfMarker } from './ignore';

export const OWNER_MAH = 'mah';
export const OWNER_CSS = 'mah-css';

export interface LensCounts {
  errors: number;
  warnings: number;
}

export interface ErrorLensOptions {
  /** Validate the source (line numbers must match it). */
  validate: (src: string) => ValidationError[] | Promise<ValidationError[]>;
  /** Diagnostics changed. */
  onChange?: (counts: LensCounts) => void;
  /** Debounce after typing, ms. */
  delay?: number;
  /** Offer "Ignore …" quick fixes (ignore comments are dropped from the output). */
  canIgnore?: () => boolean;
}

/** One problem in the code view, any checker (Error Lens, CSS, Compatibility, Velocity). */
export interface Problem {
  severity: 'error' | 'warning';
  message: string;
  /** Checker name (`.mah`, `CSS`, `Compatibility`…). */
  source: string;
  /** Rule id for ignore comments; undefined when it can't be ignored. */
  rule?: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface ErrorLensHandle {
  /** Validate now; returns the .mah diagnostics (CSS arrives async). */
  run: () => Promise<Diagnostic[]>;
  counts: () => LensCounts;
  /** Jump to the next problem after the cursor. */
  next: () => void;
  /** Every problem in the file, in source order. */
  problems: () => Problem[];
  /** Select a problem's range and scroll to it. */
  reveal: (p: Problem) => void;
  /** Add an ignore comment for the problem's rule: on its line, or for the whole file. */
  ignore: (p: Problem, scope: 'line' | 'file') => void;
  dispose: () => void;
}

/** Markers that ignore comments may silence: warnings, CSS lint and Compatibility (never Apply-blocking errors). */
export function ignorableMarker(m: { owner?: string; severity: number }, Sev: { Error: number }): boolean {
  return m.owner === 'email-compat' || m.owner === OWNER_CSS || (m.owner === OWNER_MAH && m.severity < Sev.Error);
}

/** Lenses by model, for the shared quick-fix provider. */
const lensByModel = new WeakMap<object, { handle: ErrorLensHandle; canIgnore: () => boolean; fixes: () => Diagnostic[] }>();
const quickFixes = new WeakSet<object>();

function registerQuickFixes(monaco: any) {
  if (quickFixes.has(monaco)) return;
  quickFixes.add(monaco);
  try {
    monaco.languages.registerCodeActionProvider(MAH_LANGUAGE, {
      provideCodeActions(model: any, _range: any, context: any) {
        const lens = lensByModel.get(model);
        if (!lens) return { actions: [], dispose() {} };
        const actions: any[] = [];
        // Fixes first (entities): the marker's range replaced with the fix.
        const fixes = lens.fixes();
        (context.markers || []).forEach((m: any) => {
          fixes.forEach((d) => {
            if (!d.fix || String(d.code) !== String(m.code)) return;
            const a = model.getPositionAt(d.start);
            if (a.lineNumber !== m.startLineNumber || a.column !== m.startColumn) return;
            const b = model.getPositionAt(d.end);
            actions.push({
              title: d.fix.title,
              kind: 'quickfix',
              isPreferred: true,
              diagnostics: [m],
              edit: { edits: [{ resource: model.uri, versionId: model.getVersionId(), textEdit: { range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column), text: d.fix.text } }] },
            });
          });
        });
        if (!lens.canIgnore()) return { actions, dispose() {} };
        const seen = new Set<string>();
        (context.markers || []).forEach((m: any) => {
          if (!ignorableMarker(m, monaco.MarkerSeverity)) return;
          const { rule } = ruleOfMarker(m);
          const key = `${m.startLineNumber}:${rule}`;
          if (seen.has(key)) return;
          seen.add(key);
          const p = toProblem(m, monaco);
          const edit = (scope: 'line' | 'file') => ({ edits: [{ resource: model.uri, versionId: model.getVersionId(), textEdit: ignoreEdit(model, p, scope, monaco) }] });
          actions.push(
            { title: `Ignore ${rule} on this line`, kind: 'quickfix', diagnostics: [m], edit: edit('line') },
            { title: `Ignore ${rule} in this file`, kind: 'quickfix', diagnostics: [m], edit: edit('file') },
          );
        });
        return { actions, dispose() {} };
      },
    });
  } catch {
    // older Monaco: the problem list still offers Ignore
  }
}

function toProblem(m: any, monaco: any): Problem {
  const ignorable = ignorableMarker(m, monaco.MarkerSeverity);
  return {
    severity: m.severity >= monaco.MarkerSeverity.Error ? 'error' : 'warning',
    message: String(m.message || ''),
    source: String(m.source || m.owner || ''),
    ...(ignorable ? { rule: ruleOfMarker(m).rule } : {}),
    line: m.startLineNumber,
    column: m.startColumn,
    endLine: m.endLineNumber,
    endColumn: m.endColumn,
  };
}

const FILE_DIRECTIVE = /<!--\s*mah-ignore(?=\s)((?:(?!-->)[\s\S])*)-->/;

/** The text edit that adds `p.rule` to an ignore comment (an existing one when there is one). */
function ignoreEdit(model: any, p: Problem, scope: 'line' | 'file', monaco: any) {
  const rule = p.rule!;
  if (scope === 'file') {
    const src = model.getValue();
    const m = FILE_DIRECTIVE.exec(src);
    if (m) {
      const end = model.getPositionAt(m.index + m[0].length - 3);
      const pad = /\s$/.test(m[1]) ? '' : ' ';
      return { range: new monaco.Range(end.lineNumber, end.column, end.lineNumber, end.column), text: `${pad}${rule} ` };
    }
    return { range: new monaco.Range(1, 1, 1, 1), text: `<!-- mah-ignore ${rule} -->\n` };
  }
  const prev = p.line > 1 ? model.getLineContent(p.line - 1) : '';
  const prevDirective = /^(\s*<!--\s*mah-ignore-next-line\b.*?)(\s*-->\s*)$/.exec(prev);
  if (prevDirective) {
    const col = prevDirective[1].length + 1;
    return { range: new monaco.Range(p.line - 1, col, p.line - 1, col), text: ` ${rule}` };
  }
  const indent = /^\s*/.exec(model.getLineContent(p.line))![0];
  return { range: new monaco.Range(p.line, 1, p.line, 1), text: ignoreNextLineComment(rule, indent) };
}

let seq = 0;
const MAX_MSG = 160;

const cssString = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ')}"`;

let cssDefaultsSet = false;
function configureCssLint(monaco: any) {
  if (cssDefaultsSet) return;
  cssDefaultsSet = true;
  try {
    monaco.languages.css?.cssDefaults?.setOptions?.({
      validate: true,
      lint: {
        compatibleVendorPrefixes: 'ignore',
        vendorPrefix: 'ignore',
        duplicateProperties: 'warning',
        emptyRules: 'ignore',
        importStatement: 'ignore',
        boxModel: 'ignore',
        universalSelector: 'ignore',
        zeroUnits: 'ignore',
        fontFaceProperties: 'warning',
        hexColorLength: 'error',
        argumentsInColorFunction: 'error',
        unknownProperties: 'warning',
        ieHack: 'ignore',
        unknownVendorSpecificProperties: 'ignore',
        propertyIgnoredDueToDisplay: 'ignore',
        important: 'ignore',
        float: 'ignore',
        idSelector: 'ignore',
      },
    });
  } catch {
    // CSS language not bundled — .mah checks still run
  }
}

export function attachErrorLens(monaco: any, codeEditor: any, opts: ErrorLensOptions): ErrorLensHandle {
  const id = ++seq;
  const model = codeEditor.getModel();
  const Sev = monaco.MarkerSeverity;
  configureCssLint(monaco);

  let cssModel: any = null;
  try {
    cssModel = monaco.editor.createModel('', 'css', monaco.Uri.parse(`inmemory://mahmail/style-${id}.css`));
  } catch {
    cssModel = null;
  }

  // Inline messages are CSS ::after content: they never wrap or shift the code.
  const sheet = document.createElement('style');
  sheet.setAttribute('data-mjml-lens', String(id));
  document.head.appendChild(sheet);

  let decorations: string[] = [];
  let fixes: Diagnostic[] = [];
  let counts: LensCounts = { errors: 0, warnings: 0 };
  let ignored: IgnoreCheck = () => false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const toMarker = (d: Diagnostic) => {
    const a = model.getPositionAt(d.start);
    const b = model.getPositionAt(Math.max(d.end, d.start + 1));
    return {
      severity: d.severity === 'error' ? Sev.Error : Sev.Warning,
      message: d.message,
      source: d.source,
      ...(d.code ? { code: d.code } : {}),
      startLineNumber: a.lineNumber,
      startColumn: a.column,
      endLineNumber: b.lineNumber,
      endColumn: b.column,
    };
  };

  const render = () => {
    if (disposed) return;
    const all = monaco.editor.getModelMarkers({ resource: model.uri }).filter((m: any) => m.severity >= Sev.Warning);
    const byLine = new Map<number, any[]>();
    all.forEach((m: any) => {
      const list = byLine.get(m.startLineNumber) || [];
      list.push(m);
      byLine.set(m.startLineNumber, list);
    });
    const rules: string[] = [];
    const decos: any[] = [];
    let n = 0;
    byLine.forEach((markers, line) => {
      if (line > model.getLineCount()) return;
      const top = summarizeLine(markers)!;
      const kind = top.severity >= Sev.Error ? 'error' : 'warning';
      // No source label: the tint, the squiggle and the hover say which check it is.
      let text = top.message;
      if (text.length > MAX_MSG) text = `${text.slice(0, MAX_MSG - 1)}…`;
      if (top.count > 1) text += `  (+${top.count - 1})`;
      const cls = `mjml-lens-m${id}-${n++}`;
      rules.push(`.${cls}::after { content: ${cssString(text)}; }`);
      decos.push({
        range: new monaco.Range(line, 1, line, model.getLineMaxColumn(line)),
        options: {
          isWholeLine: true,
          className: `mjml-lens-line mjml-lens-line--${kind}`,
          stickiness: 1,
        },
      });
      // Icon on the first row only (a whole-line range repeats it on wrapped rows).
      decos.push({
        range: new monaco.Range(line, 1, line, 1),
        options: {
          glyphMarginClassName: `mjml-lens-glyph mjml-lens-glyph--${kind}`,
          glyphMarginHoverMessage: { value: markers.map((m: any) => m.message).join('\n\n') },
        },
      });
      const end = model.getLineMaxColumn(line);
      decos.push({
        range: new monaco.Range(line, end, line, end),
        options: { afterContentClassName: `mjml-lens-msg mjml-lens-msg--${kind} ${cls}`, showIfCollapsed: true },
      });
    });
    sheet.textContent = rules.join('\n');
    decorations = codeEditor.deltaDecorations(decorations, decos);

    const own = all.filter((m: any) => m.owner === OWNER_MAH || m.owner === OWNER_CSS);
    const next = {
      errors: own.filter((m: any) => m.severity >= Sev.Error).length,
      warnings: own.filter((m: any) => m.severity < Sev.Error).length,
    };
    if (next.errors !== counts.errors || next.warnings !== counts.warnings) {
      counts = next;
      opts.onChange?.(counts);
    }
  };

  const mirrorCss = () => {
    if (!cssModel || disposed) return;
    const markers = monaco.editor
      .getModelMarkers({ resource: cssModel.uri })
      .filter((m: any) => m.severity >= Sev.Warning && keepCssMessage(m.message))
      .filter((m: any) => !ignored(m.startLineNumber, ruleOfMarker({ owner: OWNER_CSS, code: m.code })))
      .map((m: any) => ({ ...m, owner: undefined, resource: undefined, source: 'CSS' }));
    monaco.editor.setModelMarkers(model, OWNER_CSS, markers);
  };

  let runSeq = 0;
  const run = async (): Promise<Diagnostic[]> => {
    timer && clearTimeout(timer);
    timer = null;
    if (disposed) return [];
    const thisRun = ++runSeq;
    const src = model.getValue();
    ignored = ignoreRules(src);
    let mapped: Diagnostic[] = [];
    try {
      const rawErrors = (await opts.validate(src)) || [];
      if (disposed || thisRun !== runSeq) return [];
      mapped = mapErrors(src, rawErrors);
    } catch (err: any) {
      if (disposed || thisRun !== runSeq) return [];
      mapped = [{ severity: 'error', message: String(err?.message ?? err), start: 0, end: 1, source: '.mah' }];
    }
    mapped.push(...entityDiagnostics(src));
    const diags = mapped.filter(
      (d) => d.severity === 'error' || !ignored(model.getPositionAt(d.start).lineNumber, ruleOfMarker({ owner: OWNER_MAH, code: d.code })),
    );
    fixes = diags.filter((d) => d.fix);
    monaco.editor.setModelMarkers(model, OWNER_MAH, diags.map(toMarker));
    if (cssModel) {
      const shadow = cssShadow(src);
      if (cssModel.getValue() !== shadow) cssModel.setValue(shadow);
      else mirrorCss();
    }
    return diags;
  };

  const schedule = () => {
    timer && clearTimeout(timer);
    timer = setTimeout(run, opts.delay ?? 400);
  };

  const subs = [
    codeEditor.onDidChangeModelContent(schedule),
    monaco.editor.onDidChangeMarkers((uris: any[]) => {
      const keys = uris.map((u) => String(u));
      if (cssModel && keys.includes(String(cssModel.uri))) mirrorCss();
      if (keys.includes(String(model.uri))) render();
    }),
  ];
  run();

  const handle: ErrorLensHandle = {
    run,
    counts: () => counts,
    next: () => {
      codeEditor.focus?.();
      codeEditor.getAction?.('editor.action.marker.next')?.run?.();
    },
    problems: () =>
      monaco.editor
        .getModelMarkers({ resource: model.uri })
        .filter((m: any) => m.severity >= Sev.Warning)
        .map((m: any) => toProblem(m, monaco))
        .sort((a: Problem, b: Problem) => a.line - b.line || a.column - b.column),
    reveal: (p) => {
      try {
        const range = new monaco.Range(p.line, p.column, p.endLine, p.endColumn);
        codeEditor.setSelection(range);
        codeEditor.revealRangeInCenterIfOutsideViewport(range);
      } catch {
        // model changed under the list
      }
    },
    ignore: (p, scope) => {
      if (!p.rule) return;
      codeEditor.executeEdits('mah-ignore', [ignoreEdit(model, p, scope, monaco)]);
      run();
    },
    dispose: () => {
      lensByModel.delete(model);
      disposed = true;
      timer && clearTimeout(timer);
      subs.forEach((s) => s?.dispose?.());
      try {
        codeEditor.deltaDecorations(decorations, []);
        monaco.editor.setModelMarkers(model, OWNER_MAH, []);
        monaco.editor.setModelMarkers(model, OWNER_CSS, []);
        cssModel?.dispose();
      } catch {
        // editor already gone
      }
      sheet.remove();
    },
  };
  lensByModel.set(model, { handle, canIgnore: opts.canIgnore ?? (() => true), fixes: () => fixes });
  registerQuickFixes(monaco);
  return handle;
}
