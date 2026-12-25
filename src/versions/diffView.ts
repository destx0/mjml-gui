/**
 * Changed files in Monaco's own diff editor, as the code views look: the same
 * theme, font and languages. Read-only; unchanged lines are folded.
 */
import { defineMahTheme, MAH_LANGUAGE, monacoThemeName, registerMahLanguage } from '../codeEditor/mahLanguage';
import { loadMonaco } from '../codeEditor/monacoLoader';
import { appPreferences, monacoPrefsOptions } from '../settings/preferences';
import type { DiffStyleMode } from './diffStyle';

export interface DiffInput {
  path: string;
  before: string | null;
  after: string | null;
  diffStyle: DiffStyleMode;
}

export interface DiffHandle {
  setDiffStyle: (style: DiffStyleMode) => void;
  /** To the next change, or the one before. */
  go: (to: 'next' | 'previous') => void;
  destroy: () => void;
}

/** Monaco's language for a file, by its name. */
function languageOf(monaco: any, path: string): string {
  if (/\.mah$/i.test(path)) return MAH_LANGUAGE;
  if (/\.vm$/i.test(path)) return 'html';
  const name = path.toLowerCase();
  const all = monaco.languages.getLanguages() as { id: string; extensions?: string[] }[];
  return all.find((l) => l.id !== MAH_LANGUAGE && l.extensions?.some((x) => name.endsWith(x.toLowerCase())))?.id ?? 'plaintext';
}

export async function createDiff(host: HTMLElement, input: DiffInput): Promise<DiffHandle> {
  const monaco = await loadMonaco();
  registerMahLanguage(monaco);
  defineMahTheme(monaco);

  const language = languageOf(monaco, input.path);
  const model = (text: string) => monaco.editor.createModel(text, language);
  const common = {
    theme: monacoThemeName(),
    readOnly: true,
    domReadOnly: true,
    automaticLayout: true,
    renderValidationDecorations: 'off',
    glyphMargin: false,
    scrollBeyondLastLine: false,
    stickyScroll: { enabled: false },
    padding: { top: 8, bottom: 12 },
  };
  const looks = () => ({ ...monacoPrefsOptions(), minimap: { enabled: false } });

  // A new or deleted file has one side only: its text, all of it added or removed.
  const oneSided = input.before == null || input.after == null;
  const sideBySide = (style: DiffStyleMode) => ({ renderSideBySide: style === 'split' });
  let editor: any;
  let models: any[];
  if (oneSided) {
    models = [model(input.after ?? input.before ?? '')];
    const kind = input.after == null ? 'delete' : 'insert';
    editor = monaco.editor.create(host, { ...looks(), ...common, model: models[0], renderLineHighlight: 'none' });
    editor.createDecorationsCollection([{ range: models[0].getFullModelRange(), options: { isWholeLine: true, className: `line-${kind}`, marginClassName: `gutter-${kind}` } }]);
  } else {
    models = [model(input.before!), model(input.after!)];
    editor = monaco.editor.createDiffEditor(host, {
      ...looks(),
      ...common,
      ...sideBySide(input.diffStyle),
      originalEditable: false,
      // Split stays split, as picked, down to a phone's width.
      renderSideBySideInlineBreakpoint: 560,
      hideUnchangedRegions: { enabled: true, contextLineCount: 3, minimumLineCount: 4, revealLineCount: 20 },
      ignoreTrimWhitespace: false,
      diffWordWrap: 'inherit',
      renderMarginRevertIcon: false,
      renderGutterMenu: false,
    });
    editor.setModel({ original: models[0], modified: models[1] });
    // The first change in sight, once it is known where.
    const first = editor.onDidUpdateDiff(() => {
      first.dispose();
      editor.revealFirstDiff();
    });
  }
  const theme = new MutationObserver(() => monaco.editor.setTheme(monacoThemeName()));
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mjml-theme', 'data-mjml-palette'] });
  const prefs = appPreferences.subscribe(() => editor.updateOptions(looks()));

  return {
    setDiffStyle: (style) => oneSided || editor.updateOptions(sideBySide(style)),
    go: (to) => oneSided || editor.goToDiff(to),
    destroy() {
      theme.disconnect();
      prefs();
      editor.dispose();
      models.forEach((m) => m.dispose());
    },
  };
}
