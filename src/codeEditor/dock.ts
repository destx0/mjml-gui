import type { Editor } from 'grapesjs';
import { cmdCompatGuide } from '../core/contracts';
import { lazy } from '../core/lazy';
import { attachSplitter } from '../ui/splitter';
import { type CodeViewsHost, buildActivityButton } from '../ui/dock/codeBridge';
import { ensureUiStyles } from '../ui/styles';
import { arrangeTabs, tabsDots } from '../ui/tabs';
import { createBookmarks, Bookmarks } from './bookmarks';
import { createChangeMarks } from './changeMarks';
import type { RuleAt } from './classLinks';
import type { NameActionOptions } from './nameActions';
import type { CompletionContext } from './completions';
import { ensureEditorCss } from './editorCss';
import { addDockKeys } from './editorActions';
import { addEditorKeys, createEditorOps, EditorOps } from './editorOps';
import type { ComponentRef } from './componentLinks';
import { pace } from './pace';
import type { ErrorLensHandle } from './errorLens';
import { createProblemsButton } from './problemsButton';
import { closeProblemsList, isProblemsListOpen } from './problemsList';
import { createSections, Sections } from './sections';
import { createSpaceBack } from './spaceBack';
import type { Diagnostic, ValidationError } from './diagnostics';
import { createDockOwner } from './dockOwner';
import { DOCK_WIDTH_DEFAULT, DOCK_WIDTH_MIN, ICONS, div, iconButton, readStoredWidth, storeWidth, tabButton } from './dockParts';
import { isRuleOff } from '../compat/lintConfig';
import type { CompatEditorHandle } from '../compat/monaco';
import { onCompatSettings } from '../compat/settings';
import type { CompatIssue } from '../compat/diagnose';
import { ensureCompatStyles, issueCounts, openCompatPopover } from '../compat/ui';
import { appPreferences, monacoPrefsOptions } from '../settings/preferences';

export { DOCK_WIDTH_DEFAULT, DOCK_WIDTH_MIN, readStoredWidth };

type MonacoFeatures = typeof import('./monacoFeatures');
const loadMonacoFeatures = lazy(() => import('./monacoFeatures'));

export interface CodeDockLayoutState {
  open: boolean;
  width: number;
  side: 'left' | 'right';
}

export interface CodeDockDeps {
  /** What the source's completions know of the open project. */
  completions?: () => CompletionContext | Promise<CompletionContext>;
  loadMonaco: () => Promise<any>;
  /** Ctrl/⌘-click a component use (.mah) to open its file. */
  componentLinks?: { resolve(ref: ComponentRef): string | undefined; open(path: string): void };
  /** The project's files, by path: where a class's rule is. */
  files?: () => Record<string, string>;
  /** Every use of a component, prop or class, and renaming it (nameActions.ts). */
  names?: Omit<NameActionOptions, 'open'>;
  /** The source of truth from the canvas (`cmdGetSource`). */
  readSource: () => string;
  /** Compile the source. Used for the HTML tab + Apply validation. */
  /** There are edits that aren't applied, or none any more (`unapplied`). */
  onEdits?: () => void;
  compile: (src: string) => { html: string; errors: any[] } | Promise<{ html: string; errors: any[] }>;
  /** The document on the canvas (`MahDocState.doc`); null when none is. */
  openDoc?: () => string | null;
  /** Write the source back to the canvas; `doc` is the document it was read from. */
  writeSource: (src: string, doc: string | null) => void;
  /** Where to append the dock. Defaults to the `.gjs-editor` element. */
  mountTo?: () => HTMLElement | null;
  /**
   * The dock opened, closed or was resized. Return the width actually
   * granted (the layout may clamp it so the canvas keeps its minimum).
   */
  onLayout?: (state: CodeDockLayoutState) => number | void;
  /** Largest width the dock may take right now. */
  maxWidth?: () => number;
  /** ✕ clicked. Should stop the dock command (keeps the toolbar button in sync). */
  onCloseRequest?: () => void;
  /** Open the code the host's way (a view button while it is closed). */
  onOpenRequest?: () => void;
  /** What breaks in the whole email (null: nothing open yet); without it, the open file's own. */
  emailIssues?: () => CompatIssue[] | null;
  /** The fullscreen button was pressed. Default: the dock toggles itself. */
  onFullscreenRequest?: (on: boolean) => void;
  /** Fullscreen toggled. Default: the dock covers the editor below the top bar. */
  onFullscreen?: (on: boolean) => void;
  /** The user moved the source cursor (click / arrows) — `offset` into the source. */
  onCursorOffset?: (offset: number) => void;
  /** The source text was (re)loaded or the editor became ready: re-apply highlights. */
  onContentReset?: () => void;
  /**
   * Live validation while typing (Error Lens). Line numbers must match the
   * given source. Without it, `compile`'s errors are used.
   */
  validate?: (src: string) => ValidationError[] | Promise<ValidationError[]>;
  /** Canonical formatting of the source. */
  format: (src: string) => string;
  /** External dock host for standalone side views (Files, Layers, Search, Changes, Graph). */
  viewsHost?: CodeViewsHost;
}

/** The open project, as the code view needs it (the workspace gives it: `setProject`). */
export interface CodeProject {
  /** The open file's key; null when none is. */
  current: () => string | null;
  /** Every file that can have bookmarks. */
  files: () => Array<{ key: string; name: string }>;
  /** Bookmarks as kept, and keeping them. */
  loadPins: (byKey: Bookmarks['byKey']) => void;
  savePins: (byKey: Bookmarks['byKey']) => void;
  /** Open a file at a line. */
  open: (key: string, line: number) => void;
  /** What the last version has of a changed file (null: nothing to mark), and its diff. */
  lastVersion?: (key: string) => Promise<string | null>;
  showChanges?: (key: string) => void;
  /** Open a stylesheet at a rule. */
  openRule: (at: RuleAt) => void;
  /** Open a file with a part of it selected. */
  reveal: (path: string, start: number, end: number) => void;
}

export interface CodeDockOptions {
  width?: number;
  side?: 'left' | 'right';
  /**
   * Tag-pair colorizer: same tag name always gets the same color, so a
   * matching `<box> … </box>` pair is easy to spot.
   * @default true
   */
  tagColorizer?: boolean;
}

export interface ApplyResult {
  applied: boolean;
  errors: any[];
  /** Apply was refused because the canvas changed under unsaved edits. */
  conflict?: boolean;
  /** Apply was refused because another email is open now: the code is kept for its own. */
  moved?: boolean;
}

export interface StylesheetDiagnostic {
  level: 'error' | 'warning';
  message: string;
  line?: number;
  col?: number;
}

export interface OpenStylesheetInfo {
  path: string;
  scope: 'project' | 'library';
}

export interface StylesheetEditorTarget {
  /** Project-relative path, e.g. `styles/system.scss`. */
  path: string;
  /** Project stylesheet vs. shared library global stylesheet. */
  scope: 'project' | 'library';
  /** True when a project stylesheet overrides a shared library stylesheet of the same path. */
  overridesLibrary?: boolean;
  /** Initial text content. */
  content: string;
  /** Show and select this part of it. */
  at?: { start: number; end: number };
  /** Live Sass/CSS validation. */
  validate: (text: string) => Promise<StylesheetDiagnostic[]>;
  /** Persist changes; returns true if saved, false if canceled. */
  save: (text: string, diagnostics: StylesheetDiagnostic[]) => Promise<boolean>;
  /** Optional: copy a shared library stylesheet into the current project's `styles/`. */
  onOverrideInProject?: () => Promise<void>;
}

export interface CodeDockHandle {
  el: HTMLElement;
  /** Source / HTML switch and actions (a host may move it into its own header). */
  toolbar: HTMLElement;
  /** Bottom bar: sidebar views, file status, problems (a host may move it into its own status bar). */
  statusBar: HTMLElement;
  isFullscreen: () => boolean;
  setFullscreen: (on: boolean) => void;
  /** Put the cursor in the open tab's editor. */
  focus: () => void;
  /** Take back the space just typed (Space was held for a shortcut). */
  dropSpace: () => void;
  /** The source or the open stylesheet has edits that aren't applied. */
  hasEdits: () => boolean;
  /**
   * What the email on the canvas doesn't have yet: null when nothing, undefined
   * when the code here is another email's.
   */
  unapplied: () => { errors: number } | null | undefined;
  isOpen: () => boolean;
  open: () => void;
  close: () => void;
  toggle: () => boolean;
  refresh: () => void;
  /** Validate and write to the canvas. `force` overwrites a canvas that changed meanwhile. */
  apply: (opts?: { force?: boolean }) => Promise<ApplyResult>;
  isDirty: () => boolean;
  /** Canvas changed while the dock held unsaved edits. */
  hasConflict: () => boolean;
  /** Tell the dock the canvas may have changed (debounced by the caller). */
  notifyCanvasChanged: () => void;
  /** The code of what is on the canvas now; unapplied code of the same email stays. */
  follow: () => void;
  /** A file got another name (documents as in `openDoc`). */
  renameDoc: (from: string, to: string) => void;
  /** The project's files or last version are other ones: the changed lines are marked again. */
  refreshChanges: () => void;
  getSource: () => string;
  setSource: (value: string) => void;
  getWidth: () => number;
  setWidth: (px: number) => number;
  isColorizerEnabled: () => boolean;
  setColorizerEnabled: (on: boolean) => void;
  /**
   * Highlight a source range (the selected component's source) — `null` clears.
   * `reveal` scrolls it into view when it's off-screen.
   */
  highlightRange: (range: { start: number; end: number; openEnd?: number } | null, opts?: { reveal?: boolean }) => void;
  /** Open a stylesheet (`.scss`/`.sass`/`.css`) directly in Monaco inside the code dock. */
  openStylesheet: (target: StylesheetEditorTarget) => void;
  /** Close the open stylesheet tab and return to the email/component source. */
  closeStylesheet: () => void;
  /** The project's files changed: a stylesheet open here without edits shows its new text. */
  rereadStylesheet: (read: (path: string, scope: OpenStylesheetInfo['scope']) => Promise<string>) => Promise<void>;
  /** Open a place in any of the project's files. */
  openPlace: (path: string, start: number, end: number) => void;
  /** Currently active stylesheet tab info (when on the stylesheet tab), or null. */
  getOpenStylesheet: () => OpenStylesheetInfo | null;
  /** Mount a collapsible file tree sidebar inside the code dock (one "Files" view). */
  mountSidebar: (sidebarEl: HTMLElement | null) => void;
  /**
   * Sidebar views (Files, Changes, Graph…), switched from the activity bar
   * at the bottom of the dock. Clicking the open view again hides the sidebar.
   */
  mountViews: (views: CodeDockView[]) => void;
  /** Small count next to a view's name in the activity bar (`null` hides it). */
  setViewBadge: (id: string, badge: string | number | null) => void;
  /** The sidebar view on screen, or null when the sidebar is hidden. */
  getView: () => string | null;
  /** That view is on screen (with the app's docks, several can be, the code open or not). */
  isViewShown: (id: string) => boolean;
  /** Show a sidebar view (`null` hides the sidebar). */
  setView: (id: string | null) => void;
  isSidebarOpen: () => boolean;
  setSidebarOpen: (on: boolean) => void;
  /** Name of the source tab (e.g. the open file, `Welcome.mah`); null = `.mah`. */
  setSourceLabel: (label: string | null) => void;
  /** Switch to the source or the HTML output tab. */
  showTab: (tab: 'source' | 'html') => void;
  /** The tab on screen: the source, its HTML output or a stylesheet. */
  getActiveTab: () => 'source' | 'html' | 'style';
  /** Tidy the open tab. */
  format: () => void;
  /** The list of problems in the source. */
  showProblems: () => void;
  /** The project whose files these are (null: none open). */
  setProject: (project: CodeProject | null) => void;
  /** The source, as an editor (what is under the cursor, going to a place, edits as one undo step). */
  code: EditorOps;
  /** The source's sections: the Layers view (`sections.panel.el`), marking and stepping. */
  sections: Sections;
  bookmarks: Bookmarks;
  /** Re-measure Monaco editors after a dock move or resize. */
  layout: () => void;
  /** Counts the email's compatibility again. */
  paintCompat: () => void;
  destroy: () => void;
}

export interface CodeDockView {
  id: string;
  label: string;
  /** Inline SVG markup for the activity bar button. */
  icon: string;
  el: HTMLElement;
  /** Tooltip; defaults to the label. */
  title?: string;
  /** The view was shown (lazy loading). */
  onShow?: () => void;
}

/** Fired with the active tab (`source` | `html` | `style`) whenever it changes. */
export const evCodeTab = 'mjml:code:tab';

const SIDEBAR_OPEN_KEY = 'mjml-code-sidebar-open';
const SIDEBAR_VIEW_KEY = 'mjml-code-sidebar-view';
const SIDEBAR_WIDTH_KEY = 'mjml-code-sidebar-width';
const SIDEBAR_DEFAULT_W = 232;
const SIDEBAR_MIN_W = 160;
const SIDEBAR_MAX_W = 420;

const isMac = () => /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');

/**
 * Docked Monaco code view.
 * Source tab is editable + Apply-gated; HTML tab is read-only.
 * Falls back to plain textareas when Monaco (CDN) fails to load,
 * so Apply/Refresh keep working offline and in jsdom tests.
 */
export function createCodeDock(editor: Editor, opts: CodeDockOptions = {}, deps: CodeDockDeps): CodeDockHandle {
  const fmt = (src: string) => deps.format(src);
  ensureEditorCss();
  /** What the source tab is called. */
  const srcName = () => '.mah';
  ensureUiStyles();
  // Its counter is in the bottom bar before the code was ever open.
  ensureCompatStyles();
  const side = opts.side ?? 'left';
  let refreshSeq = 0;
  let currentWidth = opts.width ?? readStoredWidth() ?? DOCK_WIDTH_DEFAULT;
  const mountParent =
    deps.mountTo?.() ??
    ((editor as any).getEl?.() as HTMLElement | undefined) ??
    (editor.getContainer() as HTMLElement | undefined) ??
    document.body;

  // Chrome — gjs-one-bg/gjs-two-color are the themed GrapesJS panel classes,
  // so the dock follows the editor theme automatically.
  const el = div(`mjml-code-dock mjml-code-dock--${side} gjs-one-bg gjs-two-color`);

  const grip = div('mjml-code-dock-resize');
  el.appendChild(grip);

  const toolbar = div('mjml-dock-bar gjs-one-bg');
  const sourceTab = tabButton('.mah');
  const htmlTab = tabButton('HTML');
  const styleTabWrap = div('mjml-dock-style-tab');
  styleTabWrap.hidden = true;
  const styleTab = tabButton('');
  const styleTabClose = document.createElement('button');
  styleTabClose.type = 'button';
  styleTabClose.className = 'mjml-dock-tab-close';
  styleTabClose.title = 'Close stylesheet';
  styleTabClose.setAttribute('aria-label', 'Close stylesheet');
  styleTabClose.textContent = '×';
  styleTabWrap.append(styleTab, styleTabClose);
  const refreshBtn = iconButton('refresh', 'Reload from canvas');
  const formatBtn = iconButton('format', 'Format document');
  const copyBtn = iconButton('copy', 'Copy HTML to clipboard');
  const fullBtn = iconButton('fullscreen', 'Fullscreen code');
  const closeBtn = iconButton('close', `Close code view (${isMac() ? '⌘' : 'Ctrl'}+\`)`);
  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.className = 'gjs-btn-prim mjml-dock-apply';
  applyBtn.textContent = 'Apply';
  const paintApplyTitle = () => (applyBtn.title = `Validate ${srcName()} and apply to canvas (${isMac() ? '⌘' : 'Ctrl'}+S)`);
  paintApplyTitle();
  // In a narrow panel the tabs scroll: the buttons after them stay in it.
  const tabs = div('mjml-dock-tabs');
  tabs.append(sourceTab, htmlTab, styleTabWrap);
  toolbar.append(
    tabs,
    div('mjml-dock-spacer'),
    refreshBtn,
    formatBtn,
    copyBtn,
    applyBtn,
    div('mjml-dock-sep'),
    fullBtn,
    closeBtn,
  );
  el.appendChild(toolbar);

  const main = div('mjml-dock-main');
  const sidebarHost = div('mjml-dock-sidebar');
  sidebarHost.hidden = true;
  const sidebarGrip = div('mjml-dock-sidebar-resize');
  sidebarGrip.hidden = true;
  const editorCol = div('mjml-dock-editor');

  // Validation errors — $colorRed-tinted, like a native validation warning.
  const banner = div('mjml-dock-banner mjml-dock-banner--error');
  editorCol.appendChild(banner);

  // Canvas changed while the editor holds unsaved edits.
  const conflictBar = div('mjml-dock-banner mjml-dock-banner--warn');
  const conflictText = document.createElement('span');
  conflictText.textContent = 'The canvas changed since you started editing.';
  const reloadBtn = document.createElement('button');
  reloadBtn.type = 'button';
  reloadBtn.className = 'gjs-btn-prim';
  reloadBtn.textContent = 'Reload';
  reloadBtn.title = 'Discard your code edits and load the canvas';
  const overwriteBtn = document.createElement('button');
  overwriteBtn.type = 'button';
  overwriteBtn.className = 'gjs-btn-prim';
  overwriteBtn.textContent = 'Overwrite canvas';
  overwriteBtn.title = 'Apply your code, replacing the canvas changes';
  conflictBar.append(conflictText, reloadBtn, overwriteBtn);
  editorCol.appendChild(conflictBar);

  // Shared library / project override notice when editing a stylesheet.
  const styleBanner = div('mjml-dock-banner mjml-dock-banner--style');
  const styleBannerText = document.createElement('span');
  const styleOverrideBtn = document.createElement('button');
  styleOverrideBtn.type = 'button';
  styleOverrideBtn.className = 'mjml-dock-banner-btn';
  styleOverrideBtn.textContent = 'Override in project';
  styleOverrideBtn.title = 'Copy this stylesheet into the current project’s styles/ folder so edits only affect this project';
  styleOverrideBtn.hidden = true;
  styleBanner.append(styleBannerText, styleOverrideBtn);
  editorCol.appendChild(styleBanner);

  const body = div('mjml-dock-body');
  const monacoSourceEl = div('mjml-dock-monaco');
  const monacoHtmlEl = div('mjml-dock-monaco');
  const monacoStyleEl = div('mjml-dock-monaco');
  const fallbackSource = document.createElement('textarea');
  fallbackSource.setAttribute('aria-label', '.mah source');
  fallbackSource.spellcheck = false;
  const fallbackHtml = document.createElement('textarea');
  fallbackHtml.setAttribute('aria-label', 'HTML output (read-only)');
  fallbackHtml.readOnly = true;
  const fallbackStyle = document.createElement('textarea');
  fallbackStyle.setAttribute('aria-label', 'Stylesheet source');
  fallbackStyle.spellcheck = false;
  body.append(monacoSourceEl, monacoHtmlEl, monacoStyleEl, fallbackSource, fallbackHtml, fallbackStyle);
  editorCol.appendChild(body);

  // Bottom bar: the sidebar views on the left (activity bar), the file's
  // status on the right. One row for both.
  const status = div('mjml-dock-status gjs-one-bg');
  const activity = div('mjml-dock-activity');
  activity.setAttribute('role', 'toolbar');
  activity.setAttribute('aria-label', 'Code sidebar');
  activity.hidden = true;
  const statusText = document.createElement('span');
  statusText.className = 'mjml-dock-status-text';
  const statusHint = document.createElement('span');
  // Compatibility: issue counts; click for inbox filters and the list.
  const compatBtn = document.createElement('button');
  compatBtn.type = 'button';
  compatBtn.className = 'mjml-dock-compat';
  compatBtn.title = 'Compatibility: what breaks in which inbox. Click for filters.';
  compatBtn.hidden = true;
  // Error Lens totals (.mah + CSS); click opens the list (F8: the next one).
  const problems = createProblemsButton({
    lens: () => lens,
    monaco: () => monaco,
    focusCode: () => sourceEditor?.focus?.(),
    before: () => {
      activeTab = 'source';
      paintTabs();
      paintCompat();
    },
  });
  const problemsBtn = problems.el;
  status.append(activity, div('mjml-dock-spacer'), statusText, statusHint, problemsBtn, compatBtn);

  main.append(sidebarHost, sidebarGrip, editorCol);
  el.append(main, status);

  let monaco: any = null;
  let sourceEditor: any = null;
  let htmlEditor: any = null;
  let styleEditor: any = null;
  let monacoReady = false;
  let useFallback = false;
  let activeTab: 'source' | 'html' | 'style' = 'source';
  let styleTarget: StylesheetEditorTarget | null = null;
  let styleLastSaved = '';
  let styleDiags: StylesheetDiagnostic[] = [];
  let styleCheckTimer: ReturnType<typeof setTimeout> | null = null;
  let styleCheckSeq = 0;
  const stored = (key: string) => {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const store = (key: string, value: string | null) => {
    try {
      value === null ? globalThis.localStorage?.removeItem(key) : globalThis.localStorage?.setItem(key, value);
    } catch {
      // storage unavailable
    }
  };
  let arranged: ReturnType<typeof arrangeTabs> | undefined;
  let views: (CodeDockView & { btn: HTMLButtonElement; badge: HTMLElement; shown: boolean })[] = [];
  let sidebarOpen = stored(SIDEBAR_OPEN_KEY) !== '0';
  let currentView = stored(SIDEBAR_VIEW_KEY) || 'files';
  let sourceLabel: string | null = null;
  let sidebarWidth = (() => {
    const parsed = parseInt(stored(SIDEBAR_WIDTH_KEY) || '', 10);
    return Number.isFinite(parsed) && parsed >= SIDEBAR_MIN_W && parsed <= SIDEBAR_MAX_W ? parsed : SIDEBAR_DEFAULT_W;
  })();
  sidebarHost.style.width = `${sidebarWidth}px`;
  let lastApplied = '';
  /** Formatted canvas source at the last refresh/apply — detects real canvas edits. */
  let canvasSnapshot = '';
  let conflict = false;
  let open = false;
  let destroyed = false;
  let colorizerEnabled = opts.tagColorizer ?? true;
  let disposeColorizer: (() => void) | null = null;
  let disposeVm: (() => void) | null = null;
  let disposeLinks: (() => void) | null = null;
  let disposeClassLinks: (() => void) | null = null;
  let disposeNames: (() => void) | null = null;
  let selDecorations: string[] = [];
  let themeObserver: MutationObserver | null = null;
  let compat: CompatEditorHandle | null = null;
  let lens: ErrorLensHandle | null = null;
  /** The stylesheet tab has its own checks. */
  let styleCompat: CompatEditorHandle | null = null;
  let styleLens: { dispose: () => void } | null = null;
  const shownCompat = () => (activeTab === 'style' && styleTarget ? styleCompat : compat);
  /** The whole email's (its components too) when the host knows them; else this file's. */
  const compatIssues = () => deps.emailIssues?.() ?? shownCompat()?.issues() ?? null;
  const paintCompat = () => {
    const found = compatIssues();
    compatBtn.replaceChildren(issueCounts(found ?? []));
    compatBtn.hidden = !found;
  };
  const offCompatSettings = onCompatSettings(paintCompat);
  let mf: MonacoFeatures | null = null;
  const monacoTheme = () => mf!.monacoThemeName();

  const toggleOn = (node: HTMLElement, on: boolean) => node.classList[on ? 'add' : 'remove']('is-on');

  const closeCode = () => closeBtn.click();
  const activeEditor = () => (activeTab === 'style' ? styleEditor : activeTab === 'source' ? sourceEditor : htmlEditor);

  const spaceBack = createSpaceBack();

  let fullscreen = false;
  const setFullscreen = (on: boolean) => {
    if (on === fullscreen) return;
    fullscreen = on;
    if (deps.onFullscreen) deps.onFullscreen(on);
    else el.classList.toggle('is-fullscreen', on);
    const label = on ? 'Exit fullscreen' : 'Fullscreen code';
    fullBtn.title = label;
    fullBtn.setAttribute('aria-label', label);
    fullBtn.setAttribute('aria-pressed', String(on));
    fullBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[on ? 'fullscreen-exit' : 'fullscreen']}"/></svg>`;
    layoutEditors();
  };

  const layoutEditors = () => {
    try {
      sourceEditor?.layout?.();
      htmlEditor?.layout?.();
      styleEditor?.layout?.();
    } catch {
      // layout before visible — harmless
    }
  };

  const emitStylesheetState = () => {
    try {
      (editor as any).trigger?.(evCodeTab, activeTab);
      (editor as any).trigger?.('mjml:code:stylesheet', activeTab === 'style' && styleTarget ? { path: styleTarget.path, scope: styleTarget.scope } : null);
    } catch {
      // headless stub editor in tests
    }
  };

  const getStyleText = () => {
    if (styleEditor) {
      try {
        return styleEditor.getValue() ?? '';
      } catch {
        // fall through to textarea
      }
    }
    return fallbackStyle.value;
  };

  const isStyleDirty = () => !!styleTarget && getStyleText() !== styleLastSaved;

  const styleLangFor = (path: string) => (/\.css$/i.test(path) ? 'css' : 'scss');

  const setStyleMarkers = (diags: StylesheetDiagnostic[]) => {
    try {
      if (!monaco || !styleEditor) return;
      const model = styleEditor.getModel?.();
      if (!model) return;
      const markers = diags.map((d) => ({
        severity: d.level === 'error' ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
        message: d.message,
        startLineNumber: d.line ?? 1,
        startColumn: d.col ?? 1,
        endLineNumber: d.line ?? 1,
        endColumn: 1000,
      }));
      monaco.editor.setModelMarkers(model, 'mah-style', markers);
    } catch {
      // best-effort
    }
  };

  let styleCheckCost = 0;
  /** Unknown properties, bad colors… (the compiler doesn't mind those). */
  const lintStyle = async (mine: number) => {
    const model = styleEditor?.getModel?.();
    const lint = model && mf?.cssLinter(monaco, model.getLanguageId() === 'css' ? 'css' : 'scss');
    if (!lint) return;
    try {
      const found = await lint(model);
      if (!destroyed && mine === styleCheckSeq) monaco.editor.setModelMarkers(model, 'mah-style-css', found);
    } catch {
      // the linter didn't load: the compiler still checks
    }
  };

  const runStyleCheck = async (): Promise<StylesheetDiagnostic[]> => {
    if (!styleTarget) return [];
    const mine = ++styleCheckSeq;
    const text = getStyleText();
    void lintStyle(mine);
    const started = performance.now();
    try {
      const diags = await styleTarget.validate(text);
      styleCheckCost = performance.now() - started;
      if (destroyed || mine !== styleCheckSeq) return diags;
      styleDiags = diags;
      setStyleMarkers(diags);
      tellEdits();
      if (activeTab === 'style') paintStatus();
      return diags;
    } catch (err: any) {
      if (destroyed || mine !== styleCheckSeq) return [];
      const fallback: StylesheetDiagnostic[] = [{ level: 'error', message: String(err?.message || err) }];
      styleDiags = fallback;
      setStyleMarkers(fallback);
      if (activeTab === 'style') paintStatus();
      return fallback;
    }
  };

  const scheduleStyleCheck = () => {
    styleCheckTimer && clearTimeout(styleCheckTimer);
    styleCheckTimer = setTimeout(() => {
      styleCheckTimer = null;
      runStyleCheck();
    }, pace(styleCheckCost, 120, 400));
  };

  const ensureStyleEditor = () => {
    if (!monaco || !monacoReady || styleEditor || !styleTarget) return;
    try {
      styleEditor = monaco.editor.create(monacoStyleEl, {
        value: fallbackStyle.value,
        language: styleLangFor(styleTarget.path),
        theme: monacoTheme(),
        ...monacoPrefsOptions(),
        trimAutoWhitespace: true,
        automaticLayout: true,
        fixedOverflowWidgets: true,
        glyphMargin: true,
        stickyScroll: { enabled: false },
        renderValidationDecorations: 'on',
      });
      spaceBack.watch(styleEditor);
      styleEditor.onDidChangeModelContent?.(() => {
        if (!styleTarget) return;
        fallbackStyle.value = styleEditor.getValue() ?? '';
        paintTabs();
        paintStatus();
        scheduleStyleCheck();
      });
      addDockKeys(monaco, styleEditor, { close: closeCode, save: () => void saveActiveStylesheet(), format: () => handle.format() });
    } catch {
      styleEditor = null;
      return;
    }
    try {
      styleLens = mf!.attachLineLens(monaco, styleEditor, { keep: (m) => mf!.keepCssMessage(m.message) });
      styleCompat = mf!.attachCompat(editor, monaco, styleEditor, { format: () => 'stylesheet', onUpdate: paintCompat });
    } catch {
      // checks are optional
    }
  };

  const syncStyleEditorContent = (path: string, value: string) => {
    fallbackStyle.value = value;
    fallbackStyle.setAttribute('aria-label', path);
    ensureStyleEditor();
    if (monaco && styleEditor) {
      try {
        const model = styleEditor.getModel?.();
        model && monaco.editor.setModelLanguage?.(model, styleLangFor(path));
        styleEditor.setValue?.(value);
        styleEditor.setScrollTop?.(0);
      } catch {
        // best-effort
      }
    }
  };

  /** A place to show in the stylesheet, once its editor is there. */
  let stylePlace: StylesheetEditorTarget['at'] | null = null;
  const showStylePlace = () => {
    if (!stylePlace) return;
    const { start, end } = stylePlace;
    const model = styleEditor?.getModel?.();
    if (!monaco || !model) return fallbackStyle.setSelectionRange(start, end);
    stylePlace = null;
    const a = model.getPositionAt(start);
    const b = model.getPositionAt(end);
    const range = new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column);
    styleEditor.setSelection(range);
    styleEditor.revealRangeInCenter(range);
  };

  const paintStyleBanner = () => {
    if (activeTab !== 'style' || !styleTarget) {
      toggleOn(styleBanner, false);
      styleBanner.classList.remove('mjml-dock-banner--global', 'mjml-dock-banner--override');
      styleOverrideBtn.hidden = true;
      return;
    }
    if (styleTarget.scope === 'library') {
      styleBannerText.textContent = 'Shared library style system — saving updates all projects using this stylesheet.';
      styleBanner.classList.add('mjml-dock-banner--global');
      styleBanner.classList.remove('mjml-dock-banner--override');
      styleOverrideBtn.hidden = !styleTarget.onOverrideInProject;
      toggleOn(styleBanner, true);
    } else if (styleTarget.overridesLibrary) {
      styleBannerText.textContent = `Project override — overrides the shared library’s ${styleTarget.path} for this project only.`;
      styleBanner.classList.add('mjml-dock-banner--override');
      styleBanner.classList.remove('mjml-dock-banner--global');
      styleOverrideBtn.hidden = true;
      toggleOn(styleBanner, true);
    } else {
      toggleOn(styleBanner, false);
      styleBanner.classList.remove('mjml-dock-banner--global', 'mjml-dock-banner--override');
      styleOverrideBtn.hidden = true;
    }
  };

  const notice = (text: string, level: '' | 'ok' | 'error' = '') => {
    statusText.textContent = text;
    statusText.className = level === 'error' ? 'is-error' : '';
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => paintStatus(), 4000);
  };
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  const ops = createEditorOps({
    get monaco() {
      return monaco;
    },
    get editor() {
      return sourceEditor;
    },
    area: fallbackSource,
    get text() {
      return handle.getSource();
    },
    edited: () => fallbackSource.dispatchEvent(new Event('input')),
  });
  let project: CodeProject | null = null;
  const showSource = () => {
    if (activeTab !== 'source') sourceTab.click();
  };
  const sections = createSections({
    code: () => ops,
    active: () => !!project?.current() && !!handle.getSource().trim(),
    editable: () => {
      if (!open) deps.onOpenRequest ? deps.onOpenRequest() : handle.open();
      showSource();
    },
    reveal: (n) => {
      // The code is closed: its place on the canvas.
      if (!open) return deps.onCursorOffset?.(n.headStart);
      showSource();
      ops.revealOffset(n.headStart, n.headEnd);
    },
    shown: () => handle.isViewShown('layers'),
    catchUp: () => open || handle.follow(),
    say: notice,
  });
  const fileOpen = () => project?.current() ?? null;
  const bookmarks = createBookmarks({
    code: () => ops,
    outlineEl: sections.panel.el,
    current: () => {
      const key = fileOpen();
      return key ? { key, text: handle.getSource() } : null;
    },
    files: () => project?.files() ?? [],
    changed: () => project?.savePins(bookmarks.byKey),
    open: (key, line) => project?.open(key, line),
    say: notice,
  });
  const changes = createChangeMarks({
    code: () => ops,
    current: fileOpen,
    base: async (key) => (await project?.lastVersion?.(key)) ?? null,
    show: (key) => project?.showChanges?.(key),
  });
  /** Another file, or the same one read again: its bookmarks and sections. */
  const sourceReplaced = () => {
    bookmarks.byKey.clear();
    project?.loadPins(bookmarks.byKey);
    bookmarks.apply();
    bookmarks.paint();
    changes.reset();
    sections.refreshSoon();
    sections.resetSticky();
  };

  /** The sidebar view on screen: the chosen one (the first when it's gone), or none. */
  const shownView = () => (sidebarOpen && views.length ? views.find((v) => v.id === currentView) ?? views[0] : null);
  let lastShown: string | null = null;
  const paintSidebar = () => {
    const active = shownView();
    sidebarHost.hidden = !active;
    sidebarGrip.hidden = !active;
    if (!deps.viewsHost) activity.hidden = !views.length;
    views.forEach((v) => {
      v.el.hidden = v !== active;
      const on = open && v === active;
      toggleOn(v.btn, on);
      v.btn.setAttribute('aria-pressed', String(on));
      v.btn.title = on ? `Hide ${v.label}` : v.title || v.label;
    });
    arranged?.paint();
    // With the code closed nothing is on screen yet: it is shown when that opens.
    const now = (open && active?.id) || null;
    if (now !== lastShown) {
      lastShown = now;
      now && active?.onShow?.();
    }
    layoutEditors();
  };

  const saveActiveStylesheet = async () => {
    if (!styleTarget) return false;
    const text = getStyleText();
    const diags = await runStyleCheck();
    const saved = await styleTarget.save(text, diags);
    if (!saved) return false;
    styleLastSaved = text;
    paintTabs();
    paintStatus();
    return true;
  };

  const applyColorizerState = () => {
    disposeColorizer?.();
    disposeColorizer = null;
    if (colorizerEnabled && monaco && sourceEditor && monacoReady && !useFallback) {
      try {
        disposeColorizer = mf!.enableTagColorizer(monaco, sourceEditor);
      } catch {
        disposeColorizer = null;
      }
    }
  };

  /** Errors the last Apply stopped at (without the lens, nothing else counts them). */
  let blocked = 0;
  let toldEdits = '';
  /** Tells the host when there are edits to apply, or none any more. */
  const tellEdits = () => {
    const now = JSON.stringify(handle.unapplied() ?? null);
    if (now === toldEdits) return;
    toldEdits = now;
    deps.onEdits?.();
  };

  const paintTabs = () => {
    const showSource = activeTab === 'source';
    const showHtml = activeTab === 'html';
    const showStyle = activeTab === 'style' && !!styleTarget;
    const dirty = handle.isDirty();
    const styleDirty = isStyleDirty();
    sourceTab.classList[showSource ? 'add' : 'remove']('is-active');
    htmlTab.classList[showHtml ? 'add' : 'remove']('is-active');
    styleTabWrap.hidden = !styleTarget;
    styleTab.classList[showStyle ? 'add' : 'remove']('is-active');
    styleTabWrap.classList[showStyle ? 'add' : 'remove']('is-active');
    showStyle && styleTabWrap.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    if (styleTarget) {
      const leaf = styleTarget.path.slice(styleTarget.path.lastIndexOf('/') + 1);
      const prefix = styleTarget.scope === 'library' ? 'Library · ' : '';
      styleTab.textContent = `${prefix}${leaf}${styleDirty ? ' ●' : ''}`;
      styleTab.title = styleTarget.scope === 'library' ? `Shared library: ${styleTarget.path} (affects all projects)` : styleTarget.path;
    }
    sourceTab.textContent = `${sourceLabel || srcName()}${dirty ? ' ●' : ''}`;
    sourceTab.title = sourceLabel ? `${sourceLabel} (source)` : '';
    fallbackSource.setAttribute('aria-label', `${srcName()} source`);
    toggleOn(monacoSourceEl, monacoReady && !useFallback && showSource);
    toggleOn(monacoHtmlEl, monacoReady && !useFallback && showHtml);
    toggleOn(monacoStyleEl, monacoReady && !useFallback && showStyle && !!styleEditor);
    toggleOn(fallbackSource, useFallback && showSource);
    toggleOn(fallbackHtml, useFallback && showHtml);
    toggleOn(fallbackStyle, (!monacoReady || useFallback || !styleEditor) && showStyle);
    copyBtn.hidden = !showHtml;
    refreshBtn.hidden = showStyle;
    formatBtn.hidden = showStyle;
    problemsBtn.hidden = !lens || !showSource;
    if (showStyle) {
      applyBtn.hidden = false;
      applyBtn.textContent = 'Save';
      applyBtn.title =
        styleTarget?.scope === 'library'
          ? `Save shared library stylesheet for all projects (${isMac() ? '⌘' : 'Ctrl'}+S)`
          : `Save stylesheet and update canvas (${isMac() ? '⌘' : 'Ctrl'}+S)`;
      applyBtn.disabled = !styleDirty;
    } else {
      applyBtn.hidden = !showSource;
      applyBtn.textContent = 'Apply';
      paintApplyTitle();
      applyBtn.disabled = !dirty;
    }
    paintStyleBanner();
    tellEdits();
  };

  const paintStatus = (errors: any[] = []) => {
    if (activeTab === 'style' && styleTarget) {
      const errs = styleDiags.filter((d) => d.level === 'error');
      const warns = styleDiags.filter((d) => d.level === 'warning');
      const dirty = isStyleDirty();
      if (errs.length) {
        const first = errs[0];
        statusText.textContent = `${first.line ? `Line ${first.line}: ` : ''}${first.message.split('\n')[0]}`;
        statusText.className = 'is-error';
      } else if (warns.length) {
        statusText.textContent = `${dirty ? '● Modified · ' : ''}${warns.length} warning${warns.length === 1 ? '' : 's'}`;
        statusText.className = dirty ? 'is-dirty' : '';
      } else {
        statusText.textContent = dirty ? '● Modified · Compiles cleanly' : `${styleTarget.scope === 'library' ? 'Shared library · ' : ''}${styleTarget.path} · Compiles cleanly`;
        statusText.className = dirty ? 'is-dirty' : '';
      }
      statusHint.textContent = dirty ? `${isMac() ? '⌘' : 'Ctrl'}+S to save` : '';
      return;
    }
    const dirty = handle.isDirty();
    // With the lens, the problem counts sit in their own button.
    const n = lens ? 0 : errors.length;
    statusText.textContent = `${dirty ? '● Modified' : 'In sync with canvas'}${n ? ` · ${n} error(s)` : ''}`;
    // `is-synced`: nothing to say (a host's status bar may hide it).
    statusText.className = dirty ? 'is-dirty' : n ? '' : 'is-synced';
    statusHint.textContent = dirty && activeTab === 'source' ? `${isMac() ? '⌘' : 'Ctrl'}+S to apply` : '';
  };

  const showBanner = (errors: any[]) => {
    const lines = errors.slice(0, 5).map((e: any) =>
      e?.lineNumber ? `Line ${e.lineNumber}: ${e.message}` : e?.formattedMessage ?? e?.message ?? String(e),
    );
    banner.textContent = `${srcName()} has errors — Apply blocked:\n${lines.join('\n')}${errors.length > 5 ? `\n… +${errors.length - 5} more` : ''}`;
    toggleOn(banner, true);
  };

  const hideBanner = () => {
    toggleOn(banner, false);
    banner.textContent = '';
  };

  const setConflict = (on: boolean) => {
    conflict = on;
    toggleOn(conflictBar, on);
  };

  const setMarkers = (errors: any[]) => {
    try {
      if (!monaco || !sourceEditor) return;
      const model = sourceEditor.getModel?.();
      if (!model) return;
      const markers = errors
        .filter((e: any) => typeof e?.line === 'number')
        .map((e: any) => ({
          severity: monaco.MarkerSeverity.Error,
          message: e.formattedMessage ?? String(e),
          startLineNumber: e.line,
          startColumn: 1,
          endLineNumber: e.line,
          endColumn: 1000,
        }));
      monaco.editor.setModelMarkers(model, 'mah', markers);
    } catch {
      // Markers are best-effort; the banner is the source of truth.
    }
  };

  /** Current blocking diagnostics, with line numbers for the banner. */
  const lensErrors = async () => {
    const model = sourceEditor?.getModel?.();
    if (!lens || !model) return [];
    const diags = await lens.run();
    return diags
      .filter((d: Diagnostic) => d.severity === 'error')
      .map((d: Diagnostic) => ({ ...d, lineNumber: model.getPositionAt(d.start).lineNumber }));
  };
  const revealFirst = (errors: any[]) => {
    try {
      const model = sourceEditor.getModel();
      const pos = model.getPositionAt(errors[0].start);
      sourceEditor.setPosition(pos);
      sourceEditor.revealPositionInCenterIfOutsideViewport(pos);
    } catch {
      // best-effort
    }
  };

  const clampWidth = (px: number) => {
    const max = deps.maxWidth?.() ?? Math.floor((globalThis.innerWidth || 1600) * 0.8);
    return Math.round(Math.max(DOCK_WIDTH_MIN, Math.min(px, Math.max(max, DOCK_WIDTH_MIN))));
  };

  /** Size the dock and tell the layout. */
  const layoutDock = () => {
    if (!open) {
      deps.onLayout?.({ open: false, width: 0, side });
      return;
    }
    const wanted = clampWidth(currentWidth);
    const granted = deps.onLayout?.({ open: true, width: wanted, side });
    currentWidth = typeof granted === 'number' && granted > 0 ? granted : wanted;
    el.style.width = `${currentWidth}px`;
  };

  const setEditorValue = (ed: any, value: string) => {
    if (!ed) return;
    try {
      // Keep cursor + scroll when content is swapped under the user.
      const view = ed.saveViewState?.();
      ed.setValue?.(value);
      view && ed.restoreViewState?.(view);
    } catch {
      // editor not ready — textarea holds the value
    }
  };

  /** Whose code this is; what isn't applied is kept when another email opens. */
  const owner = createDockOwner({
    open: () => deps.openDoc?.() ?? null,
    edits: () => (handle.getSource() === lastApplied ? null : { text: handle.getSource(), base: canvasSnapshot }),
  });
  const stashOnLeave = () => void owner.stash();
  globalThis.addEventListener?.('pagehide', stashOnLeave);

  /** The source was read with the code closed: the HTML tab still has the one before. */
  let htmlBehind = false;
  const compileNow = (src: string) => {
    htmlBehind = false;
    const seq = ++refreshSeq;
    Promise.resolve()
      .then(() => deps.compile(src))
      .then(
        ({ html, errors }) => {
          if (destroyed || seq !== refreshSeq) return;
          fallbackHtml.value = html;
          setEditorValue(htmlEditor, html);
          setMarkers([]);
          paintStatus(errors);
        },
        () => {
          if (destroyed || seq !== refreshSeq) return;
          paintStatus();
        },
      );
  };

  const handle: CodeDockHandle = {
    el,
    toolbar,
    statusBar: status,
    isFullscreen: () => fullscreen,
    setFullscreen,
    focus: () => activeEditor()?.focus?.(),
    dropSpace: spaceBack.drop,
    hasEdits: () => handle.isDirty() || isStyleDirty(),
    unapplied: () => {
      if (owner.isOpen() && handle.isDirty()) return { errors: lens?.counts().errors ?? blocked };
      if (isStyleDirty()) return { errors: styleDiags.filter((d) => d.level === 'error').length };
      return owner.isOpen() ? null : undefined;
    },

    isOpen: () => open,

    open: () => {
      if (destroyed || open) return;
      open = true;
      el.classList.add('is-open');
      startMonaco();
      layoutDock();
      handle.isDirty() ? handle.follow() : handle.refresh();
      // Read while it was closed (for Layers): its HTML wasn't made yet.
      if (htmlBehind) compileNow(deps.readSource());
      layoutEditors();
      try {
        activeEditor()?.focus?.();
      } catch {
        // focus before visible — harmless
      }
      paintSidebar();
    },

    close: () => {
      if (!open) return;
      closeProblemsList();
      open = false;
      el.classList.remove('is-open');
      layoutDock();
      setFullscreen(false);
      paintSidebar();
    },

    toggle: () => {
      if (open) handle.close();
      else handle.open();
      return open;
    },

    getSource: () => {
      if (sourceEditor) {
        try {
          return sourceEditor.getValue() ?? '';
        } catch {
          // fall through to textarea
        }
      }
      return fallbackSource.value;
    },

    setSource: (value: string) => {
      fallbackSource.value = value;
      setEditorValue(sourceEditor, value);
      paintTabs();
      paintStatus();
    },

    isDirty: () => owner.isOpen() && handle.getSource() !== lastApplied,

    hasConflict: () => conflict,

    getWidth: () => currentWidth,

    setWidth: (px: number) => {
      currentWidth = clampWidth(px);
      layoutDock();
      return currentWidth;
    },

    isColorizerEnabled: () => colorizerEnabled,

    setColorizerEnabled: (on: boolean) => {
      colorizerEnabled = !!on;
      applyColorizerState();
    },

    highlightRange: (range, { reveal = false } = {}) => {
      if (!monaco || !sourceEditor) return;
      try {
        const model = sourceEditor.getModel?.();
        if (!model) return;
        const len = model.getValueLength();
        if (!range || range.end > len || range.start >= range.end) {
          selDecorations = sourceEditor.deltaDecorations(selDecorations, []);
          return;
        }
        const from = model.getPositionAt(range.start);
        const to = model.getPositionAt(range.end);
        const openTo = model.getPositionAt(Math.min(range.openEnd ?? range.end, range.end));
        const { Range } = monaco;
        selDecorations = sourceEditor.deltaDecorations(selDecorations, [
          {
            range: new Range(from.lineNumber, 1, to.lineNumber, 1),
            options: { isWholeLine: true, className: 'mjml-code-sel', linesDecorationsClassName: 'mjml-code-sel-gutter' },
          },
          {
            range: new Range(from.lineNumber, from.column, openTo.lineNumber, openTo.column),
            options: { inlineClassName: 'mjml-code-sel-tag' },
          },
        ]);
        if (reveal) {
          const lines = to.lineNumber - from.lineNumber;
          const visible = sourceEditor.getVisibleRanges?.()[0];
          const inView = visible && from.lineNumber >= visible.startLineNumber && from.lineNumber <= visible.endLineNumber;
          if (!inView) {
            // Short elements: centre them; long ones: show their opening tag near the top.
            if (lines < 20) sourceEditor.revealLinesInCenter(from.lineNumber, to.lineNumber, 0);
            else sourceEditor.revealLineNearTop(from.lineNumber, 0);
          }
        }
      } catch {
        // decorations are best-effort
      }
    },

    refresh: () => {
      hideBanner();
      const src = deps.readSource();
      // Display pretty-printed source — the formatter is idempotent, so
      // dirty-tracking (getSource() !== lastApplied) stays stable.
      const formatted = fmt(src);
      const { kept, draft } = owner.enter();
      lastApplied = formatted;
      blocked = 0;
      canvasSnapshot = formatted;
      handle.setSource(draft?.text ?? formatted);
      setConflict(!!draft && draft.base !== formatted && handle.isDirty());
      if (open) compileNow(src);
      else htmlBehind = true;
      paintTabs();
      sourceReplaced();
      kept && notice(`Unapplied code of ${kept} is kept: open it again to go on`);
      deps.onContentReset?.();
    },

    refreshChanges: changes.reset,
    renameDoc: owner.rename,
    notifyCanvasChanged: () => {
      // Closed, open() reloads by itself; Layers may be on screen without it.
      if (open || handle.isViewShown('layers')) handle.follow();
    },
    follow: () => {
      if (destroyed) return;
      if (!owner.isOpen()) return handle.refresh();
      let current: string;
      try {
        current = fmt(deps.readSource());
      } catch {
        return;
      }
      if (current === canvasSnapshot) return; // our own apply, or no content change
      if (handle.isDirty()) setConflict(true);
      else handle.refresh();
    },

    apply: async ({ force = false } = {}) => {
      const doc = owner.key();
      /** Another email is open: this code isn't for it. */
      const moved = () => {
        if (owner.key() === doc && owner.isOpen()) return null;
        handle.follow();
        return { applied: false, errors: [], moved: true };
      };
      const gone = moved();
      if (gone) return gone;
      if (conflict && !force) {
        setConflict(true);
        return { applied: false, errors: [], conflict: true };
      }
      const src = handle.getSource();
      let compiled: { html: string; errors: any[] };
      try {
        compiled = await deps.compile(src);
      } catch (err) {
        const left = moved();
        if (left) return left;
        showBanner([err]);
        paintStatus([err]);
        return { applied: false, errors: [err] };
      }
      // Error Lens: only real errors block (warnings show inline, never block).
      const blocking = lens ? await lensErrors() : (compiled.errors ?? []);
      // It took a while: the email it was for may be closed.
      const left = moved();
      if (left) return left;
      blocked = blocking.length;
      if (blocking.length) {
        showBanner(blocking);
        if (lens) revealFirst(blocking);
        else setMarkers(blocking);
        paintStatus(blocking);
        paintTabs();
        return { applied: false, errors: blocking };
      }
      deps.writeSource(src, doc);
      lastApplied = src;
      try {
        canvasSnapshot = fmt(deps.readSource());
      } catch {
        canvasSnapshot = fmt(src);
      }
      setConflict(false);
      hideBanner();
      setMarkers([]);
      fallbackHtml.value = compiled.html;
      setEditorValue(htmlEditor, compiled.html);
      paintStatus([]);
      paintTabs();
      return { applied: true, errors: [] };
    },

    openStylesheet: (target: StylesheetEditorTarget) => {
      if (destroyed) return;
      if (
        styleTarget &&
        (styleTarget.path !== target.path || styleTarget.scope !== target.scope) &&
        isStyleDirty() &&
        !globalThis.confirm?.(`Discard unsaved changes to ${styleTarget.path}?`)
      ) {
        return;
      }
      // The same one again, with edits that aren't saved: they stay.
      const keep = !!styleTarget && styleTarget.path === target.path && styleTarget.scope === target.scope && isStyleDirty();
      styleTarget = target;
      stylePlace = target.at ?? null;
      activeTab = 'style';
      if (!keep) {
        styleLastSaved = target.content;
        styleDiags = [];
        syncStyleEditorContent(target.path, target.content);
      }
      if (!open) handle.open();
      paintSwitch();
      runStyleCheck();
      try {
        styleEditor?.layout?.();
        showStylePlace();
        (styleEditor ?? fallbackStyle)?.focus?.();
      } catch {
        // best-effort
      }
    },

    closeStylesheet: () => {
      if (!styleTarget) return;
      styleCheckTimer && clearTimeout(styleCheckTimer);
      styleCheckTimer = null;
      styleTarget = null;
      styleLastSaved = '';
      styleDiags = [];
      if (activeTab === 'style') activeTab = 'source';
      paintSwitch();
    },

    rereadStylesheet: async (read) => {
      const target = styleTarget;
      if (!target || isStyleDirty()) return;
      const text = await read(target.path, target.scope);
      if (styleTarget !== target || isStyleDirty() || text === styleLastSaved) return;
      styleLastSaved = text;
      syncStyleEditorContent(target.path, text);
    },
    getOpenStylesheet: () => (activeTab === 'style' && styleTarget ? { path: styleTarget.path, scope: styleTarget.scope } : null),

    mountSidebar: (sidebarEl: HTMLElement | null) =>
      handle.mountViews(sidebarEl ? [{ id: 'files', label: 'Files', icon: `<svg viewBox="0 0 24 24"><path d="${ICONS.files}"/></svg>`, el: sidebarEl }] : []),

    mountViews: (list: CodeDockView[]) => {
      if (deps.viewsHost) {
        sidebarHost.hidden = true;
        sidebarGrip.hidden = true;
        deps.viewsHost.mountViews(list, activity);
        return;
      }
      sidebarHost.innerHTML = '';
      activity.innerHTML = '';
      views = list.map((v) => {
        const { btn, badge } = buildActivityButton(v.id, v.label, v.icon);
        btn.onclick = () => {
          const shown = open && shownView()?.id === v.id;
          handle.setView(shown ? null : v.id);
          open || (deps.onOpenRequest ? deps.onOpenRequest() : handle.open());
        };
        activity.appendChild(btn);
        v.el.hidden = true;
        sidebarHost.appendChild(v.el);
        return { ...v, btn, badge, shown: false };
      });
      arranged?.destroy();
      arranged = arrangeTabs('left', activity, {
        tabs: () => views.map(({ id, label }) => ({ id, label })),
        active: () => (open && shownView()?.id) || '',
        go: (id) => (handle.setView(id), open || (deps.onOpenRequest ? deps.onOpenRequest() : handle.open())),
      });
      views.length > 1 && activity.append(tabsDots('left'));
      lastShown = null;
      paintSidebar();
    },

    setViewBadge: (id: string, badge: string | number | null) => {
      if (deps.viewsHost) return deps.viewsHost.setViewBadge(id, badge);
      const v = views.find((x) => x.id === id);
      if (!v) return;
      const text = badge === null || badge === 0 || badge === '' ? '' : String(badge);
      v.badge.textContent = text;
      v.badge.hidden = !text;
    },

    isViewShown: (id: string) => (deps.viewsHost ? deps.viewsHost.isShown(id) : open && shownView()?.id === id),
    getView: () => (deps.viewsHost ? deps.viewsHost.getView() : shownView()?.id ?? null),

    setView: (id: string | null) => {
      if (deps.viewsHost) return deps.viewsHost.setView(id);
      sidebarOpen = id !== null;
      if (id !== null) {
        currentView = id;
        store(SIDEBAR_VIEW_KEY, id);
      }
      store(SIDEBAR_OPEN_KEY, sidebarOpen ? '1' : '0');
      paintSidebar();
    },

    isSidebarOpen: () => (deps.viewsHost ? deps.viewsHost.isSidebarOpen() : !!shownView()),

    setSidebarOpen: (on: boolean) => {
      if (deps.viewsHost) return deps.viewsHost.setSidebarOpen(on);
      sidebarOpen = !!on;
      store(SIDEBAR_OPEN_KEY, sidebarOpen ? '1' : '0');
      paintSidebar();
    },

    setSourceLabel: (label: string | null) => {
      sourceLabel = label;
      paintTabs();
    },

    showTab: (tab: 'source' | 'html') => (tab === 'html' ? htmlTab : sourceTab).click(),

    getActiveTab: () => (activeTab),
    format: () => (activeTab === 'style' ? void styleEditor?.getAction?.('editor.action.formatDocument')?.run?.() : formatBtn.click()),
    showProblems: () => {
      if (!isProblemsListOpen()) problemsBtn.click();
    },
    openPlace: (path, start, end) => project?.reveal(path, start, end),

    setProject: (next) => {
      project = next;
      sourceReplaced();
    },
    code: ops,
    sections,
    bookmarks,
    layout: layoutEditors,
    paintCompat,

    destroy: () => {
      stashOnLeave();
      destroyed = true;
      globalThis.removeEventListener?.('pagehide', stashOnLeave);
      unsubAppPrefs();
      styleCheckTimer && clearTimeout(styleCheckTimer);
      closeProblemsList();
      detachGrip();
      detachSidebarGrip();
      try {
        disposeColorizer?.();
      } catch {
        // colorizer already torn down
      }
      disposeColorizer = null;
      try {
        disposeVm?.();
      } catch {
        // already torn down
      }
      disposeVm = null;
      disposeLinks?.();
      disposeLinks = null;
      disposeNames?.();
      disposeClassLinks?.();
      disposeClassLinks = null;
      clearTimeout(noticeTimer);
      sections.dispose();
      ops.dispose();
      offCompatSettings();
      lens?.dispose();
      lens = null;
      compat?.dispose();
      compat = null;
      styleCompat?.dispose();
      styleCompat = null;
      styleLens?.dispose();
      styleLens = null;
      try {
        themeObserver?.disconnect();
        sourceEditor?.dispose?.();
        htmlEditor?.dispose?.();
        styleEditor?.dispose?.();
      } catch {
        // already disposed
      }
      if (open) {
        open = false;
        layoutDock();
      }
      el.remove();
    },
  };

  // Events
  const paintSwitch = () => {
    paintTabs();
    paintCompat();
    paintStatus();
    emitStylesheetState();
  };
  sourceTab.onclick = () => {
    activeTab = 'source';
    paintSwitch();
  };
  htmlTab.onclick = () => {
    activeTab = 'html';
    paintSwitch();
  };
  styleTab.onclick = () => {
    if (!styleTarget) return;
    activeTab = 'style';
    paintSwitch();
    try {
      styleEditor?.layout?.();
      styleEditor?.focus?.();
    } catch {
      // best-effort
    }
  };
  styleTabClose.onclick = (e) => {
    e.stopPropagation();
    if (isStyleDirty() && !globalThis.confirm?.(`Discard unsaved changes to ${styleTarget?.path}?`)) return;
    handle.closeStylesheet();
  };
  styleOverrideBtn.onclick = () => {
    styleTarget?.onOverrideInProject?.();
  };
  refreshBtn.onclick = () => {
    if (handle.isDirty() && !conflict && !globalThis.confirm?.('Discard your code edits and reload from the canvas?')) return;
    handle.refresh();
  };
  applyBtn.onclick = () => {
    if (activeTab === 'style') void saveActiveStylesheet();
    else void handle.apply();
  };
  reloadBtn.onclick = () => handle.refresh();
  overwriteBtn.onclick = () => handle.apply({ force: true });
  formatBtn.onclick = () => {
    if (activeTab === 'source' && !sourceEditor) {
      // Fallback path (or Monaco still loading): format the textarea directly.
      handle.setSource(fmt(handle.getSource()));
      return;
    }
    try {
      (activeTab === 'source' ? sourceEditor : htmlEditor)?.getAction?.('editor.action.formatDocument')?.run?.();
    } catch {
      // no formatter — harmless
    }
  };
  copyBtn.onclick = () => {
    const html = (() => {
      try {
        return htmlEditor?.getValue?.() ?? fallbackHtml.value;
      } catch {
        return fallbackHtml.value;
      }
    })();
    const done = () => (statusText.textContent = 'HTML copied to clipboard');
    try {
      const p = navigator.clipboard?.writeText?.(html);
      if (p) p.then(done, () => (statusText.textContent = 'Copy failed — select the HTML and copy manually'));
      else throw new Error('no clipboard');
    } catch {
      fallbackHtml.select?.();
      try {
        document.execCommand('copy');
        done();
      } catch {
        // clipboard unavailable
      }
    }
  };
  compatBtn.onclick = () =>
    openCompatPopover(compatBtn, {
      issues: () => compatIssues() ?? [],
      of: deps.emailIssues ? 'email' : 'file',
      reveal: (issue) => {
        const here = open ? shownCompat()?.issues().find((i) => i.feature.slug === issue.feature.slug) : issue;
        // In a component, or the code is closed: the feature on the Compatibility page.
        if (!here) return void editor.runCommand(cmdCompatGuide, { slug: issue.feature.slug });
        if (activeTab === 'html') activeTab = 'source';
        paintTabs();
        paintStatus();
        shownCompat()?.reveal(here);
      },
      openGuide: (slug) => editor.runCommand(cmdCompatGuide, { slug }),
    });
  fullBtn.onclick = () => (deps.onFullscreenRequest ?? setFullscreen)(!fullscreen);
  closeBtn.onclick = () => (deps.onCloseRequest ? deps.onCloseRequest() : handle.close());
  fallbackSource.oninput = () => {
    paintTabs();
    paintStatus();
  };
  fallbackStyle.oninput = () => {
    paintTabs();
    paintStatus();
    scheduleStyleCheck();
  };
  fallbackStyle.addEventListener('keydown', (ev: KeyboardEvent) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') {
      ev.preventDefault();
      void saveActiveStylesheet();
    }
  });
  // Ctrl/⌘+S applies — only while focus is in the dock (Monaco binds its own, below).
  fallbackSource.addEventListener('keydown', (ev: KeyboardEvent) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') {
      ev.preventDefault();
      handle.isDirty() && handle.apply();
    }
  });

  // Drag-to-resize. A left dock grows dragging right, a right dock dragging left.
  const resizeDir = side === 'left' ? 1 : -1;
  let dragStartW = 0;
  const detachGrip = attachSplitter(
    grip,
    {
      onStart: () => {
        dragStartW = currentWidth;
      },
      onMove: (dx) => {
        handle.setWidth(dragStartW + resizeDir * dx);
      },
      onEnd: () => storeWidth(currentWidth),
      onReset: () => {
        handle.setWidth(DOCK_WIDTH_DEFAULT);
        storeWidth(null);
      },
    },
    { label: 'Resize code view' },
  );

  let sidebarStartW = 0;
  const detachSidebarGrip = attachSplitter(
    sidebarGrip,
    {
      onStart: () => {
        sidebarStartW = sidebarWidth;
      },
      onMove: (dx) => {
        sidebarWidth = Math.round(Math.max(SIDEBAR_MIN_W, Math.min(SIDEBAR_MAX_W, sidebarStartW + dx)));
        sidebarHost.style.width = `${sidebarWidth}px`;
        layoutEditors();
      },
      onEnd: () => store(SIDEBAR_WIDTH_KEY, String(sidebarWidth)),
      onReset: () => {
        sidebarWidth = SIDEBAR_DEFAULT_W;
        sidebarHost.style.width = `${sidebarWidth}px`;
        store(SIDEBAR_WIDTH_KEY, null);
      },
    },
    { label: 'Resize sidebar', range: () => ({ min: SIDEBAR_MIN_W, max: SIDEBAR_MAX_W, now: sidebarWidth }) },
  );

  if (side === 'left') mountParent.insertBefore(el, mountParent.firstChild);
  else mountParent.appendChild(el);

  // Async Monaco init — deferred until the dock is first opened; textarea fallback stays authoritative until ready.
  let monacoStarted = false;
  const startMonaco = () => {
    if (monacoStarted || destroyed) return;
    monacoStarted = true;
    Promise.all([deps.loadMonaco(), loadMonacoFeatures()])
    .then(([m, features]: [any, MonacoFeatures]) => {
      if (destroyed) return;
      monaco = m;
      mf = features;
      try {
        features.registerMahLanguage(monaco);
        features.defineMahTheme(monaco);
        // Read before the Monaco editor exists: getSource() prefers it.
        const initialSource = fallbackSource.value;
        const dockPrefOpts = monacoPrefsOptions();
        sourceEditor = monaco.editor.create(monacoSourceEl, {
          value: initialSource,
          language: 'mah',
          theme: monacoTheme(),
          ...dockPrefOpts,
          trimAutoWhitespace: true,
          automaticLayout: true,
          // Error Lens icons; hovers/suggestions may overflow the narrow panel.
          glyphMargin: true,
          fixedOverflowWidgets: true,
          // Sticky headers overlap wrapped lines in a narrow panel.
          stickyScroll: { enabled: false },
          renderValidationDecorations: 'on',
        });
        deps.completions && features.setCompletionContext(sourceEditor.getModel?.(), deps.completions);
        htmlEditor = monaco.editor.create(monacoHtmlEl, {
          value: fallbackHtml.value,
          language: 'html',
          theme: monacoTheme(),
          ...dockPrefOpts,
          readOnly: true,
          automaticLayout: true,
          stickyScroll: { enabled: false },
        });
        features.attachTagHelp(monaco, sourceEditor);
        spaceBack.watch(sourceEditor);
        sourceEditor.onDidChangeModelContent?.((e: any) => {
          paintTabs();
          paintStatus();
          sections.refreshSoon();
          sections.paintStickySoon();
          // Read again whole: `sourceReplaced` puts the bookmarks back.
          if (!e?.isFlush) bookmarks.follow();
          changes.soon();
        });
        sourceEditor.onDidScrollChange?.((e: any) => e.scrollTopChanged && sections.scrolled());
        addEditorKeys(monaco, sourceEditor, {
          changes: () => changes,
          // Monaco's own key for it is another one on Linux.
          onFormat: () => handle.format(),
          onPinToggle: bookmarks.toggle,
          onPinStep: bookmarks.step,
          onSectionWrap: sections.add,
          onSectionStep: sections.step,
        });
        // Ctrl/⌘+S inside the editor: apply (and never the browser's Save page).
        addDockKeys(monaco, sourceEditor, { close: closeCode, save: () => void (handle.isDirty() && handle.apply()) });
        addDockKeys(monaco, htmlEditor, { close: closeCode });
        // Cursor moves by the user (not typing, not our own API calls) select on the canvas.
        sourceEditor.onDidChangeCursorPosition?.((e: any) => {
          sections.panel.setCursor(ops.getCursorOffset());
          if (e.source === 'api' || e.reason !== 3 /* Explicit */) return;
          const model = sourceEditor.getModel?.();
          model && deps.onCursorOffset?.(model.getOffsetAt(e.position));
        });
        // Follow the active editor theme (light / dark + Omarchy palette).
        if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
          themeObserver = new MutationObserver(() => monaco.editor.setTheme?.(monacoTheme()));
          themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mjml-theme', 'data-mjml-palette'] });
        }
        try {
          compat = features.attachCompat(editor, monaco, sourceEditor, { onUpdate: paintCompat });
          paintCompat();
        } catch {
          compat = null; // checks are optional
        }
        try {
          lens = features.attachErrorLens(monaco, sourceEditor, {
            validate: async (src) => (deps.validate ? await deps.validate(src) : (await deps.compile(src)).errors) || [],
            extra: async (src) => [
              ...features.linkDiagnostics(src, (rule) => isRuleOff(editor, rule)),
              ...features.velocityProblems(src),
              ...features.velocityWarnings(src),
              ...features.tagDiagnostics(src, await features.contextOf(sourceEditor.getModel?.())),
            ],
            onChange: (counts) => (problems.paint(counts), tellEdits()),
            canIgnore: () => true,
          });
          problems.paint(lens.counts());
          problemsBtn.hidden = activeTab !== 'source';
          paintStatus();
        } catch {
          lens = null; // diagnostics are optional
        }
        monacoReady = true;
        useFallback = false;
        if (styleTarget) {
          ensureStyleEditor();
          syncStyleEditorContent(styleTarget.path, fallbackStyle.value);
          showStylePlace();
          setStyleMarkers(styleDiags);
        }
        applyColorizerState();
        ops.ready();
        sections.mountSticky(monacoSourceEl);
        sourceReplaced();
        if (deps.files) {
          try {
            disposeClassLinks = features.attachClassLinks(monaco, sourceEditor, { files: deps.files, open: (at) => project?.openRule(at) });
          } catch {
            disposeClassLinks = null; // links are optional
          }
        }
        const { names } = deps;
        if (names) {
          try {
            disposeNames = features.attachNameActions(monaco, sourceEditor, {
              ...names,
              open: (use) => project?.reveal(use.path, use.start, use.end),
              // Unapplied code is part of what is renamed.
              rename: async (from, to) => {
                if (handle.isDirty() && !(await handle.apply()).applied) return 'Fix the errors in the code first';
                const why = await names.rename(from, to);
                if (why === undefined) handle.refresh();
                return why;
              },
              undo: () => (names.undo(), handle.refresh()),
              redo: () => (names.redo(), handle.refresh()),
            });
          } catch {
            disposeNames = null; // optional
          }
        }
        try {
          disposeVm = features.enableVmHighlight(monaco, sourceEditor);
        } catch {
          disposeVm = null; // highlighting is optional
        }
        const links = deps.componentLinks;
        if (links) {
          try {
            disposeLinks = features.attachComponentLinks(monaco, sourceEditor, {
              resolve: (ref) => links.resolve(ref),
              // Unapplied code is applied first, so following a link never drops it.
              open: async (path) => {
                if (handle.isDirty() && !(await handle.apply()).applied) return;
                links.open(path);
              },
            });
          } catch {
            disposeLinks = null; // links are optional
          }
        }
        deps.onContentReset?.();
      } catch {
        useFallback = true;
      }
      paintTabs();
    })
    .catch(() => {
      // Offline/CDN failure — plain textareas keep Apply/Refresh working.
      useFallback = true;
      paintTabs();
    });
  };

  const unsubAppPrefs = appPreferences.subscribe((p) => {
    const next = monacoPrefsOptions(p);
    sourceEditor?.updateOptions?.(next);
    htmlEditor?.updateOptions?.(next);
    styleEditor?.updateOptions?.(next);
  });

  // Until Monaco resolves, fallbacks are visible so the dock is usable
  // from the first paint (and stay if the CDN load fails).
  useFallback = true;
  paintTabs();
  paintCompat();
  paintStatus();

  return handle;
}
