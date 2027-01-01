/**
 * Projects screen: choose a workspace folder, then create / open / rename /
 * duplicate / delete projects. The shared library shows its components the
 * same way; one of them opens like a project's.
 * The page itself is Svelte (HomePage.svelte).
 */
import { boardOf } from '../../../mah/variants';
import type { Editor } from 'grapesjs';
import { titled } from '../../../core/contextMenu';
import { cmdSettings } from '../../../core/contracts';
import { lazy } from '../../../core/lazy';
import { mountComponent } from '../../../ui/kit';
import { type Cover, coverPage } from '../../../ui/pageCover';
import { pref } from '../../../settings/preferences';
import { kvDel, kvGet, kvSet } from '../../idb';
import { recentFiles, rememberFile } from '../../recent';
import { OpenFile, Session, evState } from '../../session';
import { LIBRARY_ID, Project, ProjectInfo, ProjectStart } from '../../workspace';
import { appHeaderLinks, setAppMenuContext } from '../appMenu';
import { type MenuAnchor, confirm, dialog, el, menu, prompt, toast, undoToast } from '../kit';
import { setCovered } from '../../../ui/cover';
import { canPickFolder, pickFolder as askForFolder } from '../folderPicker';
import { daemonDir, revive } from '../../daemonFs';
import { openStylesheetEditor } from '../stylesheets';
import { openInVsCode, rememberFolderPath } from '../vscode';
import HomePage from './HomePage.svelte';
import NewProject from './NewProject.svelte';
import { HomeState } from './state.svelte';

const ROOT_KEY = 'root';

type RootRecord = { kind: 'folder' | 'opfs'; handle?: FileSystemDirectoryHandle };

/** Where to land once the workspace folder is open (from the address). `later`: a page covers the project, so its email loads when that closes. */
export type StartTarget = { kind: 'resume'; later?: boolean } | { kind: 'home' } | { kind: 'project'; id: string; file?: OpenFile };

/** The browser's own storage: a folder no one named. */
const BROWSER_FOLDER = 'mjml-workspace';

async function opfsRoot() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(BROWSER_FOLDER, { create: true });
}

async function permission(handle: FileSystemDirectoryHandle, request: boolean) {
  const h = handle as any;
  const opts = { mode: 'readwrite' };
  // Browser storage (OPFS) handles carry no permission API in Firefox/Safari:
  // they're always ours.
  if (typeof h.queryPermission !== 'function') return true;
  if ((await h.queryPermission?.(opts)) === 'granted') return true;
  return request ? (await h.requestPermission?.(opts)) === 'granted' : false;
}

/** Pictures of emails need the .mah compiler: after the page is on screen. */
const pictures = lazy(() => import('./pictures'));

export function createHome(editor: Editor, session: Session) {
  const home = new HomeState();

  /** Asked for before the folder was open (welcome screen): go there once it is. */
  let pending: StartTarget = { kind: 'home' };
  const afterWorkspace = async () => {
    const target = pending;
    pending = { kind: 'home' };
    if (target.kind === 'project') await openRoute(target.id, target.file);
    else await renderProjects();
  };

  const show = (on: boolean) => {
    home.shown = on;
    document.documentElement.classList.toggle('mjws-home-open', on);
    setCovered(editor, 'home', on);
  };

  /* ---------------- choosing the workspace ---------------- */
  async function useRoot(handle: FileSystemDirectoryHandle, kind: RootRecord['kind']) {
    await kvSet(ROOT_KEY, { kind, handle } as RootRecord);
    session.useWorkspace(handle);
    // A real folder: take its path now so Open in VS Code never has to ask.
    if (kind === 'folder') await rememberFolderPath(session);
    await afterWorkspace();
  }

  async function pickFolder() {
    try {
      const handle = await askForFolder({ id: 'mjml-workspace', title: 'Where your projects are' });
      if (handle) await useRoot(handle, 'folder');
    } catch (err: any) {
      toast(`Couldn't open that folder: ${err?.message || err}`, { kind: 'error' });
    }
  }

  async function useBrowserStorage() {
    try {
      await navigator.storage.persist?.();
      await useRoot(await opfsRoot(), 'opfs');
    } catch (err: any) {
      toast(`Browser storage isn't available: ${err?.message || err}`, { kind: 'error' });
    }
  }

  let reopenHandle: FileSystemDirectoryHandle | undefined;
  function renderWelcome(reopen?: FileSystemDirectoryHandle) {
    reopenHandle = reopen;
    home.reopen = reopen?.name ?? '';
    home.folder = '';
    show(true);
  }

  async function reopenFolder() {
    if (!reopenHandle) return;
    if (!(await permission(reopenHandle, true))) return toast('Access was not granted.', { kind: 'error' });
    session.useWorkspace(reopenHandle);
    await rememberFolderPath(session);
    await afterWorkspace();
  }

  /* ---------------- projects ---------------- */
  const folderName = () => {
    const name = session.state.workspace?.name ?? '';
    return name === BROWSER_FOLDER ? 'This browser' : name;
  };
  /** The folder of the project being made: not listed until it is whole. */
  let making = '';
  /** Only the last reading of the folder counts. */
  let reading = 0;
  async function renderProjects() {
    const ws = session.state.workspace;
    if (!ws) return renderWelcome();
    const folder = folderName();
    home.library = null;
    if (home.folder !== folder) home.projects = null;
    home.folder = folder;
    home.error = '';
    show(true);
    const turn = ++reading;
    try {
      const projects = await ws.listProjects();
      if (turn !== reading) return;
      home.projects = projects.filter((p) => p.id !== making);
      home.recent = recent(home.projects);
    } catch (err: any) {
      if (turn === reading) home.error = err?.message || String(err);
    }
  }

  /** The files to go on with: those still there. */
  const recent = (projects: ProjectInfo[]) =>
    recentFiles(session.state.workspace!.name).flatMap((file) => {
      const project = projects.find((p) => p.id === file.project);
      return project && (file.kind !== 'email' || project.emails.includes(file.name)) ? [{ ...file, projectName: project.name }] : [];
    });
  const remember = () => {
    const { workspace, project, file } = session.state;
    if (workspace && project && !project.isLibrary && file) rememberFile(workspace.name, project.id, file);
  };
  editor.on(evState, remember);

  /** Projects made, removed or edited outside the app (a sync, a file manager): the list again, without a reload. */
  let looking = false;
  let lookNext = false;
  async function lookAgain(everything: boolean) {
    const ws = session.state.workspace;
    if (looking) lookNext ||= everything;
    if (looking || making || !ws || !home.shown || home.library || !home.projects || !pref('projectWatch') || document.visibilityState === 'hidden') return;
    looking = true;
    try {
      const shown = home.projects.map((p) => p.id).sort().join('\n');
      if (everything || (await ws.projectIds()).sort().join('\n') !== shown) await renderProjects();
    } catch {
      // The folder is out of reach for a moment: the next look tells.
    } finally {
      looking = false;
      if (lookNext) {
        lookNext = false;
        void lookAgain(true);
      }
    }
  }
  // The app's server tells when something changed (start.ts): only the browser's own folders are looked at.
  const isServed = () => !!daemonDir(session.state.workspace?.root);
  const onFocus = () => void (isServed() || lookAgain(true));
  const lookTimer = setInterval(() => void (isServed() || lookAgain(false)), 4000);
  window.addEventListener('focus', onFocus);
  editor.on('destroy', () => {
    clearInterval(lookTimer);
    window.removeEventListener('focus', onFocus);
  });

  /** Makes a project with its card in the list meanwhile, then has it listed at once. */
  async function make(name: string, run: () => Promise<Project>): Promise<Project> {
    home.creating = name;
    if (!home.shown) toast(`Creating “${name}”…`, { kind: 'busy' });
    try {
      const project = await run();
      const info = await session.state.workspace!.projectInfo(project.id);
      reading++; // A reading from before would leave it out.
      home.projects = [info, ...(home.projects ?? []).filter((p) => p.id !== project.id)];
      return project;
    } finally {
      making = '';
      home.creating = '';
    }
  }

  /** The shared library's components, as pictures. */
  async function showLibrary() {
    if (!session.state.workspace) return renderWelcome();
    const lib = await session.library();
    await session.closeProject();
    home.folder ||= folderName();
    home.library = { components: await lib.components(), styles: await lib.stylesheets() };
    show(true);
    session.emit();
  }
  const openLibraryFile = async (file?: OpenFile) => {
    await session.library();
    await openProject(LIBRARY_ID, file);
  };
  const library = {
    onClose: () => void goHome(),
    onOpen: (name: string) => void openLibraryFile({ kind: 'component', name }),
    onStyle: (path: string) => void openLibraryFile().then(() => openStylesheetEditor(editor, session, path, { scope: 'library' })),
    onNew: async () => {
      const name = await prompt('New component', { label: 'Name', placeholder: 'Footer', ok: 'Create' });
      if (name) await openLibraryFile({ kind: 'component', name: await (await session.library()).createMahComponent(name) });
    },
    onMenu: (name: string, anchor: MenuAnchor) =>
      menu(
        anchor,
        [
          titled(name, 'component', 'shared'),
          { label: 'Open', icon: 'eye', run: () => library.onOpen(name) },
          { label: 'Copy how it is written', icon: 'code', run: () => navigator.clipboard?.writeText(`<${name.replace(/\.mah$/, '')} />`) },
          { separator: true, label: '' },
          { label: 'Delete', icon: 'trash', danger: true, run: () => void deleteComponent(name) },
        ],
        { align: 'right' },
      ),
    thumbnail: (name: string) => {
      const lib = session.library();
      const html = lib.then(async (l) => (await pictures()).componentHtml(l, name, await l.libraryContext())).catch(() => '');
      return { html, release: () => void html.then(async () => (await lib).releaseAssets()) };
    },
  };
  async function deleteComponent(name: string) {
    const lib = await session.library();
    const [src, data] = [await lib.readComponent(name), await lib.readData('component', name)];
    const changed = async () => {
      editor.trigger('workspace:library-changed');
      if (home.shown && home.library) await showLibrary();
    };
    await lib.deleteComponent(name);
    await changed();
    // Projects keep their own copies.
    undoToast(`Deleted “${name}” from the shared library`, async () => {
      if ((await lib.components()).includes(name)) throw new Error(`there is a new “${name}”`);
      await lib.writeComponent(name, src);
      if (data !== null) await lib.writeData('component', name, data);
      await changed();
    });
  }

  /** The first email of a project as HTML, its pictures from the project's folder until `release`. */
  function thumbnail(info: ProjectInfo) {
    const project = session.state.workspace!.project(info.id);
    const draw = async () => (await pictures()).pictureHtml(project, info.emails[0], await project.libraryContext());
    // A picture is decoration: a project that can't be drawn still opens.
    const html = draw().catch(() => '');
    return { html, release: () => void html.then(() => project.releaseAssets()) };
  }

  /** Asks for a name, makes the project and opens it. */
  async function newProject() {
    const ws = session.state.workspace;
    const choice = ws && (await newProjectDialog());
    if (!ws || !choice || home.creating) return;
    const onHome = home.shown;
    try {
      const project = await make(choice.name, () => ws.createProject(choice.name, { start: choice.start, onFolder: (id) => (making = id) }));
      // Gone somewhere else meanwhile: not pulled away from there.
      if (onHome && !home.shown) toast(`Created “${choice.name}”`, { kind: 'done' });
      else await openProject(project.id);
    } catch (err: any) {
      console.error('[mahMail] new project failed', err);
      toast(`Couldn't create project: ${err?.message || err}`, { kind: 'error', ms: 6000 });
      await repaint();
    }
  }

  /** The projects screen again, where it shows (the palette acts from anywhere). */
  const repaint = async () => {
    if (home.shown) await renderProjects();
  };

  /** Name the project and pick what it starts with. */
  async function newProjectDialog(): Promise<{ name: string; start: ProjectStart } | null> {
    const body = el('div');
    const fields = mountComponent<Record<string, never>, { read: () => { name: string; start: ProjectStart } }>(NewProject, {}, body);
    const result = await dialog({ title: 'New project', body, buttons: [{ label: 'Cancel', value: '' }, { label: 'Create', value: 'ok', primary: true }] });
    const choice = fields.exports.read();
    fields.destroy();
    // Without a name it is made all the same: it can be renamed.
    return result === 'ok' ? { ...choice, name: choice.name || 'New project' } : null;
  }

  const projectMenu = (info: ProjectInfo, anchor: MenuAnchor) =>
    menu(
      anchor,
      [
        titled(info.name.slice(0, 40), 'folder', info.emails.length === 1 ? '1 email' : `${info.emails.length} emails`),
        { label: 'Open', icon: 'eye', run: () => openProject(info.id) },
        ...(info.emails.length > 1
          ? [{ label: 'Open an email', icon: 'mail' as const, items: info.emails.map((name) => ({ label: name.replace(/\.mah$/, ''), icon: 'mail' as const, run: () => openProject(info.id, { kind: 'email', name }) })) }]
          : []),
        { label: 'Open in VS Code', icon: 'vscode', run: () => openInVsCode(session, { scope: 'project', projectId: info.id }) },
        { separator: true, label: '' },
        { label: 'Rename…', icon: 'tText', run: () => renameProject(info) },
        { label: 'Duplicate', icon: 'duplicate', run: () => duplicateProject(info) },
        { separator: true, label: '' },
        { label: 'Delete…', icon: 'trash', danger: true, run: () => deleteProject(info) },
      ],
      { align: 'right' },
    );

  const folderMenu = (anchor: HTMLElement) =>
    menu(
      anchor,
      [
        { label: 'Open in VS Code', icon: 'vscode', run: () => openInVsCode(session, { scope: 'workspace' }) },
        { label: 'Settings…', icon: 'settings', run: () => settings() },
        { separator: true, label: '' },
        { label: 'Switch folder…', icon: 'folder', run: () => pickFolder() },
      ],
      { align: 'right' },
    );

  async function renameProject(info: ProjectInfo) {
    const name = await prompt('Rename project', { value: info.name, label: 'Name', ok: 'Rename', hint: 'The folder keeps its name; only the display name changes.' });
    if (!name || !session.state.workspace) return;
    await session.state.workspace.project(info.id).setMeta({ name });
    if (session.state.project?.id === info.id) session.state.projectName = name;
    await repaint();
  }

  async function duplicateProject(info: ProjectInfo) {
    const ws = session.state.workspace;
    if (!ws || home.creating) return;
    try {
      await make(`${info.name} copy`, () => ws.duplicateProject(info.id, (id) => (making = id)));
      toast(`Duplicated “${info.name}”`, { kind: 'done' });
    } catch (err: any) {
      toast(`Couldn't duplicate the project: ${err?.message || err}`, { kind: 'error', ms: 6000 });
    }
    await repaint();
  }

  async function deleteProject(info: ProjectInfo) {
    const ok = await confirm('Delete project?', `“${info.name}” and its whole version history will be deleted from the folder. You can undo it for a few seconds, then it is gone for good.`, 'Delete', true);
    const ws = session.state.workspace;
    if (!ok || !ws) return;
    // The open one: leave it first.
    if (session.state.project?.id === info.id) await goHome();
    // Gone from the lists now, from the disk once it can't be undone. Closing the app before that keeps it.
    ws.setLeaving(info.id, true);
    await repaint();
    const back = async () => {
      ws.setLeaving(info.id, false);
      await repaint();
    };
    undoToast(`Deleted “${info.name}”`, back, () => {
      ws.deleteProject(info.id).catch(async (err) => {
        await back();
        toast(`Couldn't delete “${info.name}”: ${err?.message || err}`, { kind: 'error' });
      });
    });
  }

  /** Only the last project asked for takes the list away. */
  let leaves = 0;
  /** From the list: it stays until the email is there, then clears the view. */
  async function leaveFor<T>(id: string, run: () => Promise<T>): Promise<T> {
    const turn = ++leaves;
    home.leaving = id;
    show(false);
    try {
      const done = await run();
      // The canvas has drawn it.
      await new Promise((r) => setTimeout(r, 30));
      const list = document.querySelector<HTMLElement>('.mjws-home');
      if (turn === leaves && !home.shown && list && typeof list.animate === 'function' && document.visibilityState === 'visible')
        await Promise.race([list.animate([{}, { opacity: 0 }], { duration: 140, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => undefined), new Promise((r) => setTimeout(r, 300))]);
      return done;
    } finally {
      if (turn === leaves) home.leaving = '';
      document.querySelector('.mjws-home')?.getAnimations?.().forEach((a) => a instanceof CSSAnimation || a.cancel());
    }
  }
  /** From anywhere else: an outline of the editor over it, at once where there is no email to look at meanwhile. */
  async function standFor<T>(name: string, run: () => Promise<T>): Promise<T> {
    let cover: Cover | null = null;
    const put = () => (cover = coverPage('editor', { label: name }));
    const slow = session.state.file && !session.isWaiting() ? setTimeout(put, 250) : void put();
    try {
      return await run();
    } finally {
      clearTimeout(slow);
      (cover as Cover | null)?.remove();
    }
  }

  async function openProject(id: string, file?: OpenFile) {
    const open = () => session.openProject(id, file);
    const name = home.projects?.find((p) => p.id === id)?.name || (id === LIBRARY_ID ? 'Shared library' : id);
    try {
      if (home.shown) await leaveFor(id, open);
      else await standFor(name, open);
    } catch (err: any) {
      show(true);
      toast(`Couldn't open the project: ${err?.message || err}`, { kind: 'error' });
    }
  }

  async function settings() {
    editor.runCommand(cmdSettings);
  }

  /** Open a project (and file) by address; unknown ones fall back to Projects / the project's first file. */
  async function openRoute(id: string, file?: OpenFile, edit = false) {
    const ws = session.state.workspace;
    if (!ws) {
      pending = { kind: 'project', id, file };
      return;
    }
    if (id === LIBRARY_ID && !file && !edit) return showLibrary();
    if (id === LIBRARY_ID) await session.library();
    else if (!(await ws.hasProject(id))) {
      toast(`There's no project “${id}” in this folder.`, { kind: 'error' });
      return goHome();
    }
    let target = file;
    if (file) {
      const project = session.state.project?.id === id ? session.state.project : ws.project(id);
      const names = await (file.kind === 'email' ? project.emails() : project.components());
      const board = file.kind === 'component' && boardOf(file.name);
      if (!names.includes(board ? `${board}.mah` : file.name)) {
        toast(`There's no ${file.kind} “${file.name}” in this project.`, { kind: 'error' });
        target = undefined;
      }
    }
    if (session.state.project?.id === id) {
      show(false);
      const open = session.state.file;
      if (target && (open?.kind !== target.kind || open?.name !== target.name)) await session.openFile(target);
      else {
        if (session.isWaiting()) await standFor(session.state.projectName || id, () => session.showCanvas());
        session.emit();
      }
      return;
    }
    await openProject(id, target);
  }

  async function goHome() {
    await session.closeProject();
    await renderProjects();
  }

  /** Start: reuse the last workspace when we still have access, then go where the address says. */
  async function start(target: StartTarget = { kind: 'resume' }) {
    pending = target.kind === 'project' ? target : { kind: 'home' };
    const rec = await kvGet<RootRecord>(ROOT_KEY);
    if (rec) rec.handle = revive(rec.handle) ?? undefined;
    if (rec?.handle) {
      let granted = false;
      try {
        granted = await permission(rec.handle, false);
      } catch {
        await kvDel(ROOT_KEY);
      }
      if (granted) {
        session.useWorkspace(rec.handle);
        if (target.kind === 'project') return afterWorkspace();
        pending = { kind: 'home' };
        const last = target.kind === 'resume' ? await kvGet<string>(`last-project:${rec.handle.name}`) : null;
        if (last && (await session.state.workspace!.hasProject(last))) {
          try {
            show(false);
            const later = target.kind === 'resume' && target.later;
            const open = () => session.openProject(last, undefined, { later });
            // Another page lies over it: that one is what loads.
            await (later ? open() : standFor(last, open));
            return;
          } catch {
            // project gone: show the list
          }
        }
        return renderProjects();
      }
      return renderWelcome(rec.handle);
    }
    renderWelcome();
  }

  // Outside the editor: the editor is hidden while Projects shows.
  const page = mountComponent(HomePage, {
    home,
    onPickFolder: canPickFolder() ? () => void pickFolder() : null,
    onReopen: () => void reopenFolder(),
    onBrowserStorage: () => void useBrowserStorage(),
    onFolderMenu: (anchor: HTMLElement) => void folderMenu(anchor),
    onNew: () => void newProject(),
    onOpen: (id: string, file?: OpenFile) => void openProject(id, file),
    onOpenLibrary: () => void showLibrary(),
    library,
    onProjectMenu: (info: ProjectInfo, anchor: HTMLElement) => void projectMenu(info, anchor),
    thumbnail,
    onMenu: appHeaderLinks(editor).onMenu,
  });
  editor.on('destroy', page.destroy);

  setAppMenuContext(editor, { session, isHome: () => home.shown, goHome: () => void goHome(), settings: () => void settings() });

  return {
    /** The projects may be others: the list again, if it is on screen. */
    lookAgain: () => void lookAgain(true),
    start,
    show: goHome,
    open: openRoute,
    /** Projects (or the welcome screen) is showing. */
    isShown: () => home.shown,
    /** …with the shared library in it. */
    isLibrary: () => home.shown && !!home.library,
    settings,
    newProject: () => newProject(),
    pickFolder: canPickFolder() ? pickFolder : null,
    renameProject,
    duplicateProject,
    deleteProject,
  };
}

export type Home = ReturnType<typeof createHome>;
