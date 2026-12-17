/**
 * Studio (/studio): one full-screen page for any email HTML (and Velocity
 * .vm), outside the .mah editor. It replaced the Email checker (/check) and
 * Minify (/minify); those addresses still open it.
 *
 *   top bar:  wordmark · folder / file · Sync Save | Send Copy Download ✕
 *   left:     files (an opened folder, or uploads) + Monaco: Input | Output | Split
 *   center:   the email as the picked client draws it (one, or every ticked one)
 *   right:    clients (emulated, and real renders by the Windows worker) + the tools
 *   status:   panel toggles, folder, size, problems
 *
 * A folder opened here stays linked: edit it in VS Code and press Sync (or
 * come back to the tab) to pull the changes in; ⌘S writes Monaco's edits back.
 * Every preview is kept per file, content and client, so switching files and
 * back shows the last render at once instead of drawing it again; a render
 * still running when you switch away finishes in the background.
 */
import type { Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { CLIENT_GROUPS, CLIENT_VARIANTS, ClientVariant, DEFAULT_VARIANT } from '../clientPreview/clients';
import { Drawn, Findings, drawEmail } from '../clientPreview/draw';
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
  htmlPayload,
  isAbort,
  offlineNotice,
  realFindings,
  realStatusLine,
  requestRealOutlook,
  showRender,
  workerSummary,
} from '../clientPreview/realOutlook';
import { downloadFile } from '../exportFiles';
import { resolveAssets } from '../library/context';
import { plainText } from '../production';
import { forgetRecipient, isEmail, lastRecipients, postSend, recentRecipients, recipientNames, rememberRecipients, saveRecentRecipients, sendStatus } from '../sendTest';
import { brandBar } from '../workspace/ui/appMenu';
import { CodePaneMode, createCodePane } from './codePane';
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
  supportsFolderPicker,
  writeFolderFile,
} from './folderSync';
import { SessionRenderCache, SummaryInfo, hashString, renderCacheKey } from './renderCache';
import { createToolsRunner } from './runner';
import { HtmlFile, PageSettings, deleteFile, isHtmlFile, loadFiles, loadSettings, saveFile, saveSettings } from './store';
import { CHAR_GROUPS, TOOLS, ToolRun, bytesOf, charOptionLive, deltaText, titleOf } from './tools';
import { ensureStudioCss } from './studioCss';
import { DataSet, derivedNames, missingNames, parseDataXml, renderCase, suggestDerived } from './dataSet';
import { VELOCITY_SYNTAX_RE } from '../templating/velocity';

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
/** Typing → tools → preview. */
const EDIT_DELAY = 350;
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
}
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
    splitW: num(s.splitW, 900, 480, 1800),
    toolsOpen: s.toolsOpen !== false,
    dataOpen: s.dataOpen !== false,
    zoom: typeof s.zoom === 'number' && s.zoom >= ZOOM_STEPS[0] && s.zoom <= ZOOM_STEPS[ZOOM_STEPS.length - 1] ? s.zoom : null,
    gridZoom: typeof s.gridZoom === 'number' && s.gridZoom >= GRID_STEPS[0] && s.gridZoom <= GRID_STEPS[GRID_STEPS.length - 1] ? s.gridZoom : GRID_SCALE,
    closedDirs: Array.isArray(s.closedDirs) ? s.closedDirs.filter((x) => typeof x === 'string') : [],
    last: typeof s.last === 'string' ? s.last : '',
  };
}
const savePrefs = (p: Prefs) => {
  try {
    globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // private mode
  }
};

/* ---------- mock data (an XML file; see dataSet.ts) ---------- */

const DATA_KEY = 'mahmail.studio.data';
interface DataPrefs {
  name: string;
  xml: string;
  /** Derived values: Velocity #set lines run before the template. */
  prelude: string;
  /** The case shown. */
  active: number;
  /** Off: the preview shows the template as written. */
  on: boolean;
}
function loadDataPrefs(): DataPrefs | null {
  try {
    const d = JSON.parse(globalThis.localStorage?.getItem(DATA_KEY) || 'null');
    if (!d || typeof d.xml !== 'string' || typeof d.name !== 'string') return null;
    return { name: d.name, xml: d.xml, prelude: typeof d.prelude === 'string' ? d.prelude : '', active: Number(d.active) || 0, on: d.on !== false };
  } catch {
    return null;
  }
}
const saveDataPrefs = (d: DataPrefs | null) => {
  try {
    d ? globalThis.localStorage?.setItem(DATA_KEY, JSON.stringify(d)) : globalThis.localStorage?.removeItem(DATA_KEY);
  } catch {
    // private mode, or too big: kept for this session only
  }
};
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
  /** Load an XML data file (drop or picker). Test seam. */
  loadData: (file: File) => Promise<void>;
  /** Paste XML text into the Paste box and load it. Test seam. */
  pasteData: (text: string) => void;
  setMode: (mode: CodePaneMode) => void;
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
  let filter = '';

  /** Tool runs per file, reused while the file and the tools are unchanged. */
  const runs = new Map<string, { key: string; run: ToolRun }>();
  const runner = createToolsRunner();
  const cache = new SessionRenderCache({ maxEmulatedSlots: 24 });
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
  const newBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('plus'), 'New file (paste or type HTML)', () => newFile());
  const addBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('upload'), 'Add HTML files (or drop them anywhere here)', () => fileInput.click());
  const folderBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('folder'), 'Open a folder: edit it here or in VS Code, Sync pulls changes, Save writes back', () => openFolder());
  folderBtn.hidden = !supportsFolderPicker();
  drawerActs.append(newBtn, addBtn, folderBtn);
  drawerHead.append(drawerTitle, drawerActs);
  const filterWrap = h('div', `${CLS}-filter-wrap`);
  const filterBox = h('label', `${CLS}-filter-box`, uiIcon('search'));
  const filterInput = h('input', `${CLS}-filter`);
  filterInput.type = 'search';
  filterInput.setAttribute('aria-label', 'Filter files');
  filterInput.addEventListener('input', () => {
    filter = filterInput.value.trim().toLowerCase();
    paintFiles();
  });
  filterBox.append(filterInput);
  filterWrap.append(filterBox);
  const fileList = h('div', `${CLS}-file-list`);
  fileList.setAttribute('role', 'tree');
  const drawerFoot = h('div', `${CLS}-drawer-foot`);
  drawer.append(drawerHead, filterWrap, fileList, drawerFoot, fileInput);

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
  codeHeadL.append(modeSeg);
  const codeHeadR = h('div', `${CLS}-code-head-r`);
  const wrapBtn = btn(`${CLS}-btn ${CLS}-btn-xs`, 'Wrap', 'Wrap long lines', () => {
    prefs.wrap = !prefs.wrap;
    savePrefs(prefs);
    code.setWrap(prefs.wrap);
    paintCodeHead();
  });
  codeHeadR.append(wrapBtn);
  codeHead.append(codeHeadL, codeHeadR);

  const code = createCodePane({
    initialMode: prefs.mode,
    initialWrap: prefs.wrap,
    onChange: (value) => onEdit(value),
    onSave: () => save(),
    onModeChange: (m) => {
      prefs.mode = m;
      savePrefs(prefs);
      paintCodeHead();
      paintLayout();
    },
  });
  codeCol.append(codeHead, code.el);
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
  const rerenderBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('reset'), 'Render again (real renders skip their cache)', () => renderPreview(true));
  const darkBtn = btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon ${CLS}-dark-btn`, uiIcon('moon'), 'Dark mode, where the client’s dark mode is modeled', () => {
    settings.dark = !settings.dark;
    saveSettings(settings);
    paintCenterBar();
    paintClients();
    renderPreview();
  });
  const cardToggle = btn(`${CLS}-card-toggle`, `${uiIcon('mail')}<span>Clients</span>${uiIcon('chevron')}`, 'Show or hide clients and tools', () => {
    prefs.right = !prefs.right;
    savePrefs(prefs);
    paintLayout();
  });
  topR.insertBefore(cardToggle, sendBtn);
  const stage = h('div', `${CLS}-stage`);
  const slotsHost = h('div', `${CLS}-stage-slots`);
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
  center.append(stage, zoomBar, findingsPop, banner);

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
    savePrefs(prefs);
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
        saveSettings(settings);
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

  /* Data: an XML file's records (<letter>…) render the Velocity as mock emails. */
  const dataBox = h('div', `${CLS}-tools ${CLS}-data`);
  const dataHead = h('div', `${CLS}-tools-head`);
  const dataFold = btn(`${CLS}-tools-fold`, `<span class="${CLS}-tools-head-l">${uiIcon('chevron')}<span>Data</span></span><span class="${CLS}-tools-delta"></span>`, 'Show or hide the mock data', () => {
    prefs.dataOpen = !prefs.dataOpen;
    savePrefs(prefs);
    paintData();
  });
  const dataSw = btn(`${CLS}-sw`, '', 'Preview with the picked case’s values (off: the template as written)', () => setDataOn(!data?.on));
  dataSw.setAttribute('role', 'switch');
  dataHead.append(dataFold, dataSw);
  const dataBody = h('div', `${CLS}-tools-body ${CLS}-data-body`);
  const xmlInput = h('input');
  xmlInput.type = 'file';
  xmlInput.accept = '.xml,application/xml,text/xml';
  xmlInput.hidden = true;
  xmlInput.addEventListener('change', () => {
    const f = xmlInput.files?.[0];
    xmlInput.value = '';
    f && loadXml(f);
  });
  dataBox.append(dataHead, dataBody, xmlInput);

  const cardHead = h('div', `${CLS}-chead`);
  const cardActs = h('div', `${CLS}-chead-acts`);
  cardActs.append(rerenderBtn, darkBtn);
  cardHead.append(viewSeg, cardActs);
  right.append(cardHead, clientsBox, dataBox, tools);
  center.append(right);

  /* ================= body, splitters, status ================= */
  const body = h('div', `${CLS}-body`);
  const splitL = h('div', `${CLS}-splitter ${CLS}-split-l`);
  body.append(left, center, splitL);

  const status = h('footer', `${CLS}-status`);
  const stL = h('div', `${CLS}-st-l`);
  const leftToggle = btn(`${CLS}-st-btn`, `${uiIcon('panelLeft')}<span>Code</span>`, 'Show or hide the code', () => {
    prefs.left = !prefs.left;
    savePrefs(prefs);
    paintLayout();
  });
  const drawerToggle = btn(`${CLS}-st-btn`, `${uiIcon('layers')}<span>Files</span>`, 'Show or hide the files', () => {
    const on = !drawerOn();
    isSplit() ? (prefs.drawerSplit = on) : (prefs.drawer = on);
    savePrefs(prefs);
    paintLayout();
  });
  const folderText = h('span', `${CLS}-st-msg`);
  const msgText = h('span', `${CLS}-st-msg ${CLS}-st-note`);
  stL.append(leftToggle, drawerToggle, folderText, msgText);
  const stC = h('div', `${CLS}-st-c`);
  const clientStat = h('span', `${CLS}-st-msg`);
  // The data case shown: step through them here, pick in Clients › Data.
  const caseStep = h('span', `${CLS}-case-step`);
  caseStep.hidden = true;
  const casePrev = btn(`${CLS}-st-btn ${CLS}-case-prev`, uiIcon('chevron'), 'Previous case', () => stepCase(-1));
  const caseLabel = btn(`${CLS}-st-btn ${CLS}-case-label`, '', '', () => showData());
  const caseNext = btn(`${CLS}-st-btn ${CLS}-case-next`, uiIcon('chevron'), 'Next case', () => stepCase(1));
  caseStep.append(casePrev, caseLabel, caseNext);
  stC.append(caseStep, clientStat, summaryEl);
  const stR = h('div', `${CLS}-st-r`);
  const sizeStat = h('span', `${CLS}-st-size`);
  const problemsStat = btn(`${CLS}-st-btn`, '', 'Problems the client found', () => toggleFindings());
  stR.append(sizeStat, problemsStat);
  status.append(stL, stC, stR);

  const quickBg = h('div', `${CLS}-quick-bg`);
  quickBg.hidden = true;

  /* Derived values: a modal with the #set lines. */
  const dvBg = h('div', `${CLS}-send-bg`);
  dvBg.hidden = true;
  const dvDlg = h('div', `${CLS}-send ${CLS}-dv`);
  dvDlg.setAttribute('role', 'dialog');
  dvDlg.setAttribute('aria-modal', 'true');
  const dvTitleId = `${CLS}-dv-t-${newId()}`;
  dvDlg.setAttribute('aria-labelledby', dvTitleId);
  const dvHead = h('div', `${CLS}-send-head`);
  const dvHeadText = h('div', `${CLS}-send-head-t`);
  const dvTitle = h('h2', `${CLS}-send-title`, 'Derived values');
  dvTitle.id = dvTitleId;
  const dvSub = h('div', `${CLS}-send-subject`, 'Velocity run before the template, for every case');
  dvSub.title =
    'Values the template reads that the XML doesn’t hold, which the Java code works out (flags, percentages…). Write them as #set lines; $math (add, sub, mul, div, roundTo, toNumber…) and $number.format("#,##0.00", $x) are there to help. Lines marked “guess” were drafted from the names: check them.';
  dvHeadText.append(dvTitle, dvSub);
  dvHead.append(dvHeadText, btn(`${CLS}-btn ${CLS}-btn-icon`, uiIcon('close'), 'Close (Esc)', () => setDerived(false)));
  const dvText = h('textarea', `${CLS}-dv-text`);
  dvText.spellcheck = false;
  dvText.setAttribute('aria-label', 'Derived values (Velocity)');
  dvText.setAttribute('wrap', 'off');
  const dvMiss = h('div', `${CLS}-dv-miss`);
  const dvErr = h('div', `${CLS}-send-err`);
  dvErr.setAttribute('role', 'alert');
  const dvCase = h('div', `${CLS}-send-from`);
  const dvActs = h('div', `${CLS}-send-acts`);
  dvActs.append(btn(`${CLS}-btn ${CLS}-btn-primary`, 'Done', 'Close (Esc): every change is already applied', () => setDerived(false)));
  const dvFoot = h('div', `${CLS}-send-foot`);
  dvFoot.append(dvCase, dvActs);
  dvDlg.append(dvHead, dvText, dvMiss, dvErr, dvFoot);
  dvBg.append(dvDlg);
  dvBg.addEventListener('pointerdown', (ev) => ev.target === dvBg && setDerived(false));

  /* Paste XML: a modal with a box; pasting a whole file loads it at once. */
  const pxBg = h('div', `${CLS}-send-bg`);
  pxBg.hidden = true;
  const pxDlg = h('div', `${CLS}-send ${CLS}-dv ${CLS}-px`);
  pxDlg.setAttribute('role', 'dialog');
  pxDlg.setAttribute('aria-modal', 'true');
  const pxTitleId = `${CLS}-px-t-${newId()}`;
  pxDlg.setAttribute('aria-labelledby', pxTitleId);
  const pxHead = h('div', `${CLS}-send-head`);
  const pxHeadText = h('div', `${CLS}-send-head-t`);
  const pxTitle = h('h2', `${CLS}-send-title`, 'Paste XML');
  pxTitle.id = pxTitleId;
  pxHeadText.append(pxTitle, h('div', `${CLS}-send-subject`, 'Each repeated record becomes a case'));
  pxHead.append(pxHeadText, btn(`${CLS}-btn ${CLS}-btn-icon`, uiIcon('close'), 'Close (Esc)', () => setPaste(false)));
  const pxText = h('textarea', `${CLS}-dv-text`);
  pxText.spellcheck = false;
  pxText.placeholder = '<job>…</job>';
  pxText.setAttribute('aria-label', 'XML data');
  pxText.setAttribute('wrap', 'off');
  const pxErr = h('div', `${CLS}-send-err`);
  pxErr.setAttribute('role', 'alert');
  const pxActs = h('div', `${CLS}-send-acts`);
  pxActs.append(
    btn(`${CLS}-btn`, 'Cancel', '', () => setPaste(false)),
    btn(`${CLS}-btn ${CLS}-btn-primary`, 'Load', `Load the pasted XML (${mod('Enter')})`, () => loadPasted()),
  );
  const pxFoot = h('div', `${CLS}-send-foot`);
  pxFoot.append(h('div', `${CLS}-send-from`), pxActs);
  pxDlg.append(pxHead, pxText, pxErr, pxFoot);
  pxBg.append(pxDlg);
  pxBg.addEventListener('pointerdown', (ev) => ev.target === pxBg && setPaste(false));

  root.append(top, body, status, quickBg, sendBg, dvBg, pxBg);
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

  /* ================= mock data ================= */

  let data = loadDataPrefs();
  let dataSet: DataSet | null = null;
  if (data) {
    try {
      dataSet = parseDataXml(data.xml, data.name);
      data.active = Math.max(0, Math.min(data.active, dataSet.cases.length - 1));
    } catch {
      data = null;
      saveDataPrefs(null);
    }
  }

  /** What the preview draws, kept while the output, case and derived values are the same. */
  let pv: { out: string; set: DataSet | null; on: boolean; active: number; prelude: string; vm: boolean; html: string; hash: string; error: string } | null = null;
  const preview = () => {
    const out = output();
    const on = !!(dataSet && data?.on);
    const active = data?.active ?? 0;
    const prelude = data?.prelude ?? '';
    if (pv && pv.out === out && pv.set === dataSet && pv.on === on && pv.active === active && pv.prelude === prelude) return pv;
    const vm = pv && pv.out === out ? pv.vm : VELOCITY_SYNTAX_RE.test(out);
    let html = out;
    let error = '';
    if (on && vm && out) {
      try {
        html = renderCase(out, dataSet!.cases[active], prelude);
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
    }
    pv = { out, set: dataSet, on, active, prelude, vm, html, hash: hashString(html), error };
    return pv;
  };
  const previewHtml = () => preview().html;
  /** A case is rendered into the preview (data on, and the file has Velocity). */
  const caseShown = () => {
    const p = preview();
    return p.on && p.vm && !!p.out;
  };
  /** Renders are kept per file and case. */
  const viewId = (d: Doc) => (caseShown() ? `${d.id}~${data!.active}` : d.id);

  const dataChanged = () => {
    paintData();
    paintStatus();
    paintTop();
    renderPreview();
  };
  const setDataOn = (on: boolean) => {
    if (!data) return xmlInput.click();
    data.on = on;
    saveDataPrefs(data);
    dataChanged();
  };
  const pickCase = (i: number) => {
    if (!data || !dataSet) return;
    data.active = Math.max(0, Math.min(i, dataSet.cases.length - 1));
    data.on = true;
    saveDataPrefs(data);
    dataChanged();
    paintDerived();
    dataBody.querySelector('.is-active')?.scrollIntoView?.({ block: 'nearest' });
  };
  const stepCase = (dir: 1 | -1) => dataSet && data && pickCase((data.active + dir + dataSet.cases.length) % dataSet.cases.length);
  const showData = () => {
    prefs.right = true;
    prefs.dataOpen = true;
    savePrefs(prefs);
    paintLayout();
    paintData();
    dataBody.querySelector('.is-active')?.scrollIntoView?.({ block: 'nearest' });
  };

  /** Names the open template reads that neither the XML nor the derived values give. */
  const missingNow = () => {
    const text = current?.text || '';
    return dataSet && data && VELOCITY_SYNTAX_RE.test(text) ? missingNames(text, dataSet, data.prelude) : [];
  };
  /** Drafts a #set line for each missing name (appended; your lines stay). */
  const addMissing = () => {
    const names = missingNow();
    if (!data || !dataSet || !names.length) return;
    const lines = suggestDerived(names, current!.text!, dataSet);
    data.prelude = data.prelude.trim() ? `${data.prelude.replace(/\s+$/, '')}\n${lines}` : lines;
    saveDataPrefs(data);
    if (!dvBg.hidden) dvText.value = data.prelude;
    dataChanged();
    paintDerived();
  };

  /** Throws (with a readable message) when the text isn't usable XML. */
  const loadXmlText = (text: string, name: string) => {
    const set = parseDataXml(text, name);
    if (closed) return;
    // Derived values belong to the template, so new data keeps them (and adds what's missing);
    // the same file again keeps its case too.
    const same = data?.name === name;
    data = { name, xml: text, prelude: data?.prelude ?? '', active: same ? Math.min(data!.active, set.cases.length - 1) : 0, on: true };
    dataSet = set;
    saveDataPrefs(data);
    say(`${plural(set.cases.length, 'case')} from ${name}`, 'ok');
    // Draft what the open template needs beyond the XML.
    addMissing();
    showData();
    dataChanged();
  };
  const loadXml = async (file: File) => {
    try {
      loadXmlText(await file.text(), file.name);
    } catch (err) {
      say(err instanceof Error ? err.message : 'Couldn’t read that XML', 'error');
    }
  };
  /** A name for pasted XML: its type ("APS-B001B"), so pasting it again keeps the case. */
  const pastedName = (text: string) => `${/\btype="([^"]{1,60})"/.exec(text)?.[1] || /<([A-Za-z_][\w.-]*)[\s>]/.exec(text.replace(/<\?[\s\S]*?\?>/, ''))?.[1] || 'XML'} (pasted)`;
  const loadPasted = () => {
    const text = pxText.value.trim();
    if (!text) return void (pxErr.textContent = 'Paste the XML first');
    try {
      loadXmlText(text, pastedName(text));
      setPaste(false);
    } catch (err) {
      pxErr.textContent = err instanceof Error ? err.message : 'Couldn’t read that XML';
    }
  };
  const setPaste = (open: boolean) => {
    pxBg.hidden = !open;
    if (!open) return;
    pxText.value = '';
    pxErr.textContent = '';
    pxText.focus();
  };
  pxText.addEventListener('input', () => (pxErr.textContent = ''));
  // Pasting a whole file loads it straight away; a part waits for Load.
  pxText.addEventListener('paste', () =>
    setTimeout(() => {
      try {
        const text = pxText.value.trim();
        if (/<\/[A-Za-z_][\w.-]*>\s*$/.test(text)) {
          loadXmlText(text, pastedName(text));
          setPaste(false);
        }
      } catch {
        // not whole yet: Load says what's wrong
      }
    }),
  );
  pxDlg.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) {
      ev.preventDefault();
      loadPasted();
    }
  });
  const removeData = () => {
    data = null;
    dataSet = null;
    saveDataPrefs(null);
    setDerived(false);
    dataChanged();
  };

  let dvTimer = 0;
  const paintDerived = () => {
    if (dvBg.hidden || !data || !dataSet) return;
    const names = missingNow();
    dvMiss.innerHTML = '';
    dvMiss.hidden = !names.length;
    if (names.length) {
      const list = h('span', `${CLS}-dv-miss-l`);
      list.textContent = `Not set: ${names.join(', ')}`;
      list.title = list.textContent;
      dvMiss.append(list, btn(`${CLS}-btn ${CLS}-btn-xs`, `${uiIcon('plus')}<span>Add</span>`, 'Add a #set line for each, guessed from its name', () => addMissing()));
    }
    const p = preview();
    dvErr.textContent = p.error ? `This case doesn’t render: ${p.error}` : '';
    const c = dataSet.cases[data.active];
    dvCase.textContent = caseShown() ? `Previewing ${c.label}` : '';
  };
  const setDerived = (open: boolean) => {
    if (!open) {
      if (dvBg.hidden) return;
      dvBg.hidden = true;
      clearTimeout(dvTimer);
      return;
    }
    if (!data) return;
    dvText.value = data.prelude;
    dvBg.hidden = false;
    paintDerived();
    // Start at the top left (long lines don't wrap).
    dvText.setSelectionRange(0, 0);
    dvText.focus({ preventScroll: true });
    dvText.scrollTop = 0;
    dvText.scrollLeft = 0;
  };
  dvText.addEventListener('input', () => {
    clearTimeout(dvTimer);
    dvTimer = window.setTimeout(() => {
      if (!data) return;
      data.prelude = dvText.value;
      saveDataPrefs(data);
      dataChanged();
      paintDerived();
    }, 300);
  });
  dvText.addEventListener('keydown', (ev) => {
    // Tab indents instead of leaving the box.
    if (ev.key !== 'Tab' || ev.shiftKey) return;
    ev.preventDefault();
    const { selectionStart: a, selectionEnd: b, value } = dvText;
    dvText.value = `${value.slice(0, a)}  ${value.slice(b)}`;
    dvText.selectionStart = dvText.selectionEnd = a + 2;
    dvText.dispatchEvent(new Event('input'));
  });

  const paintData = () => {
    dataBox.classList.toggle('is-collapsed', !prefs.dataOpen);
    dataFold.setAttribute('aria-expanded', String(prefs.dataOpen));
    (dataHead.querySelector(`.${CLS}-tools-delta`) as HTMLElement).textContent = dataSet ? plural(dataSet.cases.length, 'case') : '';
    dataSw.hidden = !dataSet;
    dataSw.setAttribute('aria-checked', String(!!data?.on));
    dataBody.innerHTML = '';
    if (!dataSet || !data) {
      const acts = h('div', `${CLS}-data-load`);
      acts.append(
        btn(
          `${CLS}-btn ${CLS}-btn-xs`,
          `${uiIcon('upload')}<span>Load XML</span>`,
          'Load an XML data file (or drop one anywhere here). Each repeated record (<letter>…) becomes a case, and the preview renders this Velocity template with its values.',
          () => xmlInput.click(),
        ),
        btn(`${CLS}-btn ${CLS}-btn-xs`, `${uiIcon('copy')}<span>Paste</span>`, `Paste XML text (or press ${mod('V')} anywhere outside the code)`, () => setPaste(true)),
      );
      dataBody.append(acts);
      return;
    }
    const d = data;
    const file = h('div', `${CLS}-data-file`, uiIcon('data'));
    const name = h('span', `${CLS}-data-name`);
    name.textContent = dataSet.name;
    name.title = `${dataSet.name}: ${plural(dataSet.cases.length, 'case')}, one per <${dataSet.record}>`;
    file.append(
      name,
      btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('upload'), 'Load another XML file (derived values stay)', () => xmlInput.click()),
      btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('copy'), 'Paste other XML (derived values stay)', () => setPaste(true)),
      btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('trash'), 'Remove the data', () => removeData()),
    );
    const list = h('div', `${CLS}-data-cases`);
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Cases');
    dataSet.cases.forEach((c, i) => {
      const row = btn(`${CLS}-crow${i === d.active ? ' is-active' : ''}`, '', c.title, () => pickCase(i));
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(i === d.active));
      const label = h('span', `${CLS}-cname`);
      label.textContent = c.label;
      row.append(label);
      list.append(row);
    });
    list.classList.toggle('is-off', !caseShown());
    const missing = missingNow().length;
    const guesses = (d.prelude.match(/## (guess|unknown)/g) || []).length;
    const dv = btn(`${CLS}-crow ${CLS}-data-dv`, `<span class="${CLS}-cname">Derived values</span>`, 'Values the template reads that the XML doesn’t hold (the Java side works them out): Velocity #set lines run before the template', () => setDerived(true));
    const meta = h('span', `${CLS}-data-meta`);
    meta.textContent = missing ? `${missing} missing` : guesses ? `${guesses} to check` : String(derivedNames(d.prelude).size || '');
    meta.dataset.level = missing ? 'warn' : '';
    dv.append(meta);
    dataBody.append(file, list, dv);
    const p = preview();
    if (p.out && !p.vm) dataBody.append(h('div', `${CLS}-data-note`, 'No Velocity in this file'));
    if (p.error) {
      const err = h('div', `${CLS}-data-err`);
      err.textContent = 'This case doesn’t render';
      err.title = p.error;
      dataBody.append(err);
    }
  };

  /* ================= layout ================= */

  const isSplit = () => code.getMode() === 'split';
  const drawerOn = () => (isSplit() ? prefs.drawerSplit : prefs.drawer);
  const paintLayout = () => {
    root.style.setProperty('--mhw-left-w', `${isSplit() ? prefs.splitW : prefs.leftW}px`);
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
        prefs[leftKey] = Math.round(Math.min(max, Math.max(320, start + dx)));
        paintLayout();
      };
      const up = () => {
        el.classList.remove('is-active');
        delete root.dataset.resizing;
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        savePrefs(prefs);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  };
  dragSplit(splitL);

  /* ================= files ================= */

  const folderName = () => folder?.name || '';

  const paintTop = () => {
    const parts: string[] = [];
    if (current?.kind === 'folder' && folder) parts.push(`<span class="${CLS}-crumb-folder">${esc(folderName())}${current.dir ? `/${esc(current.dir)}` : ''}</span><span class="${CLS}-crumb-slash">/</span>`);
    if (current) parts.push(`<span class="${CLS}-crumb-file">${isDirty(current) ? `<span class="${CLS}-dot ${CLS}-dot-dirty" title="Unsaved"></span>` : ''}${esc(current.name)}</span>`);
    else parts.push(`<span class="${CLS}-crumb-folder">No file open</span>`);
    crumb.innerHTML = parts.join('') + uiIcon('search');
    syncBtn.hidden = !folder;
    saveBtn.hidden = current?.kind !== 'folder';
    saveBtn.disabled = !current || !isDirty(current);
    const none = !current || !run();
    copyBtn.disabled = none;
    dlBtn.disabled = none;
    sendBtn.disabled = none;
  };

  const visibleDocs = () => (filter ? docs.filter((d) => d.path.toLowerCase().includes(filter)) : docs);

  const fileRow = (d: Doc, nested: boolean) => {
    const row = h('button', `${CLS}-file-row${nested ? '' : ' is-root'}`);
    row.type = 'button';
    row.setAttribute('role', 'treeitem');
    row.dataset.id = d.id;
    row.setAttribute('aria-current', String(d === current));
    row.title = d.path;
    const name = h('span', `${CLS}-file-name`);
    name.textContent = filter && d.dir ? d.path : d.name;
    row.append(name);
    if (isDirty(d)) row.append(h('span', `${CLS}-dot ${CLS}-dot-dirty`));
    if (d.kind === 'upload') {
      const del = h('span', `${CLS}-file-del`, uiIcon('close'));
      del.title = 'Remove from this list';
      del.setAttribute('role', 'button');
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeUpload(d);
      });
      row.append(del);
    }
    row.addEventListener('click', () => select(d));
    row.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      ev.preventDefault();
      const rows = Array.from(fileList.querySelectorAll<HTMLElement>(`.${CLS}-file-row`));
      const next = rows[rows.indexOf(row) + (ev.key === 'ArrowDown' ? 1 : -1)];
      next?.focus();
      next?.click();
    });
    return row;
  };

  const paintFiles = () => {
    const folderDocs = docs.filter((d) => d.kind === 'folder');
    const uploads = docs.filter((d) => d.kind === 'upload');
    drawerTitle.textContent = folder ? folderName() : 'Files';
    drawerTitle.title = folder ? `${folderName()} · ${plural(folderDocs.length, 'file')}` : '';
    filterInput.placeholder = `Filter ${plural(docs.length, 'file')}…`;
    filterWrap.hidden = docs.length < 8;
    const keep = fileList.scrollTop;
    fileList.innerHTML = '';
    if (pendingFolder) {
      const re = btn(`${CLS}-btn ${CLS}-btn-subtle ${CLS}-reconnect`, `${uiIcon('folder')}<span>Reopen ${esc(pendingFolder.name)}</span>`, 'Allow access to the folder you had open', () => reconnect());
      fileList.append(re);
    }
    const shown = visibleDocs();
    if (filter) {
      shown.forEach((d) => fileList.append(fileRow(d, false)));
      if (!shown.length) fileList.append(h('div', `${CLS}-drawer-empty`, 'No match'));
    } else {
      // The folder: its root files, then each sub-folder (collapsible).
      let dir: string | null = null;
      let open = true;
      for (const d of folderDocs) {
        if (d.dir && d.dir !== dir) {
          dir = d.dir;
          const name = d.dir;
          open = !prefs.closedDirs.includes(name);
          const count = folderDocs.filter((x) => x.dir === name).length;
          const head = btn(`${CLS}-dir-row`, `${uiIcon('chevron')}<span>${esc(name)}</span><span class="${CLS}-dir-count">${count}</span>`, name, () => {
            prefs.closedDirs = prefs.closedDirs.includes(name) ? prefs.closedDirs.filter((x) => x !== name) : [...prefs.closedDirs, name];
            savePrefs(prefs);
            paintFiles();
          });
          head.setAttribute('aria-expanded', String(open));
          fileList.append(head);
        }
        if (!d.dir || open) fileList.append(fileRow(d, !!d.dir));
      }
      if (uploads.length) {
        if (folderDocs.length) {
          const head = h('div', `${CLS}-dir-row ${CLS}-dir-static`, `<span>Added here</span><span class="${CLS}-dir-count">${uploads.length}</span>`);
          fileList.append(head);
        }
        uploads.forEach((d) => fileList.append(fileRow(d, folderDocs.length > 0)));
      }
    }
    fileList.scrollTop = keep;
    const dirty = docs.filter(isDirty).length;
    drawerFoot.hidden = !folder && !uploads.length;
    drawerFoot.innerHTML = '';
    const footText = h('span', `${CLS}-st-msg`);
    footText.textContent = [plural(docs.length, 'file'), dirty ? `${dirty} unsaved` : ''].filter(Boolean).join(' · ');
    drawerFoot.append(footText);
    if (folder) drawerFoot.append(btn(`${CLS}-btn ${CLS}-btn-xs`, 'Close folder', 'Unlink the folder (files on disk stay as they are)', () => closeFolder()));
    folderText.textContent = folder ? folderName() : '';
    folderText.title = folder ? `Folder: ${folderName()}` : '';
    paintTop();
  };

  const select = (d: Doc | null) => {
    if (d === current && d) return;
    current = d;
    prefs.last = d?.id || '';
    savePrefs(prefs);
    paintFiles();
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
        code.setFile(d.id, d.text || '', runs.get(d.id)?.run.html ?? '');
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

  const addFiles = async (list: File[]) => {
    const html = list.filter(isHtmlFile);
    if (!html.length) {
      list.length && say('Only .html, .htm or .vm files', 'error');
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
        if (same === current) code.setFile(same.id, text, '');
        continue;
      }
      const rec: HtmlFile = { id: newId(), name: file.name, html: text, addedAt: Date.now() };
      await saveFile(rec);
      const d = uploadDoc(rec);
      docs = [...docs, d];
      first = first || d;
    }
    say(`${plural(html.length, 'file')} added`, 'ok');
    if (first === current) {
      paintFiles();
      process(0);
    } else select(first);
  };
  fileInput.addEventListener('change', () => {
    const list = Array.from(fileInput.files || []);
    fileInput.value = '';
    addFiles(list);
  });

  const newFile = async () => {
    const rec: HtmlFile = { id: newId(), name: uniqueName('untitled.html'), html: '', addedAt: Date.now() };
    await saveFile(rec);
    const d = uploadDoc(rec);
    docs = [...docs, d];
    select(d);
    if (!prefs.left) {
      prefs.left = true;
      paintLayout();
    }
    if (code.getMode() === 'output') code.setMode('input');
    setTimeout(() => code.focus(), 30);
  };

  const removeUpload = (d: Doc) => {
    const i = docs.indexOf(d);
    docs = docs.filter((x) => x !== d);
    deleteFile(d.id);
    runs.delete(d.id);
    cache.invalidateFile(d.id);
    if (current === d) {
      current = null;
      select(docs[Math.min(i, docs.length - 1)] || null);
    } else paintFiles();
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
    const before = new Map(docs.filter((d) => d.kind === 'folder').map((d) => [d.id, d]));
    folder = handle;
    pendingFolder = null;
    folderEntries = entries;
    const folderDocs = entries.map((e) => folderDoc(e, same ? before.get(e.id) : undefined));
    if (!same) before.forEach((d) => (runs.delete(d.id), cache.invalidateFile(d.id)));
    const uploads = docs.filter((d) => d.kind === 'upload');
    docs = [...folderDocs, ...uploads];
    say(entries.length ? `${plural(entries.length, 'file')} in ${handle.name}` : `No .html or .vm files in ${handle.name}`, entries.length ? 'ok' : 'error');
    const keep = current && docs.includes(current) ? current : null;
    if (keep) paintFiles();
    else select(docs.find((d) => d.id === prefs.last) || folderDocs[0] || uploads[0] || null);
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

  const closeFolder = () => {
    const dirty = docs.filter((d) => d.kind === 'folder' && isDirty(d));
    if (dirty.length && !window.confirm(`${plural(dirty.length, 'file')} in ${folderName()} ${dirty.length === 1 ? 'has' : 'have'} unsaved edits. Close the folder anyway?`)) return;
    docs.filter((d) => d.kind === 'folder').forEach((d) => (runs.delete(d.id), cache.invalidateFile(d.id)));
    docs = docs.filter((d) => d.kind === 'upload');
    folder = null;
    folderEntries = [];
    clearSavedFolderHandle();
    if (current && current.kind === 'folder') {
      current = null;
      select(docs[0] || null);
    } else paintFiles();
  };

  /** Edits made outside, waiting for Reload or Keep mine. */
  let conflicts: Doc[] = [];
  let syncing = false;

  const syncFolder = async (manual = false) => {
    if (!folder || syncing || closed) return;
    syncing = true;
    syncBtn.disabled = true;
    try {
      const entries = await scanFolder(folder);
      if (closed) return;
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
        if (d === current) {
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
      removed.forEach((id) => (runs.delete(id), cache.invalidateFile(id)));
      docs = [...folderDocs, ...orphans, ...docs.filter((d) => d.kind === 'upload')];
      if (current && removed.has(current.id)) {
        current = null;
        select(docs[0] || null);
      } else paintFiles();
      const parts = [
        reloaded && `${reloaded} updated`,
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

  /** Back from VS Code (or another tab): pull what changed. */
  const onFocus = () => {
    if (document.visibilityState === 'visible' && folder) syncFolder();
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
      if (d === current) {
        code.setInputValue(r.text, { preserveCursor: true });
        process(0);
      }
      paintFiles();
      paintBanner();
    });
    const keep = btn(`${CLS}-btn ${CLS}-btn-xs`, 'Keep mine', 'Keep your edits (Save overwrites the file on disk)', async () => {
      if (d.entry) {
        const r = await readFolderFile(d.entry);
        d.disk = r.text;
        d.mtime = r.lastModified;
      }
      conflicts = conflicts.filter((x) => x !== d);
      paintFiles();
      paintBanner();
    });
    banner.append(text, reload, keep);
  };

  const save = async () => {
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
    if (!d.entry || d.text === null || !isDirty(d)) return;
    if (!folder || !(await requestFolderPermission(folder, 'readwrite'))) {
      say('Writing to the folder was not allowed', 'error');
      return;
    }
    try {
      // Changed on disk since it was read: ask before overwriting.
      const onDisk = await d.entry.handle.getFile();
      if (onDisk.lastModified !== d.mtime && (await onDisk.text()) !== d.disk) {
        if (!conflicts.includes(d)) conflicts.unshift(d);
        paintBanner();
        say(`${d.name} changed on disk: choose Use disk or Keep mine, then save`, 'error');
        return;
      }
      const text = d.text;
      const r = await writeFolderFile(d.entry, text);
      d.disk = text;
      d.mtime = r.lastModified;
      d.entry.lastModified = r.lastModified;
      d.entry.size = r.size;
      say(`Saved ${d.name}`, 'ok');
      paintFiles();
    } catch (err) {
      say(`Couldn’t save: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  /* ================= editing → tools → preview ================= */

  let editTimer = 0;
  const onEdit = (value: string) => {
    const d = current;
    if (!d) return;
    const wasDirty = isDirty(d);
    d.text = value;
    if (d.kind === 'upload') persistUpload(d);
    if (wasDirty !== isDirty(d)) paintFiles();
    process(EDIT_DELAY);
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
    saveSettings(settings);
    paintTools();
    process(0);
  };

  /** All on → all off; otherwise (some or none on) → all on. */
  const toggleAllTools = () => {
    const allOn = TOOLS.every((t) => settings.tools[t.id]);
    TOOLS.forEach((t) => (settings.tools[t.id] = !allOn));
    saveSettings(settings);
    paintTools();
    process(0);
  };

  /* ================= painting ================= */

  const paintCodeHead = () => {
    modeSeg.querySelectorAll<HTMLElement>('[data-mode]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === code.getMode())));
    wrapBtn.setAttribute('aria-pressed', String(prefs.wrap));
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

  const paintStatus = () => {
    const r = run();
    const v = variantOf(settings.current)!;
    clientStat.textContent = settings.view === 'one' ? `${v.name} · ${v.width}px` : `${shownIds().length} clients`;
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
    caseStep.hidden = !(current && caseShown());
    if (!caseStep.hidden && dataSet && data) {
      const c = dataSet.cases[data.active];
      caseLabel.textContent = c.label;
      caseLabel.title = `Previewing ${c.label} (${data.active + 1} of ${dataSet.cases.length}) from ${dataSet.name}`;
      preview().error ? (caseLabel.dataset.level = 'error') : delete caseLabel.dataset.level;
    }
    const sum = currentSummary();
    const n = sum?.issues ?? 0;
    problemsStat.hidden = !n;
    problemsStat.innerHTML = `${uiIcon('alert')}<span>${n}</span>`;
  };

  const paintAll = () => {
    paintTop();
    paintCodeHead();
    paintTools();
    paintData();
    paintStatus();
    paintCenterBar();
    paintClients();
  };

  /* ================= clients ================= */

  const shownIds = () => {
    const ids = settings.shown.filter((id) => variantOf(id));
    return ids.length ? ids : DEFAULT_SHOWN;
  };
  const outHash = () => preview().hash;
  const keyFor = (clientId: string) => (current ? renderCacheKey(viewId(current), outHash(), clientId, settings.dark) : '');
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
    saveSettings(settings);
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
    saveSettings(settings);
    paintClients();
    paintStatus();
    renderPreview();
  };

  const setView = (view: 'one' | 'all') => {
    if (settings.view === view) return;
    settings.view = view;
    saveSettings(settings);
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
  };

  /** The stage's width inside its padding (which makes room for the Clients card when it is open). */
  const stageWidth = () => {
    const cs = getComputedStyle(stage);
    return stage.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  };
  /** One client's scale: the chosen zoom, or fitted to the stage. */
  const oneScale = (w: number) => prefs.zoom ?? fitScale(w, stageWidth());
  const shownWidth = () => variantOf(settings.current)?.width || 600;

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
    savePrefs(prefs);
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
    zoomSaveTimer = window.setTimeout(() => savePrefs(prefs), 300);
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
    const w = Number(slot.dataset.width) || 600;
    const sheet = slot.querySelector('.mjcp-sheet') as HTMLElement | null;
    const layer = slot.querySelector('.mjcp-layer:not(.is-pending)') as HTMLElement | null;
    if (!sheet) return;
    const s = oneScale(w);
    sheet.style.width = `${Math.round(w * s)}px`;
    hookPinch(slot);
    const frame = layer?.querySelector('iframe:not([data-baseline]), img') as HTMLElement | null;
    if (!layer || !frame) return;
    layer.style.transform = s === 1 ? '' : `scale(${s})`;
    sheet.style.height = `${Math.round(frame.offsetHeight * s)}px`;
  };
  const fitVisible = () => {
    const slot = (Array.from(slotsHost.children) as HTMLElement[]).find((c) => !c.hidden);
    slot && fitSlot(slot);
    if (slot?.dataset.kind) stage.dataset.view = slot.dataset.kind;
    paintZoom();
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitVisible()) : null;
  ro?.observe(stage);

  const oneSlot = (v: ClientVariant) => {
    const slot = h('div', `${CLS}-slot`);
    slot.dataset.kind = 'one';
    slot.dataset.width = String(v.width);
    const sheet = h('div', 'mjcp-sheet');
    sheet.style.width = `${Math.round(v.width * oneScale(v.width))}px`;
    slot.append(sheet);
    slot.hidden = true;
    slotsHost.append(slot);
    return { slot, sheet };
  };

  /** Draw an emulated client into a new layer of `sheet`. */
  const drawInto = async (sheet: HTMLElement, html: string, v: ClientVariant, dark: boolean, stale: () => boolean): Promise<Drawn | null> => {
    const m = await getModels();
    if (stale()) return null;
    const layer = h('div', 'mjcp-layer is-pending');
    layer.style.width = `${v.width}px`;
    sheet.append(layer);
    const drawn = await drawEmail(m, layer, html, v, dark, stale);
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
    const html = previewHtml();
    const hash = outHash();
    const fid = viewId(d);
    const key = renderCacheKey(fid, hash, v.id, settings.dark);
    const base = `${d.id}|${v.id}|${settings.dark}`;
    if (fresh) {
      cache.delete(key);
      summaries.delete(key);
    }
    const hit = cache.get(key);
    if (hit && hit.kind === 'emulated') {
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
    const job = drawInto(sheet, resolveAssets(html, editor), v, dark, stale)
      .then((drawn) => {
        sheet.querySelector(`.${CLS}-busy-card`)?.remove();
        if (!drawn) {
          slot.remove();
          return null;
        }
        const sum = summarize(drawn.findings);
        const entry = { kind: 'emulated' as const, key, fileId: fid, clientId: v.id, dark, slot, frame: drawn.frame, findings: drawn.findings, summary: sum, usedAt: 0 };
        cache.set(entry);
        // Older content of this file (and case) is no longer needed.
        cache.invalidateFile(fid, hash);
        setSummary(key, sum, drawn.findings);
        // Shown only if it is still what's asked for; otherwise it waits in the cache.
        if (current === d && settings.view === 'one' && settings.current === v.id && settings.dark === dark && outHash() === hash) showSlot(slot);
        else if (slot.hidden === false) fitSlot(slot);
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

  const startReal = (d: Doc, v: ClientVariant, real: { mode: RealMode; backend: RealBackend }, fresh: boolean, onShown: (slot: HTMLElement) => void) => {
    const dark = settings.dark;
    const k = realKey(viewId(d), v.id, dark);
    const html = previewHtml();
    const hash = outHash();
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
      const r = await requestRealOutlook(await htmlPayload(html), { mode: real.mode, backend: real.backend, width: v.width, dark, fresh }, ac?.signal);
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
      });
    return slot;
  };

  const renderOneReal = (d: Doc, v: ClientVariant, real: { mode: RealMode; backend: RealBackend }, fresh: boolean) => {
    const k = realKey(viewId(d), v.id, settings.dark);
    const have = reals.get(k);
    if (have && !fresh) {
      showSlot(have.slot);
      paintCenterBar();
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
    const preview = resolveAssets(html, editor);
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
          if (have && !fresh) {
            copy(have.render);
            showSum(realState(v.id)?.summary || realSums.get(k)!);
            return;
          }
          showSum(rendering(real.mode));
          await new Promise<void>((resolve) => {
            startReal(d, v, real, fresh, () => resolve());
            const iv = window.setInterval(() => !realBusy.has(k) && (clearInterval(iv), resolve()), 400);
          });
          const now = reals.get(k);
          now && !stale() && copy(now.render);
          const sum = realSums.get(k);
          sum && showSum(sum);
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
    empty.append(h('h2', '', docs.length ? 'Pick a file' : 'Open some email HTML'));
    const acts = h('div', `${CLS}-empty-acts`);
    if (supportsFolderPicker()) acts.append(btn(`${CLS}-btn ${CLS}-btn-primary`, `${uiIcon('folder')}<span>Open folder</span>`, 'Open a folder: edit it here or in VS Code, Sync pulls changes, Save writes back', () => openFolder()));
    acts.append(
      btn(`${CLS}-btn ${CLS}-btn-subtle`, `${uiIcon('upload')}<span>Add files</span>`, '.html, .htm or .vm (or drop them anywhere here)', () => fileInput.click()),
      btn(`${CLS}-btn ${CLS}-btn-subtle`, `${uiIcon('plus')}<span>New</span>`, 'New file: paste or type HTML', () => newFile()),
      btn(`${CLS}-btn`, `${uiIcon('code')}<span>Example</span>`, 'A small email with something for every tool to change, Velocity included', () => addFiles([new File([EXAMPLE_EMAIL], EXAMPLE_NAME, { type: 'text/html' })])),
    );
    empty.append(acts);
  };

  const renderPreview = (fresh = false) => {
    if (data && dataSet && !data.prelude.trim() && missingNow().length) return addMissing();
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
    const html = previewHtml();
    const res = await postSend({ to, subject: titleOf(html, d.name), html, text: plainText(html) });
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
    } else if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && k === 'p') {
      ev.preventDefault();
      ev.stopPropagation();
      quickBg.hidden ? openQuick() : closeQuick();
    } else if (ev.key === 'Escape') {
      if (!quickBg.hidden) closeQuick();
      else if (!sendBg.hidden) setSendPop(false);
      else if (!dvBg.hidden) setDerived(false);
      else if (!pxBg.hidden) setPaste(false);
      else if (!findingsPop.hidden) closeFindings();
      else return;
      ev.preventDefault();
      ev.stopPropagation();
    }
  };
  document.addEventListener('keydown', onKey, true);

  // ⌘V with nothing to type into: XML loads as data.
  const onPaste = (ev: ClipboardEvent) => {
    const t = ev.target as HTMLElement | null;
    if (!pxBg.hidden || !sendBg.hidden || !dvBg.hidden) return;
    if (t?.closest?.('input, textarea, [contenteditable=""], [contenteditable="true"], .monaco-editor')) return;
    const text = ev.clipboardData?.getData('text/plain')?.trim() || '';
    if (!/^(<\?xml|This XML file)/.test(text) && !(text.startsWith('<') && !/^<(!doctype|html)\b/i.test(text) && /<!\[CDATA\[|<\/\w+>\s*$/.test(text))) return;
    ev.preventDefault();
    try {
      loadXmlText(text, pastedName(text));
    } catch (err) {
      say(err instanceof Error ? err.message : 'Couldn’t read that XML', 'error');
    }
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
    xml && loadXml(xml);
    const rest = files.filter((f) => !isXmlFile(f));
    if (rest.length || !xml) addFiles(rest);
  };
  window.addEventListener('dragenter', onDragOver);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);

  const onUnload = (ev: BeforeUnloadEvent) => {
    if (docs.some(isDirty)) {
      ev.preventDefault();
      ev.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', onUnload);

  const close = () => {
    if (closed) return;
    const dirty = docs.filter(isDirty);
    if (dirty.length && !window.confirm(`${plural(dirty.length, 'file')} ${dirty.length === 1 ? 'has' : 'have'} unsaved edits (${dirty.map((d) => d.name).slice(0, 3).join(', ')}). Close anyway?`)) return;
    closed = true;
    clearTimeout(editTimer);
    clearTimeout(uploadTimer);
    clearTimeout(msgTimer);
    clearTimeout(dragTimer);
    clearTimeout(dvTimer);
    clearInterval(poll);
    runner.dispose();
    ro?.disconnect();
    realBusy.forEach((ac) => ac?.abort());
    reals.forEach((r) => URL.revokeObjectURL(r.render.url));
    cache.clear();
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

  /* ================= start ================= */

  paintLayout();
  paintWorker();
  paintAll();
  renderPreview();
  wants('worker') && checkWorker();

  (async () => {
    const list = await loadFiles();
    if (closed) return;
    // Oldest first, as they were added.
    const ids = new Set(docs.map((d) => d.id));
    docs = [...docs, ...list.reverse().filter((f) => !ids.has(f.id)).map(uploadDoc)];
    const saved = supportsFolderPicker() ? await loadSavedFolderHandle() : null;
    if (closed) return;
    if (saved && !folder) {
      if ((await queryFolderPermission(saved, 'readwrite')) === 'granted' || (await queryFolderPermission(saved, 'read')) === 'granted') {
        await connect(saved);
        return;
      }
      pendingFolder = saved;
    }
    if (current) paintFiles();
    else select(docs.find((d) => d.id === prefs.last) || docs[0] || null);
  })();

  return {
    close,
    addFiles,
    output,
    previewHtml,
    loadData: loadXml,
    pasteData: (text: string) => {
      setPaste(true);
      pxText.value = text;
      loadPasted();
    },
    setMode: (m) => code.setMode(m),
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
