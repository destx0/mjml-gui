/**
 * Every app preference: its default, and the values it takes. Kept in
 * localStorage (core/storage); the editors, Studio, exports and sending read
 * it live. What each one is called and where it shows: schema/ (which the
 * Settings page and the command palette are both built from).
 *
 * A leaf module: anything may import it.
 */
import { createPrefStore } from '../core/storage';
import { PLACEHOLDER_STYLES, type PlaceholderStyle } from '../placeholderArt';
import { ALL_ARTS, type FootArtChoice } from '../ui/footArt/arts';

export type StartupPage = 'studio' | 'projects' | 'last' | 'png' | 'compatibility';
export type LineNumbersMode = 'on' | 'off' | 'relative';
/** The Elements panel: every element at once, pictures of the components, or groups that open over the canvas. */
export type ElementsView = 'compact' | 'pictures' | 'shelf';
/** Where the Design panel's rail of icons is. */
export type RailEdge = 'left' | 'right' | 'top' | 'bottom';
export type WhitespaceMode = 'none' | 'boundary' | 'selection' | 'all';

interface BoolField {
  kind: 'bool';
  def: boolean;
}
interface NumField {
  kind: 'num';
  def: number;
  min: number;
  max: number;
  /** Decimal places kept (0: whole numbers). */
  digits: number;
  /** 0 is a value of its own; any other is at least this. */
  low?: number;
}
interface EnumField<T extends string> {
  kind: 'enum';
  def: T;
  values: readonly T[];
}
interface TextField {
  kind: 'text';
  def: string;
}
export type PrefField = BoolField | NumField | EnumField<string> | TextField;

const bool = (def: boolean): BoolField => ({ kind: 'bool', def });
const num = (def: number, min: number, max: number, digits = 0, low?: number): NumField => ({ kind: 'num', def, min, max, digits, low });
const pick = <T extends string>(def: T, values: readonly T[]): EnumField<T> => ({ kind: 'enum', def, values });
const text = (def = ''): TextField => ({ kind: 'text', def });

export const PREF_FIELDS = {
  /* ---------------- general ---------------- */
  startupPage: pick<StartupPage>('projects', ['projects', 'studio', 'last', 'png', 'compatibility']),
  timeStyle: pick('relative', ['relative', 'exact']),
  clock: pick('auto', ['auto', '12', '24']),
  toastTime: pick('normal', ['short', 'normal', 'long']),
  toastPlace: pick('right', ['right', 'left', 'top']),
  versionMessage: text('Update {file}'),
  versionAsk: bool(true),
  codeChanges: bool(true),

  /* ---------------- appearance ---------------- */
  themeDark: text('everforest'),
  themeLight: text('everforest-light'),
  uiFont: pick('theme', ['theme', 'system', 'humanist', 'mono']),
  uiContrast: bool(false),
  uiMotion: bool(true),
  uiScrollbars: pick('thin', ['thin', 'normal', 'hidden']),
  uiFocusRings: bool(false),
  /** Words under the icons of every rail (ui/railLabels.ts) and beside those of the bottom bar (ui/barLabels.ts). */
  railLabels: bool(true),
  /** How close together everything is, on every page (ui/spacing). */
  spacing: pick('normal', ['slimmest', 'slimmer', 'slim', 'normal', 'roomy', 'roomiest']),
  /** Every header, in px; 0: as the Look has it (ui/headerHeight.ts). */
  headerHeight: num(0, 0, 72, 0, 26),

  /* ---------------- search and commands ---------------- */
  paletteSearchButton: bool(true),
  palettePlace: pick('upper', ['top', 'upper', 'middle']),
  paletteWidth: pick('normal', ['narrow', 'normal', 'wide']),
  paletteRows: num(9, 5, 16),
  paletteDense: bool(false),
  paletteHints: bool(true),
  paletteRecent: num(6, 0, 20),
  paletteThemePreview: bool(true),
  shortcutTips: bool(true),
  adjustBar: bool(true),
  paletteOtherProjects: bool(true),
  paletteLibrary: bool(true),
  paletteStudioFolder: bool(true),
  paletteMonaco: bool(true),
  paletteTextFiles: num(400, 20, 2000),

  /* ---------------- email editor ---------------- */
  canvasDevice: pick('last', ['last', 'desktop', 'tablet', 'mobile']),
  elementsView: pick<ElementsView>('compact', ['compact', 'pictures', 'shelf']),
  designRail: pick<RailEdge>('left', ['left', 'right', 'top', 'bottom']),
  canvasOutlines: bool(true),
  /** How images without a file are drawn (placeholder.ts). */
  placeholderStyle: pick<PlaceholderStyle>('landscape', PLACEHOLDER_STYLES),
  canvasCode: pick('last', ['last', 'open', 'closed']),
  canvasDesign: pick('last', ['last', 'open', 'closed']),
  projectAutoSaveMs: num(600, 200, 10000),
  projectWatch: bool(true),
  undoSteps: num(0, 0, 5000),
  pasteStyle: pick('clean', ['clean', 'plain']),
  newEmailWidth: num(600, 320, 900),
  newEmailStackAt: num(600, 320, 900),
  newEmailLang: text(''),
  newEmailPreheader: text(''),

  /* ---------------- code editor (Monaco: Studio and the .mah code view) ---------------- */
  editorFontFamily: text(''),
  editorFontSize: num(12, 10, 22),
  editorFontWeight: pick('normal', ['300', 'normal', '500', '600', 'bold']),
  editorLineHeight: num(1.55, 1.2, 2.4, 2),
  editorLetterSpacing: num(0, -1, 3, 1),
  editorLigatures: bool(false),
  editorTabSize: num(2, 1, 8),
  editorInsertSpaces: bool(true),
  editorDetectIndent: bool(true),
  editorWordWrap: bool(true),
  editorWrapIndent: pick('same', ['none', 'same', 'indent', 'deepIndent']),
  editorRuler: num(0, 0, 400),

  editorLineNumbers: pick<LineNumbersMode>('on', ['on', 'off', 'relative']),
  editorFolding: pick('mouseover', ['always', 'mouseover', 'never']),
  editorMinimap: bool(false),
  editorMinimapSide: pick('right', ['left', 'right']),
  editorWhitespace: pick<WhitespaceMode>('none', ['none', 'boundary', 'selection', 'all']),
  editorCurrentLine: pick('line', ['none', 'gutter', 'line', 'all']),
  editorIndentGuides: bool(true),
  editorBracketColors: bool(true),
  editorBracketGuides: pick('active', ['none', 'active', 'all']),
  editorColorSwatches: bool(true),
  editorUnicodeWarnings: bool(true),
  editorProblemsInline: pick('all', ['all', 'errors', 'off']),

  editorCursorStyle: pick('line', ['line', 'line-thin', 'block', 'block-outline', 'underline', 'underline-thin']),
  editorCursorBlink: pick('blink', ['blink', 'smooth', 'phase', 'expand', 'solid']),
  editorCursorSmooth: bool(false),
  editorCursorMargin: num(0, 0, 20),
  editorSmoothScroll: bool(false),
  editorScrollPastEnd: bool(false),
  editorWheelZoom: bool(false),
  editorScrollSpeed: num(1, 0.5, 4, 1),
  editorScrollbar: num(8, 4, 20),

  editorAutoClose: pick('languageDefined', ['always', 'languageDefined', 'beforeWhitespace', 'never']),
  editorAutoIndent: pick('full', ['none', 'keep', 'brackets', 'advanced', 'full']),
  editorSurround: bool(true),
  editorLinkedTags: bool(true),
  editorDragDrop: bool(true),
  editorCopyLine: bool(true),
  editorMultiCursor: pick('alt', ['alt', 'ctrlCmd']),
  editorFormatOnPaste: bool(false),

  editorSuggest: bool(true),
  editorSuggestDelay: num(10, 0, 2000),
  editorSuggestEnter: pick('on', ['on', 'smart', 'off']),
  editorSuggestTab: bool(false),
  editorSuggestWords: bool(true),
  editorSnippets: pick('inline', ['top', 'bottom', 'inline', 'none']),
  editorHover: bool(true),
  editorHoverDelay: num(300, 0, 3000),
  editorOccurrences: bool(true),
  editorSelectionMatches: bool(true),
  editorLinks: bool(true),
  editorFindFromSelection: bool(true),

  /* ---------------- Studio ---------------- */
  studioAutoSyncOnFocus: bool(true),
  studioAutoSaveMs: num(800, 0, 10000),
  studioFormatOnSave: bool(false),
  studioReopenLast: bool(true),
  studioMaxFiles: num(500, 50, 5000),
  studioMaxDepth: num(6, 1, 12),
  studioSkipFolders: text(''),
  studioPrefetchNeighbours: bool(true),
  studioClipWarningKb: num(102, 50, 500),
  /** The artwork at its foot (ui/footArt). */
  studioArt: pick<FootArtChoice>('off', ['off', ...ALL_ARTS.map((a) => a.id)]),

  /* ---------------- sending ---------------- */
  sendSubjectPrefix: text(''),
  sendFromName: text(''),
  sendReplyTo: text(''),
  sendTextPart: bool(true),
  sendRemember: bool(true),
  sendRecentMax: num(60, 5, 500),
  sendPauseMs: num(0, 0, 10000),
  sendAskOver: num(0, 0, 500),

  /* ---------------- export and .eml ---------------- */
  exportHeadingWidows: bool(true),
  exportUnusedCss: bool(true),
  exportOptimize: bool(false),
  exportEmptyMso: bool(true),
  exportLineBreaks: bool(true),
  exportLineLimit: num(500, 120, 998),
  exportEol: pick('lf', ['lf', 'crlf']),
  exportFileName: text('{name}'),
  exportDefaultFrom: text(''),
  exportDefaultTo: text(''),
  exportDefaultSubject: text(''),
  exportTextPart: bool(true),
  exportDraft: bool(false),
  exportBatchMinify: bool(true),

  /* ---------------- PNG fixer ---------------- */
  pngNudge: num(1, 1, 50),
  pngNudgeBig: num(10, 1, 200),
  pngTurn: pick('90', ['15', '45', '90']),
  pngKeepSources: bool(true),
};

type Widen<F> = F extends BoolField ? boolean : F extends NumField ? number : F extends EnumField<infer T> ? T : string;
export type PrefKey = keyof typeof PREF_FIELDS;
export type AppPreferences = { [K in PrefKey]: Widen<(typeof PREF_FIELDS)[K]> };

export const APP_PREFS_KEY = 'mahmail.app.prefs';
export const PREF_KEYS = Object.keys(PREF_FIELDS) as PrefKey[];

/** `value` as the field takes it (numbers held to their range), or null when it can't be. */
export function readField(field: PrefField, value: unknown): boolean | number | string | null {
  if (field.kind === 'bool') return typeof value === 'boolean' ? value : null;
  if (field.kind === 'enum') return typeof value === 'string' && field.values.indexOf(value) >= 0 ? value : null;
  if (field.kind === 'text') return typeof value === 'string' ? value.slice(0, 400) : null;
  if (value === '' || value === null || typeof value === 'boolean') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const p = Math.pow(10, field.digits);
  const min = field.low && n > 0 ? field.low : field.min;
  return Math.min(field.max, Math.max(min, Math.round(n * p) / p));
}

export const DEFAULT_APP_PREFERENCES = (): AppPreferences => {
  const out: Record<string, unknown> = {};
  PREF_KEYS.forEach((k) => (out[k] = PREF_FIELDS[k].def));
  return out as AppPreferences;
};

export const appPreferences = createPrefStore<AppPreferences>(APP_PREFS_KEY, DEFAULT_APP_PREFERENCES, (raw, base) => {
  const out: Record<string, unknown> = {};
  PREF_KEYS.forEach((k) => {
    const v = readField(PREF_FIELDS[k], raw[k]);
    out[k] = v === null ? base[k] : v;
  });
  return out as AppPreferences;
});

/** One preference, now. */
export const pref = <K extends PrefKey>(key: K): AppPreferences[K] => appPreferences.get()[key];

/** Calls `fn` when any of `keys` changes (not for the others). Returns its unsubscribe. */
export function onPref(keys: PrefKey[], fn: (p: AppPreferences) => void): () => void {
  let was = appPreferences.get();
  return appPreferences.subscribe((p) => {
    const changed = keys.some((k) => p[k] !== was[k]);
    was = p;
    if (changed) fn(p);
  });
}

export const DEFAULT_CODE_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

/** The code editors' font: what was typed, then the default stack. */
export const codeFont = (p: AppPreferences = appPreferences.get()) => {
  const own = p.editorFontFamily.replace(/[;{}<>]/g, '').trim();
  return own ? `${/[,"']/.test(own) ? own : `"${own}"`}, ${DEFAULT_CODE_FONT}` : DEFAULT_CODE_FONT;
};

/** The preferences as Monaco options, for every code editor in the app. */
export function monacoPrefsOptions(p: AppPreferences = appPreferences.get()) {
  return {
    fontFamily: codeFont(p),
    fontSize: p.editorFontSize,
    fontWeight: p.editorFontWeight,
    lineHeight: Math.round(p.editorFontSize * p.editorLineHeight),
    letterSpacing: p.editorLetterSpacing,
    fontLigatures: p.editorLigatures,
    tabSize: p.editorTabSize,
    insertSpaces: p.editorInsertSpaces,
    detectIndentation: p.editorDetectIndent,
    wordWrap: (p.editorWordWrap ? 'on' : 'off') as 'on' | 'off',
    wrappingIndent: p.editorWrapIndent,
    rulers: p.editorRuler ? [p.editorRuler] : [],

    lineNumbers: p.editorLineNumbers,
    folding: p.editorFolding !== 'never',
    showFoldingControls: p.editorFolding === 'always' ? 'always' : 'mouseover',
    minimap: { enabled: p.editorMinimap, side: p.editorMinimapSide },
    renderWhitespace: p.editorWhitespace,
    renderLineHighlight: p.editorCurrentLine,
    guides: {
      indentation: p.editorIndentGuides,
      bracketPairs: p.editorBracketGuides === 'none' ? false : p.editorBracketGuides === 'all' ? true : 'active',
      highlightActiveIndentation: p.editorIndentGuides,
    },
    bracketPairColorization: { enabled: p.editorBracketColors },
    colorDecorators: p.editorColorSwatches,
    unicodeHighlight: { ambiguousCharacters: p.editorUnicodeWarnings, invisibleCharacters: p.editorUnicodeWarnings },

    cursorStyle: p.editorCursorStyle,
    cursorBlinking: p.editorCursorBlink,
    cursorSmoothCaretAnimation: p.editorCursorSmooth ? 'on' : 'off',
    cursorSurroundingLines: p.editorCursorMargin,
    smoothScrolling: p.editorSmoothScroll,
    scrollBeyondLastLine: p.editorScrollPastEnd,
    mouseWheelZoom: p.editorWheelZoom,
    mouseWheelScrollSensitivity: p.editorScrollSpeed,
    scrollbar: { verticalScrollbarSize: p.editorScrollbar, horizontalScrollbarSize: p.editorScrollbar },

    autoClosingBrackets: p.editorAutoClose,
    autoClosingQuotes: p.editorAutoClose,
    autoIndent: p.editorAutoIndent,
    autoSurround: p.editorSurround ? 'languageDefined' : 'never',
    linkedEditing: p.editorLinkedTags,
    dragAndDrop: p.editorDragDrop,
    emptySelectionClipboard: p.editorCopyLine,
    multiCursorModifier: p.editorMultiCursor,
    formatOnPaste: p.editorFormatOnPaste,

    quickSuggestions: p.editorSuggest ? { other: true, comments: false, strings: true } : false,
    suggestOnTriggerCharacters: p.editorSuggest,
    quickSuggestionsDelay: p.editorSuggestDelay,
    acceptSuggestionOnEnter: p.editorSuggestEnter,
    tabCompletion: p.editorSuggestTab ? 'on' : 'off',
    wordBasedSuggestions: p.editorSuggestWords ? 'matchingDocuments' : 'off',
    snippetSuggestions: p.editorSnippets,
    hover: { enabled: p.editorHover, delay: p.editorHoverDelay },
    occurrencesHighlight: p.editorOccurrences ? 'singleFile' : 'off',
    selectionHighlight: p.editorSelectionMatches,
    links: p.editorLinks,
    find: { seedSearchStringFromSelection: p.editorFindFromSelection ? 'always' : 'never' },
  };
}
