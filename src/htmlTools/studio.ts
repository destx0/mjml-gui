/**
 * Studio (/studio): one full-screen page for any email HTML (and Velocity
 * .vm), outside the .mah editor. It replaced the Email checker (/check) and
 * Minify (/minify); those addresses still open it.
 *
 *   top bar:  wordmark · folder / file · Sync Save | Send Copy Download ✕
 *   left:     files (an opened folder, or uploads) + Monaco: Input | Output | Split
 *   center:   the email as the picked client draws it (one, or every ticked one)
 *   right:    clients (emulated, and real renders by the Windows worker) + the tools
 *   status:   split along the panes: the code’s items under the code, the
 *             preview’s under the preview; right-click to hide or move them
 *
 * A folder opened here stays linked: edit it in VS Code and press Sync (or
 * come back to the tab) to pull the changes in; ⌘S writes Monaco's edits back.
 * Every preview is kept per file, content and client, so switching files and
 * back shows the last render at once instead of drawing it again; a render
 * still running when you switch away finishes in the background.
 */
import type { Editor } from 'grapesjs';
import { UiIconName, uiIcon } from '../icons';
import { CLIENT_GROUPS, CLIENT_VARIANTS, ClientVariant, DEFAULT_VARIANT } from '../clientPreview/clients';
import { DrawOptions, Drawn, Findings, WINDOW, drawEmail, grow } from '../clientPreview/draw';
import { Models, loadModels } from '../clientPreview/models';
import { clientGroupIcon, clientIcon } from '../clientPreview/clientIcons';
import { ensureClientPreviewStyles, findingsList, fitScale } from '../clientPreview/ui';
import {
  OutlookOfflineError,
  OutlookStatus,
  RealBackend,
  RealMode,
  RealRender,
  WORKER_DOWNLOAD,
  fetchOutlookStatus,
  isAbort,
  offlineNotice,
  realFindings,
  realStatusLine,
  requestRealOutlook,
  showRender,
  workerSummary,
} from '../clientPreview/realOutlook';
import { downloadFile } from '../exportFiles';
import { buildEml, EML_DEFAULTS } from '../eml';
import { zipStore } from '../pngFixer/zip';
import { packImages } from '../clientPreview/packImages';
import {
  CID_MAP_NAME,
  CID_MAP_PATH,
  CidMap,
  IMAGES_FOLDER,
  LibImage,
  addImages,
  brokenCidMappings,
  cidsForImage,
  clearAddedImages,
  indexImages,
  inlineParts,
  isImageFile,
  loadAddedImages,
  loadCidMap,
  markImages,
  mimeOf,
  missingCids,
  normalizeCidKey,
  parseCidMap,
  previewImages,
  removeImage,
  saveCidMap,
  serializeCidMap,
  unmarkImages,
} from './imageLibrary';
import { resolveAssets } from '../library/context';
import { plainText } from '../production';
import { SendPart, forgetRecipient, isEmail, lastRecipients, postSend, recentRecipients, recipientNames, rememberRecipients, saveRecentRecipients, sendStatus } from '../sendTest';
import { brandBar } from '../workspace/ui/appMenu';
import { CodePaneMode, SectionLine, createCodePane } from './codePane';
import { EXAMPLE_EMAIL, EXAMPLE_NAME } from './example';
import {
  FolderFileEntry,
  clearSavedFolderHandle,
  diffFolderScan,
  loadSavedFolderHandle,
  pickLocalFolder,
  queryFolderPermission,
  readFolderFile,
  requestFolderPermission,
  scanFolder,
  scanFolderImages,
  supportsFolderPicker,
  writeFolderFile,
} from './folderSync';
import { SessionRenderCache, SummaryInfo, hashString, renderCacheKey } from './renderCache';
import { ToolsRunner, createToolsRunner } from './runner';
import { HtmlFile, PageSettings, deleteFile, isHtmlFile, loadFiles, loadSettings, saveFile, saveSettings } from './store';
import { CHAR_GROUPS, DEFAULT_CHARS, DEFAULT_TOOLS, TOOLS, ToolRun, bytesOf, charOptionLive, deltaText, titleOf } from './tools';
import { ensureStudioCss } from './studioCss';
import { FileTree, type FileTreeRowAttributes, type FileTreeRowDecoration, type FileTreeRowDecorationContext } from '@pierre/trees';
import { confirm as confirmDialog, dialog, el as kitEl, menu, prompt as promptDialog, W as KIT_W, type MenuItem } from '../workspace/ui/kit';
import { DataSet, caseRows, missingNames, parseDataXml, renderCase, suggestDerived } from './dataSet';
import { CID_MAP_FILE, DERIVED_NAME, StudioTree, buildStudioTree, compareByRank, entryAt, stemOf } from './studioTree';
import {
  FolderEmailState,
  StudioFolderConfig,
  compactSettingsForConfig,
  createEmailInFolder,
  deleteEmailFromFolder,
  importEmailToFolder,
  joinRel,
  loadEmailDataFromFolder,
  readCidMapFromFolder,
  readDiskText,
  readStudioConfig,
  removeEmailDataFromFolder,
  removeImageFromFolder,
  resolveEmailDataDir,
  statDiskFile,
  writeCasesToFolder,
  writeCidMapToFolder,
  writeEmailDerivedToFolder,
  writeEmailXmlToFolder,
  writeImageToFolder,
  writeStudioConfig,
} from './studioFolder';
import { FOLDER_ICON_CSS, TREE_SPRITE } from './studioIcons';
import { VELOCITY_SYNTAX_RE } from '../templating/velocity';
import { INSPECT_SANDBOX, Inspector, createInspector } from './devtools/panel';
import { inspectableHtml } from './devtools/iframeBridge';
import { EL_PATH_ATTR, SourceIndex, recordFor, tagSourceForPreview } from './devtools/sourceTag';
import { beautifyHtml } from './beautify';
import { StatusItem, createStatusBar } from './statusBar';
import { OutlineNode, flatten, lineIndex, moveBlock, pathAt, sectionLines, stepSection, wrapSection } from './outline';
import { outlineOf, setCssMatcher } from './monacoStudio';
import { classAt, cssIndex, queryable, selectorAt } from './cssClasses';
import { applies, breakpointsOf, createWidthGrips } from './widthRuler';
import { createMeasureTools } from './measureTools';
import { Pin, createPinsList, pinText, reanchor, stepPin, togglePin } from './pins';
import { replaceAll } from './folderSearch';
import { createSearchPanel } from './searchPanel';
import { createOutlinePanel } from './outlinePanel';
import { createStickyHeader } from './stickyHeader';

export const cmdStudio = 'mah-studio';
/** `(open: boolean)`: for the address bar. */
export const evStudio = 'mah:studio';

const CLS = 'mhw';
/** Gmail clips messages over this. */
const CLIP_BYTES = 102 * 1024;
/** Show all: every client at one scale, so widths compare honestly. */
const GRID_SCALE = 0.3;
/** Zoom steps for one client, and for the All thumbnails (GRID_SCALE is their default). */
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2];
const GRID_STEPS = [0.2, 0.25, GRID_SCALE, 0.4, 0.5, 0.67, 0.75, 1];
const GRID_CONCURRENCY = 2;
/** A modest computer (thin-and-light laptop): fewer live previews kept, a longer pause before redrawing. */
const LOW_POWER = (() => {
  const nav = (typeof navigator !== 'undefined' ? navigator : {}) as Navigator & { deviceMemory?: number };
  return (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 4;
})();
/** Typing → tools → preview. */
const EDIT_DELAY = LOW_POWER ? 450 : 350;
/** Big files take longer through the tools: wait a little longer for typing to pause. */
const editDelay = (length: number) => (length > 120_000 ? EDIT_DELAY + 350 : length > 50_000 ? EDIT_DELAY + 150 : EDIT_DELAY);
/** While a real render is wanted, its backend's status is asked again this often. */
const WORKER_POLL_MS = 15e3;
const PREFS_KEY = 'mahmail.studio';

/** Classic Outlook here: the emulator, and real renders by the Windows worker (Word, and Outlook itself). */
const REAL_IDS: Record<string, { mode: RealMode; backend: RealBackend }> = {
  'outlook.word': { mode: 'word', backend: 'worker' },
  'outlook.real': { mode: 'outlook', backend: 'worker' },
};
const VARIANTS: ClientVariant[] = CLIENT_VARIANTS.flatMap((v) =>
  v.id !== 'outlook'
    ? [v]
    : [
        { ...v, name: 'Classic Outlook (emulated)', short: 'Classic (emulated)' },
        { ...v, id: 'outlook.word', name: 'Classic Outlook (Windows · Word)', short: 'Classic (Windows · Word)' },
        { ...v, id: 'outlook.real', name: 'Classic Outlook (Windows · Outlook)', short: 'Classic (Windows · Outlook)' },
      ],
);
const variantOf = (id: string) => VARIANTS.find((v) => v.id === id);
const DEFAULT_SHOWN = VARIANTS.filter((v) => !REAL_IDS[v.id]).map((v) => v.id);
const variantTitle = (v: ClientVariant) =>
  REAL_IDS[v.id]
    ? `${v.name}, ${v.width}px · drawn by ${REAL_IDS[v.id].mode === 'word' ? 'Word' : 'Classic Outlook'} on this Windows PC (mahMail worker). Rendered when picked or on Re-render, not on every edit.`
    : `${v.name}, ${v.width}px${v.dark ? ' · dark mode modeled' : ''}`;

const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const kb = (bytes: number) => `${(bytes / 1000).toFixed(bytes < 10000 ? 1 : 0)} KB`;
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
const mod = (key: string) => (isMac ? `⌘${key}` : `Ctrl+${key}`);

const DRAWING: SummaryInfo = { level: 'busy', changes: 0, issues: 0, html: 'Drawing…', text: 'Drawing…', title: 'Drawing the email as this client shows it' };
const failed = (error: string): SummaryInfo => ({ level: 'error', changes: 0, issues: 0, html: 'Couldn’t draw', text: 'Couldn’t draw', title: error });
const rendering = (mode: RealMode): SummaryInfo => {
  const text = `Rendering in ${mode === 'word' ? 'Word' : 'Outlook'}…`;
  return { ...DRAWING, html: text, text, title: 'The mahMail worker on this PC is drawing the email' };
};
function summarize(f: Findings): SummaryInfo {
  if (f.ready === 'error') return failed(f.error || 'The preview failed');
  const changes = f.removed.reduce((n, r) => n + r.count, 0);
  const issues = f.diagnostics.length;
  const parts = [changes ? plural(changes, 'change') : 'No changes'];
  issues && parts.push(plural(issues, 'problem'));
  const lines = [...f.diagnostics.map((x) => x.message), ...f.removed.map((r) => `${r.what.replace(/[-_]/g, ' ')}${r.count > 1 ? ` ×${r.count}` : ''}`)];
  return {
    level: issues ? 'warn' : 'ok',
    changes,
    issues,
    html: esc(parts.join(' · ')),
    text: parts.join(' · '),
    title: lines.slice(0, 14).join('\n') || 'The client shows this email as written',
  };
}

/* ---------- files ---------- */

interface Doc {
  id: string;
  name: string;
  /** Path in the folder (uploads: the name). */
  path: string;
  /** Folder of the file inside the opened folder ('' at its root); uploads have none. */
  dir: string;
  kind: 'upload' | 'folder';
  entry?: FolderFileEntry;
  upload?: HtmlFile;
  /** The buffer (null until a folder file is first opened). */
  text: string | null;
  /** Folder files: the text last read from or written to disk. */
  disk: string | null;
  /** Folder files: the disk's lastModified when `disk` was read or written. */
  mtime: number;
}
const isDirty = (d: Doc) => d.kind === 'folder' && d.text !== null && d.text !== d.disk;

/* ---------- layout prefs ---------- */

interface Prefs {
  mode: CodePaneMode;
  wrap: boolean;
  drawer: boolean;
  /** Split hides the files by default (two editors need the room). */
  drawerSplit: boolean;
  /** The code editor (the files have their own toggle). */
  left: boolean;
  /** The floating Clients & Tools card. */
  right: boolean;
  leftW: number;
  /** The files' width. */
  drawerW: number;
  /** Code width in Split. */
  splitW: number;
  toolsOpen: boolean;
  /** The Data section of the card. */
  dataOpen: boolean;
  /** One client: a fixed scale, or null to fit the width. */
  zoom: number | null;
  /** All clients: the thumbnails' scale. */
  gridZoom: number;
  closedDirs: string[];
  last: string;
  /** The Inspector (DevTools) drawer under the preview, and its height. */
  inspectorOpen: boolean;
  inspectorH: number;
  /** What the drawer shows: the files, or search across the folder. */
  drawerView: DrawerView;
  /** The outline docked beside the code, and its width. */
  outline: boolean;
  outlineW: number;
  /** The code and the preview scroll together. */
  scrollSync: boolean;
  /** The width scrubber over one emulated client. */
  widthRuler: boolean;
}
type DrawerView = 'files' | 'search';
function loadPrefs(): Prefs {
  let s: Partial<Prefs> = {};
  try {
    s = JSON.parse(globalThis.localStorage?.getItem(PREFS_KEY) || '{}') || {};
  } catch {
    s = {};
  }
  const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  return {
    mode: s.mode === 'output' || s.mode === 'split' ? s.mode : 'input',
    wrap: s.wrap !== false,
    drawer: s.drawer !== false,
    drawerSplit: s.drawerSplit === true,
    left: s.left !== false,
    right: s.right !== false,
    leftW: num(s.leftW, 560, 320, 1400),
    drawerW: num(s.drawerW, 236, 160, 520),
    splitW: num(s.splitW, 900, 480, 1800),
    toolsOpen: s.toolsOpen !== false,
    dataOpen: s.dataOpen !== false,
    zoom: typeof s.zoom === 'number' && s.zoom >= ZOOM_STEPS[0] && s.zoom <= ZOOM_STEPS[ZOOM_STEPS.length - 1] ? s.zoom : null,
    gridZoom: typeof s.gridZoom === 'number' && s.gridZoom >= GRID_STEPS[0] && s.gridZoom <= GRID_STEPS[GRID_STEPS.length - 1] ? s.gridZoom : GRID_SCALE,
    closedDirs: Array.isArray(s.closedDirs) ? s.closedDirs.filter((x) => typeof x === 'string') : [],
    last: typeof s.last === 'string' ? s.last : '',
    inspectorOpen: s.inspectorOpen === true,
    inspectorH: num(s.inspectorH, 320, 160, 1400),
    // The outline used to be a drawer view: it sits beside the code now.
    drawerView: s.drawerView === 'search' ? 'search' : 'files',
    outline: s.outline !== false,
    outlineW: num(s.outlineW, 210, 140, 420),
    scrollSync: s.scrollSync !== false,
    widthRuler: s.widthRuler !== false,
  };
}
const savePrefs = (p: Prefs) => {
  try {
    globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // private mode
  }
};

/* ---------- test data, per email (an XML file; see dataSet.ts, studioTree.ts) ---------- */

const DATA_KEY = 'mahmail.studio.data';
interface DocData {
  /** The XML's file name in the tree. */
  xmlName: string;
  xml: string;
  /** Derived values: Velocity #set lines run before the template (derived.vm). */
  prelude: string;
  /** The case shown. */
  active: number;
  /** Off: the preview shows the template as written. */
  on: boolean;
  /** Opened folder mode: subfolder holding XML, derived.vm, and optional cases/. */
  dataDir?: string;
  xmlMtime?: number;
  derivedMtime?: number;
  /** Opened folder mode: auto-write rendered cases (.eml + .html) to `<dataDir>/cases/`. */
  autoSaveCases?: boolean;
}
function loadAllData(lastDocId: string): Record<string, DocData> {
  const norm = (d: any): DocData | null =>
    d && typeof d.xml === 'string'
      ? {
          xmlName: typeof d.xmlName === 'string' ? d.xmlName : typeof d.name === 'string' ? d.name : 'test-data.xml',
          xml: d.xml,
          prelude: typeof d.prelude === 'string' ? d.prelude : '',
          active: Number(d.active) || 0,
          on: d.on !== false,
        }
      : null;
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(DATA_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return {};
    // Until 2026-12-17 one XML served every email: it goes to the email open last.
    if (typeof raw.xml === 'string') {
      const one = norm(raw);
      return one && lastDocId ? { [lastDocId]: one } : {};
    }
    const out: Record<string, DocData> = {};
    Object.entries(raw.byDoc || {}).forEach(([id, d]) => {
      const n = norm(d);
      if (n && !/^(__proto__|constructor|prototype)$/.test(id)) out[id] = n;
    });
    return out;
  } catch {
    return {};
  }
}
const saveAllData = (all: Record<string, DocData>) => {
  try {
    globalThis.localStorage?.setItem(DATA_KEY, JSON.stringify({ byDoc: all }));
  } catch {
    // private mode, or too big: kept for this session only
  }
};
/** A file name for pasted XML: its type ("APS-B001B.xml"), else its root tag. */
const xmlNameFor = (text: string) =>
  `${/\btype="([^"/\\]{1,60})"/.exec(text)?.[1] || /<([A-Za-z_][\w.-]*)[\s>]/.exec(text.replace(/<\?[\s\S]*?\?>/, ''))?.[1] || 'test-data'}.xml`;
const DEFAULT_XML = 'test-data.xml';
const isXmlFile = (f: { name: string; type?: string }) => /\.xml$/i.test(f.name) || /[/+]xml$/.test(f.type || '');

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};
const btn = (cls: string, html: string, title: string, onClick?: (ev: MouseEvent) => void): HTMLButtonElement => {
  const b = h('button', cls, html);
  b.type = 'button';
  if (title) {
    b.title = title;
    if (!b.textContent?.trim()) b.setAttribute('aria-label', title.split('\n')[0]);
  }
  onClick && b.addEventListener('click', onClick);
  return b;
};

export interface Studio {
  close: () => void;
  /** Add files (drop or picker). Test seam. */
  addFiles: (files: File[]) => Promise<void>;
  /** The open file's output with the tools on. */
  output: () => string;
  /** What the preview draws: the output, or the mock for the picked data case. Test seam. */
  previewHtml: () => string;
  /** Give the open email an XML test data file (drop or picker). Test seam. */
  loadData: (file: File) => Promise<void>;
  /** ⌘V XML outside the code: the open email's test data. Test seam. */
  pasteData: (text: string) => void;
  /** The files tree's paths (folders end with "/"). Test seam. */
  treePaths: () => string[];
  /** Click a row of the files tree. Test seam. */
  openPath: (path: string) => void;
  /** The row of what the editor shows. Test seam. */
  activePath: () => string | null;
  /** What the editor shows: the email, its XML, its derived values, a case table, or the image CID map. Test seam. */
  pane: () => 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  setMode: (mode: CodePaneMode) => void;
  /** Add images to the image library (picker or drop). Test seam. */
  addImages: (files: File[]) => Promise<void>;
  /** The message the shown email makes (send, .eml): HTML and inline parts. Test seam. */
  message: () => Promise<{ html: string; inline: Array<{ cid: string; filename: string; contentType: string; data: string }> }>;
  /** Connect a local directory handle directly (for tests). */
  connectFolder: (handle: FileSystemDirectoryHandle) => Promise<void>;
  /** Create a new email file (writes into the opened folder when connected). Test seam. */
  createEmail: (name: string, content?: string) => Promise<void>;
  /** Set/edit the current open editor text (email, XML, derived.vm, or cid-map.json). Test seam. */
  setCode: (text: string) => void;
  /** Write every case of the open email to `<dataDir>/cases/` (.eml + .html). Test seam. */
  saveCasesToDisk: () => Promise<number>;
  /** Update the CID image map (persists to `images/cid-map.json` when a folder is open). Test seam. */
  setCidMap: (map: CidMap) => Promise<void>;
  /** Toggle auto-saving rendered cases (.eml + .html) for the open email. Test seam. */
  setAutoSaveCases: (on: boolean) => Promise<void>;
  /** Flush any debounced disk writes (templates, XML, derived.vm, cid-map.json, studio.json). Test seam. */
  flushSaves: () => Promise<void>;
}

export interface StudioOptions {
  /** Code pane mode to open in (/minify opens Split). */
  mode?: CodePaneMode;
}

export function openStudio(editor: Editor, opts: StudioOptions = {}, onClose: () => void = () => undefined): Studio {
  ensureClientPreviewStyles();
  ensureStudioCss();
  const settings: PageSettings = loadSettings(DEFAULT_VARIANT);
  if (!variantOf(settings.current)) settings.current = DEFAULT_VARIANT;
  const prefs = loadPrefs();
  if (opts.mode) prefs.mode = opts.mode;

  let docs: Doc[] = [];
  let current: Doc | null = null;
  let folder: FileSystemDirectoryHandle | null = null;
  let folderEntries: FolderFileEntry[] = [];
  /** A remembered folder that needs a click to be allowed again. */
  let pendingFolder: FileSystemDirectoryHandle | null = null;
  let closed = false;
  /** DevTools under the preview (made at the start, below). */
  let inspector: Inspector | null = null;
  /** Opened folder persistence state (studio.json, auto-save timers, in-flight writes). */
  let configTimer = 0;
  let configDirty = false;
  let applyingConfig = false;
  let savingNow = 0;
  const pendingWrites = new Set<Promise<unknown>>();
  const autoSaveTimers = new Map<string, number>();
  const casesTimers = new Map<string, number>();
  const trackWrite = <T>(p: Promise<T>): Promise<T> => {
    savingNow++;
    paintTopSafe();
    const wrapped = p.finally(() => {
      pendingWrites.delete(wrapped);
      savingNow = Math.max(0, savingNow - 1);
      paintTopSafe();
    });
    pendingWrites.add(wrapped);
    return wrapped;
  };
  let paintTopSafe = () => {};
  let scheduleFolderConfig = () => {};
  const persistSettings = () => {
    if (folder) scheduleFolderConfig();
    else saveSettings(settings);
  };
  const persistPrefs = () => {
    if (folder) scheduleFolderConfig();
    else savePrefs(prefs);
  };

  /** Tool runs per file, reused while the file and the tools are unchanged. */
  const runs = new Map<string, { key: string; run: ToolRun }>();
  const runner = createToolsRunner();
  const cache = new SessionRenderCache({ maxEmulatedSlots: LOW_POWER ? 8 : 24 });
  /** Each draw's result, by render key (the client list counts and the caption). */
  const summaries = new Map<string, SummaryInfo>();
  const findingsBy = new Map<string, Findings>();
  /** The newest render wanted for a file + client + dark (older ones still drawing are dropped). */
  const latest = new Map<string, string>();
  /** Real renders, kept per file + client + dark with the content they were made from. */
  const reals = new Map<string, { hash: string; render: RealRender; slot: HTMLElement }>();

  const root = h('div', CLS);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Studio');

  /* ================= top bar ================= */
  const top = h('header', `${CLS}-top`);
  const topL = h('div', `${CLS}-top-l`);
  topL.append(brandBar(editor, () => close()));
  const crumb = btn(`${CLS}-crumb`, '', `Go to file (${mod('P')})`, () => openQuick());
  const topR = h('div', `${CLS}-top-r`);
  const syncBtn = btn(`${CLS}-btn`, `${uiIcon('reset')}<span>Sync</span>`, 'Pull changes made outside (VS Code…) from the folder', () => syncFolder(true));
  const saveBtn = btn(`${CLS}-btn`, `<span class="${CLS}-dot ${CLS}-dot-dirty"></span><span>Save</span>`, `Write your edits to the file on disk (${mod('S')})`, () => save());
  const sendBtn = btn(`${CLS}-btn`, `${uiIcon('send')}<span>Send</span>`, 'Send a test of the output', () => setSendPop(sendBg.hidden));
  sendBtn.setAttribute('aria-haspopup', 'dialog');
  const copyBtn = btn(`${CLS}-btn ${CLS}-btn-icon`, uiIcon('copy'), 'Copy the output (tools applied)', () => copyOutput());
  const dlBtn = btn(`${CLS}-btn ${CLS}-btn-icon`, uiIcon('import'), 'Download the output (tools applied)', () => {
    if (!current || !run()) return;
    try {
      downloadFile(output(), current.name, 'text/html');
    } catch {
      // no download API (tests)
    }
  });
  const closeBtn = btn(`${CLS}-btn ${CLS}-btn-icon`, uiIcon('close'), 'Close', () => close());
  /* Send: a modal listing everyone sent to before; tick any, add more. */
  const sendBg = h('div', `${CLS}-send-bg`);
  sendBg.hidden = true;
  const sendDlg = h('div', `${CLS}-send`);
  sendDlg.setAttribute('role', 'dialog');
  sendDlg.setAttribute('aria-modal', 'true');
  const sendTitleId = `${CLS}-send-t-${newId()}`;
  sendDlg.setAttribute('aria-labelledby', sendTitleId);
  const sendHead = h('div', `${CLS}-send-head`);
  const sendHeadText = h('div', `${CLS}-send-head-t`);
  const sendTitle = h('h2', `${CLS}-send-title`, 'Send a test');
  sendTitle.id = sendTitleId;
  const sendSubject = h('div', `${CLS}-send-subject`);
  sendHeadText.append(sendTitle, sendSubject);
  sendHead.append(sendHeadText, btn(`${CLS}-btn ${CLS}-btn-icon`, uiIcon('close'), 'Close (Esc)', () => setSendPop(false)));
  const toInput = h('input', `${CLS}-send-input`);
  toInput.type = 'text';
  toInput.placeholder = 'Add an address, or find one';
  toInput.setAttribute('aria-label', 'Add or find an address');
  toInput.setAttribute('autocomplete', 'off');
  toInput.setAttribute('inputmode', 'email');
  toInput.spellcheck = false;
  const sendAddBtn = btn(`${CLS}-btn ${CLS}-btn-subtle`, `${uiIcon('plus')}<span>Add</span>`, 'Add the address (Enter). Paste several, separated by commas, to add them all.', () => addTyped());
  const sendAdd = h('div', `${CLS}-send-add`);
  sendAdd.append(toInput, sendAddBtn);
  const sendAll = h('div', `${CLS}-send-all`);
  sendAll.setAttribute('role', 'checkbox');
  sendAll.tabIndex = 0;
  const sendAllChk = h('span', `${CLS}-chk`);
  const sendCount = h('span', `${CLS}-send-count`);
  sendAll.append(sendAllChk, h('span', `${CLS}-send-all-l`, 'Select all'), sendCount);
  const sendList = h('div', `${CLS}-send-list`);
  sendList.setAttribute('role', 'group');
  sendList.setAttribute('aria-label', 'Recipients');
  const sendErr = h('div', `${CLS}-send-err`);
  sendErr.setAttribute('role', 'alert');
  const fromLine = h('div', `${CLS}-send-from`);
  const sendGo = btn(`${CLS}-btn ${CLS}-btn-primary`, '', `Send the output to the ticked addresses (${mod('Enter')})`, () => send());
  const sendActs = h('div', `${CLS}-send-acts`);
  sendActs.append(btn(`${CLS}-btn`, 'Cancel', '', () => setSendPop(false)), sendGo);
  const sendFoot = h('div', `${CLS}-send-foot`);
  sendFoot.append(fromLine, sendActs);
  sendDlg.append(sendHead, sendAdd, sendAll, sendList, sendErr, sendFoot);
  sendBg.append(sendDlg);
  topR.append(syncBtn, saveBtn, h('span', `${CLS}-sep`), sendBtn, copyBtn, dlBtn, closeBtn);
  top.append(topL, crumb, topR);

  /* ================= left: files + code ================= */
  const left = h('section', `${CLS}-left`);
  const drawer = h('aside', `${CLS}-drawer`);
  const drawerHead = h('div', `${CLS}-pane-head`);
  const drawerTitle = h('span', `${CLS}-drawer-title`);
  const drawerActs = h('span', `${CLS}-drawer-acts`);
  const fileInput = h('input');
  fileInput.type = 'file';
  fileInput.accept = '.html,.htm,.vm,text/html';
  fileInput.multiple = true;
  fileInput.hidden = true;
  // + : new or added emails, and test data for the open one.
  const newBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('plus'), 'New email, add files, or add test data', (ev) => openAddMenu(ev.currentTarget as HTMLElement));
  newBtn.setAttribute('aria-haspopup', 'menu');
  const folderBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('folder'), 'Open a folder: edit it here or in VS Code, Sync pulls changes, Save writes back', () => openFolder());
  folderBtn.hidden = !supportsFolderPicker();
  drawerActs.append(newBtn, folderBtn);
  // The drawer's views, VS Code style: icons on the left.
  const viewTabs = h('div', `${CLS}-view-tabs`);
  viewTabs.setAttribute('role', 'tablist');
  const VIEWS: Array<[DrawerView, UiIconName, string]> = [
    ['files', 'layers', 'Files'],
    ['search', 'search', 'Search and replace in every email (Ctrl+Shift+F); export them all in a zip'],
  ];
  const viewBtns = VIEWS.map(([view, icon, title]) => {
    const b = btn(`${CLS}-view-tab`, uiIcon(icon), title, () => setDrawerView(view));
    b.setAttribute('role', 'tab');
    b.dataset.view = view;
    viewTabs.append(b);
    return b;
  });
  drawerHead.append(viewTabs, drawerTitle, drawerActs);
  // The image library: pictures, or a whole folder of them.
  const imageInput = h('input') as HTMLInputElement;
  imageInput.type = 'file';
  imageInput.accept = 'image/*,.png,.jpg,.jpeg,.gif,.webp,.svg';
  imageInput.multiple = true;
  imageInput.hidden = true;
  const imageDirInput = h('input') as HTMLInputElement;
  imageDirInput.type = 'file';
  imageDirInput.multiple = true;
  imageDirInput.setAttribute('webkitdirectory', '');
  imageDirInput.hidden = true;
  [imageInput, imageDirInput].forEach((input) =>
    input.addEventListener('change', () => {
      const files = Array.from(input.files || []);
      input.value = '';
      if (files.length) void addToLibrary(files);
    }),
  );
  const xmlInput = h('input');
  xmlInput.type = 'file';
  xmlInput.accept = '.xml,application/xml,text/xml';
  xmlInput.hidden = true;
  /** The email the picked XML goes to. */
  let xmlTarget: Doc | null = null;
  xmlInput.addEventListener('change', () => {
    const f = xmlInput.files?.[0];
    xmlInput.value = '';
    const d = xmlTarget || current;
    xmlTarget = null;
    f && d && loadXmlFile(f, d);
  });
  const pickXml = (d: Doc) => {
    xmlTarget = d;
    xmlInput.click();
  };
  // A remembered folder that needs a click to be allowed again.
  const reconnectSlot = h('div', `${CLS}-reconnect-slot`);
  const treeMount = h('div', `${CLS}-tree`);
  const drawerFoot = h('div', `${CLS}-drawer-foot`);
  const outlinePanel = createOutlinePanel({
    cls: CLS,
    outline: () => (current && pane === 'doc' && current.text !== null ? outlineOf(code.getInputValue()) : null),
    reveal: (n) => revealBlock(n),
    fold: (n) => code.toggleFoldAt(n.headStart),
    move: (n, target, where) => moveSection(n, target, where),
    addSection: () => addSection(),
    hide: () => setOutline(false),
  });
  drawer.append(drawerHead, reconnectSlot, treeMount, drawerFoot, fileInput, xmlInput, imageInput, imageDirInput);

  const codeCol = h('div', `${CLS}-code-col`);
  const codeHead = h('div', `${CLS}-pane-head`);
  const codeHeadL = h('div', `${CLS}-code-head-l`);
  const modeSeg = h('div', `${CLS}-seg`);
  modeSeg.setAttribute('role', 'radiogroup');
  modeSeg.setAttribute('aria-label', 'Code');
  const MODES: Array<[CodePaneMode, string, string]> = [
    ['input', 'Input', 'Your HTML (editable)'],
    ['output', 'Minify', 'The HTML with the tools applied (read-only)'],
    ['split', 'Split', 'Input and Minify side by side: the cursor in one highlights the same code in the other'],
  ];
  MODES.forEach(([m, label, title]) => {
    const b = btn('', label, title, () => code.setMode(m));
    b.setAttribute('role', 'radio');
    b.dataset.mode = m;
    modeSeg.appendChild(b);
  });
  // Test data open in the editor: "email › derived.vm" instead of the modes.
  const dataCrumb = h('div', `${CLS}-data-crumb`);
  dataCrumb.hidden = true;
  codeHeadL.append(modeSeg, dataCrumb);
  const codeHeadR = h('div', `${CLS}-code-head-r`);
  const outlineBtn = btn(
    `${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`,
    uiIcon('outline'),
    'Outline beside the code: sections, #if and Outlook blocks, and your own sections (Ctrl+Alt+R marks one)',
    () => setOutline(!prefs.outline),
  );
  const wrapBtn = btn(`${CLS}-btn ${CLS}-btn-xs`, 'Wrap', 'Wrap long lines', () => {
    prefs.wrap = !prefs.wrap;
    persistPrefs();
    code.setWrap(prefs.wrap);
    paintCodeHead();
  });
  const addMissingBtn = btn(
    `${CLS}-btn ${CLS}-btn-xs`,
    '',
    'Add a #set line for each value the template reads that neither the XML nor these lines give (guessed from its name)',
    () => {
      if (pane === 'cidmap') addMissingCidsToMap();
      else if (current) addMissing(current);
    },
  );
  addMissingBtn.hidden = true;
  // One case's data (a table in the editor's place): filter by name or value.
  const caseFilter = h('input', `${CLS}-case-filter`) as HTMLInputElement;
  caseFilter.type = 'search';
  caseFilter.placeholder = 'Filter';
  caseFilter.setAttribute('aria-label', 'Filter this case’s values');
  caseFilter.hidden = true;
  caseFilter.addEventListener('input', () => paintCaseView());
  caseFilter.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && caseFilter.value) {
      e.stopPropagation();
      caseFilter.value = '';
      paintCaseView();
    }
  });
  const caseEmlBtn = btn(`${CLS}-btn ${CLS}-btn-xs`, `${uiIcon('export')}<span>.eml</span>`, 'Export this case as a .eml file (opens in Outlook, Apple Mail…)', () => {
    const d = current;
    const dd = dataOf(d);
    if (d && dd) void exportCaseEml(d, dd.active);
  });
  caseEmlBtn.hidden = true;
  // Unminify: lays the HTML out again; only whitespace changes (see beautify.ts).
  const formatBtn = btn(
    `${CLS}-btn ${CLS}-btn-xs`,
    'Format',
    'Format the HTML: a tag a line, indented (Shift+Alt+F). Velocity and Outlook conditional comments stay intact; only whitespace changes',
    () => formatInput(),
  );
  codeHeadR.append(caseFilter, caseEmlBtn, addMissingBtn, formatBtn, wrapBtn, outlineBtn);
  codeHead.append(codeHeadL, codeHeadR);

  const code = createCodePane({
    initialMode: prefs.mode,
    initialWrap: prefs.wrap,
    onChange: (value) => onEdit(value),
    onSave: () => save(),
    onFormat: () => formatInput(),
    onCursor: (offset) => pane === 'doc' && outlinePanel.setCursor(offset),
    onScroll: () => {
      paintStickySoon();
      onCodeScroll();
      syncOutlineSoon();
    },
    onHover: (offset) => onCodeHover(offset),
    onPinToggle: (line) => togglePinAt(line),
    onPinStep: (dir) => stepPins(dir),
    onSectionWrap: () => addSection(),
    onSectionStep: (dir) => stepSections(dir),
    onModeChange: (m) => {
      // Test data shows Input only; that isn't your choice of mode.
      if (pane === 'doc') {
        prefs.mode = m;
        persistPrefs();
      }
      paintCodeHead();
      paintLayout();
    },
  });

  /* ---------- pins (bookmarks): Ctrl+Alt+B, listed in the Outline view ---------- */

  const PINS_KEY = 'mahmail.studio.pins';
  /** By email: `f:<path>` in a folder (kept in studio.json), `u:<id>` for an added file (kept in this browser). */
  const pinsBy = new Map<string, Pin[]>();
  const pinKey = (d: Doc) => (d.kind === 'folder' ? `f:${d.path}` : `u:${d.id}`);
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(PINS_KEY) || '{}');
    for (const [k, v] of Object.entries(raw || {})) if (Array.isArray(v) && v.length) pinsBy.set(`u:${k}`, v as Pin[]);
  } catch {
    // none kept
  }
  const pinsOf = (d: Doc | null) => (d ? pinsBy.get(pinKey(d)) ?? [] : []);
  let pinsSaveTimer = 0;
  const savePins = () => {
    if (folder) scheduleFolderConfig();
    clearTimeout(pinsSaveTimer);
    pinsSaveTimer = window.setTimeout(() => {
      const up: Record<string, Pin[]> = {};
      pinsBy.forEach((v, k) => k.startsWith('u:') && v.length && (up[k.slice(2)] = v));
      try {
        globalThis.localStorage?.setItem(PINS_KEY, JSON.stringify(up));
      } catch {
        // private mode
      }
    }, 300);
  };
  const setPinsOf = (d: Doc, pins: Pin[]) => {
    if (pins.length) pinsBy.set(pinKey(d), pins);
    else pinsBy.delete(pinKey(d));
    savePins();
    paintPins();
  };
  /** The open email's pins into the editor, found again in its text as it is now. */
  const applyPins = () => {
    if (pane !== 'doc' || !current || current.text === null) return;
    const pins = pinsOf(current);
    if (!pins.length) return code.setPins([]);
    const fixed = reanchor(pins, current.text.split(/\r?\n/));
    if (JSON.stringify(fixed) !== JSON.stringify(pins)) setPinsOf(current, fixed);
    code.setPins(fixed.map((p) => p.line));
  };
  const togglePinAt = (line: number) => {
    if (pane !== 'doc' || !current) return;
    const pins = togglePin(pinsOf(current), line, code.lineText(line));
    setPinsOf(current, pins);
    code.setPins(pins.map((p) => p.line));
    say(pins.some((p) => p.line === line) ? `Pinned line ${line} (Ctrl+Alt+L / J: next / previous)` : `Unpinned line ${line}`);
  };
  const goToLine = (line: number) => {
    const at = code.offsetOfLine(line);
    if (at !== null && at !== undefined) code.revealOffset(at, at);
  };
  const stepPins = (dir: 1 | -1) => {
    if (pane !== 'doc' || !current) return;
    const p = stepPin(pinsOf(current), code.getCursorLine(), dir);
    if (!p) return say('No pins in this file: Ctrl+Alt+B pins the cursor’s line');
    goToLine(p.line);
  };
  /** After an edit: the pins went where their lines went. */
  const followPins = () => {
    if (!current || pane !== 'doc' || !pinsBy.has(pinKey(current))) return;
    const pins = code.getPins().map((line) => ({ line, text: pinText(code.lineText(line)) }));
    const was = pinsOf(current);
    if (JSON.stringify(pins) !== JSON.stringify(was)) setPinsOf(current, pins);
  };
  const pinsList = createPinsList({
    cls: CLS,
    open: (key, pin) => {
      const d = docs.find((x) => pinKey(x) === key);
      if (!d) return;
      if (d !== current) select(d);
      if (pane !== 'doc') openPane(d, 'doc');
      // The file may still be reading: go once its text is in.
      const go = (tries = 40) => (current === d && d.text !== null ? goToLine(pin.line) : tries > 0 && window.setTimeout(() => go(tries - 1), 50));
      go();
    },
    remove: (key, pin) => {
      const d = docs.find((x) => pinKey(x) === key);
      if (!d) return;
      setPinsOf(d, pinsOf(d).filter((p) => p.line !== pin.line));
      if (d === current) applyPins();
    },
  });
  outlinePanel.el.insertBefore(pinsList.el, outlinePanel.el.querySelector(`.${CLS}-outline-list`));
  function paintPins() {
    pinsList.paint(
      docs
        .filter((d) => pinsBy.has(pinKey(d)))
        .sort((a, b) => (a === current ? -1 : b === current ? 1 : 0))
        .map((d) => ({ key: pinKey(d), name: d.kind === 'folder' ? d.path : d.name, current: d === current, pins: pinsOf(d) })),
    );
  }
  // Whenever an email's text is loaded into the editor, its pins go with it.
  for (const k of ['setFile', 'setInputValue'] as const) {
    const raw = code[k] as (...a: any[]) => void;
    (code as any)[k] = (...a: any[]) => {
      raw(...a);
      queueMicrotask(() => {
        applyPins();
        paintPins();
      });
    };
  }

  /* ---------- search & replace in every email, and the batch zip (the drawer's Search view) ---------- */

  const ensureRead = async (list: Doc[]) => {
    await Promise.all(list.filter((d) => d.text === null).map((d) => readDoc(d)));
  };
  const showCode = () => {
    if (!prefs.left) {
      prefs.left = true;
      persistPrefs();
      paintLayout();
    }
  };
  const searchPanel = createSearchPanel({
    cls: CLS,
    count: () => docs.length,
    files: async () => {
      await ensureRead(docs);
      return docs.map((d) => {
        const path = d.kind === 'folder' ? d.path : d.name;
        const cut = path.lastIndexOf('/');
        return { key: d.id, name: d.name, dir: cut > 0 ? path.slice(0, cut) : '', text: d.text ?? '' };
      });
    },
    open: (key, start, end) => {
      const d = docs.find((x) => x.id === key);
      if (!d) return;
      showCode();
      if (d !== current) select(d);
      if (pane !== 'doc') openPane(d, 'doc');
      const go = (tries = 40) => (current === d && d.text !== null ? code.revealOffset(start, end) : tries > 0 && window.setTimeout(() => go(tries - 1), 50));
      go();
    },
    replaceIn: async (key, re, replacement, regex) => {
      const d = docs.find((x) => x.id === key);
      if (!d) return 0;
      await ensureRead([d]);
      const r = replaceAll(d.text ?? '', re, replacement, regex);
      if (!r.count) return 0;
      if (d === current && pane === 'doc') {
        // The open email: one edit, Ctrl+Z undoes it.
        code.applySourceEdits([{ start: 0, end: code.getInputValue().length, text: r.text }]);
      } else {
        d.text = r.text;
        runs.delete(d.id);
        cache.invalidateFile(d.id);
        if (d.kind === 'folder') scheduleAutoSave(d);
        else persistUpload(d);
      }
      refreshTree();
      return r.count;
    },
    exportZip: (keys, minify) => void exportBatch(keys, minify),
    replaced: (n, files) => say(`Replaced ${n} in ${plural(files, 'file')} (the open email: Ctrl+Z undoes it)`, 'ok'),
  });
  drawer.insertBefore(searchPanel.el, drawerFoot);
  /** Every email (or those named) through the tools, minified or as set, in one zip. */
  async function exportBatch(keys: string[] | null, minify: boolean) {
    const list = keys ? docs.filter((d) => keys.includes(d.id)) : docs.slice();
    if (!list.length) return;
    say(`${minify ? 'Minifying' : 'Exporting'} ${plural(list.length, 'email')}…`);
    await ensureRead(list);
    const runner = createToolsRunner();
    const enc = new TextEncoder();
    const used = new Set<string>();
    const entries = [];
    try {
      for (const d of list) {
        const r = await runner.run(d.text ?? '', minify ? { ...settings.tools, minify: true } : settings.tools, settings.chars);
        let name = d.kind === 'folder' ? d.path : d.name;
        for (let k = 2; used.has(name.toLowerCase()); k++) name = name.replace(/(\.[^./]+)?$/, ` (${k})$1`);
        used.add(name.toLowerCase());
        entries.push({ name, data: enc.encode(r?.html ?? d.text ?? '') });
      }
      const zipName = `${safeName(folderName() || 'emails')}-${minify ? 'minified' : 'export'}.zip`;
      downloadFile(new Blob([zipStore(entries)], { type: 'application/zip' }), zipName, 'application/zip');
      say(`${minify ? 'Minified' : 'Exported'} ${plural(entries.length, 'email')} to ${zipName}`, 'ok');
    } catch (err) {
      say(`Couldn’t export: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      runner.dispose();
    }
  }
  let searchTimer = 0;
  const refreshSearchSoon = () => {
    if (prefs.drawerView !== 'search' || !drawerOn()) return;
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => searchPanel.refresh(), 600);
  };
  /** Ctrl+Shift+F: the Search view, with what's selected in the code. */
  const openSearch = () => {
    prefs.drawerView = 'search';
    if (!drawerOn()) isSplit() ? (prefs.drawerSplit = true) : (prefs.drawer = true);
    persistPrefs();
    paintDrawerView();
    paintLayout();
    searchPanel.focus(code.getSelectionText());
  };

  const sticky = createStickyHeader({
    cls: CLS,
    host: code.el.querySelector(`.${CLS}-input-box`) as HTMLElement,
    outline: () => (current && pane === 'doc' && current.text !== null && code.getMode() !== 'output' ? outlineOf(code.getInputValue()) : null),
    topLine: () => code.getTopLine(),
    lineOf: (o) => code.lineOfOffset(o),
    offsetOf: (l) => code.offsetOfLine(l),
    reveal: (n) => revealBlock(n),
  });
  let outlineFrame = 0;
  const syncOutlineSoon = () => {
    cancelAnimationFrame(outlineFrame);
    outlineFrame = requestAnimationFrame(() => syncOutlineView());
  };
  let stickyFrame = 0;
  const paintStickySoon = () => {
    cancelAnimationFrame(stickyFrame);
    stickyFrame = requestAnimationFrame(() => sticky.paint());
  };
  const caseView = h('div', `${CLS}-case-view`);
  caseView.hidden = true;
  // The code and its outline, side by side (the outline's left edge resizes it).
  const codeBody = h('div', `${CLS}-code-body`);
  const outlineGrip = h('div', `${CLS}-outline-grip`);
  outlineGrip.title = 'Drag to resize the outline (double-click: default width)';
  codeBody.append(code.el, outlineGrip, outlinePanel.el);
  codeCol.append(codeHead, codeBody, caseView);
  outlineGrip.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    outlineGrip.setPointerCapture?.(ev.pointerId);
    const startX = ev.clientX;
    const start = prefs.outlineW;
    root.dataset.resizing = '';
    const move = (e: PointerEvent) => {
      prefs.outlineW = Math.round(Math.min(420, Math.max(140, start - (e.clientX - startX))));
      paintOutlineRail();
    };
    const up = () => {
      delete root.dataset.resizing;
      outlineGrip.removeEventListener('pointermove', move);
      outlineGrip.removeEventListener('pointerup', up);
      persistPrefs();
    };
    outlineGrip.addEventListener('pointermove', move);
    outlineGrip.addEventListener('pointerup', up);
  });
  outlineGrip.addEventListener('dblclick', () => {
    prefs.outlineW = 210;
    persistPrefs();
    paintOutlineRail();
  });
  left.append(drawer, codeCol);

  /* ================= center: preview ================= */
  const center = h('main', `${CLS}-center`);
  const viewSeg = h('div', `${CLS}-seg`);
  viewSeg.setAttribute('role', 'radiogroup');
  viewSeg.setAttribute('aria-label', 'Preview');
  ([
    ['one', 'One', 'One client at a time'],
    ['all', 'All', 'Every ticked client side by side'],
  ] as const).forEach(([view, label, title]) => {
    const b = btn('', label, title, () => setView(view));
    b.setAttribute('role', 'radio');
    b.dataset.view = view;
    viewSeg.appendChild(b);
  });
  // What the shown client changed; it sits in the status bar beside the client's name.
  const summaryEl = h('span', `${CLS}-center-sum`);
  const rerenderBtn = btn(
    `${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`,
    uiIcon('reset'),
    'Render again (real renders skip their cache). With test data: this case now, then every other case',
    () => rerenderAll(current),
  );
  const darkBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon ${CLS}-dark-btn`, uiIcon('moon'), 'Dark mode, where the client’s dark mode is modeled', () => {
    settings.dark = !settings.dark;
    persistSettings();
    paintCenterBar();
    paintClients();
    renderPreview();
  });
  const cardToggle = btn(`${CLS}-card-toggle`, `${uiIcon('mail')}<span>Clients</span>${uiIcon('chevron')}`, 'Show or hide clients and tools', () => {
    prefs.right = !prefs.right;
    persistPrefs();
    paintLayout();
  });
  topR.insertBefore(cardToggle, sendBtn);
  const stage = h('div', `${CLS}-stage`);
  const slotsHost = h('div', `${CLS}-stage-slots`);
  /** Another width than the client's own, from the side grips (for that client only; null: its own). */
  let widthOver: { id: string; width: number } | null = null;
  const overWidth = () => (widthOver && widthOver.id === settings.current ? widthOver.width : null);
  let setPreviewWidth: (w: number | null) => void = () => {};
  /** Whether the side grips can resize what's shown: one emulated client. */
  const gripsOn = () => !!current && settings.view === 'one' && !REAL_IDS[settings.current] && !!variantOf(settings.current);
  const widthGrips = createWidthGrips({
    cls: CLS,
    frame: () => {
      if (!gripsOn()) return null;
      const slot = visibleSlot();
      const frame = slot?.dataset.kind === 'one' ? (slot.querySelector('.mjcp-layer:not(.is-pending) iframe:not([data-baseline])') as HTMLIFrameElement | null) : null;
      if (!frame || !frame.offsetWidth) return null;
      const rect = frame.getBoundingClientRect();
      return { rect, scale: rect.width / frame.offsetWidth };
    },
    area: () => {
      const r = stage.getBoundingClientRect();
      return new DOMRect(r.left, r.top, stage.clientWidth, stage.clientHeight);
    },
    state: () => {
      const v = variantOf(settings.current);
      const own = v?.width ?? 600;
      return { width: overWidth() ?? own, clientWidth: own, breakpoints: breakpointsOf(cssIndex(current?.text ?? '')) };
    },
    onInput: (w) => setPreviewWidth(w),
    onReset: () => setPreviewWidth(null),
  });
  const empty = h('div', `${CLS}-empty`);
  stage.append(slotsHost, empty);
  const findingsPop = h('div', `${CLS}-findings-pop`);
  findingsPop.hidden = true;
  const banner = h('div', `${CLS}-banner`);
  banner.hidden = true;
  const zoomBar = h('div', `${CLS}-zoom`);
  zoomBar.setAttribute('role', 'group');
  zoomBar.setAttribute('aria-label', 'Zoom');
  const zoomOut = btn(`${CLS}-zoom-btn`, uiIcon('minus'), 'Zoom out', () => stepZoom(-1));
  const zoomLabel = btn(`${CLS}-zoom-label`, '', '', () => resetZoom());
  const zoomIn = btn(`${CLS}-zoom-btn`, uiIcon('plus'), 'Zoom in', () => stepZoom(1));
  zoomBar.append(zoomOut, zoomLabel, zoomIn);
  center.append(stage, widthGrips.el, findingsPop, banner);
  stage.addEventListener('scroll', () => requestAnimationFrame(() => widthGrips.paint()), { passive: true });

  /* ================= right: clients + tools ================= */
  const right = h('aside', `${CLS}-right`);
  right.setAttribute('aria-label', 'Clients and tools');
  const clientsBox = h('div', `${CLS}-clients`);
  const clientList = h('div');
  const workers = h('div', `${CLS}-workers`);
  const workerLine = h('div', `${CLS}-worker-line`, `<i class="mjcp-dot" role="img"></i><span class="${CLS}-worker-text"></span>`);
  const getWorker = h('a', `${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('import'));
  getWorker.href = WORKER_DOWNLOAD;
  getWorker.setAttribute('download', '');
  getWorker.setAttribute('aria-label', 'Download the worker');
  getWorker.title = 'Download the worker: one file for a Windows PC with Office. Run mahmail-outlook-worker.bat.';
  const checkWorkerBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('reset'), 'Check the Windows worker now', () => checkWorker());
  workerLine.append(getWorker, checkWorkerBtn);
  workers.append(workerLine);
  clientsBox.append(clientList, workers);

  const tools = h('div', `${CLS}-tools`);
  const toolsHead = h('div', `${CLS}-tools-head`);
  const toolsFold = btn(`${CLS}-tools-fold`, `<span class="${CLS}-tools-head-l">${uiIcon('chevron')}<span>Tools</span></span><span class="${CLS}-tools-delta"></span>`, 'Show or hide the tools', () => {
    prefs.toolsOpen = !prefs.toolsOpen;
    persistPrefs();
    paintTools();
  });
  const allToolsSw = btn(`${CLS}-sw ${CLS}-sw-all`, '', 'Turn every tool on or off', () => toggleAllTools());
  allToolsSw.setAttribute('role', 'switch');
  toolsHead.append(toolsFold, allToolsSw);
  const toolsBody = h('div', `${CLS}-tools-body`);
  let charsOpen = false;
  const charsPanel = h('div', `${CLS}-chars-panel`);
  charsPanel.hidden = true;
  const toolRows = TOOLS.map((t) => {
    const row = h('div', `${CLS}-trow`);
    const l = h('div', `${CLS}-trow-l`);
    const label = btn(`${CLS}-tlabel`, esc(t.label), t.title, () => toggleTool(t.id));
    l.append(label);
    if (t.id === 'chars') {
      const more = btn(`${CLS}-tmore`, uiIcon('chevron'), 'Fix characters settings', () => {
        charsOpen = !charsOpen;
        paintTools();
      });
      l.append(more);
    }
    const delta = h('span', `${CLS}-tdelta`);
    const sw = btn(`${CLS}-sw`, '', t.label, () => toggleTool(t.id));
    sw.setAttribute('role', 'switch');
    row.append(l, delta, sw);
    toolsBody.append(row);
    if (t.id === 'chars') toolsBody.append(charsPanel);
    return { id: t.id, row, label, delta, sw };
  });
  CHAR_GROUPS.forEach((g) => {
    const grp = h('div', `${CLS}-chars-grp`);
    grp.textContent = g.label;
    charsPanel.append(grp);
    g.items.forEach((info) => {
      const opt = h('div', `${CLS}-chars-opt`);
      const name = h('span', '', esc(info.label));
      opt.title = info.title;
      const sw = btn(`${CLS}-sw`, '', info.label, () => {
        settings.chars[info.id] = !settings.chars[info.id];
        persistSettings();
        paintTools();
        process(0);
      });
      sw.setAttribute('role', 'switch');
      sw.dataset.opt = info.id;
      opt.append(name, sw);
      charsPanel.append(opt);
    });
  });
  tools.append(toolsHead, toolsBody);

  const cardHead = h('div', `${CLS}-chead`);
  const cardActs = h('div', `${CLS}-chead-acts`);
  cardActs.append(rerenderBtn, darkBtn);
  cardHead.append(viewSeg, cardActs);
  right.append(cardHead, clientsBox, tools);
  center.append(right);

  /* ================= body, splitters, status ================= */
  const body = h('div', `${CLS}-body`);
  const splitL = h('div', `${CLS}-splitter ${CLS}-split-l`);
  const splitD = h('div', `${CLS}-splitter ${CLS}-split-d`);
  splitD.title = 'Drag to resize the files (double-click: default width)';
  body.append(left, center, splitL, splitD);

  const leftToggle = btn(`${CLS}-st-btn`, `${uiIcon('panelLeft')}<span>Code</span>`, 'Show or hide the code', () => {
    prefs.left = !prefs.left;
    persistPrefs();
    paintLayout();
  });
  const drawerToggle = btn(`${CLS}-st-btn`, `${uiIcon('layers')}<span>Files</span>`, 'Show or hide the files', () => {
    const on = !drawerOn();
    isSplit() ? (prefs.drawerSplit = on) : (prefs.drawer = on);
    persistPrefs();
    paintLayout();
  });
  const folderText = h('span', `${CLS}-st-msg`);
  const msgText = h('span', `${CLS}-st-msg ${CLS}-st-note`);
  const clientStat = h('span', `${CLS}-st-msg`);
  // The test-data case shown, in the status bar: ‹ case 3/22 › (pick any in the tree).
  const casePill = h('div', `${CLS}-case-pill`);
  casePill.hidden = true;
  const casePrev = btn(`${CLS}-case-btn ${CLS}-case-prev`, uiIcon('chevron'), 'Previous case', () => stepCase(-1));
  const caseLabel = btn(`${CLS}-case-label`, '', '', () => revealCase());
  const caseNext = btn(`${CLS}-case-btn ${CLS}-case-next`, uiIcon('chevron'), 'Next case', () => stepCase(1));
  const caseDataBtn = btn(`${CLS}-case-btn ${CLS}-case-data`, uiIcon('data'), 'This case’s data: every value the template gets (again: back to the code)', () => current && toggleCaseData(current));
  casePill.append(casePrev, caseLabel, caseNext, caseDataBtn);
  const sizeStat = h('span', `${CLS}-st-size`);
  const problemsStat = btn(`${CLS}-st-btn`, '', 'Problems the client found', () => toggleFindings());
  // Inspect + DevTools (made with the Inspector, below).
  const inspectHost = h('span', `${CLS}-st-insp`);
  const scrollSyncBtn = btn(`${CLS}-st-btn ${CLS}-st-scrollsync`, uiIcon('link'), 'Scroll sync: the code and the preview scroll together (click: on or off)', () => {
    prefs.scrollSync = !prefs.scrollSync;
    persistPrefs();
    scrollSyncBtn.setAttribute('aria-pressed', String(prefs.scrollSync));
    renderPreview();
    if (prefs.scrollSync) onCodeScroll();
  });
  scrollSyncBtn.setAttribute('aria-pressed', String(prefs.scrollSync));
  const widthBtn = btn(`${CLS}-st-btn ${CLS}-st-width`, uiIcon('ruler'), 'Width grips on the preview’s sides: drag to try the email narrower or wider, its @media breakpoints as guides (click: show or hide)', () => {
    prefs.widthRuler = !prefs.widthRuler;
    persistPrefs();
    paintRuler();
  });
  // Each item under the pane it belongs to; right-click the bar to hide or move them (statusBar.ts).
  const statusItems: StatusItem[] = [
    { id: 'code', label: 'Code toggle', el: leftToggle, zone: 'codeL' },
    { id: 'files', label: 'Files toggle', el: drawerToggle, zone: 'codeL' },
    { id: 'folder', label: 'Folder', el: folderText, zone: 'codeL' },
    { id: 'messages', label: 'Messages', el: msgText, zone: 'codeL' },
    { id: 'size', label: 'Size: input → output', el: sizeStat, zone: 'codeR' },
    { id: 'case', label: 'Test data case', el: casePill, zone: 'viewL' },
    { id: 'client', label: 'Client and width', el: clientStat, zone: 'viewC' },
    { id: 'changes', label: 'What the client changed', el: summaryEl, zone: 'viewC' },
    { id: 'problems', label: 'Problems', el: problemsStat, zone: 'viewC' },
    { id: 'width', label: 'Width scrubber', el: widthBtn, zone: 'viewR' },
    { id: 'sync', label: 'Scroll sync', el: scrollSyncBtn, zone: 'viewR' },
    { id: 'inspect', label: 'Inspect and DevTools', el: inspectHost, zone: 'viewR' },
    { id: 'zoom', label: 'Zoom', el: zoomBar, zone: 'viewR' },
  ];
  const statusBar = createStatusBar(CLS, statusItems);
  const status = statusBar.el;

  const quickBg = h('div', `${CLS}-quick-bg`);
  quickBg.hidden = true;

  root.append(top, body, status, quickBg, sendBg);
  document.body.appendChild(root);

  /* ================= small helpers ================= */

  let msgTimer = 0;
  const say = (text: string, state: '' | 'ok' | 'error' = '') => {
    msgText.textContent = text;
    msgText.title = text;
    state ? (msgText.dataset.state = state) : delete msgText.dataset.state;
    clearTimeout(msgTimer);
    if (state !== 'error') msgTimer = window.setTimeout(() => (msgText.textContent = ''), 4000);
  };

  const run = () => (current ? runs.get(current.id)?.run ?? null : null);
  const output = () => run()?.html ?? '';
  const toolsKey = () => JSON.stringify([settings.tools, settings.chars]);

  /* ================= test data (per email) ================= */

  /** Format (Shift+Alt+F): the email's HTML laid out again, as one undo step. */
  const formatInput = () => {
    if (!current || pane !== 'doc') return say('Format works on the email’s HTML');
    const r = beautifyHtml(code.getInputValue());
    if (!r.ok) return say(r.error, 'error');
    if (!r.changed) return say('Already formatted');
    if (code.replaceInputKeepingCursor(r.text)) say('Formatted: only whitespace changed (Ctrl+Z undoes it)', 'ok');
    else say('Couldn’t format: the code changed meanwhile, try again', 'error');
  };

  /* --- the drawer's views (Files | Search); the outline beside the code and its actions --- */
  const setDrawerView = (view: DrawerView) => {
    // Clicking the open view again hides the drawer (as in VS Code).
    if (prefs.drawerView === view && drawerOn()) {
      isSplit() ? (prefs.drawerSplit = false) : (prefs.drawer = false);
    } else {
      prefs.drawerView = view;
      if (!drawerOn()) isSplit() ? (prefs.drawerSplit = true) : (prefs.drawer = true);
    }
    persistPrefs();
    paintDrawerView();
    paintLayout();
  };
  const paintDrawerTitle = () => {
    const v = prefs.drawerView;
    drawerTitle.textContent = v === 'search' ? 'Search' : folder ? folderName() : 'Files';
    drawerTitle.title = v === 'files' && folder ? `${folderName()} · ${plural(docs.filter((x) => x.kind === 'folder').length, 'file')}` : '';
    drawerActs.hidden = v !== 'files';
  };
  const paintDrawerView = () => {
    const v = prefs.drawerView;
    paintDrawerTitle();
    viewBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
    root.dataset.drawer = v;
    treeMount.hidden = v !== 'files';
    searchPanel.el.hidden = v !== 'search';
    if (v === 'search') searchPanel.refresh();
  };
  /** The outline shows beside the email's code (Input; not Minify, Split or test data). */
  const outlineShown = () => prefs.outline && pane === 'doc' && !!current && current.text !== null && code.getMode() === 'input';
  let outlineWasShown = false;
  let outlineLaidW = 0;
  function paintOutlineRail() {
    const on = outlineShown();
    outlinePanel.el.hidden = !on;
    outlineGrip.hidden = !on;
    codeBody.style.setProperty('--mhw-outline-w', `${prefs.outlineW}px`);
    outlineBtn.setAttribute('aria-pressed', String(prefs.outline));
    outlineBtn.hidden = pane !== 'doc' || !current || code.getMode() !== 'input';
    if (on && !outlineWasShown) {
      outlinePanel.refresh();
      syncOutlineView();
    }
    const w = on ? prefs.outlineW : 0;
    outlineWasShown = on;
    if (w !== outlineLaidW) {
      outlineLaidW = w;
      paintLayout();
    }
  }
  const setOutline = (on: boolean) => {
    prefs.outline = on;
    persistPrefs();
    paintOutlineRail();
  };
  /** Your own sections' start and end lines, marked in the code. */
  const paintSectionLines = () => {
    if (pane !== 'doc' || !current || current.text === null) return code.setSectionLines([]);
    const text = code.getInputValue();
    const lineOf = lineIndex(text);
    const marks: SectionLine[] = [];
    for (const n of flatten(outlineOf(text))) {
      if (n.kind !== 'region') continue;
      marks.push({ line: lineOf(n.headStart), kind: 'open', label: n.label });
      // The #endregion comment ends the block (when there is one).
      if (n.whole) marks.push({ line: lineOf(Math.max(n.headStart, n.end - 1)), kind: 'close', label: n.label });
    }
    code.setSectionLines(marks);
  };
  /** The outline tints the sections on screen. */
  const syncOutlineView = () => {
    if (!outlineShown()) return;
    const { first, last } = code.getVisibleLines();
    if (!first) return;
    outlinePanel.setView(code.offsetOfLine(first), code.offsetOfLine(last + 1));
  };
  let outlineTimer = 0;
  const refreshOutlineSoon = () => {
    clearTimeout(outlineTimer);
    outlineTimer = window.setTimeout(() => {
      paintSectionLines();
      if (!outlineShown()) return;
      outlinePanel.refresh();
      syncOutlineView();
    }, 250);
  };
  /**
   * Ctrl+Alt+R or the outline's +: the selected lines (or, with nothing selected, the section the
   * cursor is in) become a section of your own, its name selected to type over.
   */
  const addSection = () => {
    if (!current || pane !== 'doc' || current.text === null) return say('Open an email to mark a section in it');
    if (code.getMode() === 'output') code.setMode('input');
    const text = code.getInputValue();
    const sel = code.getSelectionLines();
    let { start, end } = sel;
    let name = 'Section';
    if (sel.empty) {
      const path = pathAt(outlineOf(text), code.getCursorOffset());
      const n = [...path].reverse().find((x) => x.whole && (x.kind === 'section' || x.kind === 'mso' || x.kind === 'if' || x.kind === 'loop'));
      if (n) {
        const lineOf = lineIndex(text);
        start = lineOf(n.start);
        end = lineOf(Math.max(n.start, n.end - 1));
        if (n.kind === 'section' && !/^<|^(table|tr|td|div)\b/i.test(n.label)) name = n.label.replace(/[^\w .:&'()-]/g, '').trim() || name;
      }
    }
    // Never through a tag, a comment or a <style>: the lines widen to whole ones.
    ({ start, end } = sectionLines(text, start, end));
    if (!code.wrapLinesAsSection(start, end, name)) {
      const r = wrapSection(text, start, end, name);
      if (!code.applySourceEdits([{ start: 0, end: text.length, text: r.text }])) return say('Couldn’t mark it: the code changed meanwhile', 'error');
      code.selectOffsets(r.nameStart, r.nameEnd);
    }
    if (!prefs.outline) setOutline(true);
    say(`Section marked (lines ${start}–${end + 2}): type its name, Tab when done. Ctrl+Alt+PageDown / PageUp step through sections`, 'ok');
  };
  /** Ctrl+Alt+PageDown / PageUp: your own sections (or the outline's top levels). */
  const stepSections = (dir: 1 | -1) => {
    if (!current || pane !== 'doc' || current.text === null) return;
    const n = stepSection(outlineOf(code.getInputValue()), code.getCursorOffset(), dir);
    if (!n) return say('No sections here: Ctrl+Alt+R marks the selected lines as one');
    revealBlock(n);
  };
  /** Goes to a block of the outline: the code marks it (and the preview scrolls to it when it can). */
  const revealBlock = (n: OutlineNode) => {
    if (!prefs.left) {
      prefs.left = true;
      persistPrefs();
      paintLayout();
    }
    code.revealOffset(n.headStart, n.headEnd);
    jumpPreviewTo(n.headStart);
  };
  /** Moves a whole block before or after another, as one undo step. */
  const moveSection = (n: OutlineNode, target: OutlineNode, where: 'before' | 'after') => {
    const text = code.getInputValue();
    const r = moveBlock(text, n, target, where);
    if (!r) return say('Only a whole block (its tags and #end inside it) can move, and not into itself', 'error');
    if (!code.applySourceEdits([{ start: 0, end: text.length, text: r.text }])) return say('Couldn’t move it: the code changed meanwhile', 'error');
    code.revealOffset(r.start, r.start);
    say(`Moved ${n.label} ${where} ${target.label} (Ctrl+Z undoes it)`, 'ok');
  };
  /** Set with the preview's sync (below); until then, nothing. */
  let jumpPreviewTo: (offset: number) => void = () => {};
  let onCodeScroll: () => void = () => {};
  let onCodeHover: (offset: number | null) => void = () => {};
  let clearMatches: () => void = () => {};

  const allData = loadAllData(prefs.last);
  /** Each email's XML parsed, redone when its text changes. */
  const parsedBy = new Map<string, { xml: string; name: string; set: DataSet | null; error: string }>();
  const dataOf = (d: Doc | null) => (d ? allData[d.id] ?? null : null);
  const parsedOf = (d: Doc | null) => {
    const dd = dataOf(d);
    if (!d || !dd) return null;
    let p = parsedBy.get(d.id);
    if (!p || p.xml !== dd.xml || p.name !== dd.xmlName) {
      p = { xml: dd.xml, name: dd.xmlName, set: null, error: '' };
      if (dd.xml.trim()) {
        try {
          p.set = parseDataXml(dd.xml, dd.xmlName);
        } catch (err) {
          p.error = err instanceof Error ? err.message : String(err);
        }
      }
      parsedBy.set(d.id, p);
    }
    if (p.set) dd.active = Math.max(0, Math.min(dd.active, p.set.cases.length - 1));
    return p;
  };
  const setOf = (d: Doc | null) => {
    const set = parsedOf(d)?.set;
    return set && set.cases.length ? set : null;
  };

  /** Ensure `dd.dataDir` is set for a folder email. */
  const ensureDataDir = (d: Doc, dd: DocData): string => {
    if (!dd.dataDir && d.entry) dd.dataDir = resolveEmailDataDir(d.entry, folderEntries);
    return dd.dataDir || stemOf(d.name);
  };

  /** Write `studio.json` to the opened folder. */
  const writeFolderConfigNow = async () => {
    clearTimeout(configTimer);
    configTimer = 0;
    if (!folder || applyingConfig) return;
    configDirty = false;
    const rootHandle = folder;
    const emails: Record<string, FolderEmailState> = {};
    for (const d of docs) {
      if (d.kind !== 'folder') continue;
      const dd = allData[d.id];
      const pins = pinsBy.get(`f:${d.path}`);
      if (!dd && !pins?.length) continue;
      emails[d.path] = {
        ...(dd
          ? {
              dataDir: ensureDataDir(d, dd),
              xmlFile: dd.xmlName,
              active: dd.active,
              on: dd.on,
              ...(dd.autoSaveCases ? { autoSaveCases: true } : {}),
            }
          : {}),
        ...(pins?.length ? { bookmarks: pins } : {}),
      };
    }
    const cfg: StudioFolderConfig = {
      version: 1,
      settings: compactSettingsForConfig(settings),
      prefs: {
        mode: prefs.mode,
        wrap: prefs.wrap,
        drawer: prefs.drawer,
        drawerSplit: prefs.drawerSplit,
        left: prefs.left,
        right: prefs.right,
        leftW: prefs.leftW,
        drawerW: prefs.drawerW,
        splitW: prefs.splitW,
        toolsOpen: prefs.toolsOpen,
        zoom: prefs.zoom,
        gridZoom: prefs.gridZoom,
        lastPath: current?.kind === 'folder' ? current.path : '',
        pane,
      },
      emails,
    };
    try {
      await trackWrite(writeStudioConfig(rootHandle, cfg));
    } catch {
      // read-only mount or permission revoked: keep in memory for this session
    }
  };
  scheduleFolderConfig = () => {
    if (!folder || applyingConfig) return;
    configDirty = true;
    clearTimeout(configTimer);
    configTimer = window.setTimeout(() => void writeFolderConfigNow(), 300);
  };

  /** Write a folder email's XML and/or `derived.vm` to disk; falls back to localStorage without a folder. */
  const persistEmailFiles = (d: Doc, opts: { xml?: boolean; derived?: boolean; prevXmlName?: string } = {}) => {
    if (!folder || d.kind !== 'folder') return;
    const dd = allData[d.id];
    if (!dd) return;
    const rootHandle = folder;
    const dir = ensureDataDir(d, dd);
    if (opts.xml) {
      const xmlName = dd.xmlName;
      const xml = dd.xml;
      void trackWrite(
        writeEmailXmlToFolder(rootHandle, dir, xmlName, xml, opts.prevXmlName).then((r) => {
          if (folder === rootHandle && allData[d.id] === dd) dd.xmlMtime = r.mtime;
        }),
      ).catch((err) => say(`Couldn’t save ${xmlName}: ${err instanceof Error ? err.message : String(err)}`, 'error'));
    }
    if (opts.derived) {
      const prelude = dd.prelude;
      void trackWrite(
        writeEmailDerivedToFolder(rootHandle, dir, prelude).then((r) => {
          if (folder === rootHandle && allData[d.id] === dd) dd.derivedMtime = r.mtime;
        }),
      ).catch((err) => say(`Couldn’t save ${DERIVED_NAME}: ${err instanceof Error ? err.message : String(err)}`, 'error'));
    }
  };

  const persistData = (d?: Doc | null, opts: { xml?: boolean; derived?: boolean; prevXmlName?: string } = {}) => {
    if (folder) {
      if (d && d.kind === 'folder') persistEmailFiles(d, opts);
      scheduleFolderConfig();
      return;
    }
    saveAllData(allData);
  };

  /* ---------- the image library & CID map (imageLibrary.ts) ---------- */

  /** Images you added (kept in this browser when no folder is open) and those in the opened folder. */
  let libAdded: LibImage[] = [];
  let libFolder: LibImage[] = [];
  /** Explicit image ID (`cid:`) -> filename map (persisted to `images/cid-map.json` when a folder is open). */
  let cidMap: CidMap = loadCidMap();
  let cidMapText = Object.keys(cidMap).length ? serializeCidMap(cidMap) : '{\n  \n}\n';
  let cidMapError = '';
  let cidMapMtime = 0;
  let cidMapOnDisk = false;
  let cidMapTimer = 0;
  let cidMapDirty = false;
  let lib = indexImages([], [], cidMap);
  /** Changes when the library does: renders made with other images are redone. */
  let libSig = '';
  const libUrls = new Map<Blob, string>();
  const libUrl = (img: LibImage) => {
    let u = libUrls.get(img.blob);
    if (!u) {
      try {
        u = typeof URL.createObjectURL === 'function' && img.blob instanceof Blob ? URL.createObjectURL(img.blob) : '';
      } catch {
        u = '';
      }
      libUrls.set(img.blob, u);
    }
    return u;
  };
  /** The library's folder opens once after you add to it. */
  let revealImages = false;
  const libChanged = () => {
    const activeAdded = folder ? [] : libAdded;
    lib = indexImages(activeAdded, libFolder, cidMap);
    const live = new Set(lib.images.map((i) => i.blob));
    libUrls.forEach((u, b) => {
      if (live.has(b)) return;
      u && URL.revokeObjectURL(u);
      libUrls.delete(b);
    });
    const mapSig = Object.entries(cidMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
    libSig = `${lib.images.map((i) => `${i.name}:${i.blob.size}:${(i.blob as File).lastModified || 0}:${i.source}`).join('|')}#${mapSig}`;
    pv = null;
    refreshTree();
    paintCodeHead();
    paintStatus();
    renderPreview();
  };
  /** The preview's HTML: library images, then project assets and cid placeholders. */
  const previewAssets = (html: string) => resolveAssets(previewImages(html, lib, libUrl), editor);
  /**
   * A message (send, .eml, the Windows worker): library images as inline
   * parts under the template's own cid; other images this tab can read
   * packed too, cid placeholders drawn.
   */
  const payloadOf = async (html: string) => {
    const marked = markImages(html, lib);
    return packImages(unmarkImages(resolveAssets(marked.html, editor)), await inlineParts(marked.used));
  };

  const writeCidMapNow = async () => {
    clearTimeout(cidMapTimer);
    cidMapTimer = 0;
    cidMapDirty = false;
    if (folder) {
      const rootHandle = folder;
      const text = cidMapText;
      try {
        const r = await trackWrite(writeCidMapToFolder(rootHandle, text));
        if (folder === rootHandle) {
          cidMapMtime = r.mtime;
          cidMapOnDisk = true;
        }
      } catch (err) {
        say(`Couldn’t save ${CID_MAP_PATH}: ${err instanceof Error ? err.message : String(err)}`, 'error');
      }
    } else {
      saveCidMap(cidMap);
    }
  };

  const applyCidMapObject = async (next: CidMap) => {
    cidMap = { ...next };
    cidMapText = serializeCidMap(cidMap);
    cidMapError = '';
    if (pane === 'cidmap') code.setInputValue(cidMapText);
    libChanged();
    await writeCidMapNow();
  };

  const addMissingCidsToMap = () => {
    const miss = current?.text ? missingCids(current.text, lib) : [];
    if (!miss.length) return false;
    const next: CidMap = { ...cidMap };
    let added = 0;
    for (const id of miss) {
      const exists = Object.keys(next).some((k) => normalizeCidKey(k).toLowerCase() === id.toLowerCase());
      if (!exists) {
        next[id] = '';
        added++;
      }
    }
    if (!added) return false;
    void applyCidMapObject(next);
    revealImages = true;
    openCidMap();
    say(`Added ${plural(added, 'image ID')} to ${CID_MAP_NAME}: set each filename`, 'ok');
    return true;
  };

  const promptMapCidToImage = async (img: LibImage) => {
    const miss = current?.text ? missingCids(current.text, lib) : [];
    const targetVal = img.path && img.path.toLowerCase().startsWith(`${IMAGES_FOLDER}/`) ? img.path.slice(IMAGES_FOLDER.length + 1) : img.path || img.name;
    let picked = '';
    if (miss.length) {
      const selectEl = kitEl('select', { class: `${KIT_W}-input` }) as HTMLSelectElement;
      miss.forEach((id) => selectEl.append(kitEl('option', { value: id }, `cid:${id}`)));
      selectEl.append(kitEl('option', { value: '__custom__' }, 'Other ID…'));
      const customInput = kitEl('input', { class: `${KIT_W}-input`, type: 'text', placeholder: 'e.g. headerLogo (without cid:)', hidden: true }) as HTMLInputElement;
      selectEl.addEventListener('change', () => {
        customInput.hidden = selectEl.value !== '__custom__';
        if (!customInput.hidden) customInput.focus();
      });
      const body = kitEl(
        'div',
        { class: `${KIT_W}-field` },
        kitEl('label', { class: `${KIT_W}-label` }, `Image ID (cid:) to map to ${targetVal}`),
        selectEl,
        customInput,
        kitEl('p', { class: `${KIT_W}-hint` }, `Saved in ${folder ? CID_MAP_PATH : CID_MAP_NAME}.`),
      );
      const res = await dialog({
        title: `Map image ID → ${img.name}`,
        body,
        buttons: [
          { label: 'Cancel', value: '' },
          { label: 'Map', value: 'ok', primary: true },
        ],
      });
      if (res !== 'ok') return;
      picked = selectEl.value === '__custom__' ? customInput.value : selectEl.value;
    } else {
      const res = await promptDialog(`Map image ID → ${img.name}`, {
        label: 'Image ID (cid:)',
        placeholder: 'e.g. headerLogo (without cid:)',
        ok: 'Map',
        hint: `Maps cid:<id> in your templates to ${targetVal} (saved in ${folder ? CID_MAP_PATH : CID_MAP_NAME}).`,
      });
      if (!res) return;
      picked = res;
    }
    const key = normalizeCidKey(picked);
    if (!key) return;
    const next: CidMap = { ...cidMap };
    // Replace any existing key differing only in case.
    for (const k of Object.keys(next)) {
      if (normalizeCidKey(k).toLowerCase() === key.toLowerCase()) delete next[k];
    }
    next[key] = targetVal;
    await applyCidMapObject(next);
    say(`Mapped cid:${key} → ${targetVal}`, 'ok');
  };

  const unmapCidKey = async (cidKey: string) => {
    const next: CidMap = { ...cidMap };
    delete next[cidKey];
    await applyCidMapObject(next);
    say(`Unmapped cid:${cidKey}`);
  };

  const addToLibrary = async (files: File[]) => {
    const imgs = files.filter(isImageFile);
    if (!imgs.length) {
      say('No images there (.png, .jpg, .gif, .webp, .svg)', 'error');
      return;
    }
    if (folder) {
      const rootHandle = folder;
      if (!(await requestFolderPermission(rootHandle, 'readwrite'))) {
        say('Writing to the folder was not allowed', 'error');
        return;
      }
      let written = 0;
      for (const f of imgs) {
        try {
          await trackWrite(writeImageToFolder(rootHandle, f));
          written++;
        } catch (err) {
          say(`Couldn’t save ${f.name}: ${err instanceof Error ? err.message : String(err)}`, 'error');
        }
      }
      if (closed || folder !== rootHandle) return;
      revealImages = true;
      await loadFolderImages(rootHandle);
      if (written) say(`${plural(written, 'image')} saved to ${IMAGES_FOLDER}/`, 'ok');
      return;
    }
    const n = await addImages(imgs);
    libAdded = await loadAddedImages();
    if (closed) return;
    revealImages = true;
    libChanged();
    say(`${plural(n, 'image')} in the image library`, 'ok');
  };
  const dropImage = async (img: LibImage) => {
    if (folder && img.source === 'folder' && img.path) {
      await trackWrite(removeImageFromFolder(folder, img.path));
      if (closed) return;
      await loadFolderImages(folder);
      say(`${img.name} removed from ${IMAGES_FOLDER}/`);
      return;
    }
    await removeImage(img.name);
    libAdded = await loadAddedImages();
    if (closed) return;
    libChanged();
    say(`${img.name} removed from the image library`);
  };
  const clearLibrary = async () => {
    const n = libAdded.length;
    await clearAddedImages();
    libAdded = [];
    if (closed) return;
    libChanged();
    say(`${plural(n, 'added image')} removed${libFolder.length ? ' (the folder’s images stay)' : ''}`);
  };
  /** The opened folder's images join the library (read again on Sync). */
  const loadFolderImages = async (handle: FileSystemDirectoryHandle | null) => {
    let next: LibImage[] = [];
    if (handle) {
      try {
        next = (await scanFolderImages(handle)).map((f) => ({ name: f.name, type: mimeOf(f.name, f.file.type), blob: f.file, source: 'folder' as const, path: f.path }));
      } catch {
        next = [];
      }
    }
    if (closed) return;
    const sig = (list: LibImage[]) => list.map((i) => `${i.path}:${i.blob.size}:${(i.blob as File).lastModified || 0}`).join('|');
    if (sig(next) === sig(libFolder)) return;
    libFolder = next;
    libChanged();
  };

  /** What the preview draws, kept while the output, case and derived values are the same. */
  type PreviewOf = { out: string; set: DataSet | null; on: boolean; active: number; prelude: string; vm: boolean; lib: string; html: string; hash: string; error: string };
  let pv: PreviewOf | null = null;
  const preview = () => (pv = previewOf(output(), pv));
  /** `out` (an output of the tools) as the preview draws it: the case's values in, when data is on. */
  const previewOf = (out: string, pv: PreviewOf | null): PreviewOf => {
    const dd = dataOf(current);
    const set = setOf(current);
    const on = !!(set && dd?.on);
    const active = dd?.active ?? 0;
    const prelude = dd?.prelude ?? '';
    if (pv && pv.out === out && pv.set === set && pv.on === on && pv.active === active && pv.prelude === prelude && pv.lib === libSig) return pv;
    const vm = pv && pv.out === out ? pv.vm : VELOCITY_SYNTAX_RE.test(out);
    let html = out;
    let error = '';
    if (on && vm && out) {
      try {
        html = renderCase(out, set!.cases[active], prelude);
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
    }
    // Other library images, another picture: the hash (and the renders kept by it) changes with them.
    return { out, set, on, active, prelude, vm, lib: libSig, html, hash: hashString(libSig ? `${html}\u0000${libSig}` : html), error };
  };
  const previewHtml = () => preview().html;

  /* --- the Inspector's copy: the email with its tags' ids, for the inspected preview only --- */

  /** Per email: the tools' run of the tagged source (null while it runs), and the index of the ids. */
  const tagged = new Map<string, { key: string; index: SourceIndex; run: ToolRun | null }>();
  let inspRunner: ToolsRunner | null = null;
  let ipv: PreviewOf | null = null;
  /** The index each inspectable slot was drawn with. */
  const slotIndex = new WeakMap<HTMLElement, SourceIndex>();
  /** Slots DevTools changed live: no longer what their key says (an undo back to that text redraws). */
  const editedSlots = new WeakSet<HTMLElement>();
  /**
   * One emulated client with DevTools open or scroll sync on: drawn from the tagged copy (its elements name
   * their source). Copy, Download, .eml, Send and real renders never are.
   */
  const inspectedView = () => (!!inspector?.isOpen() || prefs.scrollSync) && settings.view === 'one' && !REAL_IDS[settings.current];
  /** The tagged copy of `d` as it is now, run through the tools (started when `start` and not there yet). */
  const taggedFor = (d: Doc | null, start: boolean) => {
    if (!d || d.text === null) return null;
    const key = `${hashString(d.text)}|${toolsKey()}`;
    const have = tagged.get(d.id);
    if (have && have.key === key) return have.run ? have : null;
    if (!start) return null;
    const { taggedHtml, index } = tagSourceForPreview(d.text);
    const entry: { key: string; index: SourceIndex; run: ToolRun | null } = { key, index, run: null };
    tagged.set(d.id, entry);
    (inspRunner = inspRunner || createToolsRunner()).run(taggedHtml, settings.tools, settings.chars).then((r) => {
      if (closed || tagged.get(d.id) !== entry) return;
      if (!r) {
        // Superseded by another email's run: asked again when needed.
        tagged.delete(d.id);
        return;
      }
      entry.run = r;
      if (d === current && inspectedView()) renderPreview();
    });
    return null;
  };
  /** What the inspected preview draws (null while the tagged copy is on its way). */
  const inspectedPreview = (start = true) => {
    const t = taggedFor(current, start);
    if (!t) return null;
    ipv = previewOf(t.run!.html, ipv);
    // DevTools draws it in its own sandbox (scripts on): kept apart from the plain tagged copy.
    return { html: ipv.html, hash: inspector?.isOpen() ? `${ipv.hash}|devtools` : ipv.hash, index: t.index };
  };
  const INSPECT_DRAW = { inspect: { sandbox: INSPECT_SANDBOX, prepare: (html: string) => inspectableHtml(html) } };
  /** A case is rendered into the preview (data on, and the file has Velocity). */
  const caseShown = () => {
    const p = preview();
    return p.on && p.vm && !!p.out;
  };
  /** Renders are kept per file and case. */
  const viewId = (d: Doc) => (caseShown() ? `${d.id}~${dataOf(d)?.active ?? 0}` : d.id);

  /** Names the template reads that neither its XML nor its derived values give. */
  const missingFor = (d: Doc | null) => {
    const set = setOf(d);
    const dd = dataOf(d);
    const text = d?.text || '';
    return set && dd && VELOCITY_SYNTAX_RE.test(text) ? missingNames(text, set, dd.prelude) : [];
  };
  const guessesIn = (prelude: string) => (prelude.match(/## (guess|unknown)/g) || []).length;
  /** Drafts a #set line for each missing name (appended; your lines stay). False when nothing was added. */
  const addMissing = (d: Doc) => {
    const names = missingFor(d);
    const dd = dataOf(d);
    const set = setOf(d);
    if (!dd || !set || !names.length) return false;
    const lines = suggestDerived(names, d.text || '', set);
    if (!lines.trim()) return false;
    dd.prelude = dd.prelude.trim() ? `${dd.prelude.replace(/\s+$/, '')}\n${lines}` : lines;
    persistData(d, { derived: true });
    if (d === current && pane === 'derived') code.setInputValue(dd.prelude);
    if (dd.autoSaveCases) scheduleAutoSaveCases(d);
    return true;
  };
  /** New data on a template: draft its derived values once. */
  const autoDraft = (d: Doc | null) => {
    const dd = dataOf(d);
    return !!(d && dd && !dd.prelude.trim() && addMissing(d));
  };

  const dataChanged = () => {
    refreshTree();
    paintTop();
    paintCodeHead();
    paintStatus();
    paintCaseView();
    renderPreview();
  };

  /* ---------- the editor shows the email, its XML, its derived values, or cid-map.json ---------- */

  /** 'case': the shown case's values, as a table in the editor's place. 'cidmap': images/cid-map.json. */
  type Pane = 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  let pane: Pane = 'doc';
  /** The email's file name, its XML's, derived.vm, or cid-map.json (as the tree shows them). */
  const paneName = (d: Doc, p: Pane) => {
    if (p === 'cidmap') return CID_MAP_FILE;
    if (p === 'case') {
      const c = setOf(d)?.cases[dataOf(d)?.active ?? 0];
      return c ? c.label : 'case';
    }
    const path = p === 'xml' ? treeModel.xmlPath.get(d.id) : p === 'derived' ? treeModel.derivedPath.get(d.id) : null;
    return path ? path.slice(path.lastIndexOf('/') + 1) : p === 'xml' ? dataOf(d)?.xmlName || 'test-data.xml' : p === 'derived' ? DERIVED_NAME : d.name;
  };
  const openCidMap = () => {
    pane = 'cidmap';
    showCaseView(false);
    code.setFile('__cidmap__', cidMapText, '', 'json');
    if (code.getMode() !== 'input') code.setMode('input');
    if (!prefs.left) {
      prefs.left = true;
      paintLayout();
    }
    persistPrefs();
    paintCodeHead();
    syncTreeActive();
  };
  const openPane = (d: Doc, p: Pane) => {
    if (p === 'cidmap') return openCidMap();
    if (p !== 'doc' && !dataOf(d)) p = 'doc';
    if (d !== current) select(d);
    if (current !== d) return;
    pane = p;
    showCaseView(p === 'case');
    if (p === 'case') {
      // The preview shows the case the table lists.
      const dd = dataOf(d)!;
      if (!dd.on) {
        dd.on = true;
        persistData(d);
        dataChanged();
      }
      paintCaseView();
    } else if (p === 'doc') {
      code.setFile(d.id, d.text ?? '', runs.get(d.id)?.run.html ?? '');
      if (code.getMode() !== prefs.mode) code.setMode(prefs.mode);
    } else {
      const dd = dataOf(d)!;
      // Data has no Minify: the editor shows Input while it's open (your mode comes back with the email).
      code.setFile(`${d.id}#${p}`, p === 'xml' ? dd.xml : dd.prelude, '', p === 'xml' ? 'xml' : 'html');
      if (code.getMode() !== 'input') code.setMode('input');
    }
    if (!prefs.left) {
      prefs.left = true;
      paintLayout();
    }
    persistPrefs();
    paintCodeHead();
    syncTreeActive();
  };

  let dataTimer = 0;
  let pendingDataEdit: { doc: Doc; kind: 'xml' | 'derived'; prevXmlName?: string } | null = null;
  const commitDataEdit = () => {
    clearTimeout(dataTimer);
    dataTimer = 0;
    const job = pendingDataEdit;
    pendingDataEdit = null;
    if (!job || closed) return;
    const { doc: d, kind: p } = job;
    const dd = dataOf(d);
    if (!dd) return;
    let prevXmlName = job.prevXmlName;
    // XML pasted into an empty file takes its name from its type.
    if (p === 'xml' && dd.xmlName === DEFAULT_XML && dd.xml.trim()) {
      const named = xmlNameFor(dd.xml);
      if (named !== DEFAULT_XML && parsedOf(d)?.set) {
        prevXmlName = dd.xmlName;
        dd.xmlName = named;
      }
    }
    persistData(d, p === 'xml' ? { xml: true, prevXmlName } : { derived: true });
    const p2 = parsedOf(d);
    if (p === 'xml' && p2?.set && autoDraft(d)) say(`${plural(p2.set.cases.length, 'case')} · derived values drafted in ${DERIVED_NAME}`, 'ok');
    if (dd.autoSaveCases) scheduleAutoSaveCases(d);
    dataChanged();
  };

  const commitCidMapEdit = () => {
    clearTimeout(cidMapTimer);
    cidMapTimer = 0;
    if (closed || !cidMapDirty) return;
    const parsed = parseCidMap(cidMapText);
    cidMapError = parsed.error;
    if (!parsed.error) cidMap = parsed.map;
    libChanged();
    void writeCidMapNow();
  };

  /** Typing in the XML, derived.vm, or cid-map.json. */
  const onDataEdit = (value: string) => {
    if (pane === 'cidmap') {
      cidMapText = value;
      cidMapDirty = true;
      clearTimeout(cidMapTimer);
      cidMapTimer = window.setTimeout(commitCidMapEdit, 300);
      return;
    }
    const d = current;
    const dd = dataOf(d);
    if (!d || !dd) return;
    const p = pane;
    if (p === 'case' || p === 'doc') return;
    if (p === 'xml') dd.xml = value;
    else dd.prelude = value;
    pendingDataEdit = { doc: d, kind: p, prevXmlName: pendingDataEdit?.doc === d && pendingDataEdit.kind === p ? pendingDataEdit.prevXmlName : undefined };
    clearTimeout(dataTimer);
    dataTimer = window.setTimeout(commitDataEdit, 300);
  };

  /** Attach XML to an email (replacing its XML; its derived values stay). Empty text: a file to paste into. */
  const attachXml = (d: Doc, text: string, name: string) => {
    if (text.trim()) {
      try {
        parseDataXml(text, name);
      } catch (err) {
        say(err instanceof Error ? err.message : 'Couldn’t read that XML', 'error');
        return false;
      }
    }
    const was = allData[d.id];
    const dataDir = was?.dataDir || (folder && d.entry ? resolveEmailDataDir(d.entry, folderEntries) : undefined);
    allData[d.id] = {
      xmlName: name,
      xml: text,
      prelude: was?.prelude ?? '',
      active: was && was.xmlName === name ? was.active : 0,
      on: true,
      ...(dataDir ? { dataDir } : {}),
      ...(was?.autoSaveCases ? { autoSaveCases: true } : {}),
    };
    persistData(d, { xml: true, prevXmlName: was?.xmlName });
    if (d !== current) select(d);
    const set = setOf(d);
    if (set) say(`${plural(set.cases.length, 'case')} from ${name}`, 'ok');
    autoDraft(d);
    newGroups.add(d.id);
    if (pane !== 'doc' && pane !== 'cidmap' && current === d) openPane(d, pane);
    if (allData[d.id]?.autoSaveCases) scheduleAutoSaveCases(d);
    dataChanged();
    return true;
  };
  const loadXmlFile = async (f: File, d: Doc) => {
    try {
      attachXml(d, await f.text(), f.name);
    } catch (err) {
      say(err instanceof Error ? err.message : 'Couldn’t read that XML', 'error');
    }
  };
  /** Paste test data: the XML file opens empty in the editor, ready for ⌘V. */
  const pasteXml = (d: Doc) => {
    if (!dataOf(d)) attachXml(d, '', DEFAULT_XML);
    openPane(d, 'xml');
    say(`Paste the XML into ${paneName(d, 'xml')} (${mod('V')})`);
    setTimeout(() => code.focus(), 30);
  };
  const removeData = (d: Doc) => {
    const old = allData[d.id];
    if (!old) return;
    delete allData[d.id];
    parsedBy.delete(d.id);
    if (folder && d.kind === 'folder' && old.dataDir) {
      void trackWrite(removeEmailDataFromFolder(folder, old.dataDir, old.xmlName));
    }
    persistData();
    if (d === current && pane !== 'doc' && pane !== 'cidmap') openPane(d, 'doc');
    say(`Test data removed from ${d.name}`);
    dataChanged();
  };
  const setDataOn = (d: Doc, on: boolean) => {
    const dd = dataOf(d);
    if (!dd) return;
    dd.on = on;
    persistData(d);
    if (d !== current) select(d);
    dataChanged();
  };
  const pickCase = (d: Doc, i: number) => {
    const dd = dataOf(d);
    const set = setOf(d);
    if (!dd || !set) return;
    dd.active = Math.max(0, Math.min(i, set.cases.length - 1));
    dd.on = true;
    persistData(d);
    if (d !== current) select(d);
    dataChanged();
  };
  const stepCase = (dir: 1 | -1) => {
    const set = setOf(current);
    const dd = dataOf(current);
    if (current && set && dd) pickCase(current, (dd.active + dir + set.cases.length) % set.cases.length);
  };
  /** Show the case in the tree. */
  const revealCase = () => {
    const d = current;
    const dd = dataOf(d);
    const path = d && dd ? treeModel.casePaths.get(d.id)?.[dd.active] : null;
    if (!d || !path) return;
    if (!drawerOn()) {
      isSplit() ? (prefs.drawerSplit = true) : (prefs.drawer = true);
      persistPrefs();
      paintLayout();
    }
    [treeModel.groupPath.get(d.id), path.slice(0, path.lastIndexOf('/') + 1)].forEach((dir) => {
      const item = dir ? tree.getItem(dir) || tree.getItem(dir.replace(/\/$/, '')) : null;
      if (item && 'expand' in item) item.expand();
    });
    requestAnimationFrame(() => tree.scrollToPath(path, { focus: true, offset: 'nearest' }));
  };

  /* ---------- one case's data: a table in the editor's place ---------- */

  function showCaseView(on: boolean) {
    caseView.hidden = !on;
    codeBody.style.display = on ? 'none' : '';
    caseFilter.hidden = !on;
    caseEmlBtn.hidden = !on;
    wrapBtn.hidden = on;
    if (!on) caseFilter.value = '';
  }
  /** Shows the shown case's values (again: back to the email's code). */
  const toggleCaseData = (d: Doc) => (pane === 'case' && current === d ? openPane(d, 'doc') : openPane(d, 'case'));
  const showCaseData = (d: Doc, i: number) => {
    pickCase(d, i);
    openPane(d, 'case');
  };

  function paintCaseView() {
    if (pane !== 'case' || caseView.hidden) return;
    caseView.innerHTML = '';
    const d = current;
    const set = setOf(d);
    const dd = dataOf(d);
    const c = set && dd ? set.cases[dd.active] : null;
    if (!d || !c || !dd) {
      caseView.append(h('div', `${CLS}-case-empty`, 'No cases: the XML has no repeated record.'));
      return;
    }
    let rows;
    try {
      rows = caseRows(c, dd.prelude);
    } catch (err) {
      caseView.append(h('div', `${CLS}-case-empty is-error`, esc(`${DERIVED_NAME} doesn’t run for this case: ${err instanceof Error ? err.message : String(err)}`)));
      rows = caseRows(c, '');
    }
    const q = caseFilter.value.trim().toLowerCase();
    const shown = q ? rows.filter((r) => r.name.toLowerCase().includes(q) || r.value.toLowerCase().includes(q)) : rows;
    const table = h('table', `${CLS}-case-table`);
    const head = h('thead');
    head.innerHTML = '<tr><th>Name</th><th>Value</th><th>From</th></tr>';
    const body = h('tbody');
    shown.forEach((r) => {
      const tr = h('tr');
      if (r.group) tr.dataset.group = '';
      const name = h('td', `${CLS}-case-k`);
      const ref = `$${r.name}`;
      name.append(
        btn(`${CLS}-case-copy`, esc(ref), `Copy ${ref}`, async () => {
          try {
            await navigator.clipboard.writeText(ref);
            say(`Copied ${ref}`, 'ok');
          } catch {
            say('Couldn’t copy', 'error');
          }
        }),
      );
      const val = h('td', `${CLS}-case-v`);
      const text = h('span', `${CLS}-case-text`, r.value === '' ? 'empty' : esc(r.value));
      if (r.value === '') text.dataset.empty = '';
      text.title = r.full === '' ? 'Empty text' : r.full;
      val.append(text);
      // How == "true" reads it, where the text alone doesn't say (Yes, True, No…).
      if (r.flag !== undefined && r.value !== String(r.flag)) {
        const tag = h('span', `${CLS}-case-flag`, r.flag ? 'true' : 'false');
        tag.dataset.flag = String(r.flag);
        tag.title = `Counts as ${r.flag} in ==, != and .equals / .equalsIgnoreCase: true, True, TRUE and Yes are one flag here (No and false the other)`;
        val.append(tag);
      }
      const from = h('td', `${CLS}-case-from`, r.from === 'derived' ? (r.overrides ? 'derived · over XML' : 'derived') : 'XML');
      from.dataset.from = r.from;
      from.title = r.from === 'derived' ? `Set in ${DERIVED_NAME}${r.overrides ? ', over the value the XML gives' : ''}` : `From ${dd.xmlName}`;
      tr.append(name, val, from);
      body.append(tr);
    });
    table.append(head, body);
    caseView.append(table);
    if (!shown.length) caseView.append(h('div', `${CLS}-case-empty`, q ? 'Nothing matches the filter.' : 'This case has no values.'));
    caseFilter.title = `${shown.length} of ${plural(rows.length, 'value')} (name or value contains it) · Esc clears`;
  }

  /* ---------- a case as a .eml file ---------- */

  // Control characters can't be in a file name: they go too.
  // eslint-disable-next-line no-control-regex
  const safeName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').trim() || 'email';
  const emlName = (d: Doc, label: string) => `${safeName(`${d.name.replace(/(\.vm)?\.html?$|\.vm$/i, '')}-${label}`)}.eml`;

  /**
   * Case `i` as a message: the output (tools applied) with that case's values
   * and derived values, its images inside (cid parts, as for the worker) and
   * a plain-text part. The subject is its <title>.
   */
  async function caseEml(d: Doc, i: number): Promise<{ name: string; eml: string }> {
    const set = setOf(d);
    const dd = dataOf(d);
    const c = set?.cases[i];
    if (!c || !dd) throw new Error('No such case');
    const out = await outputFor(d);
    if (!out) throw new Error(`${d.name} has no output yet`);
    const rendered = VELOCITY_SYNTAX_RE.test(out) ? renderCase(out, c, dd.prelude ?? '') : out;
    const { html, inline } = await payloadOf(rendered);
    const eml = buildEml(html, { from: fromAddr || EML_DEFAULTS.from, to: EML_DEFAULTS.to, subject: titleOf(html, d.name), text: plainText(html) }, new Date(), inline);
    return { name: emlName(d, c.label), eml };
  }

  async function exportCaseEml(d: Doc, i: number) {
    try {
      const { name, eml } = await caseEml(d, i);
      downloadFile(eml, name, 'message/rfc822');
      say(`Exported ${name}`, 'ok');
    } catch (err) {
      say(`Couldn’t export the case: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  /** Every case of the email, one .eml each, in a zip. */
  async function exportAllEml(d: Doc) {
    const set = setOf(d);
    if (!set) return;
    say(`Exporting ${plural(set.cases.length, 'case')}…`);
    try {
      const enc = new TextEncoder();
      const used = new Set<string>();
      const entries = [];
      for (let i = 0; i < set.cases.length; i++) {
        const { name, eml } = await caseEml(d, i);
        let unique = name;
        for (let k = 2; used.has(unique.toLowerCase()); k++) unique = name.replace(/\.eml$/, ` (${k}).eml`);
        used.add(unique.toLowerCase());
        entries.push({ name: unique, data: enc.encode(eml) });
      }
      const zipName = `${safeName(d.name.replace(/(\.vm)?\.html?$|\.vm$/i, ''))}-cases.zip`;
      downloadFile(new Blob([zipStore(entries)], { type: 'application/zip' }), zipName, 'application/zip');
      say(`Exported ${plural(entries.length, 'case')} to ${zipName}`, 'ok');
    } catch (err) {
      say(`Couldn’t export the cases: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  /** Write every rendered case of `d` to `<dataDir>/cases/` as both `.eml` and `.html`. */
  async function saveCasesForDoc(d: Doc, opts: { silent?: boolean } = {}): Promise<number> {
    if (!folder || d.kind !== 'folder') {
      if (!opts.silent) say('Open a folder first to save cases on disk', 'error');
      return 0;
    }
    const set = setOf(d);
    const dd = dataOf(d);
    if (!set || !dd) return 0;
    const rootHandle = folder;
    if (!opts.silent) say(`Saving ${plural(set.cases.length, 'case')} (.eml + .html)…`);
    try {
      const out = await outputFor(d);
      if (!out || closed || folder !== rootHandle) return 0;
      const stem = d.name.replace(/(\.vm)?\.html?$|\.vm$/i, '');
      const hasVm = VELOCITY_SYNTAX_RE.test(out);
      const renderedCases = [];
      for (let i = 0; i < set.cases.length; i++) {
        const c = set.cases[i];
        const rendered = hasVm ? renderCase(out, c, dd.prelude ?? '') : out;
        const { html, inline } = await payloadOf(rendered);
        const eml = buildEml(html, { from: fromAddr || EML_DEFAULTS.from, to: EML_DEFAULTS.to, subject: titleOf(html, d.name), text: plainText(html) }, new Date(), inline);
        renderedCases.push({ baseName: safeName(`${stem}-${c.label}`), html: rendered, eml });
      }
      if (closed || folder !== rootHandle) return 0;
      const dataDir = ensureDataDir(d, dd);
      const res = await trackWrite(writeCasesToFolder(rootHandle, dataDir, renderedCases));
      if (!opts.silent) say(`Saved ${plural(res.count, 'case')} (.eml + .html) to ${res.dir}/`, 'ok');
      return res.count;
    } catch (err) {
      if (!opts.silent) say(`Couldn’t save cases: ${err instanceof Error ? err.message : String(err)}`, 'error');
      return 0;
    }
  }

  function scheduleAutoSaveCases(d: Doc) {
    if (!folder || d.kind !== 'folder' || !allData[d.id]?.autoSaveCases) return;
    const prev = casesTimers.get(d.id);
    if (prev) clearTimeout(prev);
    const t = window.setTimeout(() => {
      casesTimers.delete(d.id);
      if (!closed && folder && allData[d.id]?.autoSaveCases) void saveCasesForDoc(d, { silent: true });
    }, 900);
    casesTimers.set(d.id, t);
  }

  async function setAutoSaveCasesForDoc(d: Doc, on: boolean) {
    const dd = dataOf(d);
    if (!dd) return;
    dd.autoSaveCases = on;
    persistData(d);
    refreshTree();
    if (on) {
      await saveCasesForDoc(d);
    } else {
      say(`Auto-save cases turned off for ${d.name}`);
    }
  }

  /* ---------- the files tree (@pierre/trees; see studioTree.ts) ---------- */

  const TREE_LABELS = { searchPlaceholder: 'Filter files…', searchAriaLabel: 'Filter files', contextMenuTrigger: 'Actions' };
  const TREE_CSS = `
[data-type="item"][data-active-file="true"] { color: var(--trees-accent-override, #7fbbb3); font-weight: 600; }
[data-type="item"][data-case-on="true"] { color: var(--trees-fg-override); font-weight: 600; }
[data-type="item"][data-data-off="true"] { opacity: .55; }
[data-type="item"][data-case-row="true"] [data-item-section="icon"] { display: none; }
[data-file-tree-search-container] { display: flex; padding: 7px 8px 5px; box-sizing: border-box; }
[data-file-tree-search-input] { flex: 1; min-width: 0; width: auto; margin: 0; box-sizing: border-box; }
${FOLDER_ICON_CSS}
`;
  let treeModel: StudioTree = buildStudioTree([], () => null, false);
  let sortFn = compareByRank(treeModel.rank);
  let treeSig: string | null = null;
  let syncingSel = false;
  /** The row of what the editor shows. */
  let activePath: string | null = null;
  let selectedFor: string | null = null;
  /** Emails that just got data: their folders open. */
  const newGroups = new Set<string>();
  const docById = (id: string) => docs.find((x) => x.id === id) || null;

  const docItems = (d: Doc): MenuItem[] => {
    const dd = dataOf(d);
    if (!dd) {
      return [
        { label: 'Add test data (XML)…', icon: 'upload', run: () => pickXml(d) },
        { label: 'Paste test data', icon: 'copy', hint: mod('V'), run: () => pasteXml(d) },
      ];
    }
    return [
      { label: dd.on ? 'Preview without test data' : 'Preview with test data', icon: 'eye', run: () => setDataOn(d, !dd.on) },
      { label: 'Replace XML…', icon: 'upload', hint: 'Derived values stay', run: () => pickXml(d) },
      { label: 'Remove test data', icon: 'trash', danger: true, run: () => removeData(d) },
    ];
  };
  const libraryItems = (): MenuItem[] => {
    const miss = current?.text ? missingCids(current.text, lib) : [];
    return [
      { label: 'Add images…', icon: 'upload', hint: folder ? `Saves to ${IMAGES_FOLDER}/` : '.png .jpg .gif', run: () => imageInput.click() },
      { label: 'Add a folder of images…', icon: 'folder', run: () => imageDirInput.click() },
      { separator: true, label: '' },
      { label: `Open ${CID_MAP_NAME}`, icon: 'code', hint: 'Map cid: IDs → filenames', run: () => openCidMap() },
      ...(miss.length ? [{ label: `Add ${miss.length} missing ID${miss.length === 1 ? '' : 's'} to ${CID_MAP_NAME}`, icon: 'plus' as const, run: () => addMissingCidsToMap() }] : []),
      ...(!folder && libAdded.length ? [{ separator: true, label: '' }, { label: `Remove the ${plural(libAdded.length, 'added image')}`, icon: 'trash' as const, danger: true, run: () => void clearLibrary() }] : []),
    ];
  };
  const menuFor = (path: string): MenuItem[] => {
    const e = entryAt(treeModel, path);
    if (!e || e.kind === 'dir' || e.kind === 'series') return [];
    if (e.kind === 'images') return libraryItems();
    if (e.kind === 'cidmap') {
      const miss = current?.text ? missingCids(current.text, lib) : [];
      return [
        { label: `Open ${CID_MAP_NAME}`, icon: 'code', run: () => openCidMap() },
        ...(miss.length ? [{ label: `Add ${miss.length} missing ID${miss.length === 1 ? '' : 's'}`, icon: 'plus' as const, run: () => addMissingCidsToMap() }] : []),
      ];
    }
    if (e.kind === 'image') {
      const img = lib.images.find((i) => i.name.toLowerCase() === e.name.toLowerCase());
      if (!img) return [];
      const mappedIds = cidsForImage(img, cidMap, lib);
      const ref = `cid:${mappedIds[0] || img.name.replace(/\.[a-z0-9]+$/i, '')}`;
      const inImagesDir = !!(folder && img.source === 'folder' && img.path?.toLowerCase().startsWith(`${IMAGES_FOLDER}/`));
      return [
        {
          label: `Copy ${ref}`,
          icon: 'copy',
          run: () => {
            navigator.clipboard?.writeText(ref).then(
              () => say(`Copied ${ref}`, 'ok'),
              () => say('Couldn’t copy', 'error'),
            );
          },
        },
        { label: 'Map image ID (cid:)…', icon: 'data', hint: 'When ID ≠ filename', run: () => void promptMapCidToImage(img) },
        ...mappedIds.map((id) => ({ label: `Unmap cid:${id}`, icon: 'close' as const, run: () => void unmapCidKey(id) })),
        { separator: true, label: '' },
        img.source === 'added'
          ? { label: 'Remove from the library', icon: 'trash', danger: true, run: () => void dropImage(img) }
          : inImagesDir
            ? { label: `Remove from ${IMAGES_FOLDER}/`, icon: 'trash', danger: true, run: () => void dropImage(img) }
            : { label: 'In the opened folder', icon: 'folder', hint: img.path, disabled: true, run: () => undefined },
      ];
    }
    const d = docById(e.id);
    if (!d) return [];
    const remove: MenuItem[] =
      d.kind === 'upload'
        ? [{ separator: true, label: '' }, { label: 'Remove from list', icon: 'close', danger: true, run: () => removeUpload(d) }]
        : folder
          ? [{ separator: true, label: '' }, { label: 'Delete email', icon: 'trash', danger: true, run: () => void removeFolderEmail(d) }]
          : [];
    switch (e.kind) {
      case 'doc':
        return [{ label: 'Open', icon: 'code', run: () => openPane(d, 'doc') }, { separator: true, label: '' }, ...docItems(d), ...remove];
      case 'group':
        return [{ label: `Open ${d.name}`, icon: 'code', run: () => openPane(d, 'doc') }, { separator: true, label: '' }, ...docItems(d), ...remove];
      case 'xml':
        return [
          { label: 'Open', icon: 'code', run: () => openPane(d, 'xml') },
          { label: 'Replace with a file…', icon: 'upload', hint: 'Derived values stay', run: () => pickXml(d) },
          { separator: true, label: '' },
          { label: 'Remove test data', icon: 'trash', danger: true, run: () => removeData(d) },
        ];
      case 'derived': {
        const n = missingFor(d).length;
        return [
          { label: 'Open', icon: 'code', run: () => openPane(d, 'derived') },
          ...(n ? [{ label: `Add ${n} missing`, icon: 'plus' as const, hint: 'Guessed from their names', run: () => addMissingNow(d) }] : []),
        ];
      }
      case 'cases': {
        const dd = dataOf(d);
        const dirHint = dd ? `${ensureDataDir(d, dd)}/cases/` : 'cases/';
        return [
          ...docItems(d).slice(0, 1),
          ...(setOf(d) && dd?.on ? [{ label: 'Re-render all cases', icon: 'reset' as const, hint: 'Real renders skip their cache', run: () => rerenderAll(d) }] : []),
          ...(setOf(d) && folder && d.kind === 'folder'
            ? [
                { label: 'Save cases to folder (.eml + .html)', icon: 'folder' as const, hint: dirHint, run: () => void saveCasesForDoc(d) },
                { label: 'Auto-save cases to folder', icon: 'check' as const, hint: dd?.autoSaveCases ? 'On' : 'Off', run: () => void setAutoSaveCasesForDoc(d, !dd?.autoSaveCases) },
              ]
            : []),
          ...(setOf(d) ? [{ label: 'Export every case (.eml)', icon: 'export' as const, hint: 'One .eml each, in a zip', run: () => void exportAllEml(d) }] : []),
        ];
      }
      case 'case':
        return [
          { label: 'Preview this case', icon: 'eye', run: () => pickCase(d, e.index) },
          { label: 'Show its data', icon: 'data', hint: 'Every value the template gets', run: () => showCaseData(d, e.index) },
          { label: 'Export as .eml', icon: 'export', hint: 'Opens in Outlook, Apple Mail…', run: () => void exportCaseEml(d, e.index) },
          ...(dataOf(d)?.on ? [{ label: 'Preview without test data', icon: 'eye' as const, run: () => setDataOn(d, false) }] : []),
        ];
    }
    return [];
  };
  const addMissingNow = (d: Doc) => {
    if (d !== current) select(d);
    if (addMissing(d)) dataChanged();
    if (pane !== 'derived') openPane(d, 'derived');
  };

  const decorate = ({ item }: FileTreeRowDecorationContext): FileTreeRowDecoration | null => {
    const e = entryAt(treeModel, item.path);
    if (!e || e.kind === 'dir') return null;
    const warn = 'var(--mj-warn, #dbbc7f)';
    const bad = 'var(--mj-danger, #e67e80)';
    if (e.kind === 'series') return { text: String(e.count), title: `${plural(e.count, 'file')} named alike, numbered (grouped here)` };
    if (e.kind === 'images') {
      // The open email's cid: images that have no picture here.
      const miss = current?.text ? missingCids(current.text, lib) : [];
      if (miss.length) return { text: `${miss.length} missing`, title: `${current!.name} uses ${miss.map((m) => `cid:${m}`).join(', ')}: no image of that name here (add images or map IDs in ${CID_MAP_NAME})`, parts: [{ text: `${miss.length} missing`, color: warn }] };
      return lib.images.length
        ? { text: String(lib.images.length), title: `${plural(lib.images.length, 'image')}: cid:logo in an email takes logo.png (any case, .png .jpg .gif…); use ${CID_MAP_NAME} when IDs don’t match filenames` }
        : { text: 'add', title: 'Add the images the emails use (right-click, or drop them on Studio)' };
    }
    if (e.kind === 'cidmap') {
      if (cidMapError) return { text: 'invalid', title: cidMapError, parts: [{ text: 'invalid', color: bad }] };
      const broken = brokenCidMappings(cidMap, lib);
      if (broken.length) {
        return {
          text: `${broken.length} missing`,
          title: `Mapped filenames not found: ${broken.map((b) => `cid:${b.cid} → ${b.target}`).join(', ')}`,
          parts: [{ text: `${broken.length} missing`, color: warn }],
        };
      }
      const n = Object.keys(cidMap).filter((k) => cidMap[k]?.trim()).length;
      return n ? { text: String(n), title: `${plural(n, 'image ID mapping')} in ${folder ? CID_MAP_PATH : CID_MAP_NAME}` } : { text: 'map IDs', title: 'Map cid: image IDs to filenames when they don’t match' };
    }
    if (e.kind === 'image') {
      const img = lib.images.find((i) => i.name.toLowerCase() === e.name.toLowerCase());
      if (!img) return null;
      const mappedIds = cidsForImage(img, cidMap, lib);
      if (mappedIds.length) {
        const label = mappedIds.length === 1 ? `cid:${mappedIds[0]}` : `${mappedIds.length} IDs`;
        return { text: label, title: `Mapped: ${mappedIds.map((id) => `cid:${id}`).join(', ')} → ${img.path || img.name}` };
      }
      return img.source === 'folder' && !img.path?.toLowerCase().startsWith(`${IMAGES_FOLDER}/`) ? { text: 'folder', title: `In the opened folder: ${img.path}` } : null;
    }
    const d = docById(e.id);
    const dd = d && dataOf(d);
    if (!d || !dd) return null;
    switch (e.kind) {
      case 'group':
        return dd.on ? null : { text: 'off', title: 'The preview shows the template as written (right-click to preview with the data)' };
      case 'xml': {
        const p = parsedOf(d);
        if (!dd.xml.trim()) return { text: 'paste XML', title: `Paste the XML into this file (${mod('V')})`, parts: [{ text: 'paste XML', color: warn }] };
        if (p?.error) return { text: 'invalid', title: p.error, parts: [{ text: 'invalid', color: bad }] };
        const set = p?.set;
        if (!set || !set.cases.length) return { text: 'no records', title: 'No repeated record found (one per case, like <letter>)', parts: [{ text: 'no records', color: warn }] };
        return { text: String(set.cases.length), title: `${plural(set.cases.length, 'case')}, one per <${set.record}>` };
      }
      case 'derived': {
        const n = missingFor(d).length;
        if (n) return { text: `${n} missing`, title: `Not set: ${missingFor(d).join(', ')}`, parts: [{ text: `${n} missing`, color: warn }] };
        const g = guessesIn(dd.prelude);
        if (g) return { text: `${g} to check`, title: 'Lines marked ## guess or ## unknown: check them against the Java side' };
        return null;
      }
      case 'cases':
        return dd.autoSaveCases ? { text: 'auto', title: 'Rendered cases (.eml + .html) auto-save to cases/' } : null;
      case 'case':
        if (d === current && dd.on && dd.active === e.index && caseShown()) {
          const err = preview().error;
          return err ? { text: 'error', title: err, parts: [{ text: 'error', color: bad }] } : { icon: 'mhw-ico-eye', title: 'The preview shows this case' };
        }
        return null;
    }
    return null;
  };

  const tree = new FileTree({
    paths: [],
    flattenEmptyDirectories: false,
    sort: (a, b) => sortFn(a, b),
    density: 'compact',
    search: true,
    fileTreeSearchMode: 'hide-non-matches',
    searchBlurBehavior: 'keep',
    labels: TREE_LABELS,
    icons: { set: 'complete', colored: true, spriteSheet: TREE_SPRITE },
    unsafeCSS: TREE_CSS,
    getRowAttributes: (row) => {
      const e = entryAt(treeModel, row.path);
      const attrs: Record<string, string> = {};
      if (row.path === activePath || `${row.path}/` === activePath) attrs['data-active-file'] = 'true';
      // Folders keep their chevron; CSS draws the folder after it.
      if (row.kind === 'directory') attrs['data-folder'] = !e || e.kind === 'dir' ? 'plain' : e.kind === 'group' ? 'mail' : e.kind === 'series' ? 'series' : e.kind === 'images' ? 'images' : 'cases';
      // Cases are just names (no icon).
      if (e && e.kind === 'case') attrs['data-case-row'] = 'true';
      if (e && e.kind === 'case') {
        const dd = allData[e.id];
        if (dd && dd.on && dd.active === e.index && current?.id === e.id) attrs['data-case-on'] = 'true';
      }
      if (e && e.kind === 'group' && allData[e.id] && !allData[e.id].on) attrs['data-data-off'] = 'true';
      return attrs as unknown as FileTreeRowAttributes;
    },
    renderRowDecoration: decorate,
    composition: {
      contextMenu: {
        enabled: true,
        triggerMode: 'both',
        buttonVisibility: 'when-needed',
        onOpen: (item, ctx) => {
          const items = menuFor(item.path);
          if (!items.length) return ctx.close({ restoreFocus: false });
          menu(ctx.anchorRect, items, { align: 'left', onClose: () => ctx.close({ restoreFocus: false }) });
        },
      },
    },
    onSelectionChange: (paths) => {
      if (syncingSel || !paths.length) return;
      // A click selects one row; ⇧/⌘-click adds: the row added is the one that counts.
      const path = paths.find((p) => p !== selectedFor) ?? paths[paths.length - 1];
      const e = entryAt(treeModel, path);
      if (!e || e.kind === 'dir' || e.kind === 'series' || e.kind === 'group' || e.kind === 'cases' || e.kind === 'images' || e.kind === 'image') return;
      if (e.kind === 'cidmap') {
        selectedFor = path;
        openCidMap();
        return;
      }
      const d = docById(e.id);
      if (!d) return;
      selectedFor = path;
      if (e.kind === 'case') pickCase(d, e.index);
      else openPane(d, e.kind === 'doc' ? 'doc' : e.kind);
    },
  });

  /** Every file its icon (folders draw theirs in CSS, after the chevron; see studioIcons.ts). */
  const iconsFor = (t: StudioTree) => {
    const byPath: Record<string, string> = {};
    t.docPath.forEach((p) => (byPath[p] = 'mhw-ico-mail'));
    t.xmlPath.forEach((p) => (byPath[p] = 'mhw-ico-xml'));
    t.derivedPath.forEach((p) => (byPath[p] = 'mhw-ico-derived'));
    if (t.cidMapPath) byPath[t.cidMapPath] = 'mhw-ico-map';
    t.imagePaths.forEach((p) => (byPath[p] = 'mhw-ico-image'));
    return {
      set: 'complete' as const,
      colored: true,
      spriteSheet: TREE_SPRITE,
      byPath,
    };
  };

  /** Highlight (and select) the row of what the editor shows. */
  const syncTreeActive = () => {
    const d = current;
    const next =
      pane === 'cidmap'
        ? treeModel.cidMapPath
        : !d
          ? null
          : pane === 'xml'
            ? treeModel.xmlPath.get(d.id)
            : pane === 'derived'
              ? treeModel.derivedPath.get(d.id)
              : pane === 'case'
                ? treeModel.casePaths.get(d.id)?.[dataOf(d)?.active ?? 0]
                : treeModel.docPath.get(d.id);
    const moved = (next ?? null) !== activePath;
    activePath = next ?? null;
    if (!treeSig && treeSig !== '') return;
    // Opened from elsewhere (⌘P, a new file): show it, opening the folders it's in.
    if (moved && activePath) {
      let acc = '';
      activePath
        .split('/')
        .slice(0, -1)
        .forEach((part) => {
          acc += `${part}/`;
          const item = tree.getItem(acc) || tree.getItem(acc.slice(0, -1));
          if (item && 'expand' in item && !item.isExpanded()) item.expand();
        });
    }
    // A case row picked by hand keeps the selection.
    const sel = selectedFor && entryAt(treeModel, selectedFor);
    if (sel && sel.kind === 'case' && d && sel.id === d.id) {
      tree.setLabels(TREE_LABELS);
      return;
    }
    syncingSel = true;
    try {
      const item = activePath ? tree.getItem(activePath) : null;
      if (item && !(item.isSelected() && tree.getSelectedPaths().length === 1)) selectOnly(activePath!);
      else tree.setLabels(TREE_LABELS);
    } finally {
      syncingSel = false;
    }
    selectedFor = activePath;
  };
  /** The tree's select() adds to the selection: drop the rest first. */
  const selectOnly = (path: string) => {
    const was = syncingSel;
    syncingSel = true;
    try {
      tree.getSelectedPaths().forEach((p) => p !== path && tree.getItem(p)?.deselect());
    } finally {
      syncingSel = was;
    }
    tree.getItem(path)?.select();
  };

  const refreshTree = () => {
    treeModel = buildStudioTree(
      docs,
      (id) => {
        const d = docById(id);
        const dd = allData[id];
        return d && dd ? { xmlName: dd.xmlName, cases: setOf(d)?.cases.map((c) => c.label) ?? [] } : null;
      },
      !!folder,
      // Shown once there are images, a folder is open, or an email uses cid: ones (to say which are missing).
      {
        names: lib.images.map((i) => i.name),
        show: docs.some((d) => !!d.text && /\bcid:/i.test(d.text)),
        showMap: !!(folder || Object.keys(cidMap).length || cidMapOnDisk || pane === 'cidmap'),
      },
    );
    sortFn = compareByRank(treeModel.rank);
    const sig = treeModel.paths.join('\n');
    if (treeSig === null) tree.render({ containerWrapper: treeMount });
    syncingSel = true;
    try {
      if (sig !== treeSig) {
        const dirs = treeModel.paths.filter((p) => p.endsWith('/'));
        const was = treeSig === null ? [] : tree.getExpandedPaths().map((p) => (p.endsWith('/') ? p : `${p}/`));
        const before = new Set(treeSig === null ? [] : treeSig.split('\n'));
        // New folders open (data just added, a folder just opened); the rest keep how you left them.
        // A new numbered series starts closed (unless the open email is in it): it's there to tidy up.
        const curPath = current ? treeModel.docPath.get(current.id) || '' : '';
        const open = dirs.filter(
          (p) =>
            was.includes(p) ||
            newGroups.has((treeModel.entries.get(p) as { id?: string })?.id || '') ||
            (revealImages && p === treeModel.imagesPath) ||
            // The image library starts closed (it can hold many); adding to it opens it.
            (!before.has(p) && treeModel.entries.get(p)?.kind !== 'images' && (treeModel.entries.get(p)?.kind !== 'series' || curPath.startsWith(p))),
        );
        newGroups.clear();
        revealImages = false;
        treeSig = sig;
        tree.setIcons(iconsFor(treeModel));
        tree.resetPaths(treeModel.paths, { initialExpandedPaths: open });
        selectedFor = null;
      }
      tree.setGitStatus(
        docs.filter(isDirty).flatMap((d) => {
          const p = treeModel.docPath.get(d.id);
          return p ? [{ path: p, status: 'modified' as const }] : [];
        }),
      );
    } finally {
      syncingSel = false;
    }
    syncTreeActive();
    paintDrawer();
  };

  const openAddMenu = (anchor: HTMLElement) => {
    const d = current;
    const items: MenuItem[] = [
      { label: 'New email', icon: 'plus', run: () => newFile() },
      { label: 'Add files…', icon: 'upload', hint: '.html .vm', run: () => fileInput.click() },
    ];
    if (supportsFolderPicker()) items.push({ label: 'Open folder…', icon: 'folder', run: () => openFolder() });
    items.push(
      { label: 'Add images to the library…', icon: 'upload', hint: folder ? `Saves to ${IMAGES_FOLDER}/` : 'For cid: images', run: () => imageInput.click() },
      { label: `Open ${CID_MAP_NAME}`, icon: 'code', hint: 'Map cid: IDs → filenames', run: () => openCidMap() },
    );
    items.push({ separator: true, label: '' });
    if (d && dataOf(d)) {
      items.push(
        { label: 'Replace test data…', icon: 'data', hint: d.name, run: () => pickXml(d) },
        { label: `Open ${paneName(d, 'xml')}`, icon: 'code', run: () => openPane(d, 'xml') },
      );
    } else {
      items.push(
        { label: 'Add test data (XML)…', icon: 'data', hint: d ? d.name : 'Open an email first', disabled: !d, run: () => d && pickXml(d) },
        { label: 'Paste test data', icon: 'copy', hint: d ? mod('V') : '', disabled: !d, run: () => d && pasteXml(d) },
      );
    }
    menu(anchor, items, { align: 'left' });
  };

  const paintDrawer = () => {
    const uploads = docs.filter((d) => d.kind === 'upload');
    paintDrawerTitle();
    reconnectSlot.innerHTML = '';
    if (pendingFolder) {
      reconnectSlot.append(btn(`${CLS}-btn ${CLS}-btn-subtle ${CLS}-reconnect`, `${uiIcon('folder')}<span>Reopen ${esc(pendingFolder.name)}</span>`, 'Allow access to the folder you had open', () => reconnect()));
    }
    reconnectSlot.hidden = !pendingFolder;
    treeMount.dataset.empty = docs.length ? '' : 'true';
    const dirty = docs.filter(isDirty).length;
    drawerFoot.hidden = !folder && !uploads.length;
    drawerFoot.innerHTML = '';
    const footText = h('span', `${CLS}-st-msg`);
    footText.textContent = [plural(docs.length, 'file'), dirty ? `${dirty} unsaved` : ''].filter(Boolean).join(' · ');
    drawerFoot.append(footText);
    if (folder) drawerFoot.append(btn(`${CLS}-btn ${CLS}-btn-xs`, 'Close folder', 'Unlink the folder (files on disk stay as they are)', () => closeFolder()));
    folderText.textContent = folder ? folderName() : '';
    folderText.title = folder ? `Folder: ${folderName()}` : '';
  };

  /* ================= layout ================= */

  const isSplit = () => code.getMode() === 'split';
  const drawerOn = () => (isSplit() ? prefs.drawerSplit : prefs.drawer);
  const paintLayout = () => {
    // The outline beside the code adds its width: the code keeps its own.
    const outlineExtra = prefs.left && outlineShown() ? prefs.outlineW : 0;
    root.style.setProperty('--mhw-left-w', `${(isSplit() ? prefs.splitW : prefs.leftW) + outlineExtra}px`);
    root.style.setProperty('--mhw-drawer-w', `${prefs.drawerW}px`);
    // Code and files show and hide on their own; the sidebar goes when both are off.
    root.classList.toggle('is-code-off', !prefs.left);
    root.classList.toggle('is-left-off', !prefs.left && !drawerOn());
    root.classList.toggle('is-right-off', !prefs.right);
    root.classList.toggle('is-drawer-off', !drawerOn());
    leftToggle.setAttribute('aria-pressed', String(prefs.left));
    drawerToggle.setAttribute('aria-pressed', String(drawerOn()));
    cardToggle.setAttribute('aria-expanded', String(prefs.right));
    requestAnimationFrame(() => {
      code.layout();
      fitVisible();
    });
  };

  const dragSplit = (el: HTMLElement) => {
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      el.setPointerCapture?.(ev.pointerId);
      el.classList.add('is-active');
      root.dataset.resizing = '';
      const startX = ev.clientX;
      const leftKey = isSplit() ? 'splitW' : 'leftW';
      const start = prefs[leftKey];
      const move = (e: PointerEvent) => {
        const dx = e.clientX - startX;
        const max = Math.max(360, window.innerWidth - 280);
        const min = prefs.left && drawerOn() ? Math.max(320, prefs.drawerW + 280) : 320;
        prefs[leftKey] = Math.round(Math.min(Math.max(max, min), Math.max(min, start + dx)));
        paintLayout();
      };
      const up = () => {
        el.classList.remove('is-active');
        delete root.dataset.resizing;
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        persistPrefs();
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  };
  dragSplit(splitL);
  // The files' own edge: drag to resize, double-click for the default.
  splitD.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    splitD.setPointerCapture?.(ev.pointerId);
    splitD.classList.add('is-active');
    root.dataset.resizing = '';
    const startX = ev.clientX;
    const start = prefs.drawerW;
    const move = (e: PointerEvent) => {
      // With the code showing, leave it at least 280px of the sidebar.
      const max = prefs.left ? Math.max(160, (isSplit() ? prefs.splitW : prefs.leftW) - 280) : Math.max(160, window.innerWidth - 480);
      prefs.drawerW = Math.round(Math.min(520, max, Math.max(160, start + e.clientX - startX)));
      paintLayout();
    };
    const up = () => {
      splitD.classList.remove('is-active');
      delete root.dataset.resizing;
      splitD.removeEventListener('pointermove', move);
      splitD.removeEventListener('pointerup', up);
      splitD.removeEventListener('pointercancel', up);
      persistPrefs();
    };
    splitD.addEventListener('pointermove', move);
    splitD.addEventListener('pointerup', up);
    splitD.addEventListener('pointercancel', up);
  });
  splitD.addEventListener('dblclick', () => {
    prefs.drawerW = 236;
    persistPrefs();
    paintLayout();
  });

  /* ================= files ================= */

  const folderName = () => folder?.name || '';

  const paintTop = () => {
    const parts: string[] = [];
    if (current?.kind === 'folder' && folder) parts.push(`<span class="${CLS}-crumb-folder">${esc(folderName())}${current.dir ? `/${esc(current.dir)}` : ''}</span><span class="${CLS}-crumb-slash">/</span>`);
    if (current) parts.push(`<span class="${CLS}-crumb-file">${isDirty(current) ? `<span class="${CLS}-dot ${CLS}-dot-dirty" title="Unsaved"></span>` : ''}${esc(current.name)}</span>`);
    else parts.push(`<span class="${CLS}-crumb-folder">No file open</span>`);
    crumb.innerHTML = parts.join('') + uiIcon('search');
    syncBtn.hidden = !folder;
    saveBtn.hidden = !folder;
    const dirty = !!(current && isDirty(current)) || !!pendingDataEdit || cidMapDirty;
    saveBtn.disabled = !dirty && !savingNow;
    saveBtn.innerHTML = savingNow
      ? `<span>Saving…</span>`
      : dirty
        ? `<span class="${CLS}-dot ${CLS}-dot-dirty"></span><span>Save</span>`
        : `${uiIcon('check')}<span>Saved</span>`;
    saveBtn.title = savingNow ? 'Writing changes to disk…' : dirty ? `Write changes to disk now (${mod('S')}; auto-saves automatically)` : `All changes saved to ${folderName()} (${mod('S')})`;
    const none = !current || !run();
    copyBtn.disabled = none;
    dlBtn.disabled = none;
    sendBtn.disabled = none;
  };
  paintTopSafe = paintTop;

  const select = (d: Doc | null) => {
    if (d === current && d) return;
    // Flush any pending auto-save for the previous file before switching away.
    const prev = current;
    if (prev && prev.kind === 'folder' && isDirty(prev)) void saveDoc(prev, { silent: true });
    if (pendingDataEdit) commitDataEdit();
    if (cidMapDirty) commitCidMapEdit();
    current = d;
    // Another email opens on its own code (with your mode).
    const wasData = pane !== 'doc';
    pane = 'doc';
    showCaseView(false);
    if (wasData && code.getMode() !== prefs.mode) code.setMode(prefs.mode);
    prefs.last = d?.id || '';
    persistPrefs();
    refreshTree();
    closeFindings();
    if (!d) {
      code.setFile(null, '', '');
      paintAll();
      renderPreview();
      return;
    }
    if (d.text === null) {
      // A folder file is read the first time it opens.
      code.setFile(d.id, '', '');
      readDoc(d).then(() => {
        if (closed || current !== d) return;
        if (pane === 'doc') code.setFile(d.id, d.text || '', runs.get(d.id)?.run.html ?? '');
        process(0);
      });
      return;
    }
    code.setFile(d.id, d.text, runs.get(d.id)?.run.html ?? '');
    process(0);
  };

  const readDoc = async (d: Doc) => {
    if (!d.entry) return;
    try {
      const r = await readFolderFile(d.entry);
      d.text = d.disk = r.text;
      d.mtime = r.lastModified;
    } catch (err) {
      d.text = d.disk = '';
      say(`Couldn’t read ${d.name}: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const uniqueName = (name: string) => {
    const taken = new Set(docs.map((d) => d.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    const m = /^(.*?)(\.[^.]+)?$/.exec(name)!;
    for (let i = 2; ; i++) {
      const next = `${m[1]}-${i}${m[2] || ''}`;
      if (!taken.has(next.toLowerCase())) return next;
    }
  };

  const uploadDoc = (f: HtmlFile): Doc => ({ id: f.id, name: f.name, path: f.name, dir: '', kind: 'upload', upload: f, text: f.html, disk: null, mtime: 0 });
  /** Browser-only uploads kept aside while a local folder is open, and restored if the folder is closed. */
  let browserUploads: Doc[] = [];

  const addFiles = async (list: File[]) => {
    const html = list.filter(isHtmlFile);
    if (!html.length) {
      list.length && say('Only .html, .htm or .vm files', 'error');
      return;
    }
    if (folder) {
      const rootHandle = folder;
      if (!(await requestFolderPermission(rootHandle, 'readwrite'))) {
        say('Writing to the folder was not allowed', 'error');
        return;
      }
      let first: Doc | null = null;
      for (const file of html) {
        const text = await file.text();
        const { entry } = await trackWrite(importEmailToFolder(rootHandle, file.name, text, folderEntries));
        if (closed || folder !== rootHandle) return;
        folderEntries = [...folderEntries.filter((e) => e.id !== entry.id), entry];
        const existing = docs.find((d) => d.id === entry.id);
        if (existing) {
          existing.entry = entry;
          existing.text = existing.disk = text;
          existing.mtime = entry.lastModified;
          runs.delete(existing.id);
          cache.invalidateFile(existing.id);
          first = first || existing;
          if (existing === current && pane === 'doc') code.setFile(existing.id, text, '');
        } else {
          const d: Doc = { id: entry.id, name: entry.name, path: entry.path, dir: entry.dir, kind: 'folder', entry, text, disk: text, mtime: entry.lastModified };
          docs = [...docs, d];
          first = first || d;
        }
      }
      scheduleFolderConfig();
      say(`${plural(html.length, 'file')} saved to ${folderName()}`, 'ok');
      if (first === current) {
        refreshTree();
        process(0);
      } else select(first);
      return;
    }
    let first: Doc | null = null;
    for (const file of html) {
      const text = await file.text();
      // The same name dropped again replaces the upload of that name.
      const same = docs.find((d) => d.kind === 'upload' && d.name === file.name);
      if (same && same.upload) {
        same.upload = { ...same.upload, html: text };
        same.text = text;
        await saveFile(same.upload);
        runs.delete(same.id);
        cache.invalidateFile(same.id);
        first = first || same;
        if (same === current && pane === 'doc') code.setFile(same.id, text, '');
        continue;
      }
      const rec: HtmlFile = { id: newId(), name: file.name, html: text, addedAt: Date.now() };
      await saveFile(rec);
      const d = uploadDoc(rec);
      docs = [...docs, d];
      browserUploads = docs.filter((x) => x.kind === 'upload');
      first = first || d;
    }
    say(`${plural(html.length, 'file')} added`, 'ok');
    if (first === current) {
      refreshTree();
      process(0);
    } else select(first);
  };
  fileInput.addEventListener('change', () => {
    const list = Array.from(fileInput.files || []);
    fileInput.value = '';
    addFiles(list);
  });

  const createEmail = async (rawName: string, content = '') => {
    if (folder) {
      const rootHandle = folder;
      if (!(await requestFolderPermission(rootHandle, 'readwrite'))) {
        say('Writing to the folder was not allowed', 'error');
        return;
      }
      const entry = await trackWrite(createEmailInFolder(rootHandle, rawName, content, '.vm'));
      if (closed || folder !== rootHandle) return;
      folderEntries = [...folderEntries, entry];
      const d: Doc = { id: entry.id, name: entry.name, path: entry.path, dir: entry.dir, kind: 'folder', entry, text: content, disk: content, mtime: entry.lastModified };
      docs = [...docs, d];
      select(d);
      if (!prefs.left) {
        prefs.left = true;
        paintLayout();
      }
      if (code.getMode() === 'output') code.setMode('input');
      scheduleFolderConfig();
      say(`Created ${entry.path}`, 'ok');
      setTimeout(() => code.focus(), 30);
      return;
    }
    const rec: HtmlFile = { id: newId(), name: uniqueName(rawName || 'untitled.html'), html: content, addedAt: Date.now() };
    await saveFile(rec);
    const d = uploadDoc(rec);
    docs = [...docs, d];
    browserUploads = docs.filter((x) => x.kind === 'upload');
    select(d);
    if (!prefs.left) {
      prefs.left = true;
      paintLayout();
    }
    if (code.getMode() === 'output') code.setMode('input');
    setTimeout(() => code.focus(), 30);
  };

  const newFile = async () => {
    if (folder) {
      const name = await promptDialog('New email template', {
        value: 'new-email.vm',
        label: 'File name',
        placeholder: 'e.g. welcome.vm or newsletter.vm.html',
        ok: 'Create',
        hint: `Saved in its own folder (<name>/<file>) inside ${folderName()}.`,
      });
      if (!name) return;
      await createEmail(name, '');
      return;
    }
    await createEmail(uniqueName('untitled.html'), '');
  };

  const removeFolderEmail = async (d: Doc) => {
    if (!folder || d.kind !== 'folder' || !d.entry) return;
    const dd = dataOf(d);
    const ok = await confirmDialog('Delete email?', `Delete ${d.path}${dd ? ' and its test data' : ''} from ${folderName()} on disk?`, 'Delete', true);
    if (!ok || closed || !folder) return;
    const i = docs.indexOf(d);
    try {
      await trackWrite(deleteEmailFromFolder(folder, d.entry, folderEntries, dd?.dataDir));
    } catch (err) {
      say(`Couldn’t delete ${d.name}: ${err instanceof Error ? err.message : String(err)}`, 'error');
      return;
    }
    const timer = autoSaveTimers.get(d.id);
    if (timer) clearTimeout(timer);
    autoSaveTimers.delete(d.id);
    const cTimer = casesTimers.get(d.id);
    if (cTimer) clearTimeout(cTimer);
    casesTimers.delete(d.id);
    folderEntries = folderEntries.filter((e) => e.id !== d.id);
    docs = docs.filter((x) => x !== d);
    delete allData[d.id];
    parsedBy.delete(d.id);
    runs.delete(d.id);
    cache.invalidateFile(d.id);
    scheduleFolderConfig();
    say(`Deleted ${d.name}`);
    if (current === d) {
      current = null;
      select(docs[Math.min(i, docs.length - 1)] || null);
    } else refreshTree();
  };

  const removeUpload = (d: Doc) => {
    const i = docs.indexOf(d);
    docs = docs.filter((x) => x !== d);
    browserUploads = docs.filter((x) => x.kind === 'upload');
    deleteFile(d.id);
    runs.delete(d.id);
    cache.invalidateFile(d.id);
    if (current === d) {
      current = null;
      select(docs[Math.min(i, docs.length - 1)] || null);
    } else refreshTree();
  };

  /** Uploads are kept in this browser as you type. */
  let uploadTimer = 0;
  const persistUpload = (d: Doc) => {
    clearTimeout(uploadTimer);
    uploadTimer = window.setTimeout(() => {
      if (!d.upload || d.text === null) return;
      d.upload = { ...d.upload, html: d.text };
      saveFile(d.upload);
    }, 600);
  };

  /* ================= folder ================= */

  const folderDoc = (e: FolderFileEntry, was?: Doc): Doc =>
    was
      ? { ...was, entry: e, name: e.name, path: e.path, dir: e.dir }
      : { id: e.id, name: e.name, path: e.path, dir: e.dir, kind: 'folder', entry: e, text: null, disk: null, mtime: e.lastModified };

  const applyFolderConfig = (cfg: StudioFolderConfig | null) => {
    if (!cfg) return;
    applyingConfig = true;
    try {
      if (cfg.settings) {
        const s = cfg.settings;
        settings.tools = { ...DEFAULT_TOOLS, ...(s.tools || {}) };
        settings.chars = { ...DEFAULT_CHARS, ...(s.chars || {}) };
        if (s.view === 'one' || s.view === 'all') settings.view = s.view;
        if (typeof s.current === 'string' && variantOf(s.current)) settings.current = s.current;
        if (Array.isArray(s.shown)) settings.shown = s.shown.filter((id) => variantOf(id));
        if (typeof s.dark === 'boolean') settings.dark = s.dark;
      }
      if (cfg.prefs) {
        const p = cfg.prefs;
        if (!opts.mode && (p.mode === 'input' || p.mode === 'output' || p.mode === 'split')) prefs.mode = p.mode;
        if (typeof p.wrap === 'boolean') prefs.wrap = p.wrap;
        if (typeof p.drawer === 'boolean') prefs.drawer = p.drawer;
        if (typeof p.drawerSplit === 'boolean') prefs.drawerSplit = p.drawerSplit;
        if (typeof p.left === 'boolean') prefs.left = p.left;
        if (typeof p.right === 'boolean') prefs.right = p.right;
        if (typeof p.leftW === 'number') prefs.leftW = Math.min(1400, Math.max(320, p.leftW));
        if (typeof p.drawerW === 'number') prefs.drawerW = Math.min(520, Math.max(160, p.drawerW));
        if (typeof p.splitW === 'number') prefs.splitW = Math.min(1800, Math.max(480, p.splitW));
        if (typeof p.toolsOpen === 'boolean') prefs.toolsOpen = p.toolsOpen;
        if (p.zoom === null || (typeof p.zoom === 'number' && p.zoom >= ZOOM_STEPS[0] && p.zoom <= ZOOM_STEPS[ZOOM_STEPS.length - 1])) prefs.zoom = p.zoom;
        if (typeof p.gridZoom === 'number' && p.gridZoom >= GRID_STEPS[0] && p.gridZoom <= GRID_STEPS[GRID_STEPS.length - 1]) prefs.gridZoom = p.gridZoom;
      }
      code.setWrap(prefs.wrap);
      if (pane === 'doc' && code.getMode() !== prefs.mode) code.setMode(prefs.mode);
      paintLayout();
      paintTools();
      paintClients();
      paintCenterBar();
      paintZoom();
    } finally {
      applyingConfig = false;
    }
  };

  const connect = async (handle: FileSystemDirectoryHandle) => {
    say(`Reading ${handle.name}…`);
    let entries: FolderFileEntry[];
    try {
      entries = await scanFolder(handle);
    } catch (err) {
      say(`Couldn’t read the folder: ${err instanceof Error ? err.message : String(err)}`, 'error');
      return;
    }
    if (closed) return;
    const same = !!folder && (await folder.isSameEntry(handle).catch(() => false));
    if (!same && folder) await flushSaves();
    if (!folder) browserUploads = docs.filter((d) => d.kind === 'upload');
    const before = new Map(docs.filter((d) => d.kind === 'folder').map((d) => [d.id, d]));
    folder = handle;
    pendingFolder = null;
    folderEntries = entries;

    // Read studio.json, images/cid-map.json, and folder images before painting.
    const { config } = await readStudioConfig(handle);
    if (closed || folder !== handle) return;
    applyFolderConfig(config);
    Array.from(pinsBy.keys()).forEach((k) => k.startsWith('f:') && pinsBy.delete(k));
    for (const [path, st] of Object.entries(config?.emails ?? {})) if (st.bookmarks?.length) pinsBy.set(`f:${path}`, st.bookmarks);

    const diskCid = await readCidMapFromFolder(handle);
    if (closed || folder !== handle) return;
    cidMapOnDisk = diskCid.exists;
    cidMapMtime = diskCid.mtime;
    cidMap = diskCid.map;
    cidMapError = diskCid.error;
    cidMapText = diskCid.exists ? diskCid.text : '{\n  \n}\n';
    cidMapDirty = false;

    const folderDocs = entries.map((e) => folderDoc(e, same ? before.get(e.id) : undefined));
    if (!same) {
      before.forEach((d) => (runs.delete(d.id), cache.invalidateFile(d.id)));
      // Clear folder-scoped test data from any previous folder (keep upload-scoped data intact).
      for (const id of Object.keys(allData)) {
        if (id.startsWith('fs:')) {
          delete allData[id];
          parsedBy.delete(id);
        }
      }
    }
    // Discover XML + derived.vm from disk for every email (with one-time migration from legacy localStorage if absent on disk).
    const legacyData = loadAllData('');
    let migrated = 0;
    for (const e of entries) {
      const configured = config?.emails?.[e.path];
      const disk = await loadEmailDataFromFolder(handle, e, entries, configured);
      if (closed || folder !== handle) return;
      if (disk) {
        allData[e.id] = {
          xmlName: disk.xmlName,
          xml: disk.xml,
          prelude: disk.prelude,
          active: disk.active,
          on: disk.on,
          dataDir: disk.dataDir,
          xmlMtime: disk.xmlMtime,
          derivedMtime: disk.derivedMtime,
          autoSaveCases: disk.autoSaveCases,
        };
        parsedBy.delete(e.id);
      } else if (legacyData[e.id]) {
        const leg = legacyData[e.id];
        const dataDir = resolveEmailDataDir(e, entries, configured?.dataDir);
        allData[e.id] = { ...leg, dataDir };
        parsedBy.delete(e.id);
        try {
          if (leg.xml) {
            const xr = await writeEmailXmlToFolder(handle, dataDir, leg.xmlName, leg.xml);
            allData[e.id].xmlMtime = xr.mtime;
          }
          if (leg.prelude) {
            const dr = await writeEmailDerivedToFolder(handle, dataDir, leg.prelude);
            allData[e.id].derivedMtime = dr.mtime;
          }
          migrated++;
        } catch {
          // read-only folder: keep in memory
        }
      }
    }

    // While a folder is open, the folder is the workspace (no mixing browser-only uploads).
    docs = folderDocs;
    await loadFolderImages(handle);
    if (closed || folder !== handle) return;
    // Always re-index even if libFolder didn't change (cidMap or folder mode changed).
    libChanged();

    const targetPath = config?.prefs?.lastPath;
    const targetDoc =
      (same && current && docs.includes(current) ? current : null) ||
      (targetPath ? docs.find((d) => d.path === targetPath) : null) ||
      docs.find((d) => d.id === prefs.last) ||
      folderDocs[0] ||
      null;

    applyingConfig = true;
    try {
      if (targetDoc && targetDoc === current) refreshTree();
      else select(targetDoc);
      const savedPane = config?.prefs?.pane;
      if (savedPane === 'cidmap') {
        openCidMap();
      } else if (targetDoc && savedPane && savedPane !== 'doc' && dataOf(targetDoc)) {
        openPane(targetDoc, savedPane);
      }
    } finally {
      applyingConfig = false;
    }

    if (migrated) scheduleFolderConfig();
    say(
      entries.length
        ? `${plural(entries.length, 'file')} in ${handle.name}${migrated ? ` · migrated ${plural(migrated, 'test data set')} to disk` : ''}`
        : `Opened ${handle.name} · create a new .vm or drop files here`,
      'ok',
    );
  };

  const openFolder = async () => {
    try {
      const handle = await pickLocalFolder();
      if (handle) await connect(handle);
    } catch (err) {
      say(`Couldn’t open the folder: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const reconnect = async () => {
    const handle = pendingFolder;
    if (!handle) return;
    if (await requestFolderPermission(handle, 'readwrite')) await connect(handle);
    else say('Access to the folder was not allowed', 'error');
  };

  const closeFolder = async () => {
    await flushSaves();
    const dirty = docs.filter((d) => d.kind === 'folder' && isDirty(d));
    if (dirty.length && !window.confirm(`${plural(dirty.length, 'file')} in ${folderName()} ${dirty.length === 1 ? 'has' : 'have'} unsaved edits. Close the folder anyway?`)) return;
    docs.filter((d) => d.kind === 'folder').forEach((d) => (runs.delete(d.id), cache.invalidateFile(d.id)));
    for (const id of Object.keys(allData)) {
      if (id.startsWith('fs:')) {
        delete allData[id];
        parsedBy.delete(id);
      }
    }
    docs = [...browserUploads];
    folder = null;
    folderEntries = [];
    cidMapOnDisk = false;
    cidMapMtime = 0;
    cidMap = loadCidMap();
    cidMapText = Object.keys(cidMap).length ? serializeCidMap(cidMap) : '{\n  \n}\n';
    cidMapError = '';
    clearSavedFolderHandle();
    await loadFolderImages(null);
    libChanged();
    current = null;
    select(docs[0] || null);
  };

  /** Edits made outside, waiting for Reload or Keep mine. */
  let conflicts: Doc[] = [];
  let syncing = false;

  const syncFolder = async (manual = false) => {
    if (!folder || syncing || closed) return;
    const rootHandle = folder;
    syncing = true;
    syncBtn.disabled = true;
    try {
      const entries = await scanFolder(rootHandle);
      if (closed || folder !== rootHandle) return;
      await loadFolderImages(rootHandle);
      if (closed || folder !== rootHandle) return;

      // Reload images/cid-map.json if changed externally.
      let dataReloaded = 0;
      if (!cidMapDirty) {
        const cidStat = await statDiskFile(rootHandle, CID_MAP_PATH);
        if (cidStat.exists && cidStat.mtime !== cidMapMtime) {
          const diskCid = await readCidMapFromFolder(rootHandle);
          cidMapOnDisk = diskCid.exists;
          cidMapMtime = diskCid.mtime;
          cidMap = diskCid.map;
          cidMapError = diskCid.error;
          cidMapText = diskCid.text;
          if (pane === 'cidmap') code.setInputValue(cidMapText);
          libChanged();
          dataReloaded++;
        } else if (!cidStat.exists && cidMapOnDisk) {
          cidMapOnDisk = false;
          cidMapMtime = 0;
          cidMap = {};
          cidMapError = '';
          cidMapText = '{\n  \n}\n';
          if (pane === 'cidmap') code.setInputValue(cidMapText);
          libChanged();
        }
      }

      const byId = new Map(docs.map((d) => [d.id, d]));
      const dirtyIds = new Set(docs.filter(isDirty).map((d) => d.id));
      const known = new Map(docs.filter((d) => d.kind === 'folder' && d.text !== null).map((d) => [d.id, d.mtime]));
      const diff = diffFolderScan(folderEntries, entries, dirtyIds, known);
      folderEntries = entries;
      let reloaded = 0;
      for (const e of diff.updated) {
        const d = byId.get(e.id);
        if (!d) continue;
        d.entry = e;
        if (d.text === null) {
          d.mtime = e.lastModified;
          continue;
        }
        const r = await readFolderFile(e);
        d.mtime = r.lastModified;
        if (r.text === d.disk) continue;
        d.text = d.disk = r.text;
        reloaded++;
        if (d === current && pane === 'doc') {
          code.setInputValue(r.text);
          process(0);
        }
      }
      for (const e of diff.conflicts) {
        const d = byId.get(e.id);
        if (!d) continue;
        d.entry = e;
        const r = await readFolderFile(e);
        if (r.text === d.disk) {
          d.mtime = r.lastModified;
          continue;
        }
        if (!conflicts.includes(d)) conflicts.push(d);
      }
      // New files join the list; files gone from disk leave it (unless they hold unsaved edits).
      const removed = new Set(diff.removed.filter((id) => !dirtyIds.has(id)));
      const folderDocs = entries.map((e) => {
        const was = byId.get(e.id);
        return was ? Object.assign(was, { entry: e }) : folderDoc(e);
      });
      const orphans = docs.filter((d) => d.kind === 'folder' && !entries.some((e) => e.id === d.id) && !removed.has(d.id));
      removed.forEach((id) => {
        runs.delete(id);
        cache.invalidateFile(id);
        delete allData[id];
        parsedBy.delete(id);
      });
      docs = [...folderDocs, ...orphans];

      // Sync XML & derived.vm edits made externally (e.g. in VS Code).
      for (const d of folderDocs) {
        if (!d.entry) continue;
        const dd = allData[d.id];
        if (!dd) {
          const discovered = await loadEmailDataFromFolder(rootHandle, d.entry, entries);
          if (discovered) {
            allData[d.id] = {
              xmlName: discovered.xmlName,
              xml: discovered.xml,
              prelude: discovered.prelude,
              active: discovered.active,
              on: discovered.on,
              dataDir: discovered.dataDir,
              xmlMtime: discovered.xmlMtime,
              derivedMtime: discovered.derivedMtime,
              autoSaveCases: discovered.autoSaveCases,
            };
            parsedBy.delete(d.id);
            dataReloaded++;
          }
          continue;
        }
        if (pendingDataEdit?.doc === d) continue;
        const dir = ensureDataDir(d, dd);
        const xmlStat = await statDiskFile(rootHandle, joinRel(dir, dd.xmlName));
        if (xmlStat.exists && xmlStat.mtime !== dd.xmlMtime) {
          const r = await readDiskText(rootHandle, joinRel(dir, dd.xmlName));
          dd.xmlMtime = r.mtime;
          if (r.text !== dd.xml) {
            dd.xml = r.text;
            parsedBy.delete(d.id);
            if (d === current && pane === 'xml') code.setInputValue(r.text);
            dataReloaded++;
          }
        }
        const derStat = await statDiskFile(rootHandle, joinRel(dir, DERIVED_NAME));
        if (derStat.exists && derStat.mtime !== dd.derivedMtime) {
          const r = await readDiskText(rootHandle, joinRel(dir, DERIVED_NAME));
          dd.derivedMtime = r.mtime;
          if (r.text !== dd.prelude) {
            dd.prelude = r.text;
            if (d === current && pane === 'derived') code.setInputValue(r.text);
            dataReloaded++;
          }
        }
      }

      if (current && removed.has(current.id)) {
        current = null;
        select(docs[0] || null);
      } else if (dataReloaded) {
        dataChanged();
      } else {
        refreshTree();
      }
      const parts = [
        (reloaded + dataReloaded) && `${reloaded + dataReloaded} updated`,
        diff.added.length && `${diff.added.length} new`,
        removed.size && `${removed.size} removed`,
      ].filter(Boolean);
      if (parts.length) say(`Synced · ${parts.join(' · ')}`, 'ok');
      else if (manual) say('Up to date', 'ok');
      paintBanner();
    } catch (err) {
      say(`Couldn’t sync: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      syncing = false;
      syncBtn.disabled = false;
    }
  };

  /** Back from VS Code (or another tab): pull what changed; leaving the tab flushes pending auto-saves. */
  const onFocus = () => {
    if (!folder) return;
    if (document.visibilityState === 'hidden') void flushSaves();
    else if (document.visibilityState === 'visible') void syncFolder();
  };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onFocus);

  const paintBanner = () => {
    conflicts = conflicts.filter((d) => docs.includes(d) && isDirty(d));
    const d = conflicts[0];
    banner.hidden = !d;
    banner.innerHTML = '';
    if (!d) return;
    const text = h('span', `${CLS}-banner-msg`);
    text.textContent = `${d.path} changed on disk, and you have unsaved edits${conflicts.length > 1 ? ` (+${conflicts.length - 1} more)` : ''}`;
    const reload = btn(`${CLS}-btn ${CLS}-btn-subtle ${CLS}-btn-xs`, 'Use disk', 'Drop your edits and load the file from disk', async () => {
      if (!d.entry) return;
      const r = await readFolderFile(d.entry);
      d.text = d.disk = r.text;
      d.mtime = r.lastModified;
      conflicts = conflicts.filter((x) => x !== d);
      if (d === current && pane === 'doc') {
        code.setInputValue(r.text, { preserveCursor: true });
        process(0);
      }
      refreshTree();
      paintBanner();
    });
    const keep = btn(`${CLS}-btn ${CLS}-btn-xs`, 'Keep mine', 'Keep your edits (Save overwrites the file on disk)', async () => {
      if (d.entry) {
        const r = await readFolderFile(d.entry);
        d.disk = r.text;
        d.mtime = r.lastModified;
      }
      conflicts = conflicts.filter((x) => x !== d);
      void saveDoc(d, { silent: false });
      refreshTree();
      paintBanner();
    });
    banner.append(text, reload, keep);
  };

  const saveDoc = async (d: Doc, opts: { silent?: boolean } = {}) => {
    const t = autoSaveTimers.get(d.id);
    if (t) clearTimeout(t);
    autoSaveTimers.delete(d.id);
    if (!d.entry || d.text === null || !isDirty(d)) return;
    if (conflicts.includes(d)) return;
    const rootHandle = folder;
    if (!rootHandle) return;
    if (!opts.silent && !(await requestFolderPermission(rootHandle, 'readwrite'))) {
      say('Writing to the folder was not allowed', 'error');
      return;
    }
    try {
      // Changed on disk since it was read: pause auto-save and ask before overwriting.
      const onDisk = await d.entry.handle.getFile();
      if (onDisk.lastModified !== d.mtime && (await onDisk.text()) !== d.disk) {
        if (!conflicts.includes(d)) conflicts.unshift(d);
        paintBanner();
        say(`${d.name} changed on disk: choose Use disk or Keep mine`, 'error');
        return;
      }
      const text = d.text;
      const r = await trackWrite(writeFolderFile(d.entry, text));
      d.disk = text;
      d.mtime = r.lastModified;
      d.entry.lastModified = r.lastModified;
      d.entry.size = r.size;
      if (!opts.silent) say(`Saved ${d.name}`, 'ok');
      refreshTree();
      paintTop();
      if (allData[d.id]?.autoSaveCases) scheduleAutoSaveCases(d);
    } catch (err) {
      if (!opts.silent) say(`Couldn’t save: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const scheduleAutoSave = (d: Doc) => {
    if (!folder || d.kind !== 'folder' || conflicts.includes(d)) return;
    const prev = autoSaveTimers.get(d.id);
    if (prev) clearTimeout(prev);
    const t = window.setTimeout(() => {
      autoSaveTimers.delete(d.id);
      if (!closed && folder && isDirty(d)) void saveDoc(d, { silent: true });
    }, 800);
    autoSaveTimers.set(d.id, t);
  };

  const save = async () => {
    if (pendingDataEdit) commitDataEdit();
    if (cidMapDirty) commitCidMapEdit();
    if (pane === 'cidmap') {
      await writeCidMapNow();
      say(`Saved ${folder ? CID_MAP_PATH : CID_MAP_NAME}`, 'ok');
      return;
    }
    const d = current;
    if (!d) return;
    if (d.kind === 'upload') {
      if (d.upload && d.text !== null) {
        d.upload = { ...d.upload, html: d.text };
        await saveFile(d.upload);
      }
      say('Saved in this browser', 'ok');
      return;
    }
    if (pane === 'xml' || pane === 'derived') {
      persistData(d, pane === 'xml' ? { xml: true } : { derived: true });
      await writeFolderConfigNow();
      say(`Saved ${paneName(d, pane)}`, 'ok');
      return;
    }
    await saveDoc(d, { silent: false });
    if (configDirty) await writeFolderConfigNow();
  };

  const flushSaves = async () => {
    autoSaveTimers.forEach((t) => clearTimeout(t));
    autoSaveTimers.clear();
    casesTimers.forEach((t) => clearTimeout(t));
    casesTimers.clear();
    if (pendingDataEdit) commitDataEdit();
    if (cidMapDirty) commitCidMapEdit();
    if (folder) {
      for (const d of docs) {
        if (d.kind === 'folder' && isDirty(d) && !conflicts.includes(d)) {
          await saveDoc(d, { silent: true });
        }
      }
      if (configDirty || configTimer) await writeFolderConfigNow();
    }
    while (pendingWrites.size) {
      await Promise.all(Array.from(pendingWrites));
    }
  };

  /* ================= editing → tools → preview ================= */

  let editTimer = 0;
  const onEdit = (value: string) => {
    if (pane !== 'doc') return onDataEdit(value);
    const d = current;
    if (!d) return;
    // Typing in the code redraws as usual; a write from DevTools keeps the live frame (see renderOneEmulated).
    const fromInspector = !!inspector?.writing();
    if (!fromInspector) inspector?.release();
    const wasDirty = isDirty(d);
    d.text = value;
    clearMatches();
    followPins();
    refreshSearchSoon();
    refreshOutlineSoon();
    paintStickySoon();
    if (d.kind === 'upload') persistUpload(d);
    else if (d.kind === 'folder') scheduleAutoSave(d);
    if (wasDirty !== isDirty(d)) {
      refreshTree();
      paintTop();
    }
    cancelPrefetch();
    process(editDelay(value.length));
    // Ready for when the edits settle.
    if (fromInspector && inspectedView()) taggedFor(d, true);
  };

  let processGen = 0;
  const process = (delay: number) => {
    clearTimeout(editTimer);
    const go = () => {
      const d = current;
      if (!d || d.text === null) {
        paintAll();
        renderPreview();
        return;
      }
      const key = `${hashString(d.text)}|${toolsKey()}`;
      const hit = runs.get(d.id);
      if (hit && hit.key === key) {
        applyRun(d);
        return;
      }
      const my = ++processGen;
      const text = d.text;
      root.dataset.busy = '';
      runner.run(text, settings.tools, settings.chars).then((r) => {
        if (closed || my !== processGen) return;
        delete root.dataset.busy;
        if (!r) return;
        runs.set(d.id, { key, run: r });
        if (d === current) applyRun(d);
      });
    };
    delay ? (editTimer = window.setTimeout(go, delay)) : go();
  };

  const applyRun = (d: Doc) => {
    const r = runs.get(d.id)?.run;
    code.setOutputValue(r?.html ?? '');
    paintAll();
    renderPreview();
  };

  const toggleTool = (id: keyof PageSettings['tools']) => {
    settings.tools[id] = !settings.tools[id];
    persistSettings();
    paintTools();
    process(0);
  };

  /** All on → all off; otherwise (some or none on) → all on. */
  const toggleAllTools = () => {
    const allOn = TOOLS.every((t) => settings.tools[t.id]);
    TOOLS.forEach((t) => (settings.tools[t.id] = !allOn));
    persistSettings();
    paintTools();
    process(0);
  };

  /* ================= painting ================= */

  const paintCodeHead = () => {
    paintOutlineRail();
    modeSeg.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === code.getMode())));
    wrapBtn.setAttribute('aria-pressed', String(prefs.wrap));
    // Test data or CID map open: breadcrumb instead of Input/Minify/Split modes.
    const d = current;
    const onCidMap = pane === 'cidmap';
    const onData = onCidMap || (!!d && pane !== 'doc');
    modeSeg.hidden = onData;
    dataCrumb.hidden = !onData;
    root.dataset.pane = onData ? pane : 'doc';
    caseDataBtn.setAttribute('aria-pressed', String(pane === 'case'));
    dataCrumb.innerHTML = '';
    if (onCidMap) {
      if (d) {
        dataCrumb.append(
          btn(`${CLS}-data-crumb-doc`, esc(d.name), `Back to ${d.name}`, () => openPane(d, 'doc')),
          h('span', `${CLS}-data-crumb-sep`, '›'),
        );
      }
      dataCrumb.append(h('span', `${CLS}-data-crumb-file`, esc(folder ? CID_MAP_PATH : CID_MAP_NAME)));
      if (cidMapError) dataCrumb.append(Object.assign(h('span', `${CLS}-data-crumb-err`, 'invalid'), { title: cidMapError }));
    } else if (d && onData) {
      dataCrumb.append(
        btn(`${CLS}-data-crumb-doc`, esc(d.name), `Back to ${d.name}`, () => openPane(d, 'doc')),
        h('span', `${CLS}-data-crumb-sep`, '›'),
        h('span', `${CLS}-data-crumb-file`, esc(paneName(d, pane))),
      );
      const p = parsedOf(d);
      if (pane === 'xml' && p?.error) dataCrumb.append(Object.assign(h('span', `${CLS}-data-crumb-err`, 'invalid'), { title: p.error }));
    }
    const missing = onCidMap ? (d?.text ? missingCids(d.text, lib).length : 0) : d && pane === 'derived' ? missingFor(d).length : 0;
    addMissingBtn.hidden = !missing;
    formatBtn.hidden = onData || !d || code.getMode() === 'output';
    addMissingBtn.title = onCidMap
      ? `Add entries to ${CID_MAP_NAME} for each missing cid: image ID in ${d?.name || 'this email'}`
      : 'Add a #set line for each value the template reads that neither the XML nor these lines give (guessed from its name)';
    addMissingBtn.innerHTML = missing ? `${uiIcon('plus')}<span>Add ${missing} missing</span>` : '';
  };

  const paintTools = () => {
    const r = run();
    tools.classList.toggle('is-collapsed', !prefs.toolsOpen);
    toolRows.forEach(({ id, label, delta, sw }) => {
      const on = settings.tools[id];
      sw.setAttribute('aria-checked', String(on));
      label.classList.toggle('is-off', !on);
      const step = r?.steps.find((s) => s.id === id);
      delta.textContent = step ? deltaText(step) : '';
    });
    const more = toolsBody.querySelector<HTMLElement>(`.${CLS}-tmore`);
    more?.setAttribute('aria-expanded', String(charsOpen));
    charsPanel.hidden = !charsOpen;
    charsPanel.querySelectorAll<HTMLElement>('[data-opt]').forEach((sw) => {
      const info = CHAR_GROUPS.flatMap((g) => g.items).find((i) => i.id === sw.dataset.opt)!;
      sw.setAttribute('aria-checked', String(settings.chars[info.id]));
      const live = settings.tools.chars && charOptionLive(info, settings.chars);
      live ? delete sw.parentElement!.dataset.idle : (sw.parentElement!.dataset.idle = '');
    });
    const onCount = TOOLS.filter((t) => settings.tools[t.id]).length;
    allToolsSw.setAttribute('aria-checked', onCount === TOOLS.length ? 'true' : onCount ? 'mixed' : 'false');
    allToolsSw.title = onCount === TOOLS.length ? 'Turn every tool off' : 'Turn every tool on';
    allToolsSw.setAttribute('aria-label', allToolsSw.title);
    const total = toolsHead.querySelector(`.${CLS}-tools-delta`) as HTMLElement;
    const input = current?.text ? bytesOf(current.text) : 0;
    total.textContent = r && input ? `${r.bytes <= input ? '−' : '+'}${Math.abs(Math.round((1 - r.bytes / input) * 100))}%` : '';
    total.title = r && input ? `${kb(input)} → ${kb(r.bytes)}` : '';
  };

  /** The client and its width; another width than its own (the side grips) with the @media that apply, and ↺. */
  const paintClientStat = (v: ClientVariant) => {
    if (settings.view !== 'one') {
      clientStat.textContent = `${shownIds().length} clients`;
      clientStat.title = '';
      return;
    }
    const w = overWidth();
    clientStat.textContent = `${v.name} · ${w ?? v.width}px`;
    clientStat.title = '';
    if (w === null) return;
    const on = breakpointsOf(cssIndex(current?.text ?? '')).filter((b) => applies(b, w));
    const media = on.map((b) => `${b.kind === 'max' ? '≤' : '≥'}${b.px}`).join(' ');
    if (on.length) clientStat.append(' ', h('span', `${CLS}-st-media`, esc(media)));
    clientStat.title = `${w}px instead of the client’s ${v.width}px${on.length ? ` · @media ${media} apply` : ''} (the preview’s side grips; double-click one to go back)`;
    clientStat.append(btn(`${CLS}-st-reset`, '↺', `Back to the client’s own width, ${v.width}px`, () => setPreviewWidth(null)));
  };
  const paintStatus = () => {
    const r = run();
    const v = variantOf(settings.current)!;
    paintClientStat(v);
    paintRuler();
    // Input → output size; the output's colour warns before Gmail's 102 KB clip.
    const inBytes = current ? bytesOf(current.text ?? '') : 0;
    sizeStat.innerHTML = '';
    if (current) {
      sizeStat.append(h('span', `${CLS}-st-in`, esc(kb(inBytes))));
      if (r) {
        const out = h('span', `${CLS}-st-out`, esc(kb(r.bytes)));
        out.dataset.level = r.bytes > CLIP_BYTES ? 'error' : r.bytes > 85 * 1024 ? 'warn' : 'ok';
        sizeStat.append(h('span', `${CLS}-st-arrow`, '→'), out);
      }
    }
    sizeStat.title = !r
      ? 'Input size'
      : r.bytes > CLIP_BYTES
        ? 'Input → output · over 102 KB: Gmail clips this email behind “View entire message”'
        : 'Input → output size · Gmail clips at 102 KB';
    // The case under the preview: ‹ label · 3/22 ›
    const set = setOf(current);
    const dd = dataOf(current);
    casePill.hidden = !(current && set && dd && caseShown());
    if (!casePill.hidden && set && dd) {
      const c = set.cases[dd.active];
      const err = preview().error;
      caseLabel.innerHTML = `<span class="${CLS}-case-name">${esc(c.label)}</span><span class="${CLS}-case-n">${dd.active + 1}/${set.cases.length}</span>`;
      caseLabel.title = err ? `This case doesn’t render: ${err}` : `${c.title}\nShow it in the files`;
      err ? (casePill.dataset.level = 'error') : delete casePill.dataset.level;
      const one = set.cases.length < 2;
      casePrev.disabled = one;
      caseNext.disabled = one;
    }
    const sum = currentSummary();
    const n = sum?.issues ?? 0;
    problemsStat.hidden = !n;
    problemsStat.innerHTML = `${uiIcon('alert')}<span>${n}</span>`;
  };

  const paintAll = () => {
    refreshOutlineSoon();
    sticky.reset();
    clearMatches();
    paintTop();
    paintCodeHead();
    paintTools();
    paintStatus();
    if (treeSig !== null && dataOf(current)) tree.setLabels(TREE_LABELS);
    paintCenterBar();
    paintClients();
  };

  /* ================= clients ================= */

  const shownIds = () => {
    const ids = settings.shown.filter((id) => variantOf(id));
    return ids.length ? ids : DEFAULT_SHOWN;
  };
  const outHash = () => preview().hash;
  const keyFor = (clientId: string) => {
    if (!current) return '';
    const hash = clientId === settings.current && inspectedView() ? inspectedPreview(false)?.hash ?? outHash() : outHash();
    return renderCacheKey(viewId(current), hash, clientId, settings.dark);
  };
  const currentSummary = (): SummaryInfo | undefined => {
    if (!current || !run() || settings.view !== 'one') return undefined;
    if (REAL_IDS[settings.current]) return realState(settings.current)?.summary;
    return summaries.get(keyFor(settings.current));
  };

  /** The brand whose versions are listed; null follows the client being previewed. */
  let browseGroup: string | null = null;
  const shownGroup = () => browseGroup ?? variantOf(settings.current)?.group ?? CLIENT_GROUPS[0];

  const paintClients = () => {
    const focusedTab = document.activeElement?.closest?.(`.${CLS}-ctab`) as HTMLElement | null;
    clientList.innerHTML = '';
    const one = settings.view === 'one';
    const ticked = new Set(shownIds());
    const hasRun = !!(current && run());
    const open = shownGroup();

    const tabs = h('div', `${CLS}-ctabs`);
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Email clients');
    CLIENT_GROUPS.forEach((group, i) => {
      const items = VARIANTS.filter((c) => c.group === group);
      const nTicked = items.filter((c) => ticked.has(c.id)).length;
      const tab = btn(`${CLS}-ctab`, clientGroupIcon(group, `${CLS}-cicon`), one ? group : `${group}: ${nTicked} of ${items.length} shown`, () => {
        browseGroup = group;
        paintClients();
      });
      tab.dataset.group = group;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-label', group);
      tab.setAttribute('aria-selected', String(group === open));
      tab.tabIndex = group === open ? 0 : -1;
      if (!one && !nTicked) tab.dataset.empty = '';
      tab.addEventListener('keydown', (ev) => {
        const step = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        ev.preventDefault();
        browseGroup = CLIENT_GROUPS[(i + step + CLIENT_GROUPS.length) % CLIENT_GROUPS.length];
        paintClients();
        (clientList.querySelector(`.${CLS}-ctab[aria-selected="true"]`) as HTMLElement | null)?.focus();
      });
      tabs.append(tab);
    });
    clientList.append(tabs);

    const items = VARIANTS.filter((c) => c.group === open);
    const head = h('div', `${CLS}-cgroup`, `<span>${esc(open)}</span>`);
    if (!one) head.append(h('span', `${CLS}-cgroup-n`, `${items.filter((c) => ticked.has(c.id)).length} of ${items.length}`));
    clientList.append(head);
    const list = h('div', `${CLS}-crows`);
    list.setAttribute('role', 'tabpanel');
    list.setAttribute('aria-label', open);
    for (const v of items) {
      const row = h('div', `${CLS}-crow${one && v.id === settings.current ? ' is-active' : ''}`);
      row.setAttribute('role', one ? 'menuitemradio' : 'menuitemcheckbox');
      row.setAttribute('aria-checked', String(one ? v.id === settings.current : ticked.has(v.id)));
      row.tabIndex = 0;
      row.title = variantTitle(v);
      if (!one) {
        const chk = h('span', `${CLS}-chk`, uiIcon('check'));
        chk.setAttribute('aria-checked', String(ticked.has(v.id)));
        row.append(chk);
      }
      const name = h('span', `${CLS}-cname`);
      name.textContent = v.short;
      row.append(name);
      // No counts here: the result only goes in the tooltip, and a render that failed shows an alert.
      const sum = hasRun ? (REAL_IDS[v.id] ? realState(v.id)?.summary : summaries.get(keyFor(v.id))) : undefined;
      if (sum && sum.level !== 'busy') {
        row.title += `\n${sum.text}`;
        if (sum.level === 'error') row.append(h('span', `${CLS}-cfail`, uiIcon('alert')));
      }
      const act = () => (one ? pickClient(v.id) : toggleShown(v.id));
      row.addEventListener('click', act);
      row.addEventListener('keydown', (ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), act()));
      list.append(row);
    }
    clientList.append(list);
    // The Windows worker only draws Classic Outlook, so its line sits under Outlook.
    workers.hidden = !items.some((v) => REAL_IDS[v.id]);
    if (focusedTab && !focusedTab.isConnected) (clientList.querySelector(`.${CLS}-ctab[aria-selected="true"]`) as HTMLElement | null)?.focus();
  };

  const pickClient = (id: string) => {
    settings.current = id;
    browseGroup = null;
    persistSettings();
    closeFindings();
    paintClients();
    paintStatus();
    paintCenterBar();
    renderPreview();
  };

  const toggleShown = (id: string) => {
    const now = new Set(shownIds());
    if (now.has(id)) {
      if (now.size === 1) return;
      now.delete(id);
    } else now.add(id);
    settings.shown = VARIANTS.map((c) => c.id).filter((x) => now.has(x));
    if (settings.shown.length === DEFAULT_SHOWN.length && DEFAULT_SHOWN.every((x) => now.has(x))) settings.shown = [];
    persistSettings();
    paintClients();
    paintStatus();
    renderPreview();
  };

  const setView = (view: 'one' | 'all') => {
    if (settings.view === view) return;
    settings.view = view;
    persistSettings();
    closeFindings();
    paintCenterBar();
    paintClients();
    paintStatus();
    renderPreview();
  };

  const paintCenterBar = () => {
    viewSeg.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.view === settings.view)));
    darkBtn.setAttribute('aria-pressed', String(settings.dark));
    const sum = currentSummary();
    // Problems have their own button in the status bar; the caption keeps the change count.
    summaryEl.textContent = !sum ? '' : sum.issues ? (sum.changes ? plural(sum.changes, 'change') : '') : sum.text;
    summaryEl.title = sum?.title || '';
    summaryEl.dataset.level = sum?.level || '';
    rerenderBtn.disabled = !current || !run();
    paintStatus();
  };

  /* ================= findings ================= */

  const closeFindings = () => {
    findingsPop.hidden = true;
  };
  const toggleFindings = () => {
    if (!findingsPop.hidden) return closeFindings();
    if (settings.view !== 'one' || !current) return;
    const f = REAL_IDS[settings.current] ? null : findingsBy.get(keyFor(settings.current));
    findingsPop.innerHTML = '';
    const head = h('div', `${CLS}-findings-head`, `<span>${esc(variantOf(settings.current)!.name)}</span>`);
    head.append(btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('close'), 'Close', () => closeFindings()));
    findingsPop.append(head, findingsList(f || null));
    findingsPop.hidden = false;
  };

  /* ================= workers ================= */

  let olStatus: OutlookStatus | null = null;
  let checking = false;

  const paintWorkerLine = (line: HTMLElement, sum: { state: string; text: string; title: string }, busy: boolean) => {
    const dot = line.firstChild as HTMLElement;
    dot.classList.toggle('is-on', sum.state === 'on');
    dot.classList.toggle('is-off', sum.state === 'off');
    dot.setAttribute('aria-label', sum.text);
    (line.querySelector(`.${CLS}-worker-text`) as HTMLElement).textContent = sum.text;
    line.title = sum.title;
    busy ? (line.dataset.busy = '') : delete line.dataset.busy;
  };
  const paintWorker = () => {
    const sum = checking ? { state: 'unknown', text: 'Checking…', title: 'Asking the worker on this PC' } : workerSummary(olStatus);
    paintWorkerLine(workerLine, { ...sum, text: `Windows · ${sum.text}` }, checking);
    getWorker.hidden = sum.state === 'on';
  };
  const checkWorker = async () => {
    if (checking) return;
    checking = true;
    paintWorker();
    const was = olStatus?.online;
    const st = await fetchOutlookStatus(true);
    if (closed) return;
    olStatus = st;
    checking = false;
    paintWorker();
    if (st.online && was === false && wants('worker')) renderPreview();
  };
  const wants = (backend: RealBackend) =>
    settings.view === 'one' ? REAL_IDS[settings.current]?.backend === backend : shownIds().some((id) => REAL_IDS[id]?.backend === backend);
  const poll = window.setInterval(() => {
    if (closed) return;
    if (!checking && wants('worker')) checkWorker();
  }, WORKER_POLL_MS);

  /* ================= preview ================= */

  let models: Promise<Models> | null = null;
  const getModels = () => (models = models || loadModels());

  const showSlot = (slot: HTMLElement | null) => {
    for (const child of Array.from(slotsHost.children) as HTMLElement[]) child.hidden = child !== slot;
    fitVisible();
    syncInspector();
  };
  const visibleSlot = () => (Array.from(slotsHost.children) as HTMLElement[]).find((c) => !c.hidden) || null;
  /** Tells the Inspector what is on screen: an inspectable frame (with its ids' index), or why there's none. */
  const syncInspector = () => {
    if (!inspector?.isOpen()) return;
    if (!current) return inspector.show('none', null, null);
    if (settings.view === 'all') return inspector.show('all', null, null);
    if (REAL_IDS[settings.current]) return inspector.show('real', null, null);
    const slot = visibleSlot();
    const frame = slot?.querySelector('.mjcp-layer:not(.is-pending) iframe:not([data-baseline])') as HTMLIFrameElement | null;
    const index = slot ? slotIndex.get(slot) : undefined;
    if (frame && index && frame.getAttribute('sandbox') === INSPECT_SANDBOX) {
      inspector.show('ok', frame, index);
      // An element picked with Alt while DevTools was closed: DevTools picks it too.
      if (measurePick && !inspector.pickedElement()) {
        const el = measurePicked();
        if (el && el.ownerDocument === frame.contentDocument) inspector.pick(el);
      }
    } else inspector.show('drawing', null, null);
  };

  /** The stage's width inside its padding (which makes room for the Clients card when it is open). */
  const stageWidth = () => {
    const cs = getComputedStyle(stage);
    return stage.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  };
  /** One client's scale: the chosen zoom, or fitted to the stage. */
  const oneScale = (w: number) => prefs.zoom ?? fitScale(w, stageWidth());
  const shownWidth = () => Math.max(overWidth() ?? 0, variantOf(settings.current)?.width || 600);

  const paintZoom = () => {
    stage.style.setProperty('--mhw-grid-zoom', String(prefs.gridZoom / GRID_SCALE));
    const one = settings.view === 'one';
    const scale = one ? oneScale(shownWidth()) : prefs.gridZoom;
    const steps = one ? ZOOM_STEPS : GRID_STEPS;
    zoomLabel.textContent = `${Math.round(scale * 100)}%`;
    zoomLabel.title = one ? (prefs.zoom === null ? 'Fitted to the width · click for actual size' : 'Click to fit the width') : 'Thumbnail size · click to reset';
    if (one && prefs.zoom === null) zoomLabel.dataset.fit = '';
    else delete zoomLabel.dataset.fit;
    zoomBar.hidden = !current;
    zoomOut.disabled = scale <= steps[0] + 1e-6;
    zoomIn.disabled = scale >= steps[steps.length - 1] - 1e-6;
  };
  const setZoom = (apply: () => void) => {
    apply();
    persistPrefs();
    paintZoom();
    fitVisible();
  };
  const stepZoom = (dir: 1 | -1) =>
    setZoom(() => {
      const one = settings.view === 'one';
      const steps = one ? ZOOM_STEPS : GRID_STEPS;
      const now = one ? oneScale(shownWidth()) : prefs.gridZoom;
      const next = dir > 0 ? steps.find((z) => z > now + 1e-6) : steps.slice().reverse().find((z) => z < now - 1e-6);
      if (next === undefined) return;
      if (one) prefs.zoom = next;
      else prefs.gridZoom = next;
    });
  const resetZoom = () =>
    setZoom(() => {
      if (settings.view === 'one') prefs.zoom = prefs.zoom === null ? 1 : null;
      else prefs.gridZoom = GRID_SCALE;
    });

  /* Pinch (a trackpad sends it as Ctrl + wheel; Safari as gesture events) zooms the preview, not the page. */
  let zoomSaveTimer = 0;
  const zoomTo = (target: number, clientX: number, clientY: number) => {
    const one = settings.view === 'one';
    const steps = one ? ZOOM_STEPS : GRID_STEPS;
    const old = one ? oneScale(shownWidth()) : prefs.gridZoom;
    const next = Math.min(steps[steps.length - 1], Math.max(steps[0], target));
    if (Math.abs(next - old) < 1e-4) return;
    // Keep the point under the fingers where it is.
    const r = stage.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    const f = next / old;
    const left = (stage.scrollLeft + x) * f - x;
    const top = (stage.scrollTop + y) * f - y;
    if (one) prefs.zoom = next;
    else prefs.gridZoom = next;
    fitVisible();
    stage.scrollLeft = left;
    stage.scrollTop = top;
    clearTimeout(zoomSaveTimer);
    zoomSaveTimer = window.setTimeout(() => persistPrefs(), 300);
  };
  const currentZoom = () => (settings.view === 'one' ? oneScale(shownWidth()) : prefs.gridZoom);
  const onPinchWheel = (ev: WheelEvent, clientX: number, clientY: number) => {
    if (!ev.ctrlKey || !current) return;
    ev.preventDefault();
    // A trackpad sends many small steps; a mouse's Ctrl + wheel one big one, capped to about 25%.
    const dy = Math.max(-25, Math.min(25, ev.deltaY));
    zoomTo(currentZoom() * Math.exp(-dy * 0.01), clientX, clientY);
  };
  stage.addEventListener('wheel', (ev) => onPinchWheel(ev, ev.clientX, ev.clientY), { passive: false });
  let gestureFrom = 1;
  stage.addEventListener('gesturestart', (ev) => {
    ev.preventDefault();
    gestureFrom = currentZoom();
  });
  stage.addEventListener('gesturechange', (ev) => {
    ev.preventDefault();
    const g = ev as Event & { scale?: number; clientX?: number; clientY?: number };
    const r = stage.getBoundingClientRect();
    current && zoomTo(gestureFrom * (g.scale || 1), g.clientX ?? r.left + r.width / 2, g.clientY ?? r.top + r.height / 2);
  });
  /** The email sits in same-origin frames, whose wheel events don't reach the stage: listen in them too. */
  const pinchFrames = new WeakSet<HTMLIFrameElement>();
  // Keyed by document: a frame's window object stays the same when its document is replaced.
  const pinchDocs = new WeakSet<Document>();
  const hookPinch = (root: HTMLElement) => {
    root.querySelectorAll('iframe').forEach((f) => {
      if (pinchFrames.has(f)) return;
      pinchFrames.add(f);
      const attach = () => {
        try {
          const doc = f.contentDocument;
          if (!doc || pinchDocs.has(doc)) return;
          pinchDocs.add(doc);
          doc.addEventListener(
            'wheel',
            (ev: WheelEvent) => {
              const r = f.getBoundingClientRect();
              const k = f.offsetWidth ? r.width / f.offsetWidth : 1;
              onPinchWheel(ev, r.left + ev.clientX * k, r.top + ev.clientY * k);
            },
            { passive: false },
          );
        } catch {
          // not reachable: the stage's own listener still works around it
        }
      };
      attach();
      f.addEventListener('load', attach);
    });
  };

  /** Scale the shown one-client preview to the stage's width. */
  const fitSlot = (slot: HTMLElement) => {
    if (slot.dataset.kind !== 'one') return;
    const own = Number(slot.dataset.clientWidth) || Number(slot.dataset.width) || 600;
    const sheet = slot.querySelector('.mjcp-sheet') as HTMLElement | null;
    const layer = slot.querySelector('.mjcp-layer:not(.is-pending)') as HTMLElement | null;
    if (!sheet) return;
    const frame = layer?.querySelector('iframe:not([data-baseline]), img') as HTMLElement | null;
    // The scrubber's width (a real client's picture keeps its own): the frame reflows, its @media switch.
    const w = frame?.tagName === 'IFRAME' ? overWidth() ?? own : own;
    if (layer && frame?.tagName === 'IFRAME' && frame.style.width !== `${w}px`) {
      layer.style.width = `${w}px`;
      frame.style.width = `${w}px`;
      frame.style.height = `${WINDOW[variantOf(settings.current)?.device ?? 'desktop'] ?? 900}px`;
      grow(frame as HTMLIFrameElement);
    }
    slot.dataset.width = String(w);
    const s = oneScale(Math.max(w, own));
    sheet.style.width = `${Math.round(w * s)}px`;
    hookPinch(slot);
    if (!layer || !frame) return;
    layer.style.transform = s === 1 ? '' : `scale(${s})`;
    sheet.style.height = `${Math.round(frame.offsetHeight * s)}px`;
  };
  const fitVisible = () => {
    const slot = (Array.from(slotsHost.children) as HTMLElement[]).find((c) => !c.hidden);
    slot && fitSlot(slot);
    if (slot?.dataset.kind) stage.dataset.view = slot.dataset.kind;
    paintZoom();
    requestAnimationFrame(() => widthGrips.paint());
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitVisible()) : null;
  ro?.observe(stage);
  // Alt over the preview: box model, padding, margin and distances; Alt+click picks (measureTools.ts).
  const measureTarget = () => {
    const slot = visibleSlot();
    if (!slot || slot.dataset.kind !== 'one') return null;
    const el = slot.querySelector('.mjcp-layer:not(.is-pending) iframe:not([data-baseline]), .mjcp-layer:not(.is-pending) img') as HTMLIFrameElement | HTMLImageElement | null;
    return el ? { el } : null;
  };
  /**
   * The element picked for measuring: DevTools' selection, the Inspect pick or an Alt+click, one
   * selection for all of them. Its source id finds it again after a redraw (tagged preview only).
   */
  let measurePick: { el: Element; id: string | null } | null = null;
  const measurePicked = (): Element | null => {
    const fromDev = inspector?.pickedElement();
    if (fromDev) return fromDev;
    if (!measurePick) return null;
    const t = measureTarget();
    const doc = t && t.el instanceof HTMLIFrameElement ? t.el.contentDocument : null;
    // Kept previews stay connected (the render cache): only the frame on screen counts.
    if (measurePick.el.isConnected && measurePick.el.ownerDocument === doc) return measurePick.el;
    const again = measurePick.id && doc ? doc.querySelector(`[${EL_PATH_ATTR}="${measurePick.id}"]`) : null;
    if (again) measurePick.el = again;
    return again;
  };
  /** Shows a preview element's tag in the code (when the preview names its source). */
  const revealElement = (el: Element) => {
    const slot = visibleSlot();
    const index = slot ? slotIndex.get(slot) : undefined;
    const rec = index ? recordFor(index, el.getAttribute(EL_PATH_ATTR)) : null;
    if (!rec || !current) return false;
    if (pane !== 'doc') openPane(current, 'doc');
    if (code.getMode() === 'output') code.setMode('input');
    code.revealOffset(rec.openStart, rec.openEnd);
    return true;
  };
  const measureTools = createMeasureTools({
    cls: CLS,
    stage,
    target: measureTarget,
    selected: measurePicked,
    onPick: (el) => {
      measurePick = { el, id: el.getAttribute(EL_PATH_ATTR) };
      if (inspector?.isOpen()) inspector.pick(el);
      const tag = el.tagName.toLowerCase();
      if (revealElement(el)) say(`Picked <${tag}>: Alt over another element shows the distances to it`);
      else say(`Picked <${tag}>: Alt over another element shows the distances to it (turn on scroll sync or DevTools to see its code)`);
    },
    onHover: (el) => inspector?.highlight(el),
  });

  const oneSlot = (v: ClientVariant) => {
    const slot = h('div', `${CLS}-slot`);
    slot.dataset.kind = 'one';
    slot.dataset.width = String(v.width);
    slot.dataset.clientWidth = String(v.width);
    const sheet = h('div', 'mjcp-sheet');
    sheet.style.width = `${Math.round(v.width * oneScale(v.width))}px`;
    slot.append(sheet);
    slot.hidden = true;
    slotsHost.append(slot);
    return { slot, sheet };
  };

  /** Draw an emulated client into a new layer of `sheet`. */
  const drawInto = async (sheet: HTMLElement, html: string, v: ClientVariant, dark: boolean, stale: () => boolean, opts?: DrawOptions): Promise<Drawn | null> => {
    const m = await getModels();
    if (stale()) return null;
    const layer = h('div', 'mjcp-layer is-pending');
    layer.style.width = `${v.width}px`;
    sheet.append(layer);
    const drawn = await drawEmail(m, layer, html, v, dark, stale, opts);
    if (stale()) {
      layer.remove();
      return null;
    }
    sheet.querySelectorAll('.mjcp-layer').forEach((l) => l !== layer && l.remove());
    layer.classList.remove('is-pending');
    return drawn;
  };

  const setSummary = (key: string, sum: SummaryInfo, findings?: Findings) => {
    summaries.set(key, sum);
    if (findings) findingsBy.set(key, findings);
    if (key === keyFor(settings.current) || key.includes('|all:')) {
      paintCenterBar();
    }
    paintClients();
  };

  /** One emulated client for the open file: from the cache, or drawn (in the background if you move on). */
  const renderOneEmulated = (d: Doc, v: ClientVariant, fresh: boolean) => {
    const base = `${d.id}|${v.id}|${settings.dark}`;
    const inspected = inspectedView();
    const onScreen = visibleSlot()?.dataset.base === base;
    // DevTools is editing the frame on screen: it stays (no flicker, DevTools keeps its place) until the edits settle.
    if (inspected && onScreen && inspector?.holding()) return syncInspector();
    const ip = inspected ? inspectedPreview() : null;
    // The tagged copy is on its way (it draws when ready): keep what's shown rather than draw twice.
    if (inspected && !ip && onScreen) return syncInspector();
    const html = ip ? ip.html : previewHtml();
    const hash = ip ? ip.hash : outHash();
    const fid = viewId(d);
    const key = renderCacheKey(fid, hash, v.id, settings.dark);
    if (fresh) {
      cache.delete(key);
      summaries.delete(key);
    }
    const hit = cache.get(key);
    if (hit && hit.kind === 'emulated' && !editedSlots.has(hit.slot)) {
      latest.set(base, key);
      showSlot(hit.slot);
      paintCenterBar();
      return;
    }
    if (latest.get(base) === key && cache.getInflight(key)) return; // already drawing this one
    latest.set(base, key);
    const dark = settings.dark;
    const { slot, sheet } = oneSlot(v);
    // Keep the previous render of this file and client on screen until the new one is ready.
    const visible = (Array.from(slotsHost.children) as HTMLElement[]).find((c) => !c.hidden && c.dataset.base === base);
    slot.dataset.base = base;
    if (!visible) {
      showSlot(slot);
      sheet.append(h('div', `${CLS}-busy-card`, `<span class="${CLS}-dot-ring"></span><span>Drawing…</span>`));
    }
    setSummary(key, DRAWING);
    const stale = () => closed || latest.get(base) !== key || !slot.isConnected;
    const job = drawInto(sheet, previewAssets(html), v, dark, stale, ip && inspector?.isOpen() ? INSPECT_DRAW : undefined)
      .then((drawn) => {
        sheet.querySelector(`.${CLS}-busy-card`)?.remove();
        if (!drawn) {
          slot.remove();
          return null;
        }
        if (ip) slotIndex.set(slot, ip.index);
        const sum = summarize(drawn.findings);
        const entry = { kind: 'emulated' as const, key, fileId: fid, clientId: v.id, dark, slot, frame: drawn.frame, findings: drawn.findings, summary: sum, usedAt: 0 };
        cache.set(entry);
        // Older content of this file (and case) is no longer needed.
        cache.invalidateFile(fid, hash);
        setSummary(key, sum, drawn.findings);
        // Shown only if it is still what's asked for; otherwise it waits in the cache.
        const nowHash = inspectedView() ? inspectedPreview(false)?.hash : outHash();
        if (current === d && settings.view === 'one' && settings.current === v.id && settings.dark === dark && nowHash === hash) showSlot(slot);
        else if (slot.hidden === false) {
          fitSlot(slot);
          syncInspector();
        }
        return entry;
      })
      .catch((err) => {
        sheet.querySelector(`.${CLS}-busy-card`)?.remove();
        if (!stale()) setSummary(key, failed(err instanceof Error ? err.message : String(err)));
        return null;
      });
    cache.trackInflight(key, job);
  };

  /* --- real renders: on demand, kept per file and client --- */

  const realKey = (fileId: string, clientId: string, dark: boolean) => `${fileId}|${clientId}|${dark ? 'd' : 'l'}`;
  const realBusy = new Map<string, AbortController | null>();
  const realSums = new Map<string, SummaryInfo>();
  const realState = (clientId: string) => {
    if (!current) return null;
    const k = realKey(viewId(current), clientId, settings.dark);
    const have = reals.get(k);
    const sum = realSums.get(k);
    if (!sum) return null;
    // Rendered from older content: say so (real renders are not redone on every edit).
    if (have && have.hash !== outHash() && !realBusy.has(k)) {
      return { summary: { ...sum, level: 'warn' as const, html: 'Outdated · Re-render to update', text: 'Outdated · Re-render to update', title: 'Rendered before your last edits. Press Re-render to render the current output.' } };
    }
    return { summary: sum };
  };

  const startReal = (d: Doc, v: ClientVariant, real: { mode: RealMode; backend: RealBackend }, fresh: boolean, onShown: (slot: HTMLElement) => void, onSettled?: () => void) => {
    const dark = settings.dark;
    const k = realKey(viewId(d), v.id, dark);
    const html = previewHtml();
    const hash = outHash();
    // What you asked for comes first: background pre-renders stop (and start again once it shows).
    cancelPrefetch();
    realBusy.get(k)?.abort();
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    realBusy.set(k, ac);
    realSums.set(k, rendering(real.mode));
    paintCenterBar();
    paintClients();
    const slot = reals.get(k)?.slot ?? oneSlot(v).slot;
    slot.dataset.base = `real|${k}`;
    const sheet = slot.querySelector('.mjcp-sheet') as HTMLElement;
    const stale = () => closed || realBusy.get(k) !== ac;
    slot.querySelector('.mjcp-notice')?.remove();
    (async () => {
      // What the canvas shows (project images, placeholders) goes along: the worker can't reach this app.
      const r = await requestRealOutlook(await payloadOf(html), { mode: real.mode, backend: real.backend, width: v.width, dark, fresh }, ac?.signal);
      if (!olStatus?.online) checkWorker();
      if (stale()) return URL.revokeObjectURL(r.url);
      const s = await showRender(sheet, r, v.width, stale);
      if (!s) return URL.revokeObjectURL(r.url);
      const old = reals.get(k);
      if (old && old.render.url !== r.url) URL.revokeObjectURL(old.render.url);
      reals.set(k, { hash, render: r, slot });
      const line = realStatusLine({ ...r, backend: real.backend });
      realSums.set(k, { level: line.level, changes: 0, issues: 0, html: esc(line.text), text: line.text, title: line.title });
      findingsBy.set(k, realFindings(v, dark));
      onShown(slot);
      schedulePrefetch();
    })()
      .catch((err) => {
        if (isAbort(err) || stale()) return;
        const offline = err instanceof OutlookOfflineError;
        realSums.set(k, failed(offline ? 'The Outlook worker isn’t running on this PC (see Windows in the clients list)' : err instanceof Error ? err.message : String(err)));
        // Say why, and offer the emulator in its place.
        sheet.querySelector(`.${CLS}-busy-card`)?.remove();
        if (offline) slot.prepend(offlineNotice('The Outlook worker isn’t running on this PC.', () => pickClient('outlook'), 'Use emulated'));
        if (offline) {
          olStatus = { online: false, engines: { word: false, outlook: false } };
          paintWorker();
        }
      })
      .finally(() => {
        if (realBusy.get(k) === ac) realBusy.delete(k);
        if (!closed) {
          paintCenterBar();
          paintClients();
        }
        onSettled?.();
      });
    return slot;
  };

  const renderOneReal = (d: Doc, v: ClientVariant, real: { mode: RealMode; backend: RealBackend }, fresh: boolean) => {
    fresh = takeFresh(viewId(d), v.id) || fresh;
    const k = realKey(viewId(d), v.id, settings.dark);
    const have = reals.get(k);
    if (have && !fresh) {
      showSlot(have.slot);
      paintCenterBar();
      schedulePrefetch();
      return;
    }
    if (realBusy.has(k) && !fresh) {
      const pending = (Array.from(slotsHost.children) as HTMLElement[]).find((c) => c.dataset.base === `real|${k}`);
      showSlot(pending || null);
      return;
    }
    const slot = startReal(d, v, real, fresh, (s) => {
      if (current === d && settings.view === 'one' && settings.current === v.id) showSlot(s);
    });
    if (!have) {
      const sheet = slot.querySelector('.mjcp-sheet') as HTMLElement;
      if (!sheet.querySelector('.mjcp-layer')) sheet.append(h('div', `${CLS}-busy-card`, `<span class="${CLS}-dot-ring"></span><span>${esc(rendering(real.mode).text)}</span>`));
      const clear: MutationObserver = new MutationObserver(() => sheet.querySelector('.mjcp-layer:not(.is-pending)') && (sheet.querySelector(`.${CLS}-busy-card`)?.remove(), clear.disconnect()));
      clear.observe(sheet, { childList: true, subtree: true });
    }
    showSlot(slot);
  };

  /* --- Re-render with test data: this case now, every other case after --- */

  /**
   * `${viewId}|${clientId}` of real renders to make again, skipping the
   * cache: Word ones in the background, one at a time; any of them (Outlook
   * too) as soon as it's shown. Emulated renders are drawn from the HTML each
   * time, so there's nothing to redo for them.
   */
  const freshPending = new Set<string>();
  const takeFresh = (fid: string, clientId: string) => freshPending.delete(`${fid}|${clientId}`);
  const pendingFor = (d: Doc) => Array.from(freshPending).filter((k) => k.startsWith(`${d.id}~`));
  let freshTotal = 0;

  function rerenderAll(d: Doc | null) {
    if (!d) return;
    if (d !== current) select(d);
    if (current !== d) return;
    const set = setOf(d);
    const dd = dataOf(d);
    pendingFor(d).forEach((k) => freshPending.delete(k));
    freshTotal = 0;
    if (set && dd && caseShown() && set.cases.length > 1) {
      const realIds = (settings.view === 'one' ? [settings.current] : shownIds()).filter((id) => REAL_IDS[id]);
      set.cases.forEach((_, i) => i !== dd.active && realIds.forEach((id) => freshPending.add(`${d.id}~${i}|${id}`)));
      if (realIds.length) {
        freshTotal = set.cases.length - 1;
        const word = realIds.some((id) => REAL_IDS[id].mode === 'word');
        say(word ? `Re-rendering this case, then the other ${plural(freshTotal, 'case')} in the background` : `Re-rendering this case; the other ${plural(freshTotal, 'case')} render again when you open them`);
      }
    }
    renderPreview(true);
  }

  /* --- background pre-renders: the cases and files next to this one --- */

  /*
   * Once a Word render shows, the next and previous cases of this file, then
   * the next and previous files, are rendered too, one at a time, so moving
   * to them shows Word at once. Only while the worker answers and nothing
   * you asked for is waiting; any edit, switch or new render stops it (and
   * the worker drops a job whose browser hung up before Word starts it).
   */
  const PREFETCH_DELAY = 1200;
  /** Neighbour files run through the tools in their own Web Worker: the open file's runs are never cut short. */
  let bgRunner: ToolsRunner | null = null;
  let prefetchGen = 0;
  let prefetchTimer = 0;
  let prefetchAc: AbortController | null = null;
  const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  function cancelPrefetch() {
    prefetchGen++;
    clearTimeout(prefetchTimer);
    prefetchAc?.abort();
    prefetchAc = null;
  }

  function schedulePrefetch() {
    cancelPrefetch();
    if (closed || !olStatus?.online) return;
    const gen = prefetchGen;
    prefetchTimer = window.setTimeout(() => void runPrefetch(gen).catch(() => undefined), PREFETCH_DELAY);
  }

  /** A file's tools output (its own run when it has one, else one made in the background). */
  const outputFor = async (d: Doc): Promise<string | null> => {
    if (d.text === null) await readDoc(d);
    if (d.text === null || !d.text.trim()) return null;
    const key = `${hashString(d.text)}|${toolsKey()}`;
    const hit = runs.get(d.id);
    if (hit && hit.key === key) return hit.run.html;
    bgRunner ||= createToolsRunner();
    const r = await bgRunner.run(d.text, settings.tools, settings.chars);
    if (!r) return null;
    runs.set(d.id, { key, run: r });
    return r.html;
  };

  /** One file and case as the preview draws it, with the id its renders are kept under (as `viewId`). */
  const viewFor = (d: Doc, out: string, caseIdx: number | null): { id: string; html: string } | null => {
    const dd = dataOf(d);
    const set = setOf(d);
    if (!(set && dd?.on && out && VELOCITY_SYNTAX_RE.test(out))) return caseIdx === null ? { id: d.id, html: out } : null;
    const i = caseIdx ?? dd.active ?? 0;
    if (i < 0 || i >= set.cases.length) return null;
    try {
      return { id: `${d.id}~${i}`, html: renderCase(out, set.cases[i], dd.prelude ?? '') };
    } catch {
      return null;
    }
  };

  /** Next and previous cases of the open file (one more ahead), then the next and previous files. */
  const prefetchTargets = (): Array<{ d: Doc; caseIdx: number | null }> => {
    const d = current;
    if (!d) return [];
    const out: Array<{ d: Doc; caseIdx: number | null }> = [];
    const set = setOf(d);
    const dd = dataOf(d);
    if (set && dd && caseShown()) {
      const a = dd.active ?? 0;
      // Re-render all: the cases still to make again, from the next one round.
      const waiting = new Set(pendingFor(d).map((k) => Number(k.slice(d.id.length + 1).split('|')[0])));
      for (let n = 1; n < set.cases.length; n++) {
        const i = (a + n) % set.cases.length;
        if (waiting.has(i)) out.push({ d, caseIdx: i });
      }
      for (const i of [a + 1, a - 1, a + 2]) if (i >= 0 && i < set.cases.length) out.push({ d, caseIdx: i });
    }
    const at = docs.indexOf(d);
    for (const j of [at + 1, at - 1]) if (j >= 0 && docs[j]) out.push({ d: docs[j], caseIdx: null });
    return out;
  };

  /** The Word clients on screen (Outlook itself renders one at a time and takes a window: never in the background). */
  const prefetchClients = () =>
    (settings.view === 'one' ? [settings.current] : shownIds())
      .map((id) => variantOf(id))
      .filter((v): v is ClientVariant => !!v && REAL_IDS[v.id]?.mode === 'word');

  async function runPrefetch(gen: number) {
    const live = () => gen === prefetchGen && !closed;
    const clients = prefetchClients();
    if (!clients.length) return;
    const dark = settings.dark;
    for (const t of prefetchTargets()) {
      for (const v of clients) {
        while (live() && realBusy.size) await pause(400);
        if (!live()) return;
        const out = await outputFor(t.d);
        if (!live()) return;
        if (!out) continue;
        const view = viewFor(t.d, out, t.caseIdx);
        if (!view) continue;
        const k = realKey(view.id, v.id, dark);
        const hash = hashString(view.html);
        const pk = `${view.id}|${v.id}`;
        const again = freshPending.has(pk);
        if ((!again && reals.get(k)?.hash === hash) || realBusy.has(k)) continue;
        const real = REAL_IDS[v.id];
        const ac = new AbortController();
        prefetchAc = ac;
        let r: RealRender;
        try {
          r = await requestRealOutlook(await payloadOf(view.html), { mode: real.mode, backend: real.backend, width: v.width, dark, fresh: again }, ac.signal);
        } catch {
          return; // cancelled, or the worker went away: stop quietly
        } finally {
          if (prefetchAc === ac) prefetchAc = null;
        }
        if (!live() || realBusy.has(k)) return URL.revokeObjectURL(r.url);
        const old = reals.get(k);
        const slot = old?.slot ?? oneSlot(v).slot;
        slot.dataset.base = `real|${k}`;
        const shown = await showRender(slot.querySelector('.mjcp-sheet') as HTMLElement, r, v.width, () => closed);
        if (!shown) return URL.revokeObjectURL(r.url);
        if (old && old.render.url !== r.url) URL.revokeObjectURL(old.render.url);
        reals.set(k, { hash, render: r, slot });
        const line = realStatusLine({ ...r, backend: real.backend });
        realSums.set(k, { level: line.level, changes: 0, issues: 0, html: esc(line.text), text: line.text, title: `${line.title} Rendered ahead, in the background.` });
        findingsBy.set(k, realFindings(v, dark));
        if (again && freshPending.delete(pk) && freshTotal) {
          const left = new Set(pendingFor(t.d).filter((x) => REAL_IDS[x.split('|')[1]]?.mode === 'word').map((x) => x.split('|')[0])).size;
          if (left) say(`Re-rendering cases in the background · ${freshTotal - left}/${freshTotal}`);
          else {
            say(`${plural(freshTotal, 'other case')} rendered again`, 'ok');
            freshTotal = 0;
          }
        }
        await pause(250);
      }
    }
  }

  /* --- every ticked client --- */

  const renderAll = (d: Doc, fresh: boolean) => {
    const html = previewHtml();
    const hash = outHash();
    const fid = viewId(d);
    const ids = shownIds();
    const clientKey = `all:${ids.join(',')}`;
    const key = renderCacheKey(fid, hash, clientKey, settings.dark);
    const base = `${d.id}|${clientKey}|${settings.dark}`;
    if (fresh) cache.delete(key);
    const hit = cache.get(key);
    if (hit && hit.kind === 'emulated') {
      latest.set(base, key);
      showSlot(hit.slot);
      return;
    }
    latest.set(base, key);
    const dark = settings.dark;
    const slot = h('div', `${CLS}-slot`);
    slot.dataset.kind = 'all';
    slot.dataset.base = base;
    const grid = h('div', `${CLS}-grid`);
    slot.append(grid);
    slot.hidden = true;
    slotsHost.append(slot);
    const stale = () => closed || !slot.isConnected;
    const preview = previewAssets(html);
    const queue = VARIANTS.filter((v) => ids.includes(v.id)).map((v) => {
      const card = btn(`${CLS}-card`, '', `Open ${v.name}`, () => {
        settings.current = v.id;
        setView('one');
      });
      const head = h('span', `${CLS}-card-head`);
      const name = h('span', `${CLS}-card-name`, clientIcon(v, `${CLS}-cicon`));
      name.append(document.createTextNode(v.short));
      const meta = h('span', `${CLS}-card-meta`, 'Waiting…');
      head.append(name, meta);
      const well = h('span', `${CLS}-card-well`);
      well.style.width = `${Math.round(v.width * GRID_SCALE)}px`;
      card.append(head, well);
      grid.append(card);
      const showSum = (sum: SummaryInfo) => {
        meta.textContent = sum.text;
        meta.title = sum.title;
        meta.dataset.level = sum.level;
        if (!REAL_IDS[v.id]) summaries.set(renderCacheKey(fid, hash, v.id, dark), sum);
        if (current === d) paintClients();
      };
      return async () => {
        if (stale()) return;
        const real = REAL_IDS[v.id];
        if (real) {
          // A real render is reused (it's slow and not redone on every edit); the first one is made here.
          const k = realKey(fid, v.id, dark);
          const copy = (src: RealRender) => {
            well.innerHTML = '';
            const img = h('img', 'mjcp-img');
            img.src = src.url;
            img.alt = v.name;
            img.style.width = '100%';
            well.append(img);
          };
          const have = reals.get(k);
          const again = takeFresh(fid, v.id) || fresh;
          if (have && !again) {
            copy(have.render);
            showSum(realState(v.id)?.summary || realSums.get(k)!);
            return;
          }
          showSum(rendering(real.mode));
          // Not awaited: the worker renders while the emulated cards keep drawing (no lane held for seconds).
          startReal(d, v, real, again, () => undefined, () => {
            if (stale()) return;
            const now = reals.get(k);
            now && copy(now.render);
            const sum = realSums.get(k);
            sum && showSum(sum);
          });
          return;
        }
        showSum(DRAWING);
        try {
          const drawn = await drawInto(well, preview, v, dark, stale);
          if (!drawn) return;
          (well.querySelector('.mjcp-layer') as HTMLElement).style.transform = `scale(${GRID_SCALE})`;
          well.style.height = `${Math.max(100, Math.round((drawn.frame?.offsetHeight || 0) * GRID_SCALE))}px`;
          findingsBy.set(renderCacheKey(fid, hash, v.id, dark), drawn.findings);
          showSum(summarize(drawn.findings));
        } catch (err) {
          !stale() && showSum(failed(err instanceof Error ? err.message : String(err)));
        }
      };
    });
    // The grid is kept as soon as it starts: switching away and back shows it as far as it got.
    cache.set({ kind: 'emulated', key, fileId: fid, clientId: clientKey, dark, slot, frame: null, findings: realFindings(VARIANTS[0], dark), summary: DRAWING, usedAt: 0 });
    cache.invalidateFile(fid, hash);
    showSlot(slot);
    const work = async () => {
      while (queue.length && !stale()) await queue.shift()!();
    };
    for (let i = 0; i < GRID_CONCURRENCY; i++) work();
  };

  const paintEmpty = () => {
    const none = !current;
    empty.hidden = !none;
    slotsHost.hidden = none;
    if (!none) return;
    empty.innerHTML = '';
    empty.append(h('h2', '', pendingFolder ? `Reopen ${pendingFolder.name}` : docs.length ? 'Pick a file' : 'Open some email HTML'));
    if (pendingFolder) {
      empty.append(h('p', '', 'Allow access to restore all your templates, test data, images, and Studio settings from this folder.'));
    }
    const acts = h('div', `${CLS}-empty-acts`);
    if (pendingFolder) {
      acts.append(btn(`${CLS}-btn ${CLS}-btn-primary`, `${uiIcon('folder')}<span>Reopen ${esc(pendingFolder.name)}</span>`, 'Allow access to the folder you had open', () => reconnect()));
    }
    if (supportsFolderPicker()) {
      acts.append(
        btn(
          `${CLS}-btn ${pendingFolder ? `${CLS}-btn-subtle` : `${CLS}-btn-primary`}`,
          `${uiIcon('folder')}<span>Open folder</span>`,
          'Open a folder: everything you create or change auto-saves directly into it',
          () => openFolder(),
        ),
      );
    }
    acts.append(
      btn(`${CLS}-btn ${CLS}-btn-subtle`, `${uiIcon('upload')}<span>Add files</span>`, '.html, .htm or .vm (or drop them anywhere here)', () => fileInput.click()),
      btn(`${CLS}-btn ${CLS}-btn-subtle`, `${uiIcon('plus')}<span>New</span>`, 'New file: paste or type HTML or Velocity (.vm)', () => newFile()),
      btn(`${CLS}-btn`, `${uiIcon('code')}<span>Example</span>`, 'A small email with something for every tool to change, Velocity included', () => addFiles([new File([EXAMPLE_EMAIL], EXAMPLE_NAME, { type: 'text/html' })])),
    );
    empty.append(acts);
  };

  const renderPreview = (fresh = false) => {
    if (autoDraft(current)) return dataChanged();
    paintEmpty();
    const d = current;
    if (!d || !run()) {
      if (!d) showSlot(null);
      paintCenterBar();
      return;
    }
    if (settings.view === 'all') renderAll(d, fresh);
    else {
      const v = variantOf(settings.current)!;
      const real = REAL_IDS[v.id];
      real ? renderOneReal(d, v, real, fresh) : renderOneEmulated(d, v, fresh);
    }
    paintCenterBar();
  };

  /* ================= copy, send ================= */

  const copyOutput = async () => {
    try {
      await navigator.clipboard.writeText(output());
      copyBtn.innerHTML = uiIcon('check');
      setTimeout(() => !closed && (copyBtn.innerHTML = uiIcon('copy')), 1200);
    } catch {
      say('Couldn’t copy', 'error');
    }
  };

  let sendEnabled = false;
  let fromAddr = '';
  /** Everyone known, in list order; ticked keys are lowercased. */
  let people: string[] = [];
  const ticked = new Set<string>();
  const key = (a: string) => a.trim().toLowerCase();

  const paintSend = () => {
    const q = toInput.value.trim().toLowerCase();
    const names = recipientNames();
    const shown = people.filter((a) => !q || a.toLowerCase().includes(q) || (names[key(a)] || '').toLowerCase().includes(q));
    sendList.innerHTML = '';
    shown.forEach((a) => {
      const on = ticked.has(key(a));
      const row = h('div', `${CLS}-send-person`);
      row.setAttribute('role', 'checkbox');
      row.setAttribute('aria-checked', String(on));
      row.tabIndex = 0;
      const chk = h('span', `${CLS}-chk`, uiIcon('check'));
      chk.setAttribute('aria-checked', String(on));
      const who = h('span', `${CLS}-send-who`);
      const name = names[key(a)];
      if (name) who.append(h('span', `${CLS}-send-name`, esc(name)));
      who.append(h('span', `${CLS}-send-addr`, esc(a)));
      const forget = btn(`${CLS}-send-forget`, uiIcon('close'), `Forget ${a}`, (ev) => {
        ev.stopPropagation();
        forgetRecipient(a);
        people = people.filter((x) => key(x) !== key(a));
        ticked.delete(key(a));
        paintSend();
      });
      row.append(chk, who, forget);
      const toggle = () => {
        on ? ticked.delete(key(a)) : ticked.add(key(a));
        sendErr.textContent = '';
        paintSend();
        (sendList.querySelector(`[data-addr="${CSS.escape(key(a))}"]`) as HTMLElement | null)?.focus();
      };
      row.dataset.addr = key(a);
      row.addEventListener('click', toggle);
      row.addEventListener('keydown', (ev) => (ev.key === ' ' || ev.key === 'Enter') && ev.target === row && (ev.preventDefault(), toggle()));
      sendList.append(row);
    });
    if (!shown.length) {
      const hint = !people.length
        ? 'No addresses yet. Type one above and press Enter.'
        : isEmail(q)
          ? `Press Enter to add ${q}`
          : 'No address matches.';
      sendList.append(h('div', `${CLS}-send-empty`, esc(hint)));
    }
    const shownOn = shown.filter((a) => ticked.has(key(a))).length;
    const state = shown.length && shownOn === shown.length ? 'true' : shownOn ? 'mixed' : 'false';
    sendAll.setAttribute('aria-checked', state);
    sendAllChk.setAttribute('aria-checked', state);
    sendAllChk.innerHTML = uiIcon(state === 'mixed' ? 'minus' : 'check');
    sendAll.hidden = !shown.length;
    sendAll.querySelector(`.${CLS}-send-all-l`)!.textContent = q ? 'Select all shown' : 'Select all';
    sendCount.textContent = ticked.size ? `${ticked.size} selected` : '';
    sendGo.innerHTML = `${uiIcon('send')}<span>${sending ? 'Sending…' : ticked.size ? `Send to ${ticked.size}` : 'Send'}</span>`;
    sendGo.disabled = sending || !ticked.size;
  };

  const toggleAllShown = () => {
    const q = toInput.value.trim().toLowerCase();
    const names = recipientNames();
    const shown = people.filter((a) => !q || a.toLowerCase().includes(q) || (names[key(a)] || '').toLowerCase().includes(q));
    const allOn = shown.every((a) => ticked.has(key(a)));
    shown.forEach((a) => (allOn ? ticked.delete(key(a)) : ticked.add(key(a))));
    paintSend();
  };
  sendAll.addEventListener('click', toggleAllShown);
  sendAll.addEventListener('keydown', (ev) => (ev.key === ' ' || ev.key === 'Enter') && (ev.preventDefault(), toggleAllShown()));

  /** Add what's typed (one address or a pasted list); new ones go on top, ticked, and are remembered. */
  const addTyped = (): boolean => {
    const parts = toInput.value.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
    if (!parts.length) return false;
    const bad = parts.filter((a) => !isEmail(a));
    const good = parts.filter((a) => isEmail(a));
    if (bad.length) {
      sendErr.textContent = `Not an address: ${bad.join(', ')}`;
      return false;
    }
    good.forEach((a) => ticked.add(key(a)));
    people = [...good.filter((a) => !people.some((p) => key(p) === key(a))), ...people];
    saveRecentRecipients(good.map((address) => ({ address })));
    toInput.value = '';
    sendErr.textContent = '';
    paintSend();
    return true;
  };

  const setSendPop = (open: boolean) => {
    if (!open) {
      if (sendBg.hidden) return;
      sendBg.hidden = true;
      sendBtn.setAttribute('aria-expanded', 'false');
      sendBtn.focus();
      return;
    }
    if (!sendEnabled) {
      say('Sending is not set up on this server', 'error');
      return;
    }
    people = recentRecipients();
    ticked.clear();
    lastRecipients().forEach((a) => ticked.add(key(a)));
    toInput.value = '';
    sendErr.textContent = '';
    const html = previewHtml();
    sendSubject.textContent = current ? titleOf(html, current.name) : '';
    sendSubject.title = sendSubject.textContent;
    fromLine.textContent = fromAddr ? `From ${fromAddr}` : '';
    paintSend();
    sendBg.hidden = false;
    sendBtn.setAttribute('aria-expanded', 'true');
    toInput.focus();
  };
  toInput.addEventListener('input', () => {
    sendErr.textContent = '';
    paintSend();
  });
  toInput.addEventListener('paste', () => setTimeout(() => /[,;\s]/.test(toInput.value.trim()) && addTyped()));
  toInput.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' || ev.metaKey || ev.ctrlKey) return;
    ev.preventDefault();
    if (toInput.value.trim()) addTyped();
    else send();
  });
  sendDlg.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      setSendPop(false);
    } else if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) {
      ev.preventDefault();
      send();
    } else if (ev.key === 'Tab') {
      // Keep focus inside the dialog.
      const f = Array.from(sendDlg.querySelectorAll<HTMLElement>('button:not(:disabled), input, [tabindex="0"]')).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === first) (ev.preventDefault(), last.focus());
      else if (!ev.shiftKey && document.activeElement === last) (ev.preventDefault(), first.focus());
    }
  });
  sendBg.addEventListener('pointerdown', (ev) => ev.target === sendBg && setSendPop(false));
  const onOutside = (ev: PointerEvent) => {
    const t = ev.target as Node;
    if (!findingsPop.hidden && !findingsPop.contains(t) && !problemsStat.contains(t)) closeFindings();
  };
  document.addEventListener('pointerdown', onOutside, true);

  let sending = false;
  const send = async () => {
    const d = current;
    const r = run();
    if (sending || !d || !r) return;
    // An address still in the box counts.
    if (toInput.value.trim() && !addTyped()) return;
    const to = people.filter((a) => ticked.has(key(a)));
    if (!to.length) {
      sendErr.textContent = 'Tick at least one address';
      return;
    }
    sending = true;
    sendErr.textContent = '';
    paintSend();
    // With data on, the mock for the picked case (raw Velocity is no use in an inbox).
    const shown = previewHtml();
    // Its images go along (the library's under their own cid), as they will from the Java side.
    let msg: { html: string; inline: SendPart[] };
    try {
      msg = await payloadOf(shown);
    } catch {
      msg = { html: shown, inline: [] };
    }
    const res = await postSend({ to, subject: titleOf(shown, d.name), html: msg.html, text: plainText(shown), ...(msg.inline.length ? { inline: msg.inline } : {}) });
    sending = false;
    paintSend();
    if (res.ok) {
      rememberRecipients(to);
      setSendPop(false);
      say(`Sent to ${res.to.join(', ')}`, 'ok');
    } else sendErr.textContent = res.error;
  };
  sendStatus().then((st) => {
    if (closed) return;
    sendEnabled = !!st.enabled;
    fromAddr = st.from || '';
    sendBtn.hidden = !sendEnabled;
  });
  sendBtn.hidden = true;

  /* ================= quick open (⌘P) ================= */

  const openQuick = () => {
    if (!docs.length) return;
    quickBg.innerHTML = '';
    const box = h('div', `${CLS}-quick`);
    const headEl = h('div', `${CLS}-quick-head`, uiIcon('search'));
    const input = h('input', `${CLS}-quick-input`);
    input.placeholder = 'Go to file…';
    input.setAttribute('aria-label', 'Go to file');
    headEl.append(input);
    const list = h('div', `${CLS}-quick-list`);
    list.setAttribute('role', 'listbox');
    box.append(headEl, list);
    quickBg.append(box);
    let sel = 0;
    let matches: Doc[] = [];
    const paint = () => {
      const q = input.value.trim().toLowerCase();
      matches = (q ? docs.filter((d) => d.path.toLowerCase().includes(q)) : docs).slice(0, 80);
      // Name matches first.
      if (q) matches.sort((a, b) => Number(!a.name.toLowerCase().includes(q)) - Number(!b.name.toLowerCase().includes(q)));
      sel = Math.min(sel, Math.max(0, matches.length - 1));
      list.innerHTML = '';
      matches.forEach((d, i) => {
        const item = btn(`${CLS}-quick-item${i === sel ? ' is-sel' : ''}`, '', d.path, () => pick(d));
        item.setAttribute('role', 'option');
        const name = h('span');
        name.textContent = d.name;
        if (d.dir) {
          const p = h('span', `${CLS}-quick-path`);
          p.textContent = d.dir;
          name.append(p);
        }
        item.append(name);
        if (isDirty(d)) item.append(h('span', `${CLS}-dot ${CLS}-dot-dirty`));
        list.append(item);
      });
      list.querySelector('.is-sel')?.scrollIntoView?.({ block: 'nearest' });
    };
    const pick = (d: Doc) => {
      closeQuick();
      select(d);
      code.focus();
    };
    input.addEventListener('input', () => {
      sel = 0;
      paint();
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        sel = Math.max(0, Math.min(matches.length - 1, sel + (ev.key === 'ArrowDown' ? 1 : -1)));
        paint();
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        matches[sel] && pick(matches[sel]);
      }
    });
    quickBg.onclick = (ev) => ev.target === quickBg && closeQuick();
    quickBg.hidden = false;
    paint();
    input.focus();
  };
  const closeQuick = () => {
    quickBg.hidden = true;
    quickBg.innerHTML = '';
  };

  /* ================= keys, drop, close ================= */

  const onKey = (ev: KeyboardEvent) => {
    const k = ev.key.toLowerCase();
    if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && k === 's') {
      ev.preventDefault();
      ev.stopPropagation();
      save();
    } else if ((ev.metaKey || ev.ctrlKey) && ev.shiftKey && !ev.altKey && k === 'f') {
      ev.preventDefault();
      ev.stopPropagation();
      openSearch();
    } else if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && k === 'p') {
      ev.preventDefault();
      ev.stopPropagation();
      quickBg.hidden ? openQuick() : closeQuick();
    } else if (
      (ev.metaKey || ev.ctrlKey) && ev.altKey && !ev.shiftKey &&
      (ev.code === 'KeyR' || ev.key === 'PageDown' || ev.key === 'PageUp') &&
      // In the code, Monaco runs these itself.
      !(ev.target instanceof Element && ev.target.closest('.monaco-editor'))
    ) {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.code === 'KeyR') addSection();
      else stepSections(ev.key === 'PageDown' ? 1 : -1);
    } else if (ev.key === 'Escape') {
      if (!quickBg.hidden) closeQuick();
      else if (!sendBg.hidden) setSendPop(false);
      else if (!findingsPop.hidden) closeFindings();
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    }
  };
  document.addEventListener('keydown', onKey, true);

  // ⌘V with nothing to type into: XML becomes the open email's test data.
  const onPaste = (ev: ClipboardEvent) => {
    const t = ev.target as HTMLElement | null;
    if (!sendBg.hidden || !current) return;
    if (t?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"], .monaco-editor')) return;
    const text = ev.clipboardData?.getData('text/plain')?.trim() || '';
    if (!/^(<\?xml|This XML file)/.test(text) && !(text.startsWith('<') && !/^<(!doctype|html)\b/i.test(text) && /<!\[CDATA\[|<\/\w+>\s*$/.test(text))) return;
    ev.preventDefault();
    attachXml(current, text, xmlNameFor(text));
  };
  document.addEventListener('paste', onPaste, true);

  const hasFiles = (ev: DragEvent) => Array.from(ev.dataTransfer?.types || []).includes('Files');
  let dragTimer = 0;
  const onDragOver = (ev: DragEvent) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
    root.classList.add('is-dragging');
    clearTimeout(dragTimer);
    dragTimer = window.setTimeout(() => root.classList.remove('is-dragging'), 250);
  };
  const onDrop = (ev: DragEvent) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    root.classList.remove('is-dragging');
    const files = Array.from(ev.dataTransfer?.files || []);
    const xml = files.find(isXmlFile);
    if (xml && current) loadXmlFile(xml, current);
    else if (xml) say('Open an email first: the XML becomes its test data', 'error');
    // Pictures go to the image library.
    const imgs = files.filter((f) => !isXmlFile(f) && isImageFile(f));
    if (imgs.length) void addToLibrary(imgs);
    const rest = files.filter((f) => !isXmlFile(f) && !isImageFile(f));
    if (rest.length || (!xml && !imgs.length)) addFiles(rest);
  };
  window.addEventListener('dragenter', onDragOver);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);

  const onUnload = (ev: BeforeUnloadEvent) => {
    if (folder && (docs.some(isDirty) || pendingDataEdit || cidMapDirty || configDirty)) {
      void flushSaves();
    }
    if (conflicts.length || savingNow > 0) {
      ev.preventDefault();
      ev.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', onUnload);

  const close = () => {
    if (closed) return;
    if (conflicts.length && !window.confirm(`${plural(conflicts.length, 'file')} ${conflicts.length === 1 ? 'has' : 'have'} an unresolved conflict (${conflicts.map((d) => d.name).slice(0, 3).join(', ')}). Close anyway?`)) return;
    if (folder && (docs.some(isDirty) || pendingDataEdit || cidMapDirty || configDirty)) {
      void flushSaves();
    }
    closed = true;
    setCssMatcher(null);
    statusBar.closeMenu();
    clearTimeout(editTimer);
    clearTimeout(uploadTimer);
    clearTimeout(msgTimer);
    clearTimeout(dragTimer);
    clearTimeout(dataTimer);
    clearTimeout(cidMapTimer);
    clearTimeout(configTimer);
    clearTimeout(zoomSaveTimer);
    autoSaveTimers.forEach((t) => clearTimeout(t));
    autoSaveTimers.clear();
    casesTimers.forEach((t) => clearTimeout(t));
    casesTimers.clear();
    tree.cleanUp();
    clearInterval(poll);
    runner.dispose();
    cancelPrefetch();
    bgRunner?.dispose();
    ro?.disconnect();
    measureTools.dispose();
    realBusy.forEach((ac) => ac?.abort());
    reals.forEach((r) => URL.revokeObjectURL(r.render.url));
    libUrls.forEach((u) => u && URL.revokeObjectURL(u));
    cache.clear();
    inspector?.dispose();
    inspRunner?.dispose();
    code.dispose();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('paste', onPaste, true);
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('visibilitychange', onFocus);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('dragenter', onDragOver);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('drop', onDrop);
    window.removeEventListener('beforeunload', onUnload);
    root.remove();
    onClose();
  };

  /* ================= Inspector (DevTools) ================= */

  let inspectorWasOpen = false;
  inspector = createInspector(
    {
      source: () => (current && current.text !== null ? current.text : null),
      applyEdits(edits) {
        const d = current;
        if (!d || d.text === null) return false;
        // Data or the CID map in the editor: back to the email's code first.
        if (pane !== 'doc') openPane(d, 'doc');
        if (pane !== 'doc' || code.getInputValue() !== d.text) return false;
        return code.applySourceEdits(edits);
      },
      reveal(start, end) {
        const d = current;
        if (!d) return;
        if (pane !== 'doc') openPane(d, 'doc');
        if (code.getMode() === 'output') code.setMode('input');
        code.revealOffset(start, end);
      },
      say: (text, level) => say(text, level || ''),
      changed() {
        const open = !!inspector?.isOpen();
        center.style.setProperty('--mhw-insp-h', open && inspector ? `${inspector.el.offsetHeight}px` : '0px');
        fitVisible();
        if (open !== inspectorWasOpen) {
          inspectorWasOpen = open;
          // Open: the preview comes from the tagged copy; closed: the plain one (kept, so it's back at once).
          renderPreview();
        }
        syncInspector();
      },
      refresh: () => renderPreview(),
      edited() {
        const slot = visibleSlot();
        if (slot) editedSlots.add(slot);
      },
      clientName: () => {
        const v = variantOf(settings.current);
        return v ? `${v.name}${settings.dark && v.dark ? ' · dark' : ''}` : '';
      },
      useEmulatedOutlook: () => pickClient('outlook'),
      showOne: () => setView('one'),
      persist(open, height) {
        prefs.inspectorOpen = open;
        prefs.inspectorH = height;
        persistPrefs();
      },
      picked(el) {
        // DevTools picks <body> by itself on each redraw: that isn't a choice.
        if (!el || el === el.ownerDocument.body || el === el.ownerDocument.documentElement) return;
        measurePick = { el, id: el.getAttribute(EL_PATH_ATTR) };
        measureTools.repaint();
      },
    },
    { open: false, height: prefs.inspectorH },
  );
  center.insertBefore(inspector.el, stage.nextSibling);
  inspectHost.append(...inspector.buttons());
  if (prefs.inspectorOpen) inspector.open();

  /* ================= code ↔ preview scroll sync ================= */

  /**
   * Anchors: each element of the tagged preview, its source line and where it sits in the stage
   * (lines rising, places never going back). Between two, both sides move in proportion.
   */
  /** The longest run of anchors whose places never go back (lines already rising): outliers left out. */
  const risingRun = (list: Array<{ line: number; y: number }>) => {
    const tails: number[] = [];
    const prev = new Array<number>(list.length).fill(-1);
    list.forEach((a, i) => {
      let lo = 0;
      let hi = tails.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (list[tails[mid]].y <= a.y) lo = mid + 1;
        else hi = mid;
      }
      if (lo > 0) prev[i] = tails[lo - 1];
      tails[lo] = i;
    });
    const out: Array<{ line: number; y: number }> = [];
    for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) out.push(list[i]);
    return out.reverse();
  };
  let anchors: { slot: HTMLElement; key: string; byLine: Array<{ line: number; y: number }>; byY: Array<{ line: number; y: number }> } | null = null;
  const syncFrame = () => {
    const slot = visibleSlot();
    const index = slot ? slotIndex.get(slot) : undefined;
    const frame = slot?.querySelector('.mjcp-layer:not(.is-pending) iframe:not([data-baseline])') as HTMLIFrameElement | null;
    const doc = frame?.contentDocument;
    return slot && index && frame && doc?.body ? { slot, index, frame, doc } : null;
  };
  /** Where the frame's top is in the stage's content, and its scale. */
  const frameBox = (frame: HTMLIFrameElement) => {
    const fr = frame.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const scale = frame.offsetHeight ? fr.height / frame.offsetHeight : 1;
    return { top: fr.top - sr.top + stage.scrollTop, scale };
  };
  const anchorsNow = () => {
    const f = syncFrame();
    if (!f) return null;
    const box = frameBox(f.frame);
    const key = `${f.doc.documentElement.scrollHeight}|${f.frame.offsetWidth}|${box.scale.toFixed(4)}|${Math.round(box.top)}|${f.index.tags.length}`;
    if (anchors && anchors.slot === f.slot && anchors.key === key) return anchors;
    const first = new Map<string, Element>();
    f.doc.querySelectorAll(`[${EL_PATH_ATTR}]`).forEach((el) => {
      const id = el.getAttribute(EL_PATH_ATTR)!;
      if (!first.has(id)) first.set(id, el);
    });
    // Each element's start tag at its top, its end tag at its bottom.
    const lineOf = lineIndex(f.index.source);
    const all: Array<{ line: number; y: number }> = [];
    for (const rec of f.index.tags) {
      const el = first.get(rec.id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      all.push({ line: rec.line, y: box.top + r.top * box.scale });
      if (rec.closeStart !== undefined) all.push({ line: lineOf(rec.closeStart) + 0.5, y: box.top + r.bottom * box.scale });
    }
    all.sort((a, b) => a.line - b.line || a.y - b.y);
    const byLine = risingRun(all.filter((a, i) => i === 0 || a.line !== all[i - 1].line));
    // Preview → code: one anchor per place (the first line drawn there).
    const byY = byLine.filter((a, i) => i === 0 || a.y > byLine[i - 1].y);
    anchors = { slot: f.slot, key, byLine, byY };
    return anchors;
  };
  const lerp = (list: Array<{ line: number; y: number }>, v: number, from: 'line' | 'y', to: 'line' | 'y') => {
    if (!list.length) return null;
    if (v <= list[0][from]) return list[0][to] - (from === 'line' ? 0 : list[0][from] - v) * (to === 'line' ? 0 : 1);
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      if (v < b[from]) return a[to] + ((b[to] - a[to]) * (v - a[from])) / (b[from] - a[from] || 1);
    }
    return list[list.length - 1][to];
  };
  /** Who is scrolling: the other side follows and ignores its own echo for a moment. */
  let driver: 'code' | 'preview' | null = null;
  let driverUntil = 0;
  const drive = (who: 'code' | 'preview') => {
    driver = who;
    driverUntil = performance.now() + 160;
  };
  const following = (who: 'code' | 'preview') => driver !== null && driver !== who && performance.now() < driverUntil;
  /** Space kept above what lines up (the stage's padding). */
  const SYNC_PAD = 14;
  let syncRaf = 0;
  onCodeScroll = () => {
    if (!prefs.scrollSync || following('code') || pane !== 'doc') return;
    drive('code');
    cancelAnimationFrame(syncRaf);
    syncRaf = requestAnimationFrame(() => {
      const a = anchorsNow();
      const top = code.getTopLine();
      if (!a || !top) return;
      const y = lerp(a.byLine, top, 'line', 'y');
      if (y === null) return;
      drive('code');
      stage.scrollTop = Math.max(0, y - SYNC_PAD);
    });
  };
  stage.addEventListener(
    'scroll',
    () => {
      if (!prefs.scrollSync || following('preview') || pane !== 'doc' || !prefs.left) return;
      drive('preview');
      cancelAnimationFrame(syncRaf);
      syncRaf = requestAnimationFrame(() => {
        const a = anchorsNow();
        if (!a) return;
        const line = lerp(a.byY, stage.scrollTop + SYNC_PAD, 'y', 'line');
        if (line === null) return;
        drive('preview');
        code.setTopLine(Math.max(1, line));
      });
    },
    { passive: true },
  );
  /** Scrolls the preview to the element the source at `offset` makes, and marks it for a moment. */
  jumpPreviewTo = (offset: number) => {
    const f = syncFrame();
    if (!f) return;
    let rec: (typeof f.index.tags)[number] | null = null;
    for (const t of f.index.tags) {
      const end = t.closeEnd ?? t.openEnd;
      if (t.openStart <= offset && offset < end && (!rec || t.openStart >= rec.openStart)) rec = t;
    }
    if (!rec) return;
    const el = f.doc.querySelector(`[${EL_PATH_ATTR}="${rec.id}"]`);
    if (!el) return;
    const box = frameBox(f.frame);
    const r = el.getBoundingClientRect();
    drive('code');
    stage.scrollTop = Math.max(0, box.top + r.top * box.scale - 40);
    const fr = f.frame.getBoundingClientRect();
    const sr = stage.getBoundingClientRect();
    const flash = h('div', `${CLS}-flash`);
    Object.assign(flash.style, {
      left: `${fr.left - sr.left + stage.scrollLeft + r.left * box.scale}px`,
      top: `${box.top + r.top * box.scale}px`,
      width: `${r.width * box.scale}px`,
      height: `${Math.max(4, r.height * box.scale)}px`,
    });
    stage.append(flash);
    window.setTimeout(() => flash.remove(), 1400);
  };

  /* ================= width grips ================= */

  /** The grips sit on the sides of one emulated client (a real client's picture has its width). */
  function paintRuler() {
    widthBtn.setAttribute('aria-pressed', String(prefs.widthRuler));
    widthBtn.hidden = !gripsOn();
    widthGrips.setShown(prefs.widthRuler);
  }
  setPreviewWidth = (w) => {
    const v = variantOf(settings.current);
    if (!v) return;
    widthOver = w === null || w === v.width ? null : { id: v.id, width: w };
    clearMatches();
    fitVisible();
    paintStatus();
  };

  /* ================= CSS selector matches ================= */

  /** The email's source as a DOM, its elements named like the preview's (`data-el-path`): selectors are asked here. */
  let srcDom: { text: string; doc: Document } | null = null;
  const sourceDom = () => {
    const text = pane === 'doc' ? current?.text : null;
    if (text == null) return null;
    if (srcDom?.text !== text) srcDom = { text, doc: new DOMParser().parseFromString(tagSourceForPreview(text).taggedHtml, 'text/html') };
    return srcDom.doc;
  };
  /**
   * The elements `query` matches: those of the preview drawn from them when it can tell (rows a
   * `#foreach` makes each count; a client's own class rewriting doesn't matter), else the source's.
   */
  const matchesOf = (query: string) => {
    const doc = sourceDom();
    if (!doc) return null;
    let src: Element[];
    try {
      src = Array.from(doc.querySelectorAll(query));
    } catch {
      return null;
    }
    const f = syncFrame();
    if (!f) return { count: src.length, where: 'source' as const, els: [] as Element[], f: null };
    const ids = new Set(src.map((e) => e.getAttribute(EL_PATH_ATTR)).filter(Boolean));
    const els = ids.size ? Array.from(f.doc.querySelectorAll(`[${EL_PATH_ATTR}]`)).filter((e) => ids.has(e.getAttribute(EL_PATH_ATTR)!)) : [];
    return { count: els.length, where: 'preview' as const, els, f };
  };
  setCssMatcher((query) => {
    const m = matchesOf(query);
    return m && { count: m.count, where: m.where };
  });
  /** Outlines over the preview's elements the hovered selector (or class) matches. */
  const matchLayer = h('div', `${CLS}-matches`);
  let matchKey: string | null = null;
  clearMatches = () => {
    matchKey = null;
    matchLayer.replaceChildren();
    matchLayer.remove();
  };
  let hoverRaf = 0;
  onCodeHover = (offset) => {
    cancelAnimationFrame(hoverRaf);
    hoverRaf = requestAnimationFrame(() => {
      const text = pane === 'doc' ? current?.text : null;
      let query: string | null = null;
      if (offset !== null && text) {
        const idx = cssIndex(text);
        const hit = selectorAt(idx, offset);
        if (hit) query = queryable(hit.part.text)?.query ?? null;
        else {
          const c = classAt(idx, offset);
          if (c?.where === 'attr') query = `.${CSS.escape(c.name)}`;
        }
      }
      if (query === matchKey) return;
      clearMatches();
      if (!query) return;
      matchKey = query;
      const m = matchesOf(query);
      if (!m?.f || !m.els.length) return;
      const box = frameBox(m.f.frame);
      const fr = m.f.frame.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      const left0 = fr.left - sr.left + stage.scrollLeft;
      for (const el of m.els.slice(0, 400)) {
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) continue;
        const o = h('div', `${CLS}-match`);
        Object.assign(o.style, {
          left: `${left0 + r.left * box.scale}px`,
          top: `${box.top + r.top * box.scale}px`,
          width: `${Math.max(2, r.width * box.scale)}px`,
          height: `${Math.max(2, r.height * box.scale)}px`,
        });
        matchLayer.append(o);
      }
      stage.append(matchLayer);
    });
  };

  /* ================= start ================= */

  paintDrawerView();
  paintLayout();
  paintWorker();
  paintAll();
  renderPreview();
  wants('worker') && checkWorker();

  loadAddedImages().then((list) => {
    if (closed || !list.length) return;
    libAdded = list;
    if (!folder) libChanged();
  });

  (async () => {
    const list = await loadFiles();
    if (closed) return;
    // Oldest first, as they were added.
    const ids = new Set(docs.map((d) => d.id));
    const loadedUploads = list.reverse().filter((f) => !ids.has(f.id)).map(uploadDoc);
    browserUploads = [...browserUploads, ...loadedUploads];
    if (!folder) docs = [...docs, ...loadedUploads];
    const saved = supportsFolderPicker() ? await loadSavedFolderHandle() : null;
    if (closed) return;
    if (saved && !folder) {
      if ((await queryFolderPermission(saved, 'readwrite')) === 'granted' || (await queryFolderPermission(saved, 'read')) === 'granted') {
        await connect(saved);
        return;
      }
      pendingFolder = saved;
    }
    if (current) refreshTree();
    else {
      select(docs.find((d) => d.id === prefs.last) || docs[0] || null);
      paintEmpty();
    }
  })();

  return {
    close,
    addFiles,
    output,
    previewHtml,
    loadData: async (file: File) => {
      if (current) await loadXmlFile(file, current);
    },
    pasteData: (text: string) => {
      if (current) attachXml(current, text.trim(), xmlNameFor(text));
    },
    treePaths: () => treeModel.paths.slice(),
    openPath: (path: string) => selectOnly(tree.getItem(path) ? path : path.replace(/\/$/, '')),
    activePath: () => activePath,
    pane: () => pane,
    setMode: (m) => code.setMode(m),
    addImages: (files) => addToLibrary(files),
    message: () => payloadOf(previewHtml()),
    connectFolder: (handle) => connect(handle),
    createEmail,
    setCode: (text) => {
      code.setInputValue(text);
      onEdit(text);
    },
    saveCasesToDisk: () => (current ? saveCasesForDoc(current) : Promise.resolve(0)),
    setCidMap: (map) => applyCidMapObject(map),
    setAutoSaveCases: (on) => (current ? setAutoSaveCasesForDoc(current, on) : Promise.resolve()),
    flushSaves,
  };
}

/** The command (`cmdStudio`, options `{ mode }`) and its event, for the address bar. */
export default function loadStudio(editor: Editor) {
  let page: Studio | null = null;
  editor.Commands.add(cmdStudio, {
    run(_ed: Editor, _sender: unknown, opts: StudioOptions = {}) {
      if (page) {
        opts.mode && page.setMode(opts.mode);
        return page;
      }
      page = openStudio(editor, { mode: opts.mode }, () => {
        page = null;
        editor.stopCommand(cmdStudio);
        editor.trigger(evStudio, false);
      });
      editor.trigger(evStudio, true);
      return page;
    },
    stop() {
      page?.close();
    },
  });
}
