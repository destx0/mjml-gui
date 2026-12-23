/**
 * Versions of Studio's folder (src/versions): the emails, their test data and
 * the images in a local Git history. The same Changes and Graph as a
 * project's; `studio.json` (what is open, panel sizes) and rendered cases
 * aren't versioned.
 */
import { pref } from '../../settings/preferences';
import { parseDataXml, renderCase } from '../../testData/dataSet';
import { VELOCITY_SYNTAX_RE } from '../../templating/velocity';
import { mountComponent } from '../../ui/kit';
import { createVersions } from '../../versions/controller';
import ChangesView from '../../versions/ChangesView.svelte';
import GraphView from '../../versions/GraphView.svelte';
import { leaf } from '../../versions/types';
import { Author, FileStatus, Repo, createRepo } from '../../workspace/git';
import { kvGet } from '../../workspace/idb';
import { toast } from '../../workspace/ui/kit';
import { isSkippedDir, requestFolderPermission, supportsFolderPicker } from '../folderSync';
import { CID_MAP_NAME, isImageFile } from '../imageLibrary';
import { isHtmlFile } from '../store';
import { joinRel, readDiskText } from '../studioFolder';
import { DERIVED_NAME } from '../studioTree';
import type { Pane } from './dataController';
import { CLS, Doc, DocData, DrawerView, h } from './types';

const isEmailPath = (path: string) => isHtmlFile({ name: leaf(path) }) && leaf(path).toLowerCase() !== DERIVED_NAME.toLowerCase();
/** What a version holds: emails, test data, stylesheets and images. */
const isVersioned = (path: string) => /\.(html?|vm|xml|css)$/i.test(path) || leaf(path) === CID_MAP_NAME || isImageFile({ name: leaf(path) });

export interface VersionsControllerDeps {
  getFolder: () => FileSystemDirectoryHandle | null;
  getPendingFolder: () => FileSystemDirectoryHandle | null;
  folderName: () => string;
  getDocs: () => Doc[];
  getCurrent: () => Doc | null;
  dataOf: (d: Doc | null) => DocData | null;
  ensureDataDir: (d: Doc, dd: DocData) => string;
  previewAssets: (html: string) => string;
  flushSaves: () => Promise<void>;
  /** The files on disk were replaced: buffers and test data are read again. */
  rereadFolder: () => Promise<void>;
  openFolder: () => Promise<void>;
  reconnect: () => Promise<void>;
  openPane: (d: Doc, p: Pane) => void;
  openCidMap: () => void;
  /** This view of the drawer is on screen. */
  viewShown: (view: DrawerView) => boolean;
  /** How many files changed (null: no versions here) and the branch. */
  paint: (changes: number | null, branch: string) => void;
}

export function createStudioVersions(deps: VersionsControllerDeps) {
  const { getFolder, getPendingFolder, folderName, getDocs, getCurrent, dataOf, ensureDataDir, previewAssets, flushSaves, rereadFolder, openFolder, reconnect, openPane, openCidMap, viewShown, paint } = deps;

  let author: Author = { name: '', email: '' };
  void kvGet<Author>('author').then((a) => a && (author = a), () => undefined);

  let folder: FileSystemDirectoryHandle | null = null;
  let repo: Repo | null = null;
  let changes: FileStatus[] = [];
  let branch = '';
  /** null: not known yet. */
  let started: boolean | null = null;
  /** Another folder is another history. */
  let visit = 0;
  let seq = 0;
  let timer = 0;
  let disposed = false;

  const useFolder = () => {
    const next = getFolder();
    if (next === folder) return;
    folder = next;
    visit++;
    changes = [];
    branch = '';
    started = next ? null : false;
    repo = next ? createRepo(next, '', () => author, { track: isVersioned, skipDir: isSkippedDir }) : null;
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
        const [status, name] = is ? await Promise.all([r.status(), r.currentBranch()]) : [[], ''];
        if (at !== seq || disposed) return;
        started = is;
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
  };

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
        html = renderCase(text, cases[Math.min(dd.active, cases.length - 1)], derived);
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
        title: 'Keeps a first version of the emails, test data and images in this folder. It stays on this computer (Git, in the folder itself).',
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
    currentPath: () => {
      const d = getCurrent();
      return d?.kind === 'folder' ? d.path : undefined;
    },
    suggest: () => {
      const d = getCurrent();
      const name = d?.kind === 'folder' ? d.name : folderName();
      return pref('versionMessage').replace(/\{file\}/g, name).replace(/\{project\}/g, folderName()).trim() || `Update ${name}`;
    },
  });

  const changesEl = h('div', `${CLS}-versions`);
  const graphEl = h('div', `${CLS}-versions`);
  const mounted = [mountComponent(ChangesView, { versions }, changesEl), mountComponent(GraphView, { versions }, graphEl)];

  return {
    changesEl,
    graphEl,
    versions,
    isOn: () => !!started,
    onDisk,
    refresh,
    /** The drawer shows Changes or the graph. */
    shown: (view: DrawerView) => (view === 'graph' ? versions.showGraph() : view === 'changes' && versions.changed()),
    dispose: () => {
      disposed = true;
      clearTimeout(timer);
      mounted.forEach((m) => m.destroy());
      versions.dispose();
    },
  };
}
