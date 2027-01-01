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
import { setSavedLinks } from '../inspector/savedLinks';
import { Author, FileStatus } from './git';
import { kvGet, kvSet } from './idb';
import { createWorkspace, isMahName, Project, Workspace } from './workspace';
import { boardOf, boardPath, fileOfTag } from '../mah/variants';
import { docKey, isMahActive, renameDoc } from '../mah/editor/state';
import { canvasDocs } from './canvasBridge';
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

export interface SessionOptions {
  /** Brings the email editor (GrapesJS) in; without it, it's there already. */
  loadEditor?: () => Promise<unknown>;
}

export function createSession(editor: Editor, { loadEditor }: SessionOptions = {}) {
  const state: SessionState = { workspace: null, project: null, projectName: '', file: null, trail: [], branch: 'main', changes: [], saving: false };
  let author: Author = { name: '', email: '' };
  kvGet<Author>('author').then((a) => a && (author = a));

  /** What's on disk for the open file, as we last read or wrote it. */
  let diskText = '';
  /** Which version of the file that is, where the app's server has it. */
  let diskRev: string | undefined;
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

  /**
   * The project is open and its file chosen, but not on the canvas: a page
   * covers it, and the editor needn't load before someone looks (`showCanvas`).
   */
  let waiting = false;
  const canvas = async () => {
    await loadEditor?.();
    const docs = canvasDocs();
    if (!docs) throw new Error('The email editor didn’t load');
    return docs;
  };

  const emit = () => editor.trigger(evState, state);
  const filesChanged = () => editor.trigger(evFiles, state);

  // .mah comes back canonically formatted already.
  const readCanvas = () => String(editor.Commands.run(cmdGetSource) || '');

  /** A component whose variants are open side by side: not a file. */
  const board = (file: OpenFile | null) => (file?.kind === 'component' ? boardOf(file.name) : undefined);
  const pathOf = (file: OpenFile) => (board(file) ? boardPath(board(file)!) : file.kind === 'email' ? state.project!.emailPath(file.name) : state.project!.componentPath(file.name));
  const readFile = async (file: OpenFile): Promise<{ text: string; rev?: string }> => {
    if (board(file)) return { text: (await canvas()).board(await allMahFiles(), board(file)!) };
    const found = await state.project!.readVersion(pathOf(file));
    if (!found) throw Object.assign(new Error(`“${file.name}” isn’t there any more`), { code: 'ENOENT' });
    return found;
  };
  /** The file as it is now; from here on edits are made to this version. */
  const read = async (file: OpenFile) => {
    const { text, rev } = await readFile(file);
    diskRev = rev;
    return text;
  };

  /** Asks whose version stays. Nobody to ask: the one here. */
  let whose: (name: string, gone: boolean) => Promise<'mine' | 'disk'> = async () => 'mine';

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
    if (isMahActive(editor)) canvasDocs()!.updateFiles(editor, await allMahFiles());
  };

  /** Saves a file that isn't the open one, over the version this page has. Someone else's newer one stays, and is read instead. */
  const saveSeen = async (project: Project, path: string, text: string) => {
    try {
      await project.writeSeen(path, /\.css$/i.test(path) && !text.endsWith('\n') ? `${text}\n` : text);
    } catch (err) {
      if ((err as { code?: string })?.code !== 'ECONFLICT') throw err;
      setTimeout(() => void refreshLibrary().then(filesChanged));
      throw Object.assign(new Error(`“${path}” changed on disk just now. It was loaded again, without your last change to it.`), { code: 'ESTALE' });
    }
  };

  /** Component files being written: read after they are. */
  let writing: Promise<unknown> = Promise.resolve();

  /**
   * Writes `text` over the version it was made from. Changed meanwhile by
   * someone else, the person decides; false: what is on disk stays.
   */
  const save = async (file: OpenFile, text: string): Promise<boolean> => {
    const project = state.project!;
    const path = pathOf(file);
    for (;;) {
      try {
        diskRev = await project.writeVersion(path, text, diskRev);
        return true;
      } catch (err) {
        if ((err as { code?: string })?.code !== 'ECONFLICT') throw err;
      }
      const now = await project.readVersion(path);
      // Only touched, or written by this page itself (a rename in many files…).
      const ours = now && (now.own || now.text === diskText || now.text === text);
      if (ours || (await whose(file.name, !now)) === 'mine') {
        diskRev = now ? now.rev : 'none';
        continue;
      }
      if (now) {
        diskText = now.text;
        diskRev = now.rev;
        await loadIntoCanvas(now.text, file);
      } else setTimeout(() => void session.reload());
      return false;
    }
  };

  /** Write the canvas to disk now (if it changed). One after the other: each says which version it replaces. */
  let saving: Promise<unknown> = Promise.resolve();
  const flush = (): Promise<void> => {
    const run = saving.then(flushNow);
    saving = run.catch(() => undefined);
    return run;
  };
  const flushNow = async () => {
    const waited = timer != null;
    timer && clearTimeout(timer);
    timer = null;
    const file = state.file;
    if (!file || !state.project || loading || waiting || board(file)) return;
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
      if (!(await save(file, text))) return;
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
    if (loading || waiting || !state.file || board(state.file)) return;
    timer && clearTimeout(timer);
    timer = setTimeout(autosave, pref('projectAutoSaveMs'));
  };
  let complained = false;
  const autosave = () =>
    flush().then(
      () => void (complained = false),
      (err) => {
        if (destroyed) return;
        if (!complained) toast(`Couldn’t save “${state.file?.name}”: ${err?.message || err}. Trying again.`, { kind: 'error' });
        complained = true;
        timer ??= setTimeout(autosave, 4000);
      },
    );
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
    const docs = await canvas();
    loading = true;
    const mine = ++loads;
    try {
      if (file && (isMahName(file.name) || board(file)) && state.project) {
        const files = await allMahFiles();
        await docs.load(editor, { path: pathOf(file), src, files, doc: docOf(pathOf(file)) });
      } else docs.clear(editor);
      waiting = false;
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
    const docs = await canvas();
    await flush();
    // Chosen but never opened: nothing to keep of it.
    const prevFile = waiting ? null : state.file;
    const isMahFile = (f: OpenFile | null) => !!f && (isMahName(f.name) || !!board(f));
    const sameFile = !!prevFile && prevFile.kind === file.kind && prevFile.name === file.name;
    // Park outgoing .mah document before switching to another .mah document so
    // undo/redo history, selection, and scroll survive A → B → A switches.
    if (opts.park !== false && !sameFile && prevFile && isMahFile(prevFile) && isMahActive(editor)) {
      docs.park(editor, diskText);
    }
    const src = await read(file);
    state.file = file;
    state.trail = opts.trail ?? [];
    diskText = src;
    if (opts.park !== false && !sameFile && isMahFile(file) && !board(file)) {
      const files = await allMahFiles();
      const adoptKey = docOf(pathOf(file));
      const adopted = docs.adopt(editor, adoptKey, src, files);
      if (adopted === 'adopted') {
        waiting = false;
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

  const openProjectNow = async (id: string, file?: OpenFile, later = false) => {
    if (!state.workspace) return;
    await flush();
    if (!waiting && state.project && state.file && (isMahName(state.file.name) || !!board(state.file)) && isMahActive(editor)) {
      canvasDocs()!.park(editor, diskText);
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
    waiting = later;
    if (later) state.file = target;
    else if (target) await openFileNow(target);
    else await loadIntoCanvas('', null);
    refreshStatus(0);
    filesChanged();
    emit();
  };

  /** The file that waited goes on the canvas (see `waiting`). */
  const showCanvasNow = async () => {
    if (!waiting || !state.project) return;
    await canvas();
    // For what came with the editor: the project's fonts, images and components.
    await refreshLibrary();
    if (state.file) await openFileNow(state.file, { trail: state.trail });
    else await loadIntoCanvas('', null);
    filesChanged();
    emit();
  };

  const closeProjectNow = async () => {
    await flush();
    waiting = false;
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
    if (waiting) {
      // Read when it's shown.
      if (!stillThere) state.file = emails[0] ? { kind: 'email', name: emails[0] } : components[0] ? { kind: 'component', name: components[0] } : null;
    } else if (stillThere) {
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
      waiting = false;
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

    /** `later`: its file goes on the canvas once `showCanvas` asks (a page covers the editor). */
    openProject: (id: string, file?: OpenFile, { later = false } = {}) => enqueueOpen(() => openProjectNow(id, file, later)),
    /** The open file is in the editor, which loads for it. */
    showCanvas: () => enqueueOpen(showCanvasNow),
    /** The open file isn't on the canvas yet. */
    isWaiting: () => waiting,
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
      canvasDocs()?.renameParked(editor, fromKey, toKey, pathOf({ kind, name: to }));
    },
    /** Evict a closed file from the `.mah` park cache. */
    evictParked: (key: string) => canvasDocs()?.evict(editor, key),

    /** Did the open file change on disk behind our back? */
    async checkExternal() {
      const file = state.file;
      if (!file || !state.project || loading || waiting) return false;
      let src: string;
      try {
        const now = await readFile(file);
        src = now.text;
        // Only touched: the same text, under a new version.
        if (src === diskText && state.file === file) diskRev = now.rev;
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
    /** Who to ask when a save finds another version on disk (`gone`: the file was removed). */
    onConflict: (ask: typeof whose) => void (whose = ask),

    /** Save a stylesheet; the open .mah canvas and Design panel follow at once. */
    async saveStylesheet(path: string, text: string) {
      if (!state.project) return;
      await saveSeen(state.project, path, text);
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
        } else if (src === undefined) return path.startsWith('components/') ? void (await project.deleteComponent(name)) : undefined;
        else await saveSeen(project, path, src);
      };
      writing = writing
        .then(save)
        .catch((err) => toast(err?.code === 'ESTALE' ? err.message : `Couldn't save “${name}”.`, { kind: 'error' }))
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
