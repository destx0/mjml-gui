/**
 * Versions of Studio's folder (src/versions): the emails, their test data and
 * the images in a local Git history. The same Changes and Graph as a
 * project's; `studio.json` (what is open, panel sizes) and rendered cases
 * aren't versioned.
 */
import { createChangeMarks } from '../../codeEditor/changeMarks';
import type { EditorOps } from '../../codeEditor/editorOps';
import { pref } from '../../settings/preferences';
import { parseDataXml, renderCase } from '../../testData/dataSet';
import type { IncludeFiles } from '../../templating/includes';
import { VELOCITY_SYNTAX_RE } from '../../templating/velocity';
import { createVersions } from '../../versions/controller';
import { leaf } from '../../versions/types';
import { Author, FileState, FileStatus, Repo, createRepo } from '../../workspace/git';
import { pageId } from '../../core/daemon';
import { daemonDir, onFolderChange } from '../../workspace/daemonFs';
import { kvGet } from '../../workspace/idb';
import type { MenuItem } from '../../workspace/ui/kit';
import { toast } from '../../workspace/ui/kit';
import { skippedDirs, requestFolderPermission, supportsFolderPicker } from '../folderSync';
import { CID_MAP_NAME, CID_MAP_PATH } from '../imageLibrary';
import { isHtmlFile } from '../store';
import { joinRel, readDiskText } from '../studioFolder';
import { DERIVED_NAME } from '../studioTree';
import type { Pane } from './dataController';
import { Doc, DocData, DrawerView } from './types';

const isEmailPath = (path: string) => isHtmlFile({ name: leaf(path) }) && leaf(path).toLowerCase() !== DERIVED_NAME.toLowerCase();
/** What a version holds: emails, test data, stylesheets and images. */
const VERSIONED = /(\.(html?|vm|xml|css|png|jpe?g|gif|webp|svg|bmp)|(^|\/)cid-map\.json)$/i;

export interface VersionsControllerDeps {
  getFolder: () => FileSystemDirectoryHandle | null;
  getPendingFolder: () => FileSystemDirectoryHandle | null;
  folderName: () => string;
  getDocs: () => Doc[];
  getCurrent: () => Doc | null;
  getPane: () => Pane;
  getCode: () => EditorOps;
  dataOf: (d: Doc | null) => DocData | null;
  ensureDataDir: (d: Doc, dd: DocData) => string;
  previewAssets: (html: string) => string;
  filesFor: (d: Doc) => IncludeFiles;
  flushSaves: () => Promise<void>;
  /** The files on disk were replaced: buffers and test data are read again. */
  rereadFolder: () => Promise<void>;
  openFolder: () => Promise<void>;
  reconnect: () => Promise<void>;
  openPane: (d: Doc, p: Pane) => void;
  openCidMap: () => void;
  /** This view of the drawer is on screen. */
  viewShown: (view: DrawerView) => boolean;
  /** Opens the drawer at a view. */
  showView: (view: DrawerView) => void;
  /** How many files changed (null: no versions here) and the branch. */
  paint: (changes: number | null, branch: string) => void;
}

export function createStudioVersions(deps: VersionsControllerDeps) {
  const { getFolder, getPendingFolder, folderName, getDocs, getCurrent, getPane, getCode, dataOf, ensureDataDir, previewAssets, filesFor, flushSaves, rereadFolder, openFolder, reconnect, openPane, openCidMap, viewShown, showView, paint } = deps;

  let author: Author = { name: '', email: '' };
  void kvGet<Author>('author').then((a) => a && (author = a), () => undefined);

  let folder: FileSystemDirectoryHandle | null = null;
  let repo: Repo | null = null;
  let changes: FileStatus[] = [];
  let branch = '';
  /** null: not known yet. */
  let started: boolean | null = null;
  /** The last version as read: another one means Git was used outside. */
  let head: string | null = null;
  /** The folder's `.git` only points at a repository in another folder. */
  let elsewhere = false;
  /** Another folder is another history. */
  let visit = 0;
  let seq = 0;
  let timer = 0;
  let disposed = false;
  let unfollow: () => void = () => undefined;

  const useFolder = () => {
    const next = getFolder();
    if (next === folder) return;
    folder = next;
    visit++;
    changes = [];
    branch = '';
    started = next ? null : false;
    unfollow();
    // The server tells of a commit made elsewhere, and of a file changed there.
    unfollow = onFolderChange(next, pageId, ({ git }) => (git ? void lookAtGit() : onDisk()));
    repo = next ? createRepo(next, '', () => ({ author, scope: { track: VERSIONED, skipDir: skippedDirs() } })) : null;
  };

  /** The repository, what changed and the branch, read again. */
  const refresh = async () => {
    clearTimeout(timer);
    timer = 0;
    useFolder();
    const at = ++seq;
    const r = repo;
    if (r) {
      try {
        const is = await r.isRepo();
        const [status, name, last, away] = is ? await Promise.all([r.status(), r.currentBranch(), r.head(), false]) : [[], '', null, await r.isElsewhere()];
        if (at !== seq || disposed) return;
        started = is;
        head = last;
        elsewhere = away;
        changes = status;
        branch = name;
      } catch {
        // A file went away while it was read: the next save or sync reads it again.
        if (at !== seq || disposed) return;
        if (started === null) started = false;
      }
    }
    versions.changed();
    paint(started ? versions.state.changes.length : null, branch);
    marks.reset();
  };

  /** Back from another window: a commit, a pull or another branch may have been made there. */
  const onFocus = () => document.visibilityState !== 'hidden' && !daemonDir(folder) && void lookAtGit();
  const lookAtGit = async () => {
    const r = repo;
    if (disposed || !r || started === null) return;
    try {
      const [is, last, name] = await Promise.all([r.isRepo(), r.head(), r.currentBranch()]);
      if (disposed || r !== repo || (is === started && (!is || (last === head && name === branch)))) return;
      await versions.moved();
    } catch {
      // The folder went away: Studio says so itself.
    }
  };
  window.addEventListener('focus', onFocus);

  /** The file whose code is on screen, as the repository calls it. */
  const openPath = () => {
    const d = getCurrent();
    const pane = getPane();
    if (pane === 'cidmap') return folder ? CID_MAP_PATH : null;
    if (d?.kind !== 'folder') return null;
    const dd = dataOf(d);
    if (dd && (pane === 'xml' || pane === 'derived')) return joinRel(ensureDataDir(d, dd), pane === 'xml' ? dd.xmlName : DERIVED_NAME);
    return d.path ?? null;
  };
  const stateOf = (path: string): FileState => (started && changes.find((c) => c.path === path)?.state) || 'unmodified';

  const marks = createChangeMarks({
    code: getCode,
    current: () => (repo && started && getPane() !== 'case' ? openPath() : null),
    base: async (path) => (repo && head ? repo.readAt(head, path) : null),
    show: (path) => void versions.actions.openWorkingDiff(path),
  });

  /** A file was written, or the folder read again. */
  const onDisk = () => {
    if (disposed) return;
    if (getFolder() !== folder) return void refresh();
    // Without a history there is nothing to compare with.
    if (!started) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => void refresh(), 400);
  };

  const start = async () => {
    const r = repo;
    if (!r || !folder) return;
    if (!(await requestFolderPermission(folder, 'readwrite'))) return toast('Writing to the folder was not allowed', { kind: 'error' });
    try {
      await flushSaves();
      await r.init('First version');
    } catch (err: any) {
      toast(`Couldn’t start the version history: ${err?.message || err}`, { kind: 'error' });
    }
    await refresh();
  };

  /** The email as it was, with its test data of that time where the preview shows it with data. */
  const render = async (oid: string | null, path: string) => {
    if (!repo || !folder) return null;
    const root = folder;
    const r = repo;
    const read = async (p: string) => {
      if (oid) return r.readAt(oid, p);
      const file = await readDiskText(root, p);
      return file.exists ? file.text : null;
    };
    const text = await read(path);
    if (text === null) return null;
    const d = getDocs().find((x) => x.path === path) ?? null;
    const dd = dataOf(d);
    let html = text;
    if (d && dd?.on && VELOCITY_SYNTAX_RE.test(text)) {
      const dir = ensureDataDir(d, dd);
      const xml = (await read(joinRel(dir, dd.xmlName))) ?? dd.xml;
      const derived = (await read(joinRel(dir, DERIVED_NAME))) ?? dd.prelude;
      try {
        const { cases } = parseDataXml(xml, dd.xmlName);
        html = renderCase(text, cases[Math.min(dd.active, cases.length - 1)], derived, filesFor(d));
      } catch {
        html = text;
      }
    }
    return previewAssets(html);
  };

  const versions = createVersions({
    read: () => (repo && started ? { key: `${visit}`, repo, branch, changes } : null),
    missing: () => {
      if (!folder) {
        const pending = getPendingFolder();
        if (pending) return { text: `Open ${pending.name} again to see its versions`, button: 'Open', icon: 'folder', run: reconnect };
        if (!supportsFolderPicker()) return { text: 'Versions are kept in a folder, and this browser can’t open one: use Chrome or Edge' };
        return { text: 'Versions are kept in a folder', button: 'Open a folder', icon: 'folder', run: openFolder };
      }
      if (started === null) return null;
      return {
        text: `No versions of ${folderName()} yet`,
        button: 'Start version history',
        icon: 'branch',
        title: elsewhere
          ? 'This folder belongs to a Git repository in another folder (a worktree or a submodule), which the browser can’t open. Starting here keeps mahMail’s own history beside it.'
          : 'Keeps a first version of the emails, test data and images in this folder. It stays on this computer (Git, in the folder itself).\nIs this folder part of a Git repository? Open the repository’s top folder instead, and its history is here.',
        run: start,
      };
    },
    flush: flushSaves,
    reload: rereadFolder,
    refresh,
    graphShown: () => viewShown('graph'),
    isVisual: isEmailPath,
    render,
    open(path) {
      if (leaf(path) === CID_MAP_NAME) return openCidMap();
      const own = getDocs().find((d) => d.path === path);
      if (own) return openPane(own, 'doc');
      for (const d of getDocs()) {
        const dd = dataOf(d);
        if (!dd || d.kind !== 'folder') continue;
        const dir = ensureDataDir(d, dd);
        if (path === joinRel(dir, dd.xmlName)) return openPane(d, 'xml');
        if (path === joinRel(dir, DERIVED_NAME)) return openPane(d, 'derived');
      }
      return false;
    },
    currentPath: () => openPath() ?? undefined,
    suggest: () => {
      const d = getCurrent();
      const name = d?.kind === 'folder' ? d.name : folderName();
      return pref('versionMessage').replace(/\{file\}/g, name).replace(/\{project\}/g, folderName()).trim() || `Update ${name}`;
    },
  });


  const showFile = (path: string) => {
    showView('graph');
    versions.actions.setScope('file', path);
  };

  return {
    versions,
    marks,
    stateOf,
    openPath,
    /** The graph with the versions of one file. */
    showFile,
    /** Another file's code is on screen. */
    fileShown: () => {
      versions.follow();
      marks.reset();
    },
    /** What a file's menu says about its versions. */
    menuFor(path: string): MenuItem[] {
      if (!started || !VERSIONED.test(path)) return [];
      const state = stateOf(path);
      return [
        { separator: true, label: '' },
        ...(state === 'unmodified' ? [] : [{ label: 'Show changes', icon: 'compare' as const, run: () => void versions.actions.openWorkingDiff(path) }]),
        ...(state === 'added' ? [] : [{ label: 'Its versions', icon: 'history' as const, run: () => showFile(path) }]),
        ...(state === 'unmodified' ? [] : [{ label: 'Discard changes…', icon: 'undo' as const, danger: true, run: () => void versions.actions.discard([path]) }]),
      ];
    },
    isOn: () => !!started,
    onDisk,
    refresh,
    /** The drawer shows Changes or the graph. */
    shown: (view: DrawerView) => (view === 'graph' ? versions.showGraph() : view === 'changes' && versions.changed()),
    dispose: () => {
      disposed = true;
      unfollow();
      clearTimeout(timer);
      window.removeEventListener('focus', onFocus);
      marks.dispose();
      versions.dispose();
    },
  };
}
