/**
 * Studio files tree controller (`@pierre/trees` adapter, row decorators,
 * icon mapping, context menus, active row sync, `+ Add` menu, and what the drawer counts).
 */
import { FileTree, type FileTreeRowAttributes, type FileTreeRowDecoration, type FileTreeRowDecorationContext } from '@pierre/trees';
import { tidy, titled } from '../../core/contextMenu';
import { onIconPackChange, type UiIconName } from '../../icons';
import { keyHint as mod, plural } from '../../core/dom';
import { menu, type MenuItem } from '../../workspace/ui/kit';
import type { FileState } from '../../workspace/git';
import { DataSet } from '../../testData/dataSet';
import { supportsFolderPicker } from '../folderSync';
import { CID_MAP_NAME, CID_MAP_PATH, IMAGES_FOLDER, ImageIndex, LibImage, CidMap, brokenCidMappings, cidsForImage, missingCids } from '../imageLibrary';
import { FOLDER_ICON_CSS, folderIconVars, treeSprite } from '../studioIcons';
import { currentThemeInfo, onThemeChange } from '../../ui/theme';
import { followSpacing, treeRowHeight } from '../../ui/spacing';
import { spaced } from '../../ui/spacing/scale';
import { createTreeFilter } from '../../ui/treeFilter';
import { DERIVED_NAME, StudioTree, buildStudioTree, compareByRank, entryAt } from '../studioTree';
import { createTreeOpenState } from './treeOpenState';
import { Doc, DocData, isDirty } from './types';
import type { StudioUi } from './ui.svelte';

/** What a file is, on top of its menu. */
const KIND_ICON: Record<string, UiIconName> = { doc: 'mail', xml: 'code', vm: 'code', derived: 'code', case: 'data', cases: 'data', image: 'tImage', images: 'tImage', cidmap: 'data' };

export const TREE_LABELS = { searchPlaceholder: 'Filter files…', searchAriaLabel: 'Filter files', contextMenuTrigger: 'Actions' };

const TREE_CSS = `
[data-type="item"][data-active-file="true"] { color: var(--trees-accent-override, #7fbbb3); font-weight: 600; }
[data-type="item"][data-case-on="true"] { color: var(--trees-fg-override); font-weight: 600; }
[data-type="item"][data-data-off="true"] { opacity: .55; }
/* Every icon in one column: a file leaves the room a folder's chevron takes. */
[data-type="item"] { --icon-gap: 5px; gap: 0; }
[data-item-section="content"] { margin-left: var(--icon-gap); }
[data-type="item"][data-folder] [data-item-section="content"] { margin-left: 0; }
[data-type="item"]:not([data-folder]) > [data-item-section="icon"] { margin-left: var(--trees-icon-width); }
[data-type="item"][data-case-row="true"] [data-item-section="icon"] { display: none; }
[data-type="item"][data-case-row="true"] [data-item-section="content"] { margin-left: calc(2 * var(--trees-icon-width) + var(--icon-gap)); }
[data-file-tree-search-container] { display: flex; padding: 7px var(--mhw-tree-tools, 8px) 5px 8px; box-sizing: border-box; }
[data-file-tree-search-input] { flex: 1; min-width: 0; width: auto; margin: 0; box-sizing: border-box; box-shadow: var(--mhw-tree-field, none); }
${FOLDER_ICON_CSS}
`;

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
  let sortFn = compareByRank(treeModel.rank);
  let treeSig: string | null = null;
  let syncingSel = false;
  let activePath: string | null = null;
  let selectedFor: string | null = null;
  const newGroups = new Set<string>();
  const openState = createTreeOpenState();
  /** The opened folder the painted tree belongs to ('' without one). */
  let scope = '';

  const recordOpen = () => {
    const open = new Set(treeFilter.openPaths().map((p) => (p.endsWith('/') ? p : `${p}/`)));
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
      const row = tree.getItem(path);
      return [
        ...(row && 'toggle' in row ? [{ label: row.isExpanded() ? 'Close' : 'Open', icon: 'folder' as const, run: () => row.toggle() }] : []),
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

  const decorate = ({ item }: FileTreeRowDecorationContext): FileTreeRowDecoration | null => {
    const e = entryAt(treeModel, item.path);
    if (!e || e.kind === 'dir') return null;
    const warn = 'var(--mj-warn, #dbbc7f)';
    const bad = 'var(--mj-danger, #e67e80)';
    const current = getCurrent();
    const folder = getFolder();
    const imgLib = getImgLib();
    if (e.kind === 'series') return { text: String(e.count), title: `${plural(e.count, 'file')} named alike, numbered (grouped here)` };
    if (e.kind === 'images') {
      const miss = current?.text ? missingCids(current.text, imgLib.lib) : [];
      if (miss.length) {
        return {
          text: `${miss.length} !`,
          title: `${plural(miss.length, 'image')} missing: ${current!.name} uses ${miss.map((m) => `cid:${m}`).join(', ')}: no image of that name here (add images or map IDs in ${CID_MAP_NAME})`,
          parts: [{ text: `${miss.length} !`, color: warn }],
        };
      }
      return imgLib.lib.images.length
        ? { text: String(imgLib.lib.images.length), title: `${plural(imgLib.lib.images.length, 'image')}: cid:logo in an email takes logo.png (any case, .png .jpg .gif…); use ${CID_MAP_NAME} when IDs don’t match filenames` }
        : { text: 'add', title: 'Add the images the emails use (right-click, or drop them on Studio)' };
    }
    if (e.kind === 'cidmap') {
      if (imgLib.cidMapError) return { text: 'invalid', title: imgLib.cidMapError, parts: [{ text: 'invalid', color: bad }] };
      const broken = brokenCidMappings(imgLib.cidMap, imgLib.lib);
      if (broken.length) {
        return {
          text: `${broken.length} !`,
          title: `${plural(broken.length, 'missing file')}. Mapped filenames not found: ${broken.map((b) => `cid:${b.cid} → ${b.target}`).join(', ')}`,
          parts: [{ text: `${broken.length} !`, color: warn }],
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
        if (!dd.xml.trim()) return { text: 'paste XML', title: `Paste the XML into this file (${mod('V')})`, parts: [{ text: 'paste XML', color: warn }] };
        if (p?.error) return { text: 'invalid', title: p.error, parts: [{ text: 'invalid', color: bad }] };
        const set = p?.set;
        if (!set || !set.cases.length) return { text: 'no records', title: 'No repeated record found (one per case, like <letter>)', parts: [{ text: 'no records', color: warn }] };
        return { text: String(set.cases.length), title: `${plural(set.cases.length, 'case')}, one per <${set.record}>` };
      }
      case 'derived': {
        const n = missingFor(d).length;
        if (n) return { text: `${n} !`, title: `${plural(n, 'value')} missing. Not set: ${missingFor(d).join(', ')}`, parts: [{ text: `${n} !`, color: warn }] };
        const g = guessesIn(dd.prelude);
        if (g) return { text: `${g} to check`, title: 'Lines marked ## guess or ## unknown: check them against the Java side' };
        return null;
      }
      case 'cases':
        return dd.autoSaveCases ? { text: 'auto', title: 'Rendered cases (.eml + .html) auto-save to cases/' } : null;
      case 'case':
        if (d === current && dd.on && dd.active === e.index && caseShown()) {
          const err = previewError();
          return err ? { text: 'error', title: err, parts: [{ text: 'error', color: bad }] } : { icon: 'mhw-ico-eye', title: 'The preview shows this case' };
        }
        return null;
    }
    return null;
  };

  const paintFolders = (theme = currentThemeInfo()) => Object.entries(folderIconVars(theme)).forEach(([name, value]) => ui.els.tree?.style.setProperty(name, value));
  const offTheme = onThemeChange(paintFolders);
  const offPack = onIconPackChange(() => {
    paintFolders();
    tree.setIcons(iconsFor(treeModel));
  });

  const tree = new FileTree({
    paths: [],
    flattenEmptyDirectories: false,
    sort: (a, b) => sortFn(a, b),
    density: 'compact',
    itemHeight: treeRowHeight(),
    search: true,
    fileTreeSearchMode: 'expand-matches',
    searchBlurBehavior: 'keep',
    onSearchChange: () => treeFilter.onSearchChange(),
    labels: TREE_LABELS,
    icons: { set: 'complete', colored: true, spriteSheet: treeSprite() },
    unsafeCSS: spaced(TREE_CSS),
    getRowAttributes: (row) => {
      const e = entryAt(treeModel, row.path);
      const attrs: Record<string, string> = {};
      if (row.path === activePath || `${row.path}/` === activePath) attrs['data-active-file'] = 'true';
      if (row.kind === 'directory') attrs['data-folder'] = !e ? 'plain' : e.kind === 'dir' ? (e.holds ?? 'plain') : e.kind === 'doc' ? 'mail' : e.kind === 'series' ? 'series' : e.kind === 'images' ? 'images' : 'cases';
      if (e && e.kind === 'case') attrs['data-case-row'] = 'true';
      if (e && e.kind === 'case') {
        const dd = allData[e.id];
        if (dd && dd.on && dd.active === e.index && getCurrent()?.id === e.id) attrs['data-case-on'] = 'true';
      }
      if (e && e.kind === 'doc' && allData[e.id] && !allData[e.id].on) attrs['data-data-off'] = 'true';
      return attrs as unknown as FileTreeRowAttributes;
    },
    renderRowDecoration: decorate,
    composition: {
      contextMenu: {
        enabled: true,
        triggerMode: 'both',
        buttonVisibility: 'when-needed',
        onOpen: (item, ctx) => {
          const file = diskPath(item.path);
          const own = menuFor(item.path);
          // Before what removes the file, which ends its menu.
          const last = own.findIndex((x) => x.danger);
          const items = file && own.length ? [...own.slice(0, last < 0 ? undefined : last), ...getVersions().menuFor(file), { separator: true, label: '' }, ...(last < 0 ? [] : own.slice(last))] : own;
          if (!items.length) return ctx.close({ restoreFocus: false });
          const name = item.path.replace(/\/$/, '').split('/').pop() || '';
          const row = entryAt(treeModel, item.path);
          menu(ctx.anchorRect, tidy([titled(name.slice(0, 40), KIND_ICON[row?.kind || ''] || 'folder'), ...items]), { align: 'left', onClose: () => ctx.close({ restoreFocus: false }) });
        },
      },
    },
    onExpandedChange: () => recordOpen(),
    onSelectionChange: (paths) => {
      if (syncingSel || !paths.length) return;
      const path = paths.find((p) => p !== selectedFor) ?? paths[paths.length - 1];
      const e = entryAt(treeModel, path);
      if (!e || e.kind === 'dir' || e.kind === 'series' || e.kind === 'cases' || e.kind === 'images' || e.kind === 'image') return;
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
  const offSpacing = followSpacing(tree);

  const treeFilter = createTreeFilter(() => tree, () => syncTreeActive());

  /** An email with test data: its name opens the email, its chevron the data under it. */
  const onRowClick = (ev: MouseEvent) => {
    if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    const hit = ev.composedPath().filter((n): n is HTMLElement => n instanceof HTMLElement || n instanceof SVGElement);
    const row = hit.find((n) => n.dataset?.type === 'item');
    const path = row?.dataset.itemPath;
    if (!row || !path || entryAt(treeModel, path)?.kind !== 'doc') return;
    const item = tree.getItem(path);
    if (!item || !('toggle' in item)) return;
    ev.preventDefault();
    ev.stopPropagation();
    // The tree waits for the click of each press: this one is done.
    if ('pointerId' in ev) row.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: Number(ev.pointerId) }));
    item.focus();
    const chevron = hit.some((n) => n.dataset?.itemSection === 'icon');
    if (chevron || (activePath && entryAt(treeModel, path) === entryAt(treeModel, activePath))) item.toggle();
    else selectOnly(path);
  };

  const iconsFor = (t: StudioTree) => {
    const byPath: Record<string, string> = {};
    // One that opens keeps its chevron there and has its envelope after it, like the folders.
    t.docPath.forEach((p) => !p.endsWith('/') && (byPath[p] = 'mhw-ico-mail'));
    t.xmlPath.forEach((p) => (byPath[p] = 'mhw-ico-xml'));
    t.derivedPath.forEach((p) => (byPath[p] = 'mhw-ico-derived'));
    if (t.cidMapPath) byPath[t.cidMapPath] = 'mhw-ico-map';
    t.imagePaths.forEach((p) => (byPath[p] = 'mhw-ico-image'));
    return { set: 'complete' as const, colored: true, spriteSheet: treeSprite(), byPath };
  };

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

  const syncTreeActive = () => {
    const d = getCurrent();
    const pane = getPane();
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
                ? treeModel.casePaths.get(d.id)?.[dataOf(d)?.active ?? 0] ?? treeModel.docPath.get(d.id)
                : treeModel.docPath.get(d.id);
    const moved = (next ?? null) !== activePath;
    activePath = next ?? null;
    if (!treeSig && treeSig !== '') return;
    if (moved && activePath) {
      let acc = '';
      // Not itself: an email's data opens from its chevron.
      activePath
        .replace(/\/$/, '')
        .split('/')
        .slice(0, -1)
        .forEach((part) => {
          acc += `${part}/`;
          // After a reload, a folder the user had closed stays closed.
          if (isRestoring() && openState.get(scope, acc) === false) return;
          const item = tree.getItem(acc) || tree.getItem(acc.slice(0, -1));
          if (item && 'expand' in item && !item.isExpanded()) item.expand();
        });
    }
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
    sortFn = compareByRank(treeModel.rank);
    const sig = treeModel.paths.join('\n');
    scope = folder ? folderName() : '';
    if (treeSig === null) {
      ui.els.tree.addEventListener('click', onRowClick, true);
      paintFolders();
      tree.render({ containerWrapper: ui.els.tree });
    }
    syncingSel = true;
    try {
      if (sig !== treeSig) {
        const dirs = treeModel.paths.filter((p) => p.endsWith('/'));
        const curPath = current ? treeModel.docPath.get(current.id) || '' : '';
        const open = dirs.filter(
          (p) =>
            newGroups.has((treeModel.entries.get(p) as { id?: string })?.id || '') ||
            (imgLib.revealImages && p === treeModel.imagesPath) ||
            (openState.get(scope, p) ?? (treeModel.entries.get(p)?.kind !== 'images' && (treeModel.entries.get(p)?.kind !== 'series' || curPath.startsWith(p)))),
        );
        newGroups.clear();
        setRevealImages(false);
        treeSig = sig;
        tree.setIcons(iconsFor(treeModel));
        treeFilter.resetPaths(treeModel.paths, { initialExpandedPaths: open });
        // resetPaths also opens the parents of an open folder: close those again.
        if (!treeFilter.isNarrowed()) tree.setExpandedPaths(open);
        selectedFor = null;
      }
      const marks = new Map<string, 'added' | 'modified'>();
      treeModel.entries.forEach((e, path) => {
        const file = diskPath(path);
        const state = file ? getVersions().stateOf(file) : 'unmodified';
        if (state === 'added' || state === 'modified') marks.set(path, state);
        else if (e.kind === 'doc' && isDirty(docById(e.id)!)) marks.set(path, 'modified');
      });
      tree.setGitStatus(Array.from(marks, ([path, status]) => ({ path, status })));
    } finally {
      syncingSel = false;
    }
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
    if (!path) return;
    let acc = '';
    path
      .split('/')
      .slice(0, -1)
      .forEach((part) => {
        acc += `${part}/`;
        const item = tree.getItem(acc) || tree.getItem(acc.slice(0, -1));
        if (item && 'expand' in item) item.expand();
      });
    requestAnimationFrame(() => tree.scrollToPath(path, { focus: true, offset: 'nearest' }));
  };

  return {
    newGroups,
    get treeModel() {
      return treeModel;
    },
    get activePath() {
      return activePath;
    },
    refreshLabels: () => {
      if (treeSig !== null) tree.setLabels(TREE_LABELS);
    },
    syncTreeActive,
    selectOnly,
    openPath: (path: string) => selectOnly(tree.getItem(path) ? path : path.replace(/\/$/, '')),
    refreshTree,
    openAddMenu,
    paintDrawer,
    revealCasePath,
    dispose: () => {
      offTheme();
      offPack();
      offSpacing();
      tree.cleanUp();
    },
  };
}
