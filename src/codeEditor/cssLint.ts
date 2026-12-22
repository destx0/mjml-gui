/**
 * Monaco's CSS / SCSS linter, asked directly: its own diagnostics wait half a
 * second after every edit. Null where this Monaco can't (an older CDN copy):
 * its own diagnostics stay on then.
 */
export type CssLinter = (model: any) => Promise<any[]>;

const OPTIONS = {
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
};

const linters = new WeakMap<object, Map<string, CssLinter>>();

/** Set Monaco's CSS languages for email (call before a CSS model exists). */
export function configureCssLint(monaco: any) {
  if (linters.has(monaco)) return;
  linters.set(monaco, new Map());
  try {
    const css = monaco.languages.css;
    [css?.cssDefaults, css?.scssDefaults].forEach((d) => {
      d?.setOptions?.(OPTIONS);
      if (typeof monaco.createWebWorker === 'function') d?.setModeConfiguration?.({ ...d.modeConfiguration, diagnostics: false });
    });
  } catch {
    // CSS language not bundled: the other checks still run
  }
}

/** The linter for `languageId`: the model's problems as Monaco markers. */
export function cssLinter(monaco: any, languageId: 'css' | 'scss'): CssLinter | null {
  if (typeof monaco.createWebWorker !== 'function') return null;
  configureCssLint(monaco);
  const known = linters.get(monaco)!;
  if (known.has(languageId)) return known.get(languageId)!;
  let worker: any = null;
  const Sev = monaco.MarkerSeverity;
  const severity = [Sev.Info, Sev.Error, Sev.Warning];
  const lint: CssLinter = async (model) => {
    worker ||= monaco.createWebWorker({ moduleId: 'vs/language/css/cssWorker', label: languageId, createData: { options: OPTIONS, languageId } });
    const client = await worker.withSyncedResources([model.uri]);
    const found = (await client.doValidation(model.uri.toString())) || [];
    return found.map((d: any) => ({
      severity: severity[d.severity] ?? Sev.Info,
      message: d.message,
      code: d.code === undefined ? undefined : String(d.code),
      source: 'CSS',
      startLineNumber: d.range.start.line + 1,
      startColumn: d.range.start.character + 1,
      endLineNumber: d.range.end.line + 1,
      endColumn: d.range.end.character + 1,
    }));
  };
  known.set(languageId, lint);
  return lint;
}
