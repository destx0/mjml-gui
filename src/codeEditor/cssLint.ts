/**
 * Monaco's CSS linter, asked directly: its own diagnostics wait half a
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

const linters = new WeakMap<object, { lint?: CssLinter }>();

/** Set Monaco's CSS language for email (call before a CSS model exists). */
export function configureCssLint(monaco: any) {
  if (linters.has(monaco)) return;
  linters.set(monaco, {});
  try {
    const css = monaco.languages.css;
    const d = css?.cssDefaults;
    d?.setOptions?.(OPTIONS);
    if (typeof monaco.createWebWorker === 'function') d?.setModeConfiguration?.({ ...d.modeConfiguration, diagnostics: false });
  } catch {
    // CSS language not bundled: the other checks still run
  }
}

/** The model's problems as Monaco markers. */
export function cssLinter(monaco: any): CssLinter | null {
  if (typeof monaco.createWebWorker !== 'function') return null;
  configureCssLint(monaco);
  const known = linters.get(monaco)!;
  if (known.lint) return known.lint;
  let worker: any = null;
  const Sev = monaco.MarkerSeverity;
  const severity = [Sev.Info, Sev.Error, Sev.Warning];
  return (known.lint = async (model) => {
    worker ||= monaco.createWebWorker({ moduleId: 'vs/language/css/cssWorker', label: 'css', createData: { options: OPTIONS, languageId: 'css' } });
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
  });
}
