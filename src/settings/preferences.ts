/**
 * Centralized application preferences (persisted in localStorage via `core/storage`).
 * Live-subscribed by Monaco code editors, Studio, Router, and Export defaults.
 */
import { createPrefStore } from '../core/storage';

export type StartupPage = 'studio' | 'projects';
export type LineNumbersMode = 'on' | 'off' | 'relative';
export type WhitespaceMode = 'none' | 'boundary' | 'selection' | 'all';

export interface AppPreferences {
  // General / Startup
  startupPage: StartupPage;
  // Code Editor (Monaco — shared by Studio & .mah Code Dock)
  editorFontSize: number;
  editorTabSize: 2 | 4;
  editorWordWrap: boolean;
  editorMinimap: boolean;
  editorLineNumbers: LineNumbersMode;
  editorWhitespace: WhitespaceMode;
  editorLigatures: boolean;
  // Studio & Previews
  studioAutoSyncOnFocus: boolean;
  studioAutoSaveMs: number;
  studioPrefetchNeighbours: boolean;
  studioClipWarningKb: number;
  // Export & EML defaults
  exportDefaultFrom: string;
  exportDefaultSubject: string;
  exportBatchMinify: boolean;
}

export const APP_PREFS_KEY = 'mahmail.app.prefs';

export const DEFAULT_APP_PREFERENCES = (): AppPreferences => ({
  startupPage: 'studio',
  editorFontSize: 12,
  editorTabSize: 2,
  editorWordWrap: true,
  editorMinimap: false,
  editorLineNumbers: 'on',
  editorWhitespace: 'none',
  editorLigatures: false,
  studioAutoSyncOnFocus: true,
  studioAutoSaveMs: 800,
  studioPrefetchNeighbours: true,
  studioClipWarningKb: 102,
  exportDefaultFrom: '',
  exportDefaultSubject: '',
  exportBatchMinify: true,
});

const clamp = (n: unknown, min: number, max: number, fallback: number) => {
  const num = Number(n);
  return Number.isFinite(num) ? Math.min(max, Math.max(min, Math.round(num))) : fallback;
};

const STARTUP_PAGES: StartupPage[] = ['studio', 'projects'];
const LINE_MODES: LineNumbersMode[] = ['on', 'off', 'relative'];
const WS_MODES: WhitespaceMode[] = ['none', 'boundary', 'selection', 'all'];

export const appPreferences = createPrefStore<AppPreferences>(
  APP_PREFS_KEY,
  DEFAULT_APP_PREFERENCES,
  (raw, base) => ({
    startupPage: STARTUP_PAGES.includes(raw.startupPage as StartupPage) ? (raw.startupPage as StartupPage) : base.startupPage,
    editorFontSize: clamp(raw.editorFontSize, 10, 22, base.editorFontSize),
    editorTabSize: raw.editorTabSize === 4 ? 4 : 2,
    editorWordWrap: typeof raw.editorWordWrap === 'boolean' ? raw.editorWordWrap : base.editorWordWrap,
    editorMinimap: typeof raw.editorMinimap === 'boolean' ? raw.editorMinimap : base.editorMinimap,
    editorLineNumbers: LINE_MODES.includes(raw.editorLineNumbers as LineNumbersMode)
      ? (raw.editorLineNumbers as LineNumbersMode)
      : base.editorLineNumbers,
    editorWhitespace: WS_MODES.includes(raw.editorWhitespace as WhitespaceMode)
      ? (raw.editorWhitespace as WhitespaceMode)
      : base.editorWhitespace,
    editorLigatures: typeof raw.editorLigatures === 'boolean' ? raw.editorLigatures : base.editorLigatures,
    studioAutoSyncOnFocus: typeof raw.studioAutoSyncOnFocus === 'boolean' ? raw.studioAutoSyncOnFocus : base.studioAutoSyncOnFocus,
    studioAutoSaveMs: clamp(raw.studioAutoSaveMs, 0, 10000, base.studioAutoSaveMs),
    studioPrefetchNeighbours: typeof raw.studioPrefetchNeighbours === 'boolean' ? raw.studioPrefetchNeighbours : base.studioPrefetchNeighbours,
    studioClipWarningKb: clamp(raw.studioClipWarningKb, 50, 500, base.studioClipWarningKb),
    exportDefaultFrom: typeof raw.exportDefaultFrom === 'string' ? raw.exportDefaultFrom : base.exportDefaultFrom,
    exportDefaultSubject: typeof raw.exportDefaultSubject === 'string' ? raw.exportDefaultSubject : base.exportDefaultSubject,
    exportBatchMinify: typeof raw.exportBatchMinify === 'boolean' ? raw.exportBatchMinify : base.exportBatchMinify,
  }),
);

/** Convert current `AppPreferences` into Monaco `IStandaloneEditorConstructionOptions` overrides. */
export function monacoPrefsOptions(p: AppPreferences = appPreferences.get()) {
  return {
    fontSize: p.editorFontSize,
    lineHeight: Math.round(p.editorFontSize * 1.55),
    tabSize: p.editorTabSize,
    wordWrap: (p.editorWordWrap ? 'on' : 'off') as 'on' | 'off',
    minimap: { enabled: p.editorMinimap },
    lineNumbers: p.editorLineNumbers,
    renderWhitespace: p.editorWhitespace,
    fontLigatures: p.editorLigatures,
  };
}
