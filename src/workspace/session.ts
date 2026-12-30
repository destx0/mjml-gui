/**
 * Editor ⇄ workspace binding: which project and file are open, autosave to
 * disk, git status, the library context, and picking up edits made outside
 * the app (VS Code…).
 */
import type { Editor } from 'grapesjs';
import { cmdGetSource } from '../core/contracts';
import { setLibraryContext, setLibraryActions, LibraryContext } from '../library/context';
import { pref } from '../settings/preferences';
import { setLintConfig } from '../compat/lintConfig';
import { setProjectSettings } from '../library/projectSettings';
import { setSavedLinks } from '../inspector/links';
import { Author, FileStatus } from './git';
import { kvGet, kvSet } from './idb';
import { createWorkspace, isMahName, Project, Workspace } from './workspace';
import { boardOf, boardPath, fileOfTag } from '../mah/variants';
import { boardSource } from '../ui/variants/source';
import { closeMah, ensureSassForSource, isMahActive, loadMahSource, updateMahFiles } from '../mah/editor';
import { docKey, renameDoc } from '../mah/editor/state';
import { evictParkedMah, parkCurrentMah, renameParkedMah, tryAdoptMah } from './views/mahPark';
import { toast } from './ui/kit';

export type FileKind = 'email' | 'component';

export interface OpenFile {
  kind: FileKind;
  name: string;
}

/** A file you came from (Edit component): `select` is the index path of what was selected there. */
export interface TrailStep extends OpenFile {
  select?: number[];
}

export interface SessionState {
  workspace: Workspace | null;
  project: Project | null;
  projectName: string;
  file: OpenFile | null;
  /** Parents of the open file, outermost first: the email, then any components opened from it. */
  trail: TrailStep[];
  branch: string;
  changes: FileStatus[];
  saving: boolean;
}


export const evState = 'workspace:state';
export const evFiles = 'workspace:files';
/** The open file was renamed (`state.file` already has the new name). */
export const evRenamed = 'workspace:renamed';

export function createSession(editor: Editor) {
  const state: SessionState = { workspace: null, project: null, projectName: '', file: null, trail: [], branch: 'main', changes: [], saving: false };
  let author: Author = { name: '', email: '' };
  kvGet<Author>('author').then((a) => a && (author = a));

  /** What's on disk for the open file, as we last read or wrote it. */
  let diskText = '';
  /** Canvas source right after loading (unchanged canvas → no write). */
  let loadedText = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let loading = false;
  let loads = 0;
  /** The editor was destroyed: pending timers leave it alone. */
  let destroyed = false;
  editor.on('destroy', () => {
    destroyed = true;
    timer && clearTimeout(timer);
  });
  /** The shared library, opened (and created on first use) once: callers share the same promise. */
  let library: Promise<Project> | null = null;

  const emit = () => editor.trigger(evState, state);
  const filesChanged = () => editor.trigger(evFiles, state);

  // .mah comes back canonically formatted already.
  const readCanvas = () => String(editor.Commands.run(cmdGetSource) || '');

  /** A component whose variants are open side by side: not a file. */
  const board = (file: OpenFile | null) => (file?.kind === 'component' ? boardOf(file.name) : undefined);
  const pathOf = (file: OpenFile) => (board(file) ? boardPath(board(file)!) : file.kind === 'email' ? state.project!.emailPath(file.name) : state.project!.componentPath(file.name));
  const read = async (file: OpenFile) => (board(file) ? boardSource(await allMahFiles(), board(file)!) : file.kind === 'email' ? state.project!.readEmail(file.name) : state.project!.readComponent(file.name));
  const write = (file: OpenFile, src: string) => (file.kind === 'email' ? state.project!.writeEmail(file.name, src) : state.project!.writeComponent(file.name, src));

  let statusTimer: ReturnType<typeof setTimeout> | null = null;
  const refreshStatus = (delay = 250) => {
    statusTimer && clearTimeout(statusTimer);
    statusTimer = setTimeout(async () => {
      const project = state.project;
      if (!project) return;
      try {
        state.changes = await project.repo.status();
        state.branch = await project.repo.currentBranch();
      } catch {
        state.changes = [];
      }
      if (project === state.project) emit();
    }, delay);
  };

  /** Stylesheets under `styles/` that are the shared library's. */
  let shared = new Set<string>();
  /**
   * Project `.mah` files merged with shared library stylesheets:
   * - Shared library styles are always available at `library/styles/…`.
   * - They also act as a fallback at `styles/…` when the project hasn't overridden that file.
   */
  const allMahFiles = async (): Promise<Record<string, string>> => {
    const project = state.project;
    if (!project) return {};
    await writing;
    const own = await project.mahFiles();
    const fromLibrary = new Set<string>();
    shared = fromLibrary;
    if (project.isLibrary || !state.workspace) return own;
    try {
      const lib = await session.library();
      const libStyles = await lib.stylesheets();
      if (!libStyles.length) return own;
      const merged: Record<string, string> = {};
      for (const path of libStyles) {
        const text = await lib.readStylesheet(path).catch(() => null);
        if (text == null) continue;
        merged[`library/${path}`] = text;
        if (own[path] !== undefined) continue;
        merged[path] = text;
        fromLibrary.add(path);
      }
      return { ...merged, ...own };
    } catch {
      return own;
    }
  };

  const refreshLibrary = async () => {
    if (!state.project) return setLibraryContext({}, editor);
    const ctx: LibraryContext = await state.project.libraryContext();
    setLibraryContext(ctx, editor);
    if (isMahActive(editor)) updateMahFiles(editor, await allMahFiles());
  };

  /** Component files being written: read after they are. */
  let writing: Promise<unknown> = Promise.resolve();

  /** Write the canvas to disk now (if it changed). */
  const flush = async () => {
    const waited = timer != null;
    timer && clearTimeout(timer);
    timer = null;
    const file = state.file;
    if (!file || !state.project || loading || board(file)) return;
    const text = readCanvas();
    // An untouched canvas keeps the file's own formatting.
    if (text === diskText || (text === loadedText && diskText)) {
      // Nothing to write after all: no edits are waiting any more.
      if (waited) emit();
      return;
    }
    state.saving = true;
    emit();
    try {
      await write(file, text);
      diskText = text;
      loadedText = text;
      if (file.kind === 'component') await refreshLibrary();
    } finally {
      state.saving = false;
      refreshStatus();
      emit();
    }
  };

  const schedule = () => {
    if (loading || !state.file || board(state.file)) return;
    timer && clearTimeout(timer);
    timer = setTimeout(flush, pref('projectAutoSaveMs'));
  };
  editor.on('update', schedule);

  /** Of the workspace too: two folders can have a project of the same name. */
  const docOf = (path: string) => docKey(`${state.workspace?.name}/${state.project!.id}`, path);

  /**
   * Opening and closing, strictly one at a time and in the order asked for:
   * each saves what was open and puts another file on the canvas, over several
   * waits. Inside one, use the `…Now` ones: a queued one would wait for itself.
   */
  let opening: Promise<unknown> = Promise.resolve();
  const enqueueOpen = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = opening.then(fn);
    // One that fails doesn't stop the next.
    opening = run.catch(() => undefined);
    return run;
  };

  const loadIntoCanvas = async (src: string, file: OpenFile | null = state.file) => {
    loading = true;
    const mine = ++loads;
    try {
      if (file && (isMahName(file.name) || board(file)) && state.project) {
        const files = await allMahFiles();
        await ensureSassForSource({ path: pathOf(file), src, files });
        loadMahSource(editor, { path: pathOf(file), src, files, doc: docOf(pathOf(file)) });
      } else {
        // No file: an empty canvas.
        closeMah(editor);
        editor.select(undefined as any);
        editor.Components.getWrapper()?.set('content', '');
        editor.setComponents('');
      }
      (editor.UndoManager as any).clear?.();
    } finally {
      // 'update' fires async after loading: ignore it.
      setTimeout(() => {
        // The next one is loading already: this canvas isn't its text.
        if (mine !== loads) return;
        loading = false;
        if (!destroyed) loadedText = readCanvas();
      }, 0);
    }
  };

  const openFileNow = async (file: OpenFile, opts: { trail?: TrailStep[]; park?: boolean } = {}) => {
    if (!state.project) return;
    await flush();
    const prevFile = state.file;
    const isMahFile = (f: OpenFile | null) => !!f && (isMahName(f.name) || !!board(f));
    const sameFile = !!prevFile && prevFile.kind === file.kind && prevFile.name === file.name;
    // Park outgoing .mah document before switching to another .mah document so
    // undo/redo history, selection, and scroll survive A → B → A switches.
    if (opts.park !== false && !sameFile && prevFile && isMahFile(prevFile) && isMahActive(editor)) {
      parkCurrentMah(editor, diskText);
    }
    const src = await read(file);
    state.file = file;
    state.trail = opts.trail ?? [];
    diskText = src;
    if (opts.park !== false && !sameFile && isMahFile(file) && !board(file)) {
      const files = await allMahFiles();
      const adoptKey = docOf(pathOf(file));
      const adopted = tryAdoptMah(editor, adoptKey, src, files);
      if (adopted === 'adopted') {
        loadedText = readCanvas();
        emit();
        return;
      }
      if (adopted === 'disk-changed') {
        toast(`Reloaded “${file.name}” — it changed on disk`);
      }
    }
    await loadIntoCanvas(src, file);
    emit();
  };

  const openProjectNow = async (id: string, file?: OpenFile) => {
    if (!state.workspace) return;
    await flush();
    if (state.project && state.file && (isMahName(state.file.name) || !!board(state.file)) && isMahActive(editor)) {
      parkCurrentMah(editor, diskText);
    }
    state.project?.releaseAssets();
    const project = state.workspace.project(id);
    state.project = project;
    // Together: the open file isn't one of the new project's.
    state.file = null;
    state.trail = [];
    const meta = await project.meta();
    state.projectName = meta.name;
    setLintConfig(editor, meta.lint);
    setSavedLinks(editor, meta.links);
    setProjectSettings(editor, meta);
    // Heal projects whose initial repo init failed (e.g. before the `.git` fallback).
    if (!(await project.repo.isRepo())) await project.repo.init('Create project').catch(() => {});
    const targetFile = file;
    state.branch = await project.repo.currentBranch().catch(() => 'main');
    await refreshLibrary();
    await kvSet(`last-project:${state.workspace.name}`, id);
    const emails = await project.emails();
    const components = await project.components();
    const target =
      targetFile ||
      (emails[0] ? { kind: 'email' as const, name: emails[0] } : components[0] ? { kind: 'component' as const, name: components[0] } : null);
    if (target) await openFileNow(target);
    else await loadIntoCanvas('', null);
    refreshStatus(0);
    filesChanged();
    emit();
  };

  const closeProjectNow = async () => {
    await flush();
    state.project?.releaseAssets();
    state.project = null;
    state.file = null;
    state.trail = [];
    setLibraryContext({}, editor);
    setLintConfig(editor, null);
    setSavedLinks(editor, null);
    setProjectSettings(editor, null);
    emit();
  };

  const reloadNow = async () => {
    if (!state.project) return;
    timer && clearTimeout(timer);
    timer = null;
    const file = state.file;
    const emails = await state.project.emails();
    const components = await state.project.components();
    const stillThere = file && (file.kind === 'email' ? emails : components).includes(board(file) ? `${board(file)}.mah` : file.name);
    await refreshLibrary();
    if (stillThere) {
      const src = await read(file!);
      diskText = src;
      await loadIntoCanvas(src, file);
    } else {
      state.file = null;
      state.trail = [];
      const first = emails[0] ? { kind: 'email' as const, name: emails[0] } : components[0] ? { kind: 'component' as const, name: components[0] } : null;
      first ? await openFileNow(first) : await loadIntoCanvas('', null);
    }
    refreshStatus(0);
    filesChanged();
    emit();
  };

  const session = {
    state,
    getAuthor: () => author,
    async setAuthor(next: Author) {
      author = next;
      await kvSet('author', next);
    },

    useWorkspace(root: FileSystemDirectoryHandle | null) {
      state.workspace = root ? createWorkspace(root, () => author) : null;
      state.project = null;
      state.file = null;
      state.trail = [];
      library = null;
      emit();
    },

    async library() {
      if (!state.workspace) throw new Error('No workspace');
      if (!library) {
        const opening = state.workspace.library();
        library = opening;
        // A failed open can be retried.
        opening.catch(() => library === opening && (library = null));
      }
      return library;
    },

    openProject: (id: string, file?: OpenFile) => enqueueOpen(() => openProjectNow(id, file)),
    closeProject: () => enqueueOpen(closeProjectNow),
    /** Open a file; `trail` is where it was opened from (none when picked from the file list). */
    openFile: (file: OpenFile, opts?: { trail?: TrailStep[] }) => enqueueOpen(() => openFileNow(file, opts)),
    /** Re-read the open file (after restore, branch switch, external edit). */
    reload: () => enqueueOpen(reloadNow),
    /** A file got another name: code kept for it goes along. */
    renamed: ({ kind, from, to }: { kind: FileKind; from: string; to: string }) => {
      if (!state.project) return;
      const fromKey = docOf(pathOf({ kind, name: from }));
      const toKey = docOf(pathOf({ kind, name: to }));
      renameDoc(editor, fromKey, toKey);
      renameParkedMah(editor, fromKey, toKey, pathOf({ kind, name: to }));
    },
    /** Evict a closed file from the `.mah` park cache. */
    evictParked: (key: string) => evictParkedMah(editor, key),

    /** Did the open file change on disk behind our back? */
    async checkExternal() {
      const file = state.file;
      if (!file || !state.project || loading) return false;
      let src: string;
      try {
        src = await read(file);
      } catch {
        return false;
      }
      if (src === diskText) {
        refreshStatus();
        return false;
      }
      return true;
    },

    /** Canvas edits not yet on disk (autosave pending). */
    hasPendingEdits: () => timer != null,

    /** Save a stylesheet; the open .mah canvas and Design panel follow at once. */
    async saveStylesheet(path: string, text: string) {
      if (!state.project) return;
      await state.project.writeStylesheet(path, text);
      await refreshLibrary();
      filesChanged();
      refreshStatus();
    },

    /** Save a shared library global stylesheet (affects every project using the shared style system). */
    async saveLibraryStylesheet(path: string, text: string) {
      if (!state.workspace) return;
      const lib = await session.library();
      await lib.writeStylesheet(path, text);
      await refreshLibrary();
      filesChanged();
      editor.trigger('workspace:library-changed');
      if (state.project?.isLibrary) refreshStatus();
    },

    /** Merged `.mah` files for the open project (including shared library stylesheets). */
    mahFiles: allMahFiles,

    flush,
    refreshStatus,
    refreshLibrary,
    filesChanged,
    emit,
    pathOf,
    /** The file it is kept in: a component's own for its variants side by side. */
    diskFile: (file: OpenFile): OpenFile => (board(file) ? { kind: 'component', name: fileOfTag(board(file)!).slice('components/'.length) } : file),
    readCanvas,

  };

  // Components created from the Design panel.
  setLibraryActions({
    async createMahComponent(name: string, src: string) {
      if (!state.project) throw new Error('Open a project first');
      const finalName = await state.project.createMahComponent(name, src);
      // The open document reads the new file before its <include> expands.
      await refreshLibrary();
      filesChanged();
      refreshStatus();
      return finalName;
    },
    isShared: (path: string) => path.startsWith('library/') || shared.has(path),
    saveFile(path: string, src: string | undefined) {
      const { project } = state;
      // The library's, under its other name: written there.
      if (!project || shared.has(path)) return;
      const name = path.slice(path.indexOf('/') + 1);
      const save = async () => {
        if (path.startsWith('library/')) {
          await (await session.library()).writeStylesheet(name, src || '');
          editor.trigger('workspace:library-changed');
        } else if (path.startsWith('components/')) await (src === undefined ? project.deleteComponent(name) : project.writeComponent(name, src));
        else if (src === undefined) return;
        else await (path.startsWith('emails/') ? project.writeEmail(name, src) : project.writeStylesheet(path, src));
      };
      writing = writing
        .then(save)
        .catch(() => toast(`Couldn't save “${name}”.`, { kind: 'error' }))
        .then(() => {
          filesChanged();
          refreshStatus();
        });
    },
    async addAsset(file: File) {
      if (!state.project) throw new Error('Open a project first');
      const path = await state.project.addAsset(file);
      editor.trigger('workspace:asset-added', path);
      refreshStatus();
      return path;
    },
    async importEmail(name: string, src: string) {
      if (!state.project || state.project.isLibrary) throw new Error('Open a project first');
      await session.flush();
      const made = await state.project.createMahEmail(name, src.endsWith('\n') ? src : `${src}\n`);
      filesChanged();
      await session.openFile({ kind: 'email', name: made });
      refreshStatus();
      return made;
    },
    async saveProjectSettings(patch: Record<string, unknown>) {
      if (!state.project) return;
      await state.project.setMeta(patch as any);
      refreshStatus();
    },
  }, editor);

  return session;
}

export type Session = ReturnType<typeof createSession>;
