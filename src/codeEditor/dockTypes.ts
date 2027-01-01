/** The code view as the rest of the app sees it. */
import type { Bookmarks } from './bookmarks';
import type { RuleAt } from './classLinks';
import type { EditorOps } from './editorOps';
import type { Sections } from './sections';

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
