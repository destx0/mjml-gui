/**
 * Shared types, constants, persistence helpers, and small DOM builders for Studio.
 */
import { CLIENT_VARIANTS, ClientVariant } from '../../clientPreview/clients';
import { Findings } from '../../clientPreview/draw';
import { RealBackend, RealMode } from '../../clientPreview/realOutlook';
import { esc, plural } from '../../core/dom';
import { type RailEdge, appPreferences } from '../../settings/preferences';
import { CodePaneMode } from '../../codeEditor/codePaneMode';
import { FolderFileEntry } from '../folderSync';
import { CidMap } from '../imageLibrary';
import { SummaryInfo } from '../renderCache';
import { HtmlFile } from '../store';

export const CLS = 'mhw';
/** Gmail clips messages over this (configurable in Settings). */
export const clipBytes = () => appPreferences.get().studioClipWarningKb * 1024;
/** Show all: every client at one scale, so widths compare honestly. */
export const GRID_SCALE = 0.3;
/** Zoom steps for one client, and for the All thumbnails (GRID_SCALE is their default). */
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2];
export const GRID_STEPS = [0.2, 0.25, GRID_SCALE, 0.4, 0.5, 0.67, 0.75, 1];
export const GRID_CONCURRENCY = 2;

/** A modest computer (thin-and-light laptop): fewer live previews kept, a longer pause before redrawing. */
export const LOW_POWER = (() => {
  const nav = (typeof navigator !== 'undefined' ? navigator : {}) as Navigator & { deviceMemory?: number };
  return (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 4;
})();

/** Typing → tools → preview. */
export const EDIT_DELAY = LOW_POWER ? 450 : 350;
/** Big files take longer through the tools: wait a little longer for typing to pause. */
export const editDelay = (length: number) => (length > 120_000 ? EDIT_DELAY + 350 : length > 50_000 ? EDIT_DELAY + 150 : EDIT_DELAY);
/** While a real render is wanted, its backend's status is asked again this often. */
export const WORKER_POLL_MS = 15e3;
export const PREFS_KEY = 'mahmail.studio';

/** Classic Outlook here: the emulator, and real renders by the Windows worker (Word, and Outlook itself). */
export const REAL_IDS: Record<string, { mode: RealMode; backend: RealBackend }> = {
  'outlook.word': { mode: 'word', backend: 'worker' },
  'outlook.real': { mode: 'outlook', backend: 'worker' },
};

export const VARIANTS: ClientVariant[] = CLIENT_VARIANTS.flatMap((v) =>
  v.id !== 'outlook'
    ? [v]
    : [
        { ...v, name: 'Classic Outlook (emulated)', short: 'Classic (emulated)' },
        { ...v, dark: false, id: 'outlook.word', name: 'Classic Outlook (Windows · Word)', short: 'Classic (Windows · Word)' },
        { ...v, dark: false, id: 'outlook.real', name: 'Classic Outlook (Windows · Outlook)', short: 'Classic (Windows · Outlook)' },
      ],
);

export const variantOf = (id: string) => VARIANTS.find((v) => v.id === id);
export const DEFAULT_SHOWN = VARIANTS.filter((v) => !REAL_IDS[v.id]).map((v) => v.id);
export const variantTitle = (v: ClientVariant) =>
  REAL_IDS[v.id]
    ? `${v.name}, ${v.width}px · drawn by ${REAL_IDS[v.id].mode === 'word' ? 'Word' : 'Classic Outlook'} on this Windows PC (mahMail worker). Rendered when picked or on Re-render, not on every edit.`
    : `${v.name}, ${v.width}px${v.dark ? (v.simulated ? ' · dark mode simulated' : ' · dark mode modeled') : ''}`;

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const DRAWING: SummaryInfo = {
  level: 'busy',
  changes: 0,
  issues: 0,
  html: 'Drawing…',
  text: 'Drawing…',
  title: 'Drawing the email as this client shows it',
};
export const failed = (error: string): SummaryInfo => ({
  level: 'error',
  changes: 0,
  issues: 0,
  html: 'Couldn’t draw',
  text: 'Couldn’t draw',
  title: error,
});
export const rendering = (mode: RealMode): SummaryInfo => {
  const text = `Rendering in ${mode === 'word' ? 'Word' : 'Outlook'}…`;
  return { ...DRAWING, html: text, text, title: 'The mahMail worker on this PC is drawing the email' };
};

export function summarize(f: Findings): SummaryInfo {
  if (f.ready === 'error') return failed(f.error || 'The preview failed');
  const changes = f.removed.reduce((n, r) => n + r.count, 0);
  const issues = f.diagnostics.length;
  const parts = [changes ? plural(changes, 'change') : 'No changes'];
  issues && parts.push(plural(issues, 'problem'));
  const lines = [
    ...f.diagnostics.map((x) => x.message),
    ...f.removed.map((r) => `${r.what.replace(/[-_]/g, ' ')}${r.count > 1 ? ` ×${r.count}` : ''}`),
  ];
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

export interface Doc {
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
  /** …and its rev then, where the app's server has the folder. */
  rev?: string;
}
export const isDirty = (d: Doc) => d.kind === 'folder' && d.text !== null && d.text !== d.disk;

/* ---------- layout prefs ---------- */

export const DRAWER_VIEWS = ['files', 'outline', 'search', 'changes', 'graph'] as const;
export type DrawerView = (typeof DRAWER_VIEWS)[number];
/** The edges the drawer's rail of icons can be on. */
export const DRAWER_RAILS: readonly RailEdge[] = ['left', 'right', 'top', 'bottom'];

/** What the X-ray draws on the preview. */
export const XRAY_LAYERS = [
  { id: 'distances', label: 'Distances', title: 'The space around and between things: padding green, margins orange, spacers and room left over blue' },
  { id: 'edges', label: 'To the edges', title: 'From each thing to the left and right side of the whole email: all the padding around it added up' },
  { id: 'sizes', label: 'Sizes', title: 'Width × height' },
  { id: 'fonts', label: 'Fonts', title: 'Font size / line height, the font and its weight' },
  { id: 'colours', label: 'Colours', title: 'Text, background and border colours' },
  { id: 'corners', label: 'Corners', title: 'How round the corners are' },
] as const;
export type XrayLayer = (typeof XRAY_LAYERS)[number]['id'];
/** Measured in the email itself: no labels beside it. */
export const isDistance = (id: XrayLayer) => id === 'distances' || id === 'edges';
/** All at once, the distances alone, or every property without them. */
export const XRAY_SETS = {
  all: XRAY_LAYERS.map((l) => l.id),
  distances: ['distances', 'edges'],
  properties: XRAY_LAYERS.map((l) => l.id).filter((id) => !isDistance(id)),
} satisfies Record<string, XrayLayer[]>;
export type XraySet = keyof typeof XRAY_SETS;
/** Which of the sets these layers are; '' for a choice of your own. */
export const xraySetOf = (layers: readonly XrayLayer[]): XraySet | '' =>
  (Object.keys(XRAY_SETS) as XraySet[]).find((s) => XRAY_SETS[s].length === layers.length && XRAY_SETS[s].every((l) => layers.includes(l))) ?? '';

export interface Prefs {
  mode: CodePaneMode;
  wrap: boolean;
  drawer: boolean;
  drawerSplit: boolean;
  left: boolean;
  /** The code has the whole page, the preview is hidden. */
  codeFull: boolean;
  right: boolean;
  leftW: number;
  drawerW: number;
  splitW: number;
  toolsOpen: boolean;
  dataOpen: boolean;
  zoom: number | null;
  gridZoom: number;
  last: string;
  inspectorOpen: boolean;
  inspectorH: number;
  drawerView: DrawerView;
  drawerRail: RailEdge;
  /** The inboxes and tools: a panel at the preview's right, or a card over it. */
  clientsPlace: 'float' | 'right';
  /** The panel's width. */
  clientsW: number;
  scrollSync: boolean;
  widthRuler: boolean;
  xray: boolean;
  xrayOpen: boolean;
  xrayLayers: XrayLayer[];
}

/** The panes when nothing was resized, px: the files, the code beside the preview, the code in Split, and the docked inboxes. */
export const PANE_WIDTHS = { drawer: 236, left: 560, split: 900, clients: 264 };

/** 2: the inboxes are docked unless undocked. Before it, everybody had 'float' saved, chosen or not. 3: the X-ray has its distances to the edges. */
const PREFS_VERSION = 3;

/** At least one, in their own order. */
const xrayLayersFrom = (saved: unknown, v: number): XrayLayer[] => {
  const on = Array.isArray(saved) ? XRAY_SETS.all.filter((l) => saved.includes(l) || (v < 3 && l === 'edges' && saved.includes('distances'))) : [];
  return on.length ? on : XRAY_SETS.all.slice();
};

export function loadPrefs(): Prefs {
  let s: Partial<Prefs> & { v?: number } = {};
  try {
    s = JSON.parse(globalThis.localStorage?.getItem(PREFS_KEY) || '{}') || {};
  } catch {
    s = {};
  }
  const num = (v: unknown, d: number, lo: number, hi: number) =>
    typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  return {
    mode: s.mode === 'output' || s.mode === 'split' ? s.mode : 'input',
    wrap: s.wrap !== false,
    drawer: s.drawer !== false,
    drawerSplit: s.drawerSplit === true,
    left: s.left !== false,
    codeFull: s.codeFull === true && s.left !== false,
    right: s.right !== false,
    leftW: num(s.leftW, PANE_WIDTHS.left, 320, 1400),
    drawerW: num(s.drawerW, PANE_WIDTHS.drawer, 160, 520),
    splitW: num(s.splitW, PANE_WIDTHS.split, 480, 1800),
    toolsOpen: s.toolsOpen !== false,
    dataOpen: s.dataOpen !== false,
    zoom: typeof s.zoom === 'number' && s.zoom >= ZOOM_STEPS[0] && s.zoom <= ZOOM_STEPS[ZOOM_STEPS.length - 1] ? s.zoom : null,
    gridZoom:
      typeof s.gridZoom === 'number' && s.gridZoom >= GRID_STEPS[0] && s.gridZoom <= GRID_STEPS[GRID_STEPS.length - 1]
        ? s.gridZoom
        : GRID_SCALE,
    last: typeof s.last === 'string' ? s.last : '',
    inspectorOpen: s.inspectorOpen === true,
    inspectorH: num(s.inspectorH, 320, 160, 1400),
    drawerView: DRAWER_VIEWS.find((v) => v === s.drawerView) ?? 'files',
    drawerRail: DRAWER_RAILS.find((e) => e === s.drawerRail) ?? 'left',
    clientsPlace: s.clientsPlace === 'float' && (s.v ?? 0) >= 2 ? 'float' : 'right',
    clientsW: num(s.clientsW, PANE_WIDTHS.clients, 220, 420),
    scrollSync: s.scrollSync !== false,
    widthRuler: s.widthRuler !== false,
    xray: s.xray === true,
    // Before it could fold, it was open while it was on.
    xrayOpen: typeof s.xrayOpen === 'boolean' ? s.xrayOpen : s.xray === true,
    xrayLayers: xrayLayersFrom(s.xrayLayers, s.v ?? 0),
  };
}

export const savePrefs = (p: Prefs) => {
  try {
    globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify({ ...p, v: PREFS_VERSION }));
  } catch {
    // private mode
  }
};

/* ---------- test data, per email (an XML file; see dataSet.ts, studioTree.ts) ---------- */

export const DATA_KEY = 'mahmail.studio.data';

export interface DocData {
  xmlName: string;
  xml: string;
  prelude: string;
  active: number;
  on: boolean;
  dataDir?: string;
  xmlMtime?: number;
  derivedMtime?: number;
  autoSaveCases?: boolean;
}

export function loadAllData(lastDocId: string): Record<string, DocData> {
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

export const saveAllData = (all: Record<string, DocData>) => {
  try {
    globalThis.localStorage?.setItem(DATA_KEY, JSON.stringify({ byDoc: all }));
  } catch {
    // private mode, or too big: kept for this session only
  }
};

/** A file name for pasted XML: its type ("APS-B001B.xml"), else its root tag. */
export const xmlNameFor = (text: string) =>
  `${/\btype="([^"/\\]{1,60})"/.exec(text)?.[1] || /<([A-Za-z_][\w.-]*)[\s>]/.exec(text.replace(/<\?[\s\S]*?\?>/, ''))?.[1] || 'test-data'}.xml`;
export const DEFAULT_XML = 'test-data.xml';
export const isXmlFile = (f: { name: string; type?: string }) => /\.xml$/i.test(f.name) || /[/+]xml$/.test(f.type || '');

// Control characters can't be in a file name: they go too.
// eslint-disable-next-line no-control-regex
export const safeName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').trim() || 'email';

export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

export const btn = (cls: string, html: string, title: string, onClick?: (ev: MouseEvent) => void): HTMLButtonElement => {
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
  addFiles: (files: File[]) => Promise<void>;
  output: () => string;
  previewHtml: () => string;
  loadData: (file: File) => Promise<void>;
  pasteData: (text: string) => void;
  treePaths: () => string[];
  openPath: (path: string) => void;
  /** Opens a file by id (once it is listed), at a line. */
  openDoc: (id: string, line?: number) => Promise<boolean>;
  activePath: () => string | null;
  pane: () => 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  setMode: (mode: CodePaneMode) => void;
  addImages: (files: File[]) => Promise<void>;
  message: () => Promise<{ html: string; inline: Array<{ cid: string; filename: string; contentType: string; data: string }> }>;
  connectFolder: (handle: FileSystemDirectoryHandle) => Promise<void>;
  createEmail: (name: string, content?: string) => Promise<void>;
  setCode: (text: string) => void;
  saveCasesToDisk: () => Promise<number>;
  setCidMap: (map: CidMap) => Promise<void>;
  setAutoSaveCases: (on: boolean) => Promise<void>;
  flushSaves: () => Promise<void>;
  /** Hide/inert or reveal this Studio instance inside the multi-view pool. */
  setVisible?: (visible: boolean) => void;
  /** Snapshot of the open folder/document and dirty flag for tab labels. */
  /** Goes to those words in the code (of the file `id`, opened first). */
  showWords?: (quote: string, id?: string) => Promise<'yes' | 'no' | 'gone'>;
  getViewState?: () => { folder?: string; doc?: string; dirty: boolean };
}

export interface StudioOptions {
  /** Code pane mode to open in (/minify opens Split). */
  mode?: CodePaneMode;
  /** Multi-view id when hosted inside the Studio pool. */
  viewId?: string;
  /** Active-instance gate: inactive pooled Studio instances ignore global shortcuts/paste/drop. */
  isActive?: () => boolean;
}
