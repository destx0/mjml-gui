/**
 * Error Lens for the code view: live diagnostics as Monaco markers, shown
 * inline like the VS Code extension — tinted line, gutter icon and the
 * message after the line's code.
 *
 * Sources: the .mah compiler, the entity, link and image checks (owner `mah`) and the CSS linter (cssLint.ts) over
 * `<style>` / inline `style=""` (owner `mah-css`). Other owners' markers
 * (Compatibility) share the inline lens (lineLens.ts).
 */
import { cssShadow, Diagnostic, keepCssMessage, mapErrors, ValidationError } from './diagnostics';
import { lazy } from '../core/lazy';
import { attachLineLens } from './lineLens';
import { cssLinter } from './cssLint';
import { pace } from './pace';
import { MAH_LANGUAGE } from './mahLanguage';
import { IgnoreCheck, ignoreNextLineComment, ignoreRules, ruleOfMarker } from './ignore';

/** The entity checks, with their tables of every named entity. */
const loadEntities = lazy(() => import('./entities'));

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
  /** Debounce after typing, ms (default: by what a check costs). */
  delay?: number;
  /** More checks of the text itself (links, images). */
  extra?: (src: string) => Diagnostic[] | Promise<Diagnostic[]>;
  /** Offer "Ignore …" quick fixes (ignore comments are dropped from the output). */
  canIgnore?: () => boolean;
  /** Icons in the glyph margin (default on). */
  glyphs?: boolean;
  /** What the checks are called where no other name fits (default `.mah`). */
  source?: string;
}

/** One problem in the code view, any checker (Error Lens, CSS, Compatibility, Velocity). */
export interface Problem {
  severity: 'error' | 'warning' | 'info';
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
    const provider = {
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
            actions.push({
              title: d.fix.title,
              kind: 'quickfix',
              isPreferred: true,
              diagnostics: [m],
              edit: {
                edits: [{ start: d.start, end: d.end, text: d.fix.text }, ...(d.fix.also || [])].map((c) => {
                  const from = model.getPositionAt(c.start);
                  const to = model.getPositionAt(c.end);
                  return { resource: model.uri, versionId: model.getVersionId(), textEdit: { range: new monaco.Range(from.lineNumber, from.column, to.lineNumber, to.column), text: c.text } };
                }),
              },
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
    };
    [MAH_LANGUAGE, 'html'].forEach((lang) => monaco.languages.registerCodeActionProvider(lang, provider));
  } catch {
    // older Monaco: the problem list still offers Ignore
  }
}

function toProblem(m: any, monaco: any): Problem {
  const ignorable = ignorableMarker(m, monaco.MarkerSeverity);
  return {
    severity: m.severity >= monaco.MarkerSeverity.Error ? 'error' : m.severity >= monaco.MarkerSeverity.Warning ? 'warning' : 'info',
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
/** A tag or a value still being typed isn't an error yet. */
const HALF_TYPED_MS = 120;

export function attachErrorLens(monaco: any, codeEditor: any, opts: ErrorLensOptions): ErrorLensHandle {
  const id = ++seq;
  const model = codeEditor.getModel();
  const Sev = monaco.MarkerSeverity;
  const lint = cssLinter(monaco, 'css');

  let cssModel: any = null;
  try {
    cssModel = monaco.editor.createModel('', lint ? 'plaintext' : 'css', monaco.Uri.parse(`inmemory://mahmail/style-${id}.css`));
  } catch {
    cssModel = null;
  }

  let fixes: Diagnostic[] = [];
  let counts: LensCounts = { errors: 0, warnings: 0 };
  let ignored: IgnoreCheck = () => false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const toMarker = (d: Diagnostic) => {
    const a = model.getPositionAt(d.start);
    const b = model.getPositionAt(Math.max(d.end, d.start + 1));
    return {
      severity: d.severity === 'error' ? Sev.Error : d.severity === 'info' ? Sev.Info ?? Sev.Hint : Sev.Warning,
      message: d.message,
      source: d.source,
      ...(d.code ? { code: d.code } : {}),
      startLineNumber: a.lineNumber,
      startColumn: a.column,
      endLineNumber: b.lineNumber,
      endColumn: b.column,
    };
  };

  const count = (all: any[]) => {
    if (codeEditor.getModel?.() !== model) return;
    const own = all.filter((m: any) => m.owner === OWNER_MAH || m.owner === OWNER_CSS);
    const next = {
      errors: own.filter((m: any) => m.severity >= Sev.Error).length,
      warnings: own.filter((m: any) => m.severity < Sev.Error && m.severity >= Sev.Warning).length,
    };
    if (next.errors !== counts.errors || next.warnings !== counts.warnings) {
      counts = next;
      opts.onChange?.(counts);
    }
  };

  const showCss = (found: any[]) => {
    if (disposed) return;
    const markers = found
      .filter((m: any) => m.severity >= Sev.Warning && keepCssMessage(m.message))
      .filter((m: any) => !ignored(m.startLineNumber, ruleOfMarker({ owner: OWNER_CSS, code: m.code })))
      .map((m: any) => ({ ...m, owner: undefined, resource: undefined, source: 'CSS' }));
    monaco.editor.setModelMarkers(model, OWNER_CSS, markers);
  };
  /** Without the direct linter: what Monaco found in the shadow, in its own time. */
  const mirrorCss = () => cssModel && !lint && showCss(monaco.editor.getModelMarkers({ resource: cssModel.uri }));
  const lintCss = (src: string, thisRun: number) => {
    if (!cssModel) return;
    const shadow = cssShadow(src);
    const changed = cssModel.getValue() !== shadow;
    changed && cssModel.setValue(shadow);
    if (lint)
      lint(cssModel)
        .then((found) => thisRun === runSeq && showCss(found))
        .catch(() => undefined); // the linter didn't load: the other checks still run
    else changed || mirrorCss();
  };

  let runSeq = 0;
  let cost = 0;
  const run = async (): Promise<Diagnostic[]> => {
    timer && clearTimeout(timer);
    timer = null;
    if (disposed) return [];
    const thisRun = ++runSeq;
    const src = model.getValue();
    ignored = ignoreRules(src);
    lintCss(src, thisRun);
    const started = performance.now();
    let mapped: Diagnostic[] = [];
    try {
      const rawErrors = (await opts.validate(src)) || [];
      if (disposed || thisRun !== runSeq) return [];
      mapped = mapErrors(src, rawErrors);
    } catch (err: any) {
      if (disposed || thisRun !== runSeq) return [];
      mapped = [{ severity: 'error', message: String(err?.message ?? err), start: 0, end: 1, source: opts.source ?? '.mah' }];
    }
    const entities = await loadEntities().catch(() => null); // didn't load: the other checks still show
    const extra = (await opts.extra?.(src)) ?? [];
    if (disposed || thisRun !== runSeq) return [];
    // The same problem from a check that knows its exact place (and the fix): that one.
    const lineOf = (offset: number) => model.getPositionAt(offset).lineNumber;
    const placed = new Set(extra.map((e) => `${e.code}:${lineOf(e.tagStart ?? e.start)}`));
    mapped = mapped.filter((d) => !d.code || !placed.has(`${d.code}:${lineOf(d.start)}`));
    mapped.push(...(entities?.entityDiagnostics(src) ?? []), ...extra);
    const diags = mapped.filter(
      (d) => d.severity === 'error' || !ignored(model.getPositionAt(d.start).lineNumber, ruleOfMarker({ owner: OWNER_MAH, code: d.code })),
    );
    fixes = diags.filter((d) => d.fix);
    monaco.editor.setModelMarkers(model, OWNER_MAH, diags.map(toMarker));
    cost = performance.now() - started;
    return diags;
  };

  const schedule = () => {
    timer && clearTimeout(timer);
    timer = setTimeout(run, opts.delay ?? pace(cost, HALF_TYPED_MS, 400));
  };

  const subs = [
    codeEditor.onDidChangeModelContent(schedule),
    monaco.editor.onDidChangeMarkers((uris: any[]) => {
      const keys = uris.map((u) => String(u));
      if (cssModel && keys.includes(String(cssModel.uri))) mirrorCss();
    }),
  ];
  const lines = attachLineLens(monaco, codeEditor, { onRender: count, glyphs: opts.glyphs });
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
        .filter((m: any) => m.severity >= Sev.Warning || (m.severity === Sev.Info && m.owner === OWNER_MAH))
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
        monaco.editor.setModelMarkers(model, OWNER_MAH, []);
        monaco.editor.setModelMarkers(model, OWNER_CSS, []);
        cssModel?.dispose();
      } catch {
        // editor already gone
      }
      lines.dispose();
    },
  };
  lensByModel.set(model, { handle, canIgnore: opts.canIgnore ?? (() => true), fixes: () => fixes });
  registerQuickFixes(monaco);
  return handle;
}
