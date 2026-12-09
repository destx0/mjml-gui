/**
 * Error Lens for the MJML code view: live diagnostics as Monaco markers,
 * shown inline like the VS Code extension — tinted line, gutter icon and
 * the message after the line's code.
 *
 * Sources: tag balance + mjml-browser validation (owner `mjml`) and
 * Monaco's CSS linter over `<mj-style>` / inline `style=""` (owner
 * `mjml-css`). Other owners' markers (Compatibility) share the inline lens.
 */
import { checkTagBalance, cssShadow, Diagnostic, keepCssMessage, mapMjmlErrors, MjmlValidationError, summarizeLine } from './diagnostics';

export const OWNER_MJML = 'mjml';
export const OWNER_CSS = 'mjml-css';

export interface LensCounts {
  errors: number;
  warnings: number;
}

export interface ErrorLensOptions {
  /** Validate MJML (line numbers must match the given source). */
  validate: (mjml: string) => MjmlValidationError[] | Promise<MjmlValidationError[]>;
  /** App-specific tags (custom components). */
  isCustomTag?: (tag: string) => boolean;
  /** Diagnostics changed. */
  onChange?: (counts: LensCounts) => void;
  /** Debounce after typing, ms. */
  delay?: number;
}

export interface ErrorLensHandle {
  /** Validate now; returns the MJML diagnostics (CSS arrives async). */
  run: () => Promise<Diagnostic[]>;
  counts: () => LensCounts;
  /** Jump to the next problem after the cursor. */
  next: () => void;
  dispose: () => void;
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
    // CSS language not bundled — MJML checks still run
  }
}

export function attachErrorLens(monaco: any, codeEditor: any, opts: ErrorLensOptions): ErrorLensHandle {
  const id = ++seq;
  const model = codeEditor.getModel();
  const Sev = monaco.MarkerSeverity;
  configureCssLint(monaco);

  let cssModel: any = null;
  try {
    cssModel = monaco.editor.createModel('', 'css', monaco.Uri.parse(`inmemory://mahmail/mj-style-${id}.css`));
  } catch {
    cssModel = null;
  }

  // Inline messages are CSS ::after content: they never wrap or shift the code.
  const sheet = document.createElement('style');
  sheet.setAttribute('data-mjml-lens', String(id));
  document.head.appendChild(sheet);

  let decorations: string[] = [];
  let counts: LensCounts = { errors: 0, warnings: 0 };
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const toMarker = (d: Diagnostic) => {
    const a = model.getPositionAt(d.start);
    const b = model.getPositionAt(Math.max(d.end, d.start + 1));
    return {
      severity: d.severity === 'error' ? Sev.Error : Sev.Warning,
      message: d.message,
      source: d.source,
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

    const own = all.filter((m: any) => m.owner === OWNER_MJML || m.owner === OWNER_CSS);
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
    const balance = checkTagBalance(src);
    let mapped: Diagnostic[] = [];
    try {
      const rawErrors = (await opts.validate(src)) || [];
      if (disposed || thisRun !== runSeq) return [];
      mapped = mapMjmlErrors(src, rawErrors, { isCustomTag: opts.isCustomTag });
    } catch (err: any) {
      if (disposed || thisRun !== runSeq) return [];
      mapped = [{ severity: 'error', message: String(err?.message ?? err), start: 0, end: 1, source: 'MJML' }];
    }
    // A broken tag usually cascades into validator noise on the same line.
    const balanceLines = new Set(balance.map((d) => model.getPositionAt(d.start).lineNumber));
    const diags = [...balance, ...mapped.filter((d) => !balanceLines.has(model.getPositionAt(d.start).lineNumber))];
    monaco.editor.setModelMarkers(model, OWNER_MJML, diags.map(toMarker));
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

  return {
    run,
    counts: () => counts,
    next: () => {
      codeEditor.focus?.();
      codeEditor.getAction?.('editor.action.marker.next')?.run?.();
    },
    dispose: () => {
      disposed = true;
      timer && clearTimeout(timer);
      subs.forEach((s) => s?.dispose?.());
      try {
        codeEditor.deltaDecorations(decorations, []);
        monaco.editor.setModelMarkers(model, OWNER_MJML, []);
        monaco.editor.setModelMarkers(model, OWNER_CSS, []);
        cssModel?.dispose();
      } catch {
        // editor already gone
      }
      sheet.remove();
    },
  };
}
