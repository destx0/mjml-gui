/**
 * Workspace: a local-first app around the .mah editor.
 *
 * Projects live in a folder you pick (File System Access API, Chromium) or in
 * browser storage. Each project is a git repo with emails, components,
 * stylesheets and assets as plain files. No server involved.
 */
import { ensureCodeDock } from '../codeEditor/toggleCodeDock';
import { setExportName } from '../exportFiles';
import type { Editor } from 'grapesjs';
import { evEditComponent } from '../mah/editor/state';
import { evVariants } from '../mah/editor/variants';
import { mountVariantBoard } from '../ui/variants/board';
import { Shell, evShellReady, getShell } from '../ui/shell';
import { setTemplateDataStore } from '../templating';
import { Session, createSession, evState } from './session';
import { bindProjectAssets } from './ui/assets';
import { createComponentBlocks } from './ui/blocks';
import { createProjectVersions } from './ui/projectVersions';
import { Route, createRouter } from './router';
import { mountAppContextMenu } from '../contextMenu/app';
import { mountPathBar } from '../ui/pathBar';
import { mountAppPalette } from '../palette/mount';
import { cmdCompatGuide, cmdForensics, cmdPngFixer, cmdReleases, cmdSendPanel, cmdSettings, cmdStudio } from '../core/contracts';
import { leaveCompatGuide } from '../compat/guideState';
import { Home, createHome } from './ui/home';
import { confirm, toast } from './ui/kit';
import { createPages } from './ui/pages';
import { mountCodeViews } from './ui/codeViews';
import { LIBRARY_ID } from './workspace';
import { openFromHere } from './trail';
import { ensureWorkspaceStyles } from './ui/styles';
import { createTopbar } from './ui/topbar';
import { setAppMenuContext } from './ui/appMenu';
import { createViewController } from './views/activate';
import { setActiveViewController } from '../ui/views/bridge';
import { pref } from '../settings/preferences';

export interface WorkspacePluginOptions {
  /** Start on the projects screen (default true). */
  autoStart?: boolean;
  /** Keep the address bar in sync with the open project, file and guide (default true). */
  routing?: boolean;
}

const BOOT_CLASS = 'mjws-booting';

export default function workspacePlugin(editor: Editor, opts: WorkspacePluginOptions = {}) {
  if (typeof document === 'undefined') return;
  ensureWorkspaceStyles();
  // Until the last project (or Projects) is open, the editor stays hidden: no
  // empty canvas or half-built UI flashes on reload.
  const booting = opts.autoStart !== false;
  booting && document.documentElement.classList.add(BOOT_CLASS);
  const unveil = () => document.documentElement.classList.remove(BOOT_CLASS);
  const session = createSession(editor);
  (editor as any).workspace = session;

  // "Preview with data": sample data lives next to the open email.
  setTemplateDataStore({
    key: () => {
      const { project, file } = session.state;
      return project && file ? `${project.id}/${file.kind}/${file.name}` : 'none';
    },
    async load() {
      const { project, file } = session.state;
      if (!project || !file) return null;
      const { kind, name } = session.diskFile(file);
      return project.readData(kind, name);
    },
    async save(text) {
      const { project, file } = session.state;
      if (!project || !file) return;
      const { kind, name } = session.diskFile(file);
      await project.writeData(kind, name, text.endsWith('\n') ? text : `${text}\n`);
      session.refreshStatus();
    },
  }, editor);

  editor.onReady(() => {
    const home = createHome(editor, session);
    const router = booting && opts.routing !== false ? createRouter(editor, session, home) : null;
    const mount = (shell: Shell) => {
      const pages = createPages(editor, session, () => (pages.close(), home.show()));
      // The code view's sidebar: Files (what the open file uses + the tree), Changes, Graph.
      const versions = createProjectVersions(editor, session, shell);
      const dock = ensureCodeDock(editor);
      const codeViews =
        dock &&
        mountCodeViews(editor, session, dock, versions, {
          onOpenLibrary: () => void session.library().then(() => session.openProject(LIBRARY_ID)),
        });
      editor.on('destroy', () => codeViews?.destroy());
      const viewCtrl = createViewController({
        editor,
        session,
        home,
        onOpenEmailPicker: (anchor) => (anchor && session.state.project ? pages.toggle(anchor) : void home.show()),
      });
      setActiveViewController(viewCtrl);
      editor.on('destroy', () => {
        setActiveViewController(null);
        viewCtrl.destroy();
      });
      const topbar = createTopbar(editor, session, versions, () => home.show(), (anchor) => pages.toggle(anchor), viewCtrl);
      createComponentBlocks(editor, session);
      bindProjectAssets(editor, session);
      const go = router?.open ?? plainGo(editor, home);
      setAppMenuContext(editor, { session, toProjects: () => void go({ view: 'home' }) });
      const offPalette = mountAppPalette(editor, { session, home, topbar, go });
      editor.on('destroy', offPalette);
      mountPathBar(editor);
      mountVariantBoard(editor);
      editor.on('destroy', mountAppContextMenu(editor));
    };
    const shell = getShell(editor);
    shell ? mount(shell) : editor.once(evShellReady, mount);
    // Downloads are named after the open email.
    editor.on(evState, () => setExportName(session.state.file?.name?.replace(/\.mah$/, ''), editor));
    watchExternalEdits(session);
    followComponentEdits(editor, session);
    if (!booting) return;
    const started = router ? router.start() : home.start();
    Promise.resolve(started).finally(unveil);
    // Never stay hidden (a stuck folder permission, a slow disk…).
    setTimeout(unveil, 8000);
  });
}

/** Goes to a place of an app that keeps no addresses. */
function plainGo(editor: Editor, home: Home) {
  const pages: Partial<Record<Route['view'], string>> = { studio: cmdStudio, png: cmdPngFixer, forensics: cmdForensics, releases: cmdReleases, send: cmdSendPanel, settings: cmdSettings, guide: cmdCompatGuide };
  return (route: Route): unknown => {
    leaveCompatGuide();
    Object.keys(pages).forEach((view) => {
      const cmd = pages[view as Route['view']]!;
      view !== route.view && editor.Commands.isActive(cmd) && editor.stopCommand(cmd);
    });
    const cmd = pages[route.view];
    if (cmd) return editor.runCommand(cmd, { ...route, force: true });
    return route.view === 'project' ? home.open(route.project, route.file, route.edit) : home.show();
  };
}

/** Files edited elsewhere (VS Code, git pull…): pick the change up on focus. */
function watchExternalEdits(session: Session) {
  let busy = false;
  const check = async () => {
    if (busy || !pref('projectWatch') || !session.state.project || document.visibilityState === 'hidden') return;
    busy = true;
    try {
      if (await session.checkExternal()) {
        // Autosave keeps the canvas on disk, so the folder is the truth here —
        // unless edits are still waiting to be saved: then ask.
        const name = session.state.file?.name;
        if (
          session.hasPendingEdits() &&
          !(await confirm(`“${name}” changed on disk`, 'Load the version on disk? Your latest edits here would be lost.', 'Load from disk', true))
        ) {
          await session.flush();
          return;
        }
        await session.reload();
        toast(`Loaded “${name}” — it changed on disk`);
      } else {
        // New or removed files, branch switched from the CLI…
        session.filesChanged();
        session.refreshStatus();
      }
    } finally {
      busy = false;
    }
  };
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
}

/** Double-click an instance / "Edit main component" / Ctrl-click in code: open the component; the top bar's breadcrumbs lead back. */
function followComponentEdits(editor: Editor, session: Session) {
  editor.on(evEditComponent, async ({ ref }: { ref: string }) => {
    const project = session.state.project;
    if (!project || !ref) return;
    if (!(await project.components()).includes(ref)) return toast(`“${ref}” isn't in this project.`, { kind: 'error' });
    await openFromHere(editor, session, { kind: 'component', name: ref });
  });
  editor.on(evVariants, async ({ name }: { name: string }) => {
    const { file, trail } = session.state;
    // Open already: drawn again with what there is now.
    if (file?.kind === 'component' && file.name === name) await session.openFile(file, { trail });
    else await openFromHere(editor, session, { kind: 'component', name });
  });
}
