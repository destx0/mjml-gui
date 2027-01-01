/**
 * Studio folder connect, external sync, config hydration, close-folder,
 * and conflict-resolution banner operations.
 */
import { plural } from '../../core/dom';
import { CodePaneHandle } from '../../codeEditor/codePane';
import {
  FolderFileEntry,
  clearSavedFolderHandle,
  diffFolderScan,
  readFolderFile,
  scanFolder,
} from '../folderSync';
import { CidMap } from '../imageLibrary';
import { pref } from '../../settings/preferences';
import { hasSessionLayoutOverride } from '../../layouts/store';
import { Pin } from '../../codeEditor/pins';
import { SessionRenderCache } from '../renderCache';
import { pageId } from '../../core/daemon';
import { onFolderChange } from '../../workspace/daemonFs';
import { eachFew } from '../../workspace/fsa';
import {
  DiskEmailData,
  STUDIO_CONFIG_FILE,
  StudioFolderConfig,
  diskTimes,
  joinRel,
  loadEmailDataFromFolder,
  readCidMapFromFolder,
  readDiskText,
  readStudioConfig,
  resolveEmailDataDir,
  statDiskFile,
  writeEmailDerivedToFolder,
  writeEmailXmlToFolder,
} from '../studioFolder';
import { DERIVED_NAME } from '../studioTree';
import { DEFAULT_CHARS, DEFAULT_TOOLS, ToolRun } from '../toolsInfo';
import { Pane } from './dataController';
import {
  Doc,
  DocData,
  GRID_STEPS,
  StudioOptions,
  ZOOM_STEPS,
  isDirty,
  loadAllData,
  variantOf,
} from './types';
import type { StudioUi } from './ui.svelte';
import { type UploadSaves, isUploadDirty } from './uploadSaves';

export interface FolderSyncState {
  docs: Doc[];
  current: Doc | null;
  folder: FileSystemDirectoryHandle | null;
  folderEntries: FolderFileEntry[];
  pendingFolder: FileSystemDirectoryHandle | null;
  browserUploads: Doc[];
  conflicts: Doc[];
  applyingConfig: boolean;
}

export interface FolderSyncOpsDeps {
  state: FolderSyncState;
  opts: StudioOptions;
  ui: StudioUi;
  runs: Map<string, { key: string; run: ToolRun }>;
  cache: SessionRenderCache;
  getCode: () => CodePaneHandle;
  getAllData: () => Record<string, DocData>;
  getParsedBy: () => Map<string, unknown>;
  getPinsBy: () => Map<string, Pin[]>;
  getPane: () => Pane;
  getPendingDataEdit: () => { doc: Doc; kind: 'xml' | 'derived'; prevXmlName?: string } | null;
  getImgLib: () => {
    applyDiskCidMap: (disk: { exists: boolean; text: string; map: CidMap; error: string; mtime: number }) => void;
    resetToBrowserCidMap: () => void;
    syncCidMapFromDisk: (handle: FileSystemDirectoryHandle) => Promise<boolean>;
    loadFolderImages: (handle: FileSystemDirectoryHandle | null) => Promise<void>;
    libChanged: () => void;
  };
  isClosed: () => boolean;
  folderName: () => string;
  folderDoc: (e: FolderFileEntry, was?: Doc) => Doc;
  dataOf: (d: Doc | null) => DocData | null;
  ensureDataDir: (d: Doc, dd: DocData) => string;
  openPane: (d: Doc, p: Pane) => void;
  openCidMap: () => void;
  dataChanged: () => void;
  select: (d: Doc | null) => void;
  saveDoc: (d: Doc, opts?: { silent?: boolean }) => Promise<void>;
  uploads: Pick<UploadSaves, 'useTheirs' | 'keepMine'>;
  flushSaves: () => Promise<void>;
  scheduleFolderConfig: () => void;
  refreshTree: () => void;
  paintLayout: () => void;
  paintClients: () => void;
  paintStatus: () => void;
  paintZoom: () => void;
  process: (delay: number) => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
  onDisk: () => void;
}

export function createFolderSyncOps(deps: FolderSyncOpsDeps) {
  const {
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
  } = deps;
  const { prefs, settings } = ui;

  let syncing = false;

  const applyFolderConfig = (cfg: StudioFolderConfig | null) => {
    if (!cfg) return;
    state.applyingConfig = true;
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
        const keepLayout = hasSessionLayoutOverride();
        if (!keepLayout) {
          if (!opts.mode && (p.mode === 'input' || p.mode === 'output' || p.mode === 'split')) prefs.mode = p.mode;
          if (typeof p.drawer === 'boolean') prefs.drawer = p.drawer;
          if (typeof p.drawerSplit === 'boolean') prefs.drawerSplit = p.drawerSplit;
          if (typeof p.left === 'boolean') (ui.wide ?? prefs).left = p.left;
          if (!prefs.left) prefs.codeFull = false;
          if (typeof p.right === 'boolean') prefs.right = p.right;
          if (typeof p.leftW === 'number') prefs.leftW = Math.min(1400, Math.max(320, p.leftW));
          if (typeof p.drawerW === 'number') prefs.drawerW = Math.min(520, Math.max(160, p.drawerW));
          if (typeof p.splitW === 'number') prefs.splitW = Math.min(1800, Math.max(480, p.splitW));
        }
        if (typeof p.wrap === 'boolean') prefs.wrap = p.wrap;
        if (typeof p.toolsOpen === 'boolean') prefs.toolsOpen = p.toolsOpen;
        if (p.zoom === null || (typeof p.zoom === 'number' && p.zoom >= ZOOM_STEPS[0] && p.zoom <= ZOOM_STEPS[ZOOM_STEPS.length - 1])) prefs.zoom = p.zoom;
        if (typeof p.gridZoom === 'number' && p.gridZoom >= GRID_STEPS[0] && p.gridZoom <= GRID_STEPS[GRID_STEPS.length - 1]) prefs.gridZoom = p.gridZoom;
      }
      const code = getCode();
      code.setWrap(prefs.wrap);
      if (getPane() === 'doc' && code.getMode() !== prefs.mode) code.setMode(prefs.mode);
      paintLayout();
      paintClients();
      paintStatus();
      paintZoom();
    } finally {
      state.applyingConfig = false;
    }
  };

  const paintBanner = () => {
    state.conflicts = state.conflicts.filter((d) => (d.kind === 'upload' ? isUploadDirty(d) : state.docs.includes(d) && isDirty(d)));
    const d = state.conflicts[0];
    if (!d) return void (ui.conflict = null);
    const more = state.conflicts.length > 1 ? ` (+${state.conflicts.length - 1} more)` : '';
    if (d.kind === 'upload') {
      ui.conflict = {
        text: `${d.name} was changed in another tab, and you have edits of your own${more}`,
        theirs: 'Use theirs',
        useDisk: () => uploads.useTheirs(d),
        keepMine: () => void uploads.keepMine(d),
      };
      return;
    }
    const done = () => {
      state.conflicts = state.conflicts.filter((x) => x !== d);
    };
    ui.conflict = {
      text: `${d.path} changed on disk, and you have unsaved edits${more}`,
      async useDisk() {
        if (!d.entry) return;
        const r = await readFolderFile(d.entry);
        d.text = d.disk = r.text;
        d.mtime = r.lastModified;
        d.rev = r.rev;
        done();
        if (d === state.current && getPane() === 'doc') {
          getCode().setInputValue(r.text, { preserveCursor: true });
          process(0);
        }
        refreshTree();
        paintBanner();
      },
      async keepMine() {
        if (d.entry) {
          const r = await readFolderFile(d.entry);
          d.disk = r.text;
          d.mtime = r.lastModified;
          d.rev = r.rev;
        }
        done();
        void saveDoc(d, { silent: false });
        refreshTree();
        paintBanner();
      },
    };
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
    if (isClosed()) return;
    const same = !!state.folder && (await state.folder.isSameEntry(handle).catch(() => false));
    if (!same && state.folder) await flushSaves();
    if (!state.folder) state.browserUploads = state.docs.filter((d) => d.kind === 'upload');
    const before = new Map(state.docs.filter((d) => d.kind === 'folder').map((d) => [d.id, d]));
    state.folder = handle;
    state.pendingFolder = null;
    state.folderEntries = entries;

    const { config } = await readStudioConfig(handle);
    if (isClosed() || state.folder !== handle) return;
    applyFolderConfig(config);
    const pinsBy = getPinsBy();
    Array.from(pinsBy.keys()).forEach((k) => k.startsWith('f:') && pinsBy.delete(k));
    for (const [path, st] of Object.entries(config?.emails ?? {})) if (st.bookmarks?.length) pinsBy.set(`f:${path}`, st.bookmarks);

    const diskCid = await readCidMapFromFolder(handle);
    if (isClosed() || state.folder !== handle) return;
    const imgLib = getImgLib();
    imgLib.applyDiskCidMap(diskCid);

    const allData = getAllData();
    const parsedBy = getParsedBy();
    const folderDocs = entries.map((e) => folderDoc(e, same ? before.get(e.id) : undefined));
    if (!same) {
      before.forEach((d) => (runs.delete(d.id), cache.invalidateFile(d.id)));
      for (const id of Object.keys(allData)) {
        if (id.startsWith('fs:')) {
          delete allData[id];
          parsedBy.delete(id);
        }
      }
    }
    const legacyData = loadAllData('');
    let migrated = 0;
    const found = new Map<FolderFileEntry, DiskEmailData | null>();
    await eachFew(entries, async (e) => void found.set(e, await loadEmailDataFromFolder(handle, e, entries, config?.emails?.[e.path])), 6);
    if (isClosed() || state.folder !== handle) return;
    for (const e of entries) {
      const configured = config?.emails?.[e.path];
      const disk = found.get(e);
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
          // read-only folder
        }
      }
    }

    state.docs = folderDocs;
    await imgLib.loadFolderImages(handle);
    if (isClosed() || state.folder !== handle) return;
    imgLib.libChanged();

    const reopen = pref('studioReopenLast');
    const targetPath = config?.prefs?.lastPath;
    const targetDoc =
      (same && state.current && state.docs.includes(state.current) ? state.current : null) ||
      (reopen && targetPath ? state.docs.find((d) => d.path === targetPath) : null) ||
      (reopen && state.docs.find((d) => d.id === prefs.last)) ||
      folderDocs[0] ||
      null;

    state.applyingConfig = true;
    try {
      if (targetDoc && targetDoc === state.current) refreshTree();
      else select(targetDoc);
      const savedPane = config?.prefs?.pane;
      if (savedPane === 'cidmap') {
        openCidMap();
      } else if (targetDoc && savedPane && savedPane !== 'doc' && dataOf(targetDoc)) {
        openPane(targetDoc, savedPane);
      }
    } finally {
      state.applyingConfig = false;
    }

    if (migrated) scheduleFolderConfig();
    follow(handle);
    onDisk();
    say(
      entries.length
        ? `${plural(entries.length, 'file')} in ${handle.name}${migrated ? ` · migrated ${plural(migrated, 'test data set')} to disk` : ''}`
        : `Opened ${handle.name} · create a new .vm or drop files here`,
      'ok',
    );
  };

  const closeFolder = async () => {
    await flushSaves();
    const dirty = state.docs.filter((d) => d.kind === 'folder' && isDirty(d));
    if (dirty.length && !window.confirm(`${plural(dirty.length, 'file')} in ${folderName()} ${dirty.length === 1 ? 'has' : 'have'} unsaved edits. Close the folder anyway?`)) return;
    state.docs.filter((d) => d.kind === 'folder').forEach((d) => (runs.delete(d.id), cache.invalidateFile(d.id)));
    const allData = getAllData();
    const parsedBy = getParsedBy();
    for (const id of Object.keys(allData)) {
      if (id.startsWith('fs:')) {
        delete allData[id];
        parsedBy.delete(id);
      }
    }
    state.docs = [...state.browserUploads];
    state.folder = null;
    state.folderEntries = [];
    follow(null);
    onDisk();
    const imgLib = getImgLib();
    imgLib.resetToBrowserCidMap();
    clearSavedFolderHandle();
    await imgLib.loadFolderImages(null);
    imgLib.libChanged();
    state.current = null;
    select(state.docs[0] || null);
  };

  /** News that came while the folder was read: read once more after. */
  let missed = false;
  let unfollow: () => void = () => undefined;
  /** The server tells what changes in its folders; the browser's own are looked at on focus. */
  const follow = (handle: FileSystemDirectoryHandle | null) => {
    unfollow();
    unfollow = onFolderChange(handle, pageId, ({ paths, git }) => {
      // Only Studio's own settings, from another tab: each keeps its own view.
      if (git || state.folder !== handle || !pref('studioAutoSyncOnFocus') || (paths.length && paths.every((p) => p === STUDIO_CONFIG_FILE))) return;
      void syncFolder();
    });
  };

  const syncFolder = async (manual = false) => {
    if (syncing) missed = true;
    if (!state.folder || syncing || isClosed()) return;
    missed = false;
    const rootHandle = state.folder;
    syncing = true;
    ui.syncing = true;
    const imgLib = getImgLib();
    const code = getCode();
    const allData = getAllData();
    const parsedBy = getParsedBy();
    try {
      const entries = await scanFolder(rootHandle);
      if (isClosed() || state.folder !== rootHandle) return;
      await imgLib.loadFolderImages(rootHandle);
      if (isClosed() || state.folder !== rootHandle) return;

      let dataReloaded = 0;
      if (await imgLib.syncCidMapFromDisk(rootHandle)) dataReloaded++;

      const byId = new Map(state.docs.map((d) => [d.id, d]));
      const dirtyIds = new Set(state.docs.filter(isDirty).map((d) => d.id));
      const known = new Map(state.docs.filter((d) => d.kind === 'folder' && d.text !== null).map((d) => [d.id, d.mtime]));
      const diff = diffFolderScan(state.folderEntries, entries, dirtyIds, known);
      state.folderEntries = entries;
      let reloaded = 0;
      for (const e of diff.updated) {
        const d = byId.get(e.id);
        if (!d) continue;
        d.entry = e;
        if (d.text === null) {
          d.mtime = e.lastModified;
          d.rev = e.rev;
          continue;
        }
        const r = await readFolderFile(e);
        // Typed in while it was read: that isn't thrown away.
        if (isDirty(d) && r.text !== d.disk) {
          if (!state.conflicts.includes(d)) state.conflicts.push(d);
          continue;
        }
        d.mtime = r.lastModified;
        d.rev = r.rev;
        if (r.text === d.disk) continue;
        d.text = d.disk = r.text;
        reloaded++;
        if (d === state.current && getPane() === 'doc') {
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
          d.rev = r.rev;
          continue;
        }
        if (!state.conflicts.includes(d)) state.conflicts.push(d);
      }
      const removed = new Set(diff.removed.filter((id) => !dirtyIds.has(id)));
      const folderDocs = entries.map((e) => {
        const was = byId.get(e.id);
        return was ? Object.assign(was, { entry: e }) : folderDoc(e);
      });
      const orphans = state.docs.filter((d) => d.kind === 'folder' && !entries.some((e) => e.id === d.id) && !removed.has(d.id));
      removed.forEach((id) => {
        runs.delete(id);
        cache.invalidateFile(id);
        delete allData[id];
        parsedBy.delete(id);
      });
      state.docs = [...folderDocs, ...orphans];

      const pendingDataEdit = getPendingDataEdit();
      const filesOf = (d: Doc, dd: DocData) => [joinRel(ensureDataDir(d, dd), dd.xmlName), joinRel(ensureDataDir(d, dd), DERIVED_NAME)];
      const times = await diskTimes(rootHandle, folderDocs.flatMap((d) => (d.entry && allData[d.id] ? filesOf(d, allData[d.id]) : [])));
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
        const [xmlPath, derivedPath] = filesOf(d, dd);
        if (times.get(xmlPath) && times.get(xmlPath) !== dd.xmlMtime) {
          const r = await readDiskText(rootHandle, xmlPath);
          dd.xmlMtime = r.mtime;
          if (r.text !== dd.xml) {
            dd.xml = r.text;
            parsedBy.delete(d.id);
            if (d === state.current && getPane() === 'xml') code.setInputValue(r.text);
            dataReloaded++;
          }
        }
        if (times.get(derivedPath) && times.get(derivedPath) !== dd.derivedMtime) {
          const r = await readDiskText(rootHandle, derivedPath);
          dd.derivedMtime = r.mtime;
          if (r.text !== dd.prelude) {
            dd.prelude = r.text;
            if (d === state.current && getPane() === 'derived') code.setInputValue(r.text);
            dataReloaded++;
          }
        }
      }

      if (state.current && removed.has(state.current.id)) {
        state.current = null;
        select(state.docs[0] || null);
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
      ui.syncing = false;
      onDisk();
      if (missed) void syncFolder();
    }
  };

  /** The files were replaced here (another branch, a version put back): what is open follows, test data that is gone too. */
  const rereadFolder = async () => {
    while (syncing) await new Promise((r) => setTimeout(r, 30));
    const rootHandle = state.folder;
    if (!rootHandle || isClosed()) return;
    const allData = getAllData();
    let changed = false;
    for (const d of state.docs) {
      const dd = allData[d.id];
      if (!dd || d.kind !== 'folder') continue;
      const dir = ensureDataDir(d, dd);
      if (!(await statDiskFile(rootHandle, joinRel(dir, dd.xmlName))).exists) {
        delete allData[d.id];
        getParsedBy().delete(d.id);
        changed = true;
      } else if (dd.prelude && !(await statDiskFile(rootHandle, joinRel(dir, DERIVED_NAME))).exists) {
        dd.prelude = '';
        changed = true;
      }
    }
    await syncFolder();
    if (!changed || isClosed()) return;
    const { current } = state;
    if (current && !allData[current.id] && (getPane() === 'xml' || getPane() === 'derived')) openPane(current, 'doc');
    dataChanged();
  };

  return {
    connect,
    closeFolder,
    syncFolder,
    rereadFolder,
    paintBanner,
    dispose: () => unfollow(),
  };
}
