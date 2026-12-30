/**
 * Monaco-only code dock integrations (language registration, diagnostics,
 * completions, hovers, links, colorizer). Loaded in parallel with Monaco so
 * none of these sit in the initial app bundle.
 */
export { registerMahLanguage, defineMahTheme, monacoThemeName, setCompletionContext } from './mahLanguage';
export { attachTagHelp } from './tagHover';
export { tagDiagnostics } from './valueChecks';
export { contextOf } from './projectContext';
export { attachClassLinks } from './classLinks';
export { attachNameActions } from './nameActions';
export { enableTagColorizer } from './tagColorizer';
export { enableVmHighlight } from './vmHighlight';
export { velocityProblems, velocityWarnings } from './vmBlocks';
export { attachComponentLinks } from './componentLinks';
export { cssLinter } from './cssLint';
export { attachErrorLens } from './errorLens';
export { attachLineLens } from './lineLens';
export { keepCssMessage } from './diagnostics';
export { linkDiagnostics } from '../compat/linkChecks';
export { attachCompat } from '../compat/monaco';
