/**
 * Studio workspace documents, file CRUD, auto-save, persistence, and startup bootstrap.
 * Delegates folder connect/sync/conflict-banner operations to `./folderSyncOps`.
 */
import { plural } from '../../core/dom';
import { daemonDir } from '../../workspace/daemonFs';
import { keep } from '../../workspace/fsa';
import { appPreferences } from '../../settings/preferences';
import { confirm as confirmDialog, prompt as promptDialog, undoToast } from '../../workspace/ui/kit';
import { CodePaneHandle } from '../../codeEditor/codePane';
import {
  FolderFileEntry,
  loadSavedFolderHandle,
  pickLocalFolder,
  queryFolderPermission,
  readFolderFile,
  requestFolderPermission,
  supportsFolderPicker,
  writeFolderFile,
} from '../folderSync';
import { CID_MAP_NAME, CID_MAP_PATH, CidMap } from '../imageLibrary';
import { Pin } from '../../codeEditor/pins';
import { SessionRenderCache } from '../renderCache';
import { HtmlFile, deleteFile, isHtmlFile, loadFiles, saveFile, saveSettings } from '../store';
import {
  FolderEmailState,
  StudioFolderConfig,
  compactSettingsForConfig,
  createEmailInFolder,
  deleteEmailFromFolder,
  importEmailToFolder,
  writeEmailDerivedToFolder,
  writeEmailXmlToFolder,
  writeStudioConfig,
} from '../studioFolder';
import { DERIVED_NAME } from '../studioTree';
import { ToolRun } from '../toolsInfo';
import { Pane } from './dataController';
import { FolderSyncState, createFolderSyncOps } from './folderSyncOps';
import { Doc, DocData, StudioOptions, isDirty, newId, saveAllData, savePrefs } from './types';
import { createUploadSaves } from './uploadSaves';
import type { StudioUi } from './ui.svelte';

export interface FolderControllerDeps {
  opts: StudioOptions;
  ui: StudioUi;
  runs: Map<string, { key: string; run: ToolRun }>;
  cache: SessionRenderCache;
  getCode: () => CodePaneHandle;
  getAllData: () => Record<string, DocData>;
  getParsedBy: () => Map<string, unknown>;
  getPinsBy: () => Map<string, Pin[]>;
  getPane: () => Pane;
  setPane: (p: Pane) => void;
  getPendingDataEdit: () => { doc: Doc; kind: 'xml' | 'derived'; prevXmlName?: string } | null;
  getCasesTimers: () => Map<string, number>;
  getImgLib: () => {
    cidMapDirty: boolean;
    commitCidMapEdit: () => void;
    writeCidMapNow: () => Promise<void>;
    applyDiskCidMap: (disk: { exists: boolean; text: string; map: CidMap; error: string; mtime: number }) => void;
    resetToBrowserCidMap: () => void;
    syncCidMapFromDisk: (handle: FileSystemDirectoryHandle) => Promise<boolean>;
    loadFolderImages: (handle: FileSystemDirectoryHandle | null) => Promise<void>;
    libChanged: () => void;
  };
  isClosed: () => boolean;
  dataOf: (d: Doc | null) => DocData | null;
  ensureDataDir: (d: Doc, dd: DocData) => string;
  paneName: (d: Doc, p: Pane) => string;
  openPane: (d: Doc, p: Pane) => void;
  openCidMap: () => void;
  commitDataEdit: () => void;
  dataChanged: () => void;
  showCaseView: (on: boolean) => void;
  scheduleAutoSaveCases: (d: Doc) => void;
  closeFindings: () => void;
  refreshTree: () => void;
  paintTop: () => void;
  paintLayout: () => void;
  paintClients: () => void;
  paintStatus: () => void;
  paintZoom: () => void;
  paintAll: () => void;
  paintEmpty: () => void;
  renderPreview: () => void;
  process: (delay: number) => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
  /** A file was written, or the folder was opened, read again or closed. */
  onDisk: () => void;
}

export function createFolderController(deps: FolderControllerDeps) {
  const {
    opts,
    ui,
    runs,
    cache,
    getCode,
    getAllData,
    getParsedBy,
    getPinsBy,
    getPane,
    setPane,
    getPendingDataEdit,
    getCasesTimers,
    getImgLib,
    isClosed,
    dataOf,
    ensureDataDir,
    paneName,
    openPane,
    openCidMap,
    commitDataEdit,
    dataChanged,
    showCaseView,
    scheduleAutoSaveCases,
    closeFindings,
    refreshTree,
    paintTop,
    paintLayout,
    paintClients,
    paintStatus,
    paintZoom,
    paintAll,
    paintEmpty,
    renderPreview,
    process,
    say,
    onDisk,
  } = deps;
  const { prefs, settings } = ui;

  const state: FolderSyncState = {
    docs: [],
    current: null,
    folder: null,
    folderEntries: [],
    pendingFolder: null,
    browserUploads: [],
    conflicts: [],
    applyingConfig: false,
  };

  let configTimer = 0;
  let configDirty = false;
  let savingNow = 0;
  const pendingWrites = new Set<Promise<unknown>>();
  const autoSaveTimers = new Map<string, number>();

  const folderName = () => state.folder?.name || '';

  const trackWrite = <T>(p: Promise<T>): Promise<T> => {
    savingNow++;
    paintTop();
    const wrapped = p.finally(() => {
      pendingWrites.delete(wrapped);
      savingNow = Math.max(0, savingNow - 1);
      paintTop();
      onDisk();
    });
    pendingWrites.add(wrapped);
    return wrapped;
  };

  const writeFolderConfigNow = async () => {
    clearTimeout(configTimer);
    configTimer = 0;
    if (!state.folder || state.applyingConfig) return;
    configDirty = false;
    const rootHandle = state.folder;
    const allData = getAllData();
    const pinsBy = getPinsBy();
    const emails: Record<string, FolderEmailState> = {};
    for (const d of state.docs) {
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
        left: ui.kept.left,
        right: prefs.right,
        leftW: prefs.leftW,
        drawerW: prefs.drawerW,
        splitW: prefs.splitW,
        toolsOpen: prefs.toolsOpen,
        zoom: prefs.zoom,
        gridZoom: prefs.gridZoom,
        lastPath: state.current?.kind === 'folder' ? state.current.path : '',
        pane: getPane(),
      },
      emails,
    };
    try {
      await trackWrite(writeStudioConfig(rootHandle, cfg));
    } catch {
      // read-only mount or permission revoked
    }
  };

  const scheduleFolderConfig = () => {
    if (!state.folder || state.applyingConfig) return;
    configDirty = true;
    clearTimeout(configTimer);
    configTimer = window.setTimeout(() => void writeFolderConfigNow(), 300);
  };

  const persistSettings = () => {
    if (state.folder) scheduleFolderConfig();
    else saveSettings(settings);
  };

  const persistPrefs = () => {
    if (state.folder) scheduleFolderConfig();
    else savePrefs(ui.kept);
  };

  const persistEmailFiles = (d: Doc, persistOpts: { xml?: boolean; derived?: boolean; prevXmlName?: string } = {}) => {
    if (!state.folder || d.kind !== 'folder') return;
    const allData = getAllData();
    const dd = allData[d.id];
    if (!dd) return;
    const rootHandle = state.folder;
    const dir = ensureDataDir(d, dd);
    if (persistOpts.xml) {
      const xmlName = dd.xmlName;
      const xml = dd.xml;
      void trackWrite(
        writeEmailXmlToFolder(rootHandle, dir, xmlName, xml, persistOpts.prevXmlName).then((r) => {
          if (state.folder === rootHandle && allData[d.id] === dd) dd.xmlMtime = r.mtime;
        }),
      ).catch((err) => say(`Couldn’t save ${xmlName}: ${err instanceof Error ? err.message : String(err)}`, 'error'));
    }
    if (persistOpts.derived) {
      const prelude = dd.prelude;
      void trackWrite(
        writeEmailDerivedToFolder(rootHandle, dir, prelude).then((r) => {
          if (state.folder === rootHandle && allData[d.id] === dd) dd.derivedMtime = r.mtime;
        }),
      ).catch((err) => say(`Couldn’t save ${DERIVED_NAME}: ${err instanceof Error ? err.message : String(err)}`, 'error'));
    }
  };

  const persistData = (d?: Doc | null, persistOpts: { xml?: boolean; derived?: boolean; prevXmlName?: string } = {}) => {
    if (state.folder) {
      if (d && d.kind === 'folder') persistEmailFiles(d, persistOpts);
      scheduleFolderConfig();
      return;
    }
    saveAllData(getAllData());
  };

  const readDoc = async (d: Doc) => {
    if (!d.entry) return;
    try {
      const r = await readFolderFile(d.entry);
      d.text = d.disk = r.text;
      d.mtime = r.lastModified;
      d.rev = r.rev;
    } catch (err) {
      d.text = d.disk = '';
      say(`Couldn’t read ${d.name}: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const ensureRead = async (list: Doc[]) => {
    await Promise.all(list.filter((d) => d.text === null).map((d) => readDoc(d)));
  };

  const uniqueName = (name: string) => {
    const taken = new Set(state.docs.map((d) => d.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    const m = /^(.*?)(\.[^.]+)?$/.exec(name)!;
    for (let i = 2; ; i++) {
      const next = `${m[1]}-${i}${m[2] || ''}`;
      if (!taken.has(next.toLowerCase())) return next;
    }
  };

  const uploadDoc = (f: HtmlFile): Doc => ({ id: f.id, name: f.name, path: f.name, dir: '', kind: 'upload', upload: f, text: f.html, disk: null, mtime: 0 });
  const folderDoc = (e: FolderFileEntry, was?: Doc): Doc =>
    was
      ? { ...was, entry: e, name: e.name, path: e.path, dir: e.dir }
      : { id: e.id, name: e.name, path: e.path, dir: e.dir, kind: 'folder', entry: e, text: null, disk: null, mtime: e.lastModified, rev: e.rev };

  const saveDoc = async (d: Doc, saveOpts: { silent?: boolean } = {}) => {
    const t = autoSaveTimers.get(d.id);
    if (t) clearTimeout(t);
    autoSaveTimers.delete(d.id);
    if (!d.entry || d.text === null || !isDirty(d)) return;
    if (state.conflicts.includes(d)) return;
    const rootHandle = state.folder;
    if (!rootHandle) return;
    if (!saveOpts.silent && !(await requestFolderPermission(rootHandle, 'readwrite'))) {
      say('Writing to the folder was not allowed', 'error');
      return;
    }
    try {
      const text = d.text;
      const r = await trackWrite(writeFolderFile(d.entry, text, { text: d.disk, lastModified: d.mtime, rev: d.rev }));
      if (!r) {
        if (!state.conflicts.includes(d)) state.conflicts.unshift(d);
        syncOps.paintBanner();
        say(`${d.name} changed on disk: choose Use disk or Keep mine`, 'error');
        return;
      }
      d.disk = text;
      d.mtime = r.lastModified;
      d.rev = r.rev;
      d.entry.rev = r.rev;
      d.entry.lastModified = r.lastModified;
      d.entry.size = r.size;
      if (!saveOpts.silent) say(`Saved ${d.name}`, 'ok');
      refreshTree();
      paintTop();
      if (getAllData()[d.id]?.autoSaveCases) scheduleAutoSaveCases(d);
    } catch (err) {
      if (!saveOpts.silent) say(`Couldn’t save: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const select = (d: Doc | null) => {
    if (d === state.current && d) return;
    const prev = state.current;
    if (prev && prev.kind === 'folder' && isDirty(prev)) void saveDoc(prev, { silent: true });
    if (getPendingDataEdit()) commitDataEdit();
    if (getImgLib().cidMapDirty) getImgLib().commitCidMapEdit();
    state.current = d;
    const wasData = getPane() !== 'doc';
    setPane('doc');
    showCaseView(false);
    const code = getCode();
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
      code.setFile(d.id, '', '');
      readDoc(d).then(() => {
        if (isClosed() || state.current !== d) return;
        if (getPane() === 'doc') code.setFile(d.id, d.text || '', runs.get(d.id)?.run.html ?? '');
        process(0);
      });
      return;
    }
    code.setFile(d.id, d.text, runs.get(d.id)?.run.html ?? '');
    process(0);
  };

  const flushNow = async () => {
    const added = uploads.flush();
    autoSaveTimers.forEach((t) => clearTimeout(t));
    autoSaveTimers.clear();
    const casesTimers = getCasesTimers();
    casesTimers.forEach((t) => clearTimeout(t));
    casesTimers.clear();
    if (state.folder) {
      for (const d of state.docs) {
        if (d.kind === 'folder' && isDirty(d) && !state.conflicts.includes(d)) {
          await saveDoc(d, { silent: true });
        }
      }
      if (configDirty || configTimer) await writeFolderConfigNow();
    }
    while (pendingWrites.size) {
      await Promise.all(Array.from(pendingWrites));
    }
    await added;
  };
  let flushing: Promise<void> | null = null;
  /** Everything waiting is written. One at a time: two at once would take each other's writes for someone else's. */
  const flushSaves = (): Promise<void> => {
    // These at once: Studio may be closing.
    void uploads.flush();
    if (getPendingDataEdit()) commitDataEdit();
    if (getImgLib().cidMapDirty) getImgLib().commitCidMapEdit();
    const run: Promise<void> = (flushing ? flushing.catch(() => undefined).then(flushNow) : flushNow()).finally(() => {
      if (flushing === run) flushing = null;
    });
    return (flushing = run);
  };

  const uploads = createUploadSaves({
    state,
    isClosed,
    adopt: (d) => {
      runs.delete(d.id);
      cache.invalidateFile(d.id);
      if (d !== state.current) return refreshTree();
      if (getPane() === 'doc') getCode().setInputValue(d.text ?? '', { preserveCursor: true });
      process(0);
    },
    paintBanner: () => syncOps.paintBanner(),
    say,
  });

  const syncOps = createFolderSyncOps({
    state,
    opts,
    ui,
    runs,
    cache,
    getCode,
    getAllData,
    getParsedBy,
    getPinsBy,
    getPane,
    getPendingDataEdit,
    getImgLib,
    isClosed,
    folderName,
    folderDoc,
    dataOf,
    ensureDataDir,
    openPane,
    openCidMap,
    dataChanged,
    select,
    saveDoc,
    uploads,
    flushSaves,
    scheduleFolderConfig,
    refreshTree,
    paintLayout,
    paintClients,
    paintStatus,
    paintZoom,
    process,
    say,
    onDisk,
  });

  const addFiles = async (list: File[]) => {
    const html = list.filter(isHtmlFile);
    if (!html.length) {
      list.length && say('Only .html, .htm or .vm files', 'error');
      return;
    }
    const code = getCode();
    if (state.folder) {
      const rootHandle = state.folder;
      if (!(await requestFolderPermission(rootHandle, 'readwrite'))) {
        say('Writing to the folder was not allowed', 'error');
        return;
      }
      let first: Doc | null = null;
      for (const file of html) {
        const text = await file.text();
        const { entry } = await trackWrite(importEmailToFolder(rootHandle, file.name, text, state.folderEntries));
        if (isClosed() || state.folder !== rootHandle) return;
        state.folderEntries = [...state.folderEntries.filter((e) => e.id !== entry.id), entry];
        const existing = state.docs.find((d) => d.id === entry.id);
        if (existing) {
          existing.entry = entry;
          existing.text = existing.disk = text;
          existing.mtime = entry.lastModified;
          existing.rev = entry.rev;
          runs.delete(existing.id);
          cache.invalidateFile(existing.id);
          first = first || existing;
          if (existing === state.current && getPane() === 'doc') code.setFile(existing.id, text, '');
        } else {
          const d: Doc = { id: entry.id, name: entry.name, path: entry.path, dir: entry.dir, kind: 'folder', entry, text, disk: text, mtime: entry.lastModified, rev: entry.rev };
          state.docs = [...state.docs, d];
          first = first || d;
        }
      }
      scheduleFolderConfig();
      say(`${plural(html.length, 'file')} saved to ${folderName()}`, 'ok');
      if (first === state.current) {
        refreshTree();
        process(0);
      } else select(first);
      return;
    }
    let first: Doc | null = null;
    for (const file of html) {
      const text = await file.text();
      const same = state.docs.find((d) => d.kind === 'upload' && d.name === file.name);
      if (same && same.upload) {
        await uploads.replace(same, text);
        runs.delete(same.id);
        cache.invalidateFile(same.id);
        first = first || same;
        if (same === state.current && getPane() === 'doc') code.setFile(same.id, text, '');
        continue;
      }
      const rec: HtmlFile = { id: newId(), name: file.name, html: text, addedAt: Date.now() };
      await saveFile(rec);
      const d = uploadDoc(rec);
      state.docs = [...state.docs, d];
      state.browserUploads = state.docs.filter((x) => x.kind === 'upload');
      first = first || d;
    }
    say(`${plural(html.length, 'file')} added`, 'ok');
    if (first === state.current) {
      refreshTree();
      process(0);
    } else select(first);
  };

  const createEmail = async (rawName: string, content = '') => {
    const code = getCode();
    if (state.folder) {
      const rootHandle = state.folder;
      if (!(await requestFolderPermission(rootHandle, 'readwrite'))) {
        say('Writing to the folder was not allowed', 'error');
        return;
      }
      const entry = await trackWrite(createEmailInFolder(rootHandle, rawName, content, '.vm'));
      if (isClosed() || state.folder !== rootHandle) return;
      state.folderEntries = [...state.folderEntries, entry];
      const d: Doc = { id: entry.id, name: entry.name, path: entry.path, dir: entry.dir, kind: 'folder', entry, text: content, disk: content, mtime: entry.lastModified, rev: entry.rev };
      state.docs = [...state.docs, d];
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
    state.docs = [...state.docs, d];
    state.browserUploads = state.docs.filter((x) => x.kind === 'upload');
    select(d);
    if (!prefs.left) {
      prefs.left = true;
      paintLayout();
    }
    if (code.getMode() === 'output') code.setMode('input');
    setTimeout(() => code.focus(), 30);
  };

  const newFile = async () => {
    if (state.folder) {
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
    if (!state.folder || d.kind !== 'folder' || !d.entry) return;
    const dd = dataOf(d);
    const ok = await confirmDialog('Delete email?', `Delete ${d.path}${dd ? ' and its test data' : ''} from ${folderName()} on disk?`, 'Delete', true);
    if (!ok || isClosed() || !state.folder) return;
    const i = state.docs.indexOf(d);
    const root = state.folder;
    let putBack: () => Promise<void>;
    try {
      // What goes is the email's own folder, or the file and its test data.
      const data = dd?.dataDir && dd.dataDir !== d.entry.dir ? dd.dataDir : '';
      const alone = d.entry.dir && !data && !state.folderEntries.some((e) => e.id !== d.id && e.dir === d.entry!.dir);
      putBack = await keep(root, alone ? [d.entry.dir] : [d.entry.path, data].filter(Boolean));
      await trackWrite(deleteEmailFromFolder(root, d.entry, state.folderEntries, dd?.dataDir));
    } catch (err) {
      say(`Couldn’t delete ${d.name}: ${err instanceof Error ? err.message : String(err)}`, 'error');
      return;
    }
    const timer = autoSaveTimers.get(d.id);
    if (timer) clearTimeout(timer);
    autoSaveTimers.delete(d.id);
    const casesTimers = getCasesTimers();
    const cTimer = casesTimers.get(d.id);
    if (cTimer) clearTimeout(cTimer);
    casesTimers.delete(d.id);
    state.folderEntries = state.folderEntries.filter((e) => e.id !== d.id);
    state.docs = state.docs.filter((x) => x !== d);
    delete getAllData()[d.id];
    getParsedBy().delete(d.id);
    runs.delete(d.id);
    cache.invalidateFile(d.id);
    scheduleFolderConfig();
    undoToast(`Deleted ${d.name}`, async () => {
      await trackWrite(putBack());
      if (!isClosed() && state.folder === root) await syncOps.syncFolder();
    });
    if (state.current === d) {
      state.current = null;
      select(state.docs[Math.min(i, state.docs.length - 1)] || null);
    } else refreshTree();
  };

  const removeUpload = (d: Doc) => {
    const i = state.docs.indexOf(d);
    const wasOpen = state.current === d;
    uploads.remove(d);
    state.docs = state.docs.filter((x) => x !== d);
    state.browserUploads = state.docs.filter((x) => x.kind === 'upload');
    deleteFile(d.id);
    runs.delete(d.id);
    cache.invalidateFile(d.id);
    if (state.current === d) {
      state.current = null;
      select(state.docs[Math.min(i, state.docs.length - 1)] || null);
    } else refreshTree();
    undoToast(`Removed ${d.name}`, () => {
      if (isClosed()) return;
      state.docs = state.docs.toSpliced(i, 0, d);
      state.browserUploads = state.docs.filter((x) => x.kind === 'upload');
      if (d.upload) saveFile(d.upload);
      wasOpen ? select(d) : refreshTree();
    });
  };

  const openFolder = async () => {
    try {
      const handle = await pickLocalFolder();
      if (handle) await syncOps.connect(handle);
    } catch (err) {
      say(`Couldn’t open the folder: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const reconnect = async () => {
    const handle = state.pendingFolder;
    if (!handle) return;
    if (await requestFolderPermission(handle, 'readwrite')) await syncOps.connect(handle);
    else say('Access to the folder was not allowed', 'error');
  };

  const scheduleAutoSave = (d: Doc) => {
    if (!state.folder || d.kind !== 'folder' || state.conflicts.includes(d)) return;
    const prev = autoSaveTimers.get(d.id);
    if (prev) clearTimeout(prev);
    const delay = appPreferences.get().studioAutoSaveMs;
    if (!delay) return; // only with ⌘S
    const t = window.setTimeout(() => {
      autoSaveTimers.delete(d.id);
      if (!isClosed() && state.folder && isDirty(d)) void saveDoc(d, { silent: true });
    }, delay);
    autoSaveTimers.set(d.id, t);
  };

  const save = async () => {
    if (getPendingDataEdit()) commitDataEdit();
    const imgLib = getImgLib();
    if (imgLib.cidMapDirty) imgLib.commitCidMapEdit();
    const pane = getPane();
    if (pane === 'cidmap') {
      await imgLib.writeCidMapNow();
      say(`Saved ${state.folder ? CID_MAP_PATH : CID_MAP_NAME}`, 'ok');
      return;
    }
    const d = state.current;
    if (!d) return;
    if (d.kind === 'upload') {
      await uploads.write(d);
      if (state.conflicts.includes(d)) say(`${d.name} was changed in another tab: choose Use theirs or Keep mine`, 'error');
      else say('Saved in this browser', 'ok');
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

  const onFocus = () => {
    if (document.visibilityState === 'hidden') void flushSaves();
    // The server tells of changes as they happen; the browser's own folder is looked at again.
    else if (state.folder && !daemonDir(state.folder) && document.visibilityState === 'visible' && appPreferences.get().studioAutoSyncOnFocus) void syncOps.syncFolder();
  };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onFocus);
  const onLeave = () => {
    uploads.leave();
    void flushSaves();
  };
  window.addEventListener('pagehide', onLeave);
  window.addEventListener('beforeunload', onLeave);

  const bootstrap = async () => {
    const list = await loadFiles();
    if (isClosed()) return;
    const ids = new Set(state.docs.map((d) => d.id));
    const loadedUploads = list.reverse().filter((f) => !ids.has(f.id)).map(uploadDoc);
    state.browserUploads = [...state.browserUploads, ...loadedUploads];
    if (!state.folder) state.docs = [...state.docs, ...loadedUploads];
    loadedUploads.forEach(uploads.restore);
    const saved = supportsFolderPicker() ? await loadSavedFolderHandle() : null;
    if (isClosed()) return;
    if (saved && !state.folder) {
      if ((await queryFolderPermission(saved, 'readwrite')) === 'granted' || (await queryFolderPermission(saved, 'read')) === 'granted') {
        await syncOps.connect(saved);
        return;
      }
      state.pendingFolder = saved;
    }
    if (state.current) refreshTree();
    else {
      state.applyingConfig = true;
      try {
        select((appPreferences.get().studioReopenLast && state.docs.find((d) => d.id === prefs.last)) || state.docs[0] || null);
      } finally {
        state.applyingConfig = false;
      }
      paintEmpty();
    }
  };

  const hasDirtyOrPending = () =>
    uploads.pending() || !!getPendingDataEdit() || getImgLib().cidMapDirty || (!!state.folder && (state.docs.some(isDirty) || configDirty));

  return {
    getDocs: () => state.docs,
    getCurrent: () => state.current,
    getFolder: () => state.folder,
    getFolderEntries: () => state.folderEntries,
    getPendingFolder: () => state.pendingFolder,
    getConflicts: () => state.conflicts,
    getSavingNow: () => savingNow,
    /** Reopening the last session's email, not one the user just picked. */
    isRestoring: () => state.applyingConfig,
    folderName,
    trackWrite,
    persistSettings,
    persistPrefs,
    persistData,
    scheduleFolderConfig,
    readDoc,
    ensureRead,
    select,
    addFiles,
    createEmail,
    newFile,
    removeFolderEmail,
    removeUpload,
    persistUpload: uploads.schedule,
    connect: syncOps.connect,
    openFolder,
    reconnect,
    closeFolder: syncOps.closeFolder,
    syncFolder: syncOps.syncFolder,
    rereadFolder: syncOps.rereadFolder,
    scheduleAutoSave,
    save,
    flushSaves,
    bootstrap,
    hasDirtyOrPending,
    dispose: () => {
      syncOps.dispose();
      uploads.dispose();
      clearTimeout(configTimer);
      autoSaveTimers.forEach((t) => clearTimeout(t));
      autoSaveTimers.clear();
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', onLeave);
      window.removeEventListener('beforeunload', onLeave);
    },
  };
}
