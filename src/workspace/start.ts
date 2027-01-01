/**
 * Workspace: a local-first app around the .mah editor.
 *
 * Projects live in a folder you pick (File System Access API, Chromium) or in
 * browser storage. Each project is a git repo with emails, components,
 * stylesheets and assets as plain files. No server involved.
 *
 * This half is there on every page: the folder, Projects, the address bar,
 * tabs, palette. What an open email brings is in `editorParts.ts`.
 */
import { setExportName } from '../exportFiles';
import type { Editor } from 'grapesjs';
import { evEditComponent } from '../mah/editor/state';
import { evVariants } from '../mah/variants';
import { Session, createSession, evFiles, evState } from './session';
import { Route, createRouter } from './router';
import { mountAppContextMenu } from '../contextMenu/app';
import { mountAppPalette } from '../palette/mount';
import { cmdCompatGuide, cmdForensics, cmdPngFixer, cmdReleases, cmdSendPanel, cmdSettings, cmdStudio } from '../core/contracts';
import { leaveCompatGuide } from '../compat/guideState';
import { Home, createHome } from './ui/home';
import { confirm, toast } from './ui/kit';
import { openFromHere } from './trail';
import { offerCss } from './ui/sassToCss';
import { ensureWorkspaceStyles } from './ui/styles';
import { setAppMenuContext } from './ui/appMenu';
import type { Topbar } from './ui/topbar';
import { createViewController } from './views/activate';
import { setActiveViewController } from '../ui/views/bridge';
// The tabs in every page's header (through the bridge).
import '../ui/views/ViewStrip';
import { pref } from '../settings/preferences';

export interface WorkspaceOptions {
  /** Start on the projects screen (default true). */
  autoStart?: boolean;
  /** Keep the address bar in sync with the open project, file and guide (default true). */
  routing?: boolean;
  /** Brings GrapesJS and what goes around it in, once an email opens. Without it they are there already. */
  loadEditor?: () => Promise<unknown>;
}

const BOOT_CLASS = 'mjws-booting';

/** What an open email's parts hang on to, and give back. */
export interface WorkspaceApp {
  session: Session;
  home: Home;
  views: ReturnType<typeof createViewController>;
  go: (route: Route) => unknown;
  /** With the editor: the files of the open project, from the top bar. */
  files?: { toggle: (anchor: HTMLElement) => void; close: () => void };
  topbar?: Topbar;
}

export function startWorkspace(editor: Editor, opts: WorkspaceOptions = {}): WorkspaceApp {
  ensureWorkspaceStyles();
  // Until the last project (or Projects) is open, the editor stays hidden: no
  // empty canvas or half-built UI flashes on reload.
  const booting = opts.autoStart !== false;
  booting && document.documentElement.classList.add(BOOT_CLASS);
  const unveil = () => document.documentElement.classList.remove(BOOT_CLASS);
  const session = createSession(editor, { loadEditor: opts.loadEditor });
  (editor as any).workspace = session;

  const home = createHome(editor, session);
  const router = booting && opts.routing !== false ? createRouter(editor, session, home) : null;
  const go = router?.open ?? plainGo(editor, home);
  const views = createViewController({
    editor,
    session,
    home,
    onOpenEmailPicker: (anchor) => (anchor && session.state.project && app.files ? app.files.toggle(anchor) : void home.show()),
  });
  const app: WorkspaceApp = { session, home, views, go };
  setActiveViewController(views);
  editor.on('destroy', () => {
    setActiveViewController(null);
    views.destroy();
  });
  setAppMenuContext(editor, { session, toProjects: () => void go({ view: 'home' }) });
  editor.on('destroy', mountAppPalette(editor, { session, home, topbar: () => app.topbar, go }));
  editor.on('destroy', mountAppContextMenu(editor));
  // Downloads are named after the open email.
  editor.on(evState, () => setExportName(session.state.file?.name?.replace(/\.mah$/, ''), editor));
  watchExternalEdits(session);
  offerCss(editor, session, evFiles);
  followComponentEdits(editor, session);
  if (booting) {
    // The editor's own start (the code view, its docks) goes first.
    queueMicrotask(() => {
      Promise.resolve(router ? router.start() : home.start()).finally(unveil);
      // Never stay hidden (a stuck folder permission, a slow disk…).
      setTimeout(unveil, 8000);
    });
  }
  return app;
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
