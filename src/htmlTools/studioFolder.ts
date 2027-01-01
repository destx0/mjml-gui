/**
 * Local folder persistence for mahMail Studio over the browser's File System
 * Access API (`FileSystemDirectoryHandle`).
 *
 * On-disk layout inside the opened folder:
 *
 *   <root>/
 *     studio.json                 settings, layout, active file, per-email state
 *     images/
 *       cid-map.json              optional { "imageId": "actual-file.png" } map
 *       logo.png                  images added/dropped into Studio
 *     bad-bps/                    one folder per email
 *       bad-bps.vm.html           template (.vm, .html, .vm.html)
 *       APS-B001B.xml             attached/pasted XML test data
 *       derived.vm                Velocity #set derived values
 *       cases/                    optional rendered outputs (.eml + .html)
 *         APS-B001-Case1.html
 *         APS-B001-Case1.eml
 *
 * Everything degrades cleanly when files don't exist yet (e.g. a brand-new
 * folder or a git repo opened for the first time): XML and derived.vm files
 * sitting beside a template are auto-discovered even without `studio.json`.
 */
import { Pin, parsePins } from '../codeEditor/pins';
import { daemonDir } from '../workspace/daemonFs';
import * as fsa from '../workspace/fsa';
import { CodePaneMode } from '../codeEditor/codePaneMode';
import { FolderFileEntry, folderFileId } from './folderSync';
import { CID_MAP_PATH, CidMap, IMAGES_FOLDER, parseCidMap } from './imageLibrary';
import { PageSettings } from './store';
import { DERIVED_NAME, stemOf } from './studioTree';
import { CharOptions, DEFAULT_CHARS, DEFAULT_TOOLS, ToolState } from './toolsInfo';

export const STUDIO_CONFIG_FILE = 'studio.json';
export const STUDIO_CONFIG_VERSION = 1;
export const CASES_DIR = 'cases';

const BAD_KEY = /^(__proto__|constructor|prototype)$/;
const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

export interface FolderEmailState {
  /** Subfolder relative to root holding this email's XML, derived.vm, and cases/. */
  dataDir?: string;
  /** XML file name inside `dataDir` (e.g. `APS-B001B.xml`). */
  xmlFile?: string;
  /** Active case index. */
  active?: number;
  /** Preview with test data enabled. */
  on?: boolean;
  /** Auto-save rendered cases (.eml + .html) into `<dataDir>/cases/`. */
  autoSaveCases?: boolean;
  /** Pinned lines (Ctrl+Alt+B), each with its text to find it again after outside edits. */
  bookmarks?: Pin[];
}

export interface StudioFolderPrefs {
  mode?: CodePaneMode;
  wrap?: boolean;
  drawer?: boolean;
  drawerSplit?: boolean;
  left?: boolean;
  right?: boolean;
  leftW?: number;
  drawerW?: number;
  splitW?: number;
  toolsOpen?: boolean;
  zoom?: number | null;
  gridZoom?: number;
  /** Relative POSIX path of the last open email (e.g. `bad-bps/bad-bps.vm.html`). */
  lastPath?: string;
  pane?: 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
}

export interface StudioFolderSettings {
  tools?: Partial<ToolState>;
  chars?: Partial<CharOptions>;
  view?: 'one' | 'all';
  current?: string;
  shown?: string[];
  dark?: boolean;
}

export interface StudioFolderConfig {
  version: 1;
  settings?: StudioFolderSettings;
  prefs?: StudioFolderPrefs;
  /** Keyed by template relative POSIX path (e.g. `bad-bps/bad-bps.vm.html`). */
  emails?: Record<string, FolderEmailState>;
}

export interface DiskEmailData {
  dataDir: string;
  xmlName: string;
  xml: string;
  xmlMtime: number;
  prelude: string;
  derivedMtime: number;
  active: number;
  on: boolean;
  autoSaveCases: boolean;
}

export interface DiskFileMeta {
  exists: boolean;
  mtime: number;
  size: number;
  text: string;
}

/* ---------- path & name helpers ---------- */

// Control characters and Windows-forbidden characters are stripped from filenames.
// eslint-disable-next-line no-control-regex
export const safeSegment = (name: string, fallback = 'untitled') => name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').replace(/^\.+$/, '').trim() || fallback;

export const joinRel = (...parts: string[]) => parts.flatMap((p) => p.split('/').filter((s) => s && s !== '.')).join('/');

/** Normalize a new email filename (adds `.vm` if no `.html`/`.htm`/`.vm` extension was typed). */
export function normalizeEmailFilename(raw: string, defaultExt = '.vm'): string {
  const cleaned = safeSegment(raw.replace(/^.*[/\\]/, ''), 'untitled');
  if (/\.(html?|vm)$/i.test(cleaned)) return cleaned;
  return `${cleaned}${defaultExt}`;
}

/** Stat + read a single text file inside `root` without throwing on ENOENT. */
export async function readDiskText(root: FileSystemDirectoryHandle, relPath: string): Promise<DiskFileMeta> {
  const own = daemonDir(root);
  if (own) {
    const [f] = await own.disk.readTexts([relPath]);
    if (f.text !== undefined) return { exists: true, mtime: f.mtime, size: f.size, text: f.text };
    if (f.code === 'ENOENT') return { exists: false, mtime: 0, size: 0, text: '' };
    throw Object.assign(new Error(`${relPath} can’t be read`), { code: f.code });
  }
  try {
    const fh = await fsa.getFile(root, relPath, false);
    const file = await fh.getFile();
    const text = await file.text();
    return { exists: true, mtime: file.lastModified || 0, size: file.size || text.length, text };
  } catch (err: any) {
    if (err?.code === 'ENOENT' || err?.name === 'NotFoundError') return { exists: false, mtime: 0, size: 0, text: '' };
    throw err;
  }
}

/** Stat metadata only (without reading content). */
export async function statDiskFile(root: FileSystemDirectoryHandle, relPath: string): Promise<{ exists: boolean; mtime: number; size: number }> {
  const own = daemonDir(root);
  if (own) {
    const [f] = await own.disk.stat([relPath]);
    return f?.kind === 'file' ? { exists: true, mtime: f.mtime, size: f.size } : { exists: false, mtime: 0, size: 0 };
  }
  try {
    const fh = await fsa.getFile(root, relPath, false);
    const file = await fh.getFile();
    return { exists: true, mtime: file.lastModified || 0, size: file.size || 0 };
  } catch (err: any) {
    if (err?.code === 'ENOENT' || err?.name === 'NotFoundError') return { exists: false, mtime: 0, size: 0 };
    throw err;
  }
}

/** The times of several files at once (0: not there): one call, where the server has them. */
export async function diskTimes(root: FileSystemDirectoryHandle, paths: string[]): Promise<Map<string, number>> {
  const own = daemonDir(root);
  const found = own ? (await own.disk.stat(paths)).map((f) => (f?.kind === 'file' ? f.mtime : 0)) : await Promise.all(paths.map(async (p) => (await statDiskFile(root, p)).mtime));
  return new Map(paths.map((p, i) => [p, found[i]]));
}

/** Write text to `relPath` (creating parent directories) and return updated mtime/size. */
export async function writeDiskText(root: FileSystemDirectoryHandle, relPath: string, content: string): Promise<{ mtime: number; size: number; rev?: string; handle: FileSystemFileHandle }> {
  const own = daemonDir(root);
  if (own) {
    const done = await own.disk.write(relPath, content);
    return { mtime: done.mtime, size: done.size, rev: done.rev, handle: own.file(relPath) };
  }
  const fh = await fsa.getFile(root, relPath, true);
  const writable = await (fh as any).createWritable();
  try {
    await writable.write(content);
  } catch (err) {
    await writable.abort?.().catch?.(() => {});
    throw err;
  }
  await writable.close();
  const file = await fh.getFile();
  return { mtime: file.lastModified || Date.now(), size: file.size || content.length, handle: fh };
}

/* ---------- studio.json ---------- */

const pickBooleans = <T extends object>(stored: unknown, known: T): Partial<T> =>
  stored && typeof stored === 'object' ? (Object.fromEntries(Object.entries(stored).filter(([k, v]) => k in known && typeof v === 'boolean')) as Partial<T>) : {};

export function compactSettingsForConfig(s: PageSettings): StudioFolderSettings {
  const tools = Object.fromEntries(Object.entries(s.tools).filter(([id, on]) => DEFAULT_TOOLS[id as keyof ToolState] !== on)) as Partial<ToolState>;
  const chars = Object.fromEntries(Object.entries(s.chars || {}).filter(([id, on]) => DEFAULT_CHARS[id as keyof CharOptions] !== on)) as Partial<CharOptions>;
  return {
    ...(Object.keys(tools).length ? { tools } : {}),
    ...(Object.keys(chars).length ? { chars } : {}),
    view: s.view,
    current: s.current,
    ...(s.shown.length ? { shown: s.shown } : {}),
    dark: !!s.dark,
  };
}

export function parseStudioConfig(text: string): StudioFolderConfig | null {
  try {
    const raw = JSON.parse(text);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out: StudioFolderConfig = { version: STUDIO_CONFIG_VERSION };
    if (raw.settings && typeof raw.settings === 'object') {
      const st = raw.settings;
      out.settings = {
        tools: pickBooleans(st.tools, DEFAULT_TOOLS),
        chars: pickBooleans(st.chars, DEFAULT_CHARS),
        ...(st.view === 'one' || st.view === 'all' ? { view: st.view } : {}),
        ...(typeof st.current === 'string' ? { current: st.current } : {}),
        ...(Array.isArray(st.shown) ? { shown: st.shown.filter((x: unknown) => typeof x === 'string') } : {}),
        ...(typeof st.dark === 'boolean' ? { dark: st.dark } : {}),
      };
    }
    if (raw.prefs && typeof raw.prefs === 'object') {
      const pr = raw.prefs;
      const p: StudioFolderPrefs = {};
      if (pr.mode === 'input' || pr.mode === 'output' || pr.mode === 'split') p.mode = pr.mode;
      if (typeof pr.wrap === 'boolean') p.wrap = pr.wrap;
      if (typeof pr.drawer === 'boolean') p.drawer = pr.drawer;
      if (typeof pr.drawerSplit === 'boolean') p.drawerSplit = pr.drawerSplit;
      if (typeof pr.left === 'boolean') p.left = pr.left;
      if (typeof pr.right === 'boolean') p.right = pr.right;
      if (typeof pr.leftW === 'number' && isFinite(pr.leftW)) p.leftW = pr.leftW;
      if (typeof pr.drawerW === 'number' && isFinite(pr.drawerW)) p.drawerW = pr.drawerW;
      if (typeof pr.splitW === 'number' && isFinite(pr.splitW)) p.splitW = pr.splitW;
      if (typeof pr.toolsOpen === 'boolean') p.toolsOpen = pr.toolsOpen;
      if (pr.zoom === null || (typeof pr.zoom === 'number' && isFinite(pr.zoom))) p.zoom = pr.zoom;
      if (typeof pr.gridZoom === 'number' && isFinite(pr.gridZoom)) p.gridZoom = pr.gridZoom;
      if (typeof pr.lastPath === 'string') p.lastPath = pr.lastPath;
      if (pr.pane === 'doc' || pr.pane === 'xml' || pr.pane === 'derived' || pr.pane === 'case' || pr.pane === 'cidmap') p.pane = pr.pane;
      out.prefs = p;
    }
    if (raw.emails && typeof raw.emails === 'object' && !Array.isArray(raw.emails)) {
      const emails: Record<string, FolderEmailState> = {};
      for (const [k, v] of Object.entries(raw.emails)) {
        if (!k || BAD_KEY.test(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
        const e = v as Record<string, unknown>;
        const state: FolderEmailState = {};
        if (typeof e.dataDir === 'string') state.dataDir = joinRel(e.dataDir);
        if (typeof e.xmlFile === 'string' && e.xmlFile.trim()) state.xmlFile = e.xmlFile.trim();
        if (typeof e.active === 'number' && isFinite(e.active)) state.active = Math.max(0, Math.floor(e.active));
        if (typeof e.on === 'boolean') state.on = e.on;
        if (typeof e.autoSaveCases === 'boolean') state.autoSaveCases = e.autoSaveCases;
        const pins = parsePins(e.bookmarks);
        if (pins.length) state.bookmarks = pins;
        emails[joinRel(k)] = state;
      }
      out.emails = emails;
    }
    return out;
  } catch {
    return null;
  }
}

export async function readStudioConfig(root: FileSystemDirectoryHandle): Promise<{ config: StudioFolderConfig | null; mtime: number }> {
  const file = await readDiskText(root, STUDIO_CONFIG_FILE);
  if (!file.exists) return { config: null, mtime: 0 };
  return { config: parseStudioConfig(file.text), mtime: file.mtime };
}

export async function writeStudioConfig(root: FileSystemDirectoryHandle, config: StudioFolderConfig): Promise<{ mtime: number }> {
  // Deterministic key order for clean git diffs.
  const emails = config.emails
    ? Object.fromEntries(
        Object.entries(config.emails)
          .filter(([k]) => !!k && !BAD_KEY.test(k))
          .sort(([a], [b]) => natural(a, b)),
      )
    : undefined;
  const normalized: StudioFolderConfig = {
    version: STUDIO_CONFIG_VERSION,
    ...(config.settings ? { settings: config.settings } : {}),
    ...(config.prefs ? { prefs: config.prefs } : {}),
    ...(emails && Object.keys(emails).length ? { emails } : {}),
  };
  const r = await writeDiskText(root, STUDIO_CONFIG_FILE, `${JSON.stringify(normalized, null, 2)}\n`);
  return { mtime: r.mtime };
}

/* ---------- email creation & import ---------- */

/**
 * Create a new email inside its own folder (`<stem>/<filename>`).
 * Picks `<stem>-2/<filename>` if `<stem>/<filename>` already exists.
 */
export async function createEmailInFolder(
  root: FileSystemDirectoryHandle,
  rawName: string,
  content = '',
  defaultExt = '.vm',
): Promise<FolderFileEntry> {
  const fileName = normalizeEmailFilename(rawName, defaultExt);
  const baseStem = safeSegment(stemOf(fileName), 'email');
  let dir = baseStem;
  for (let i = 2; ; i++) {
    const candidate = joinRel(dir, fileName);
    const kind = await fsa.exists(root, candidate);
    if (!kind) break;
    dir = `${baseStem}-${i}`;
  }
  const relPath = joinRel(dir, fileName);
  const written = await writeDiskText(root, relPath, content);
  return {
    id: folderFileId(relPath),
    path: relPath,
    name: fileName,
    dir,
    handle: written.handle,
    lastModified: written.mtime,
    size: written.size,
    rev: written.rev,
  };
}

/**
 * Import an added/dropped email file into the opened folder.
 * If an email with the same filename already sits at `<stem>/<filename>` (or at root),
 * replaces it in place; otherwise creates `<stem>/<filename>`.
 */
export async function importEmailToFolder(
  root: FileSystemDirectoryHandle,
  rawName: string,
  content: string,
  existing: readonly FolderFileEntry[],
): Promise<{ entry: FolderFileEntry; replaced: boolean }> {
  const fileName = safeSegment(rawName.replace(/^.*[/\\]/, ''), 'email.html');
  const baseStem = safeSegment(stemOf(fileName), 'email');
  const expected = joinRel(baseStem, fileName);
  const match =
    existing.find((e) => e.path.toLowerCase() === expected.toLowerCase()) ||
    existing.find((e) => !e.dir && e.name.toLowerCase() === fileName.toLowerCase());
  const relPath = match ? match.path : expected;
  const dir = match ? match.dir : baseStem;
  const name = match ? match.name : fileName;
  const written = await writeDiskText(root, relPath, content);
  return {
    replaced: !!match,
    entry: {
      id: folderFileId(relPath),
      path: relPath,
      name,
      dir,
      handle: written.handle,
      lastModified: written.mtime,
      size: written.size,
      rev: written.rev,
    },
  };
}

/** Remove a template file (and its dedicated folder if no other templates live there). */
export async function deleteEmailFromFolder(
  root: FileSystemDirectoryHandle,
  entry: FolderFileEntry,
  allEntries: readonly FolderFileEntry[],
  dataDir?: string,
): Promise<void> {
  const siblings = allEntries.filter((e) => e.id !== entry.id && e.dir === entry.dir);
  if (entry.dir && siblings.length === 0 && (!dataDir || dataDir === entry.dir)) {
    await fsa.remove(root, entry.dir, true);
    return;
  }
  await fsa.remove(root, entry.path, false);
  if (dataDir && dataDir !== entry.dir) {
    try {
      await fsa.remove(root, dataDir, true);
    } catch {
      // absent or already removed
    }
  }
}

/* ---------- per-email test data (XML + derived.vm) ---------- */

/**
 * Choose the directory where an email's XML, `derived.vm`, and optional `cases/` live:
 *  - Configured `dataDir` from `studio.json`, if present.
 *  - The email's own directory if it is the sole template in a subfolder (e.g. `bad-bps/bad-bps.vm.html` -> `bad-bps`).
 *  - Otherwise a sibling subfolder named after the email's stem (e.g. `welcome.vm` -> `welcome`).
 */
export function resolveEmailDataDir(
  entry: Pick<FolderFileEntry, 'id' | 'name' | 'dir'>,
  allEntries: readonly Pick<FolderFileEntry, 'id' | 'dir'>[],
  configuredDataDir?: string,
): string {
  if (configuredDataDir) return joinRel(configuredDataDir);
  if (entry.dir) {
    const othersInDir = allEntries.some((e) => e.id !== entry.id && e.dir === entry.dir);
    if (!othersInDir) return joinRel(entry.dir);
  }
  const stem = safeSegment(stemOf(entry.name), 'email');
  return joinRel(entry.dir, stem);
}

/** Discover and read an email's XML and `derived.vm` from disk (works with or without `studio.json`). */
export async function loadEmailDataFromFolder(
  root: FileSystemDirectoryHandle,
  entry: FolderFileEntry,
  allEntries: readonly FolderFileEntry[],
  configured?: FolderEmailState,
): Promise<DiskEmailData | null> {
  const dataDir = resolveEmailDataDir(entry, allEntries, configured?.dataDir);
  const kind = await fsa.exists(root, dataDir);
  if (kind !== 'directory') return null;

  const items = await fsa.list(root, dataDir);
  const files = items.filter((i) => i.kind === 'file');

  let xmlFile = '';
  if (configured?.xmlFile) {
    const exact = files.find((f) => f.name.toLowerCase() === configured.xmlFile!.toLowerCase());
    if (exact) xmlFile = exact.name;
  }
  if (!xmlFile) {
    const xmls = files.filter((f) => /\.xml$/i.test(f.name)).sort((a, b) => natural(a.name, b.name));
    if (xmls.length) xmlFile = xmls[0].name;
  }
  const derivedEntry = files.find((f) => f.name.toLowerCase() === DERIVED_NAME.toLowerCase());

  if (!xmlFile && !derivedEntry && !configured?.xmlFile) return null;

  const xmlMeta = xmlFile ? await readDiskText(root, joinRel(dataDir, xmlFile)) : { exists: false, mtime: 0, size: 0, text: '' };
  const derivedMeta = derivedEntry ? await readDiskText(root, joinRel(dataDir, derivedEntry.name)) : { exists: false, mtime: 0, size: 0, text: '' };

  if (!xmlMeta.exists && !derivedMeta.exists) return null;

  return {
    dataDir,
    xmlName: xmlFile || configured?.xmlFile || 'test-data.xml',
    xml: xmlMeta.text,
    xmlMtime: xmlMeta.mtime,
    prelude: derivedMeta.text,
    derivedMtime: derivedMeta.mtime,
    active: configured?.active ?? 0,
    on: configured?.on !== false,
    autoSaveCases: !!configured?.autoSaveCases,
  };
}

export async function writeEmailXmlToFolder(
  root: FileSystemDirectoryHandle,
  dataDir: string,
  xmlName: string,
  content: string,
  previousXmlName?: string,
): Promise<{ path: string; mtime: number }> {
  const safeName = safeSegment(xmlName, 'test-data.xml');
  const target = joinRel(dataDir, safeName);
  const r = await writeDiskText(root, target, content);
  if (previousXmlName && previousXmlName.toLowerCase() !== safeName.toLowerCase()) {
    try {
      await fsa.remove(root, joinRel(dataDir, previousXmlName), false);
    } catch {
      // old file may not exist on disk yet
    }
  }
  return { path: target, mtime: r.mtime };
}

export async function writeEmailDerivedToFolder(
  root: FileSystemDirectoryHandle,
  dataDir: string,
  content: string,
): Promise<{ path: string; mtime: number }> {
  const target = joinRel(dataDir, DERIVED_NAME);
  const r = await writeDiskText(root, target, content);
  return { path: target, mtime: r.mtime };
}

export async function removeEmailDataFromFolder(
  root: FileSystemDirectoryHandle,
  dataDir: string,
  xmlName: string,
): Promise<void> {
  if (xmlName) {
    try {
      await fsa.remove(root, joinRel(dataDir, xmlName), false);
    } catch {
      // ignore missing
    }
  }
  try {
    await fsa.remove(root, joinRel(dataDir, DERIVED_NAME), false);
  } catch {
    // ignore missing
  }
}

/* ---------- images/ and images/cid-map.json ---------- */

export async function writeImageToFolder(root: FileSystemDirectoryHandle, file: File): Promise<{ name: string; path: string }> {
  const name = safeSegment(file.name, 'image.png');
  const relPath = joinRel(IMAGES_FOLDER, name);
  await fsa.writeFile(root, relPath, file);
  return { name, path: relPath };
}

export async function removeImageFromFolder(root: FileSystemDirectoryHandle, relPath: string): Promise<void> {
  try {
    await fsa.remove(root, relPath, false);
  } catch {
    // already gone
  }
}

export async function readCidMapFromFolder(root: FileSystemDirectoryHandle): Promise<{ exists: boolean; text: string; map: CidMap; error: string; mtime: number }> {
  const file = await readDiskText(root, CID_MAP_PATH);
  if (!file.exists) return { exists: false, text: '', map: {}, error: '', mtime: 0 };
  const parsed = parseCidMap(file.text);
  return { exists: true, text: file.text, map: parsed.map, error: parsed.error, mtime: file.mtime };
}

export async function writeCidMapToFolder(root: FileSystemDirectoryHandle, text: string): Promise<{ mtime: number }> {
  const r = await writeDiskText(root, CID_MAP_PATH, text);
  return { mtime: r.mtime };
}

/* ---------- optional rendered test cases (.eml + .html) ---------- */

export interface RenderedCaseFile {
  /** Base filename without extension (e.g. `bad-bps-APS-B001-Case1`). */
  baseName: string;
  html: string;
  eml: string;
}

/**
 * Write every rendered case into `<dataDir>/cases/` as BOTH `<baseName>.html`
 * and `<baseName>.eml`, removing any stale `.html`/`.eml` files from previous runs.
 */
export async function writeCasesToFolder(
  root: FileSystemDirectoryHandle,
  dataDir: string,
  cases: readonly RenderedCaseFile[],
): Promise<{ count: number; dir: string }> {
  const dir = joinRel(dataDir, CASES_DIR);
  await fsa.getDir(root, dir, true);
  const used = new Set<string>();
  const kept = new Set<string>();
  for (const c of cases) {
    const clean = safeSegment(c.baseName, 'case');
    let base = clean;
    for (let k = 2; used.has(base.toLowerCase()); k++) base = `${clean} (${k})`;
    used.add(base.toLowerCase());
    const htmlName = `${base}.html`;
    const emlName = `${base}.eml`;
    kept.add(htmlName.toLowerCase());
    kept.add(emlName.toLowerCase());
    await writeDiskText(root, joinRel(dir, htmlName), c.html);
    await writeDiskText(root, joinRel(dir, emlName), c.eml);
  }
  // Remove stale generated .html/.eml files from previous runs.
  try {
    const existing = await fsa.list(root, dir);
    for (const item of existing) {
      if (item.kind === 'file' && /\.(html|eml)$/i.test(item.name) && !kept.has(item.name.toLowerCase())) {
        await fsa.remove(root, joinRel(dir, item.name), false).catch(() => {});
      }
    }
  } catch {
    // ignore cleanup error
  }
  return { count: cases.length, dir };
}
