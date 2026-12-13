/**
 * grapesjs-mjml workspace: a local-first app around the editor.
 *
 * Projects live in a folder you pick (File System Access API, Chromium) or in
 * browser storage. Each project is a git repo with emails, components,
 * presets and assets as plain files. No server involved.
 */
import { cmdImportMjml } from '../commands';
import { ensureCodeDock } from '../codeEditor/toggleCodeDock';
import { setExportName } from '../exportFiles';
import type { Editor } from 'grapesjs';
import './buffer';
import { evEditComponent } from '../components/LinkedComponent';
import { Shell, evShellReady, getShell } from '../ui/shell';
import { setTemplateDataStore } from '../templating';
import { Session, createSession, evState } from './session';
import { bindProjectAssets } from './ui/assets';
import { createComponentBlocks } from './ui/blocks';
import { createHistory } from './ui/history';
import { createRouter } from './router';
import { createHome } from './ui/home';
import { confirm, toast } from './ui/kit';
import { createPages } from './ui/pages';
import { createWorkspaceFileTree } from './ui/fileTree';
import { LIBRARY_ID } from './workspace';
import { openFromHere } from './trail';
import { ensureWorkspaceStyles } from './ui/styles';
import { createTopbar } from './ui/topbar';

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
      return project && file ? project.readData(file.kind, file.name) : null;
    },
    async save(text) {
      const { project, file } = session.state;
      if (!project || !file) return;
      await project.writeData(file.kind, file.name, text.endsWith('\n') ? text : `${text}\n`);
      session.refreshStatus();
    },
  }, editor);

  editor.onReady(() => {
    const home = createHome(editor, session);
    const mount = (shell: Shell) => {
      const pages = createPages(editor, session, () => (pages.close(), home.show()));
      // Mount a collapsible `@pierre/trees` file explorer inside the Code tab.
      const codeTree = createWorkspaceFileTree(editor, session, {
        showHeader: true,
        ariaLabel: 'Code file explorer',
        onOpenLibrary: () => void session.library().then(() => session.openProject(LIBRARY_ID)),
      });
      ensureCodeDock(editor)?.mountSidebar(codeTree.el);
      editor.on('destroy', () => codeTree.destroy());
      // Import never replaces the open email here: it adds a new one.
      editor.Commands.add(cmdImportMjml, { run: () => pages.importEmail() });
      createHistory(editor, session, shell);
      createTopbar(editor, session, () => home.show(), (anchor) => pages.toggle(anchor));
      createComponentBlocks(editor, session);
      bindProjectAssets(editor, session);
    };
    const shell = getShell(editor);
    shell ? mount(shell) : editor.once(evShellReady, mount);
    // Downloads are named after the open email.
    editor.on(evState, () => setExportName(session.state.file?.name?.replace(/\.mah$/, ''), editor));
    editor.on('workspace:imported', (imp: { emails: number; components: number; warnings: string[] }) => {
      const parts = [
        imp.emails ? `${imp.emails} email${imp.emails === 1 ? '' : 's'}` : '',
        imp.components ? `${imp.components} component${imp.components === 1 ? '' : 's'}` : '',
      ].filter(Boolean);
      toast(`Imported ${parts.join(' and ')} from MJML to .mah (originals kept in History)`, { ms: 6000 });
    });
    watchExternalEdits(session);
    followComponentEdits(editor, session);
    if (!booting) return;
    const started = opts.routing === false ? home.start() : createRouter(editor, session, home).start();
    Promise.resolve(started).finally(unveil);
    // Never stay hidden (a stuck folder permission, a slow disk…).
    setTimeout(unveil, 8000);
  });
}

/** Files edited elsewhere (VS Code, git pull…): pick the change up on focus. */
function watchExternalEdits(session: Session) {
  let busy = false;
  const check = async () => {
    if (busy || !session.state.project || document.visibilityState === 'hidden') return;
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
}
