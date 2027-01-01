/**
 * Studio files tree controller (ui/tree): what each row looks
 * like and offers, the open one, `+ Add` menu, and what the drawer counts).
 */
import { tidy, titled } from '../../core/contextMenu';
import { onIconPackChange, type UiIconName } from '../../icons';
import { keyHint as mod, plural } from '../../core/dom';
import { menu, type MenuItem } from '../../workspace/ui/kit';
import type { FileState } from '../../workspace/git';
import { DataSet } from '../../testData/dataSet';
import { supportsFolderPicker } from '../folderSync';
import { CID_MAP_NAME, CID_MAP_PATH, IMAGES_FOLDER, ImageIndex, LibImage, CidMap, brokenCidMappings, cidsForImage, missingCids } from '../imageLibrary';
import { type FileKind, type FolderKind, studioIcons } from '../studioIcons';
import { type MountedFileTree, type TreeLook, type TreeMark, type TreeStatus, foldersOf, mountFileTree } from '../../ui/tree';
import { DERIVED_NAME, StudioTree, type TreeEntry, buildStudioTree, entryAt } from '../studioTree';
import { createTreeOpenState } from './treeOpenState';
import { Doc, DocData, isDirty } from './types';
import type { StudioUi } from './ui.svelte';

/** What a file is, on top of its menu. */
const KIND_ICON: Record<string, UiIconName> = { doc: 'mail', xml: 'code', vm: 'code', derived: 'code', case: 'data', cases: 'data', image: 'tImage', images: 'tImage', cidmap: 'data' };

const FILE_ICON: Partial<Record<TreeEntry['kind'], FileKind>> = { doc: 'mail', xml: 'xml', derived: 'derived', cidmap: 'map', image: 'image' };
const folderIcon = (e: TreeEntry | null): FolderKind => (!e ? 'plain' : e.kind === 'dir' ? (e.holds ?? 'plain') : e.kind === 'doc' ? 'mail' : e.kind === 'series' || e.kind === 'images' ? e.kind : 'cases');

export interface TreeControllerDeps {
  ui: StudioUi;
  /** What a file in the folder is since the last version, and what its menu offers for that. */
  getVersions: () => { stateOf: (path: string) => FileState; menuFor: (path: string) => MenuItem[] };
  allData: Record<string, DocData>;
  getDocs: () => Doc[];
  getCurrent: () => Doc | null;
  getPane: () => 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  getFolder: () => FileSystemDirectoryHandle | null;
  getPendingFolder: () => FileSystemDirectoryHandle | null;
  folderName: () => string;
  isRestoring: () => boolean;
  getImgLib: () => {
    lib: ImageIndex;
    libAdded: LibImage[];
    cidMap: CidMap;
    cidMapError: string;
    cidMapOnDisk: boolean;
    revealImages: boolean;
  };
  setRevealImages: (v: boolean) => void;
  dataOf: (d: Doc | null) => DocData | null;
  setOf: (d: Doc | null) => DataSet | null;
  parsedOf: (d: Doc | null) => { set: DataSet | null; error: string } | null;
  missingFor: (d: Doc) => string[];
  guessesIn: (prelude: string) => number;
  caseShown: () => boolean;
  previewError: () => string;
  paneName: (d: Doc, p: 'doc' | 'xml' | 'derived' | 'case' | 'cidmap') => string;
  ensureDataDir: (d: Doc, dd: DocData) => string;
  openPane: (d: Doc, p: 'doc' | 'xml' | 'derived' | 'case') => void;
  openCidMap: () => void;
  pickCase: (d: Doc, i: number) => void;
  showCaseData: (d: Doc, i: number) => void;
  pickXml: (d: Doc) => void;
  pasteXml: (d: Doc) => void;
  setDataOn: (d: Doc, on: boolean) => void;
  removeData: (d: Doc) => void;
  addMissingNow: (d: Doc) => void;
  addMissingCidsToMap: () => boolean;
  clearLibrary: () => Promise<void>;
  promptMapCidToImage: (img: LibImage) => Promise<void>;
  unmapCidKey: (id: string) => Promise<void>;
  dropImage: (img: LibImage) => Promise<void>;
  removeUpload: (d: Doc) => void;
  removeFolderEmail: (d: Doc) => Promise<void>;
  rerenderAll: (d: Doc) => void;
  saveCasesForDoc: (d: Doc) => Promise<number>;
  setAutoSaveCasesForDoc: (d: Doc, on: boolean) => Promise<void>;
  exportAllEml: (d: Doc) => Promise<void>;
  exportCaseEml: (d: Doc, i: number) => Promise<void>;
  newFile: () => Promise<void>;
  openFolder: () => Promise<void>;
  /** Ask for emails, or images for the library (or a folder of them). */
  addFiles: () => void;
  addImages: (folder?: boolean) => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createTreeController(deps: TreeControllerDeps) {
  const {
    ui,
    getVersions,
    allData,
    getDocs,
    getCurrent,
    getPane,
    getFolder,
    getPendingFolder,
    folderName,
    isRestoring,
    getImgLib,
    setRevealImages,
    dataOf,
    setOf,
    parsedOf,
    missingFor,
    guessesIn,
    caseShown,
    previewError,
    paneName,
    ensureDataDir,
    openPane,
    openCidMap,
    pickCase,
    showCaseData,
    pickXml,
    pasteXml,
    setDataOn,
    removeData,
    addMissingNow,
    addMissingCidsToMap,
    clearLibrary,
    promptMapCidToImage,
    unmapCidKey,
    dropImage,
    removeUpload,
    removeFolderEmail,
    rerenderAll,
    saveCasesForDoc,
    setAutoSaveCasesForDoc,
    exportAllEml,
    exportCaseEml,
    newFile,
    openFolder,
    addFiles,
    addImages,
    say,
  } = deps;

  let treeModel: StudioTree = buildStudioTree([], () => null, false);
  let treeSig: string | null = null;
  /** In the page from the first `refreshTree` on. */
  let files: MountedFileTree | null = null;
  let activePath: string | null = null;
  let selectedFor: string | null = null;
  const newGroups = new Set<string>();
  const openState = createTreeOpenState();
  /** The opened folder the painted tree belongs to ('' without one). */
  let scope = '';

  const recordOpen = () => {
    const open = new Set(files?.tree.openFolders());
    openState.record(scope, treeModel.paths.filter((p) => p.endsWith('/')), (p) => open.has(p));
  };

  const docById = (id: string) => getDocs().find((x) => x.id === id) || null;

  /** The file on disk behind a row; '' for one that is none (a folder, a case, an added file). */
  const diskPath = (path: string): string => {
    const e = entryAt(treeModel, path);
    if (!e || !getFolder()) return '';
    if (e.kind === 'cidmap') return CID_MAP_PATH;
    if (e.kind === 'image') {
      const img = getImgLib().lib.images.find((i) => i.name.toLowerCase() === e.name.toLowerCase());
      return (img?.source === 'folder' && img.path) || '';
    }
    const d = 'id' in e ? docById(e.id) : null;
    if (d?.kind !== 'folder') return '';
    if (e.kind === 'doc') return d.path ?? '';
    const dd = dataOf(d);
    return dd && (e.kind === 'xml' || e.kind === 'derived') ? `${ensureDataDir(d, dd)}/${e.kind === 'xml' ? dd.xmlName : DERIVED_NAME}`.replace(/^\//, '') : '';
  };

  const docItems = (d: Doc): MenuItem[] => {
    const dd = dataOf(d);
    if (!dd) {
      return [
        { label: 'Add test data', icon: 'data', hint: 'By hand or from XML', run: () => openPane(d, 'case') },
        { label: 'Import test data (XML)…', icon: 'upload', run: () => pickXml(d) },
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
    const current = getCurrent();
    const folder = getFolder();
    const imgLib = getImgLib();
    const miss = current?.text ? missingCids(current.text, imgLib.lib) : [];
    return [
      { label: 'Add images…', icon: 'upload', hint: folder ? `Saves to ${IMAGES_FOLDER}/` : '.png .jpg .gif', run: () => addImages() },
      { label: 'Add a folder of images…', icon: 'folder', run: () => addImages(true) },
      { separator: true, label: '' },
      { label: `Open ${CID_MAP_NAME}`, icon: 'code', hint: 'Map cid: IDs → filenames', run: () => openCidMap() },
      ...(miss.length ? [{ label: `Add ${miss.length} missing ID${miss.length === 1 ? '' : 's'} to ${CID_MAP_NAME}`, icon: 'plus' as const, run: () => addMissingCidsToMap() }] : []),
      ...(!folder && imgLib.libAdded.length
        ? [{ separator: true, label: '' }, { label: `Remove the ${plural(imgLib.libAdded.length, 'added image')}`, icon: 'trash' as const, danger: true, run: () => void clearLibrary() }]
        : []),
    ];
  };

  const menuFor = (path: string): MenuItem[] => {
    const e = entryAt(treeModel, path);
    if (!e || e.kind === 'dir' || e.kind === 'series') {
      const tree = files!.tree;
      return [
        { label: tree.isOpen(path) ? 'Close' : 'Open', icon: 'folder', run: () => tree.toggle(path) },
        { separator: true, label: '' },
        { label: 'New email', icon: 'plus', run: () => void newFile() },
        { label: 'Add files…', icon: 'upload', run: () => addFiles() },
      ];
    }
    const current = getCurrent();
    const folder = getFolder();
    const imgLib = getImgLib();
    if (e.kind === 'images') return libraryItems();
    if (e.kind === 'cidmap') {
      const miss = current?.text ? missingCids(current.text, imgLib.lib) : [];
      return [
        { label: `Open ${CID_MAP_NAME}`, icon: 'code', run: () => openCidMap() },
        ...(miss.length ? [{ label: `Add ${miss.length} missing ID${miss.length === 1 ? '' : 's'}`, icon: 'plus' as const, run: () => addMissingCidsToMap() }] : []),
      ];
    }
    if (e.kind === 'image') {
      const img = imgLib.lib.images.find((i) => i.name.toLowerCase() === e.name.toLowerCase());
      if (!img) return [];
      const mappedIds = cidsForImage(img, imgLib.cidMap, imgLib.lib);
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

  const markOf = (path: string): TreeMark | null => {
    const e = entryAt(treeModel, path);
    if (!e || e.kind === 'dir') return null;
    const current = getCurrent();
    const folder = getFolder();
    const imgLib = getImgLib();
    if (e.kind === 'series') return { text: String(e.count), title: `${plural(e.count, 'file')} named alike, numbered (grouped here)` };
    if (e.kind === 'images') {
      const miss = current?.text ? missingCids(current.text, imgLib.lib) : [];
      if (miss.length) {
        return {
          text: `${miss.length} !`,
          title: `${plural(miss.length, 'image')} missing: ${current!.name} uses ${miss.map((m) => `cid:${m}`).join(', ')}: no image of that name here (add images or map IDs in ${CID_MAP_NAME})`, tone: 'warn'
        };
      }
      return imgLib.lib.images.length
        ? { text: String(imgLib.lib.images.length), title: `${plural(imgLib.lib.images.length, 'image')}: cid:logo in an email takes logo.png (any case, .png .jpg .gif…); use ${CID_MAP_NAME} when IDs don’t match filenames` }
        : { text: 'add', title: 'Add the images the emails use (right-click, or drop them on Studio)' };
    }
    if (e.kind === 'cidmap') {
      if (imgLib.cidMapError) return { text: 'invalid', title: imgLib.cidMapError, tone: 'danger' };
      const broken = brokenCidMappings(imgLib.cidMap, imgLib.lib);
      if (broken.length) {
        return {
          text: `${broken.length} !`,
          title: `${plural(broken.length, 'missing file')}. Mapped filenames not found: ${broken.map((b) => `cid:${b.cid} → ${b.target}`).join(', ')}`, tone: 'warn'
        };
      }
      const n = Object.keys(imgLib.cidMap).filter((k) => imgLib.cidMap[k]?.trim()).length;
      return n ? { text: String(n), title: `${plural(n, 'image ID mapping')} in ${folder ? CID_MAP_PATH : CID_MAP_NAME}` } : { text: 'map IDs', title: 'Map cid: image IDs to filenames when they don’t match' };
    }
    if (e.kind === 'image') {
      const img = imgLib.lib.images.find((i) => i.name.toLowerCase() === e.name.toLowerCase());
      if (!img) return null;
      const mappedIds = cidsForImage(img, imgLib.cidMap, imgLib.lib);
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
      case 'doc':
        return dd.on ? null : { text: 'off', title: 'The preview shows the template as written (right-click to preview with the data)' };
      case 'xml': {
        const p = parsedOf(d);
        if (!dd.xml.trim()) return { text: 'paste XML', title: `Paste the XML into this file (${mod('V')})`, tone: 'warn' };
        if (p?.error) return { text: 'invalid', title: p.error, tone: 'danger' };
        const set = p?.set;
        if (!set || !set.cases.length) return { text: 'no records', title: 'No repeated record found (one per case, like <letter>)', tone: 'warn' };
        return { text: String(set.cases.length), title: `${plural(set.cases.length, 'case')}, one per <${set.record}>` };
      }
      case 'derived': {
        const n = missingFor(d).length;
        if (n) return { text: `${n} !`, title: `${plural(n, 'value')} missing. Not set: ${missingFor(d).join(', ')}`, tone: 'warn' };
        const g = guessesIn(dd.prelude);
        if (g) return { text: `${g} to check`, title: 'Lines marked ## guess or ## unknown: check them against the Java side' };
        return null;
      }
      case 'cases':
        return dd.autoSaveCases ? { text: 'auto', title: 'Rendered cases (.eml + .html) auto-save to cases/' } : null;
      case 'case':
        if (d === current && dd.on && dd.active === e.index && caseShown()) {
          const err = previewError();
          return err ? { text: 'error', title: err, tone: 'danger' } : { svg: studioIcons().files.eye, title: 'The preview shows this case' };
        }
        return null;
    }
    return null;
  };

  const look = (path: string): TreeLook => {
    const e = entryAt(treeModel, path);
    const icons = studioIcons();
    const drawing = path.endsWith('/') ? icons.folders[folderIcon(e)][files?.tree.isOpen(path) ? 'open' : 'shut'] : e && FILE_ICON[e.kind] && icons.files[FILE_ICON[e.kind]!];
    const dd = e && 'id' in e ? allData[e.id] : undefined;
    return {
      svg: drawing || undefined,
      active: path === activePath,
      strong: e?.kind === 'case' && !!dd?.on && dd.active === e.index && getCurrent()?.id === e.id,
      dim: e?.kind === 'doc' && !!dd && !dd.on,
      // An email with test data: its name opens the email, its chevron the data under it.
      opens: e?.kind === 'doc',
      mark: markOf(path),
    };
  };
  const offPack = onIconPackChange(() => files?.tree.repaint());

  const pick = (path: string) => {
    const e = entryAt(treeModel, path);
    if (path === selectedFor || !e) return;
    if (e.kind === 'cidmap') {
      selectedFor = path;
      return openCidMap();
    }
    const d = 'id' in e ? docById(e.id) : null;
    if (!d) return;
    selectedFor = path;
    if (e.kind === 'case') pickCase(d, e.index);
    else if (e.kind === 'doc' || e.kind === 'xml' || e.kind === 'derived') openPane(d, e.kind);
  };

  const mount = () =>
    mountFileTree(ui.els.tree, {
      label: 'Files',
      searchLabel: 'Filter files',
      lane: true,
      look,
      onPick: pick,
      onFolders: recordOpen,
      onMenu: (path, anchor, done) => {
        const file = diskPath(path);
        const own = menuFor(path);
        // Before what removes the file, which ends its menu.
        const last = own.findIndex((x) => x.danger);
        const items = file && own.length ? [...own.slice(0, last < 0 ? undefined : last), ...getVersions().menuFor(file), { separator: true, label: '' }, ...(last < 0 ? [] : own.slice(last))] : own;
        if (!items.length) return false;
        const name = path.replace(/\/$/, '').split('/').pop() || '';
        menu(anchor, tidy([titled(name.slice(0, 40), KIND_ICON[entryAt(treeModel, path)?.kind || ''] || 'folder'), ...items]), { align: 'left', onClose: done });
        return true;
      },
    });

  /** The path of what is open. */
  const openNow = (): string | null => {
    const d = getCurrent();
    const pane = getPane();
    if (pane === 'cidmap') return treeModel.cidMapPath;
    if (!d) return null;
    if (pane === 'xml') return treeModel.xmlPath.get(d.id) ?? null;
    if (pane === 'derived') return treeModel.derivedPath.get(d.id) ?? null;
    return (pane === 'case' && treeModel.casePaths.get(d.id)?.[dataOf(d)?.active ?? 0]) || (treeModel.docPath.get(d.id) ?? null);
  };

  const syncTreeActive = () => {
    const d = getCurrent();
    const next = openNow();
    const moved = next !== activePath;
    activePath = next;
    const tree = files?.tree;
    if (!tree) return;
    // Not itself: an email's data opens from its chevron. After a reload, a folder the user had closed stays closed.
    if (moved && next) for (const dir of foldersOf(next)) if (!(isRestoring() && openState.get(scope, dir) === false)) tree.setOpen(dir, true);
    tree.repaint();
    // A case picked while the email's own code is open stays picked.
    const sel = selectedFor && entryAt(treeModel, selectedFor);
    if (sel && sel.kind === 'case' && d && sel.id === d.id) return;
    tree.select(activePath);
    selectedFor = activePath;
  };

  /** What the drawer says about them: how many, unsaved ones, a folder to reopen. */
  const paintDrawer = () => {
    const docs = getDocs();
    ui.pending = getPendingFolder()?.name ?? '';
    ui.folder = getFolder() ? folderName() : '';
    ui.files = { total: docs.length, inFolder: docs.filter((d) => d.kind === 'folder').length, unsaved: docs.filter(isDirty).length };
  };

  const refreshTree = () => {
    const docs = getDocs();
    const current = getCurrent();
    const folder = getFolder();
    const imgLib = getImgLib();
    const pane = getPane();
    treeModel = buildStudioTree(
      docs,
      (id) => {
        const d = docById(id);
        const dd = allData[id];
        return d && dd ? { xmlName: dd.xmlName, cases: setOf(d)?.cases.map((c) => c.label) ?? [] } : null;
      },
      !!folder,
      {
        names: imgLib.lib.images.map((i) => i.name),
        show: docs.some((d) => !!d.text && /\bcid:/i.test(d.text)),
        showMap: !!(folder || Object.keys(imgLib.cidMap).length || imgLib.cidMapOnDisk || pane === 'cidmap'),
      },
    );
    const sig = treeModel.paths.join('\n');
    scope = folder ? folderName() : '';
    const { tree } = (files ??= mount());
    if (sig !== treeSig) {
      const curPath = current ? treeModel.docPath.get(current.id) || '' : '';
      const open = treeModel.paths.filter((p) => {
        if (!p.endsWith('/')) return false;
        const e = treeModel.entries.get(p);
        if (newGroups.has((e as { id?: string })?.id || '') || (imgLib.revealImages && p === treeModel.imagesPath)) return true;
        return openState.get(scope, p) ?? (e?.kind !== 'images' && (e?.kind !== 'series' || curPath.startsWith(p)));
      });
      newGroups.clear();
      setRevealImages(false);
      treeSig = sig;
      tree.setPaths(treeModel.paths, open);
      selectedFor = null;
    }
    const marks = new Map<string, TreeStatus>();
    treeModel.entries.forEach((e, path) => {
      const file = diskPath(path);
      const state = file ? getVersions().stateOf(file) : 'unmodified';
      if (state === 'added' || state === 'modified') marks.set(path, state);
      else if (e.kind === 'doc' && isDirty(docById(e.id)!)) marks.set(path, 'modified');
    });
    tree.setStatus(marks);
    syncTreeActive();
    recordOpen();
    paintDrawer();
  };

  const openAddMenu = (anchor: HTMLElement) => {
    const d = getCurrent();
    const folder = getFolder();
    const items: MenuItem[] = [
      { label: 'New email', icon: 'plus', run: () => void newFile() },
      { label: 'Add files…', icon: 'upload', hint: '.html .vm', run: () => addFiles() },
    ];
    if (supportsFolderPicker()) items.push({ label: 'Open folder…', icon: 'folder', run: () => void openFolder() });
    items.push(
      { label: 'Add images to the library…', icon: 'upload', hint: folder ? `Saves to ${IMAGES_FOLDER}/` : 'For cid: images', run: () => addImages() },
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

  const revealCasePath = (d: Doc, activeIdx: number) => {
    const path = treeModel.casePaths.get(d.id)?.[activeIdx];
    const tree = files?.tree;
    if (!path || !tree) return;
    for (const dir of foldersOf(path)) tree.setOpen(dir, true);
    tree.focus(path);
  };

  return {
    newGroups,
    get treeModel() {
      return treeModel;
    },
    get activePath() {
      return activePath;
    },
    refreshLabels: () => files?.tree.repaint(),
    syncTreeActive,
    openPath: (path: string) => {
      const tree = files?.tree;
      const at = [path, `${path}/`].find((p) => tree?.has(p));
      if (!at) return;
      tree!.select(at);
      pick(at);
    },
    refreshTree,
    openAddMenu,
    paintDrawer,
    revealCasePath,
    dispose: () => {
      offPack();
      files?.destroy();
    },
  };
}
