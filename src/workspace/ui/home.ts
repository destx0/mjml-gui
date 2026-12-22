/**
 * Projects screen: choose a workspace folder, then create / open / rename /
 * duplicate / delete projects. The shared library opens like a project.
 */
import type { Editor } from 'grapesjs';
import { compileMah } from '../../mah';
import { ensureSass } from '../../mah/editor';
import { kvDel, kvGet, kvSet } from '../idb';
import { OpenFile, Session } from '../session';
import { LIBRARY_ID, Project, ProjectInfo, ProjectStart } from '../workspace';
import { ago, confirm, dialog, el, esc, icon, menu, prompt, toast, W } from './kit';
import { openInVsCode, rememberFolderPath } from './vscode';
import { cmdSettings } from '../../core/contracts';
import { BRAND_MARK } from './topbar';
import { appMenuButton, setAppMenuContext } from './appMenu';
import { paletteButton } from '../../ui/paletteButton';

const ROOT_KEY = 'root';

type RootRecord = { kind: 'folder' | 'opfs'; handle?: FileSystemDirectoryHandle };

/** Where to land once the workspace folder is open (from the address). */
export type StartTarget = { kind: 'resume' } | { kind: 'home' } | { kind: 'project'; id: string; file?: OpenFile };

const hasPicker = () => typeof (window as any).showDirectoryPicker === 'function';

async function opfsRoot() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle('mjml-workspace', { create: true });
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

/** Compile a project's email for a thumbnail, with that project's files only. */
async function thumbnailHtml(project: Project, name: string) {
  try {
    const files = await project.mahFiles();
    if (Object.keys(files).some((k) => /\.s[ac]ss$/i.test(k))) await ensureSass();
    return compileMah(project.emailPath(name), { readFile: (p) => files[p] }).html;
  } catch {
    return '';
  }
}

export function createHome(editor: Editor, session: Session) {
  const root = el('div', { class: `${W}-home`, role: 'dialog', 'aria-label': 'Projects' });
  // Outside the editor: the editor is hidden while Projects shows.
  document.body.append(root);

  /** Asked for before the folder was open (welcome screen): go there once it is. */
  let pending: StartTarget = { kind: 'home' };
  const afterWorkspace = async () => {
    const target = pending;
    pending = { kind: 'home' };
    if (target.kind === 'project') await openRoute(target.id, target.file);
    else await renderProjects();
  };

  const show = (on: boolean) => {
    root.hidden = !on;
    document.documentElement.classList.toggle('mjws-home-open', on);
  };

  /** Projects opened for thumbnails: their image blob URLs go with the view. */
  let thumbProjects: { releaseAssets(): void }[] = [];
  const releaseThumbs = () => {
    thumbProjects.forEach((p) => p.releaseAssets());
    thumbProjects = [];
  };

  const shell = (content: Node, sub?: string) => {
    releaseThumbs();
    root.innerHTML = '';
    const head = el('header', { class: `${W}-home-head` });
    const brand = el('div', { class: `${W}-home-brand` });
    brand.innerHTML = BRAND_MARK;
    brand.append(appMenuButton(editor));
    const right = el('div', { class: `${W}-home-right` }, paletteButton());
    head.append(brand, right);
    if (session.state.workspace) {
      const where = el('button', { type: 'button', class: `${W}-home-folder`, title: 'Workspace folder' }, icon('folder'), el('span', {}, sub || session.state.workspace.name));
      where.addEventListener('click', () =>
        menu(where, [
          { label: 'Open in VS Code', icon: 'vscode', run: () => openInVsCode(session, { scope: 'workspace' }) },
          { label: 'Settings…', icon: 'settings', run: () => settings() },
          { separator: true, label: '' },
          { label: 'Switch folder…', icon: 'folder', run: () => pickFolder() },
        ]),
      );
      right.append(where);
    }
    root.append(head, content);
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
      const handle = await (window as any).showDirectoryPicker({ id: 'mjml-workspace', mode: 'readwrite', startIn: 'documents' });
      await useRoot(handle, 'folder');
    } catch (err: any) {
      if (err?.name !== 'AbortError') toast(`Couldn't open that folder: ${err?.message || err}`, { kind: 'error' });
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

  function renderWelcome(reopen?: FileSystemDirectoryHandle) {
    const box = el('section', { class: `${W}-welcome` });
    box.append(
      el('h1', {}, 'Your emails, on your disk'),
      el(
        'p',
        { class: `${W}-lead` },
        'Projects are folders of .mah files with their own git history. Nothing is uploaded.',
      ),
    );
    const actions = el('div', { class: `${W}-welcome-actions` });
    if (reopen) {
      const again = el('button', { type: 'button', class: `${W}-btn ${W}-btn-primary ${W}-btn-lg` }, icon('folder'), `Reopen “${reopen.name}”`);
      again.addEventListener('click', async () => {
        if (await permission(reopen, true)) {
          session.useWorkspace(reopen);
          await rememberFolderPath(session);
          await afterWorkspace();
        } else toast('Access was not granted.', { kind: 'error' });
      });
      actions.append(again);
    }
    const pick = el('button', { type: 'button', class: `${W}-btn ${reopen ? '' : `${W}-btn-primary `}${W}-btn-lg`, disabled: !hasPicker() }, icon('folder'), reopen ? 'Choose another folder…' : 'Choose a folder…');
    pick.addEventListener('click', pickFolder);
    const opfs = el('button', { type: 'button', class: `${W}-btn ${W}-btn-lg` }, 'Use browser storage');
    opfs.title = 'Keep projects inside this browser (no folder on disk). You can still export them.';
    opfs.addEventListener('click', useBrowserStorage);
    actions.append(pick, opfs);
    box.append(actions);
    if (!hasPicker()) box.append(el('p', { class: `${W}-hint` }, 'Folder access needs a Chromium browser (Chrome, Edge, Brave, Arc).'));
    shell(box);
    show(true);
  }

  /* ---------------- projects ---------------- */
  async function renderProjects() {
    const ws = session.state.workspace;
    if (!ws) return renderWelcome();
    const page = el('main', { class: `${W}-projects` });
    const top = el('div', { class: `${W}-projects-top` }, el('h1', {}, 'Projects'));
    const create = el('button', { type: 'button', class: `${W}-btn ${W}-btn-primary` }, icon('plus'), 'New project') as HTMLButtonElement;
    create.addEventListener('click', () => {
      if (create.disabled) return;
      // Writing the demo and its first version takes a moment on a disk folder: no double clicks.
      void newProject((busy) => {
        create.disabled = busy;
        busy ? create.setAttribute('aria-busy', 'true') : create.removeAttribute('aria-busy');
      });
    });
    top.append(create);
    page.append(top);

    const grid = el('div', { class: `${W}-grid` });
    page.append(grid);
    shell(page, ws.name);
    show(true);

    let projects: ProjectInfo[] = [];
    try {
      projects = await ws.listProjects();
    } catch (err: any) {
      grid.append(el('p', { class: `${W}-hint` }, `Couldn't read the folder: ${err?.message || err}`));
      return;
    }
    // No projects: the first tile is the way to make one.
    if (!projects.length) {
      const tile = el('button', { type: 'button', class: `${W}-card ${W}-card-new` });
      tile.append(
        el('div', { class: `${W}-thumb ${W}-thumb-new` }, icon('plus')),
        el('div', { class: `${W}-card-meta` }, el('div', { class: `${W}-card-name` }, 'New project'), el('div', { class: `${W}-card-sub` }, 'No projects yet')),
      );
      tile.addEventListener('click', () => create.click());
      grid.append(tile);
    }
    projects.forEach((info) => grid.append(card(info)));

    // The shared library, last.
    const libCard = el('button', { type: 'button', class: `${W}-card ${W}-card-lib` });
    libCard.append(
      el('div', { class: `${W}-thumb ${W}-thumb-lib` }, icon('component')),
      el('div', { class: `${W}-card-meta` }, el('div', { class: `${W}-card-name` }, 'Library'), el('div', { class: `${W}-card-sub` }, 'Shared components and presets')),
    );
    libCard.addEventListener('click', async () => {
      await session.library();
      await openProject('_library');
    });
    grid.append(libCard);
  }

  /** Asks for a name, makes the project and opens it. */
  async function newProject(onBusy: (busy: boolean) => void = () => undefined) {
    const ws = session.state.workspace;
    const choice = ws && (await newProjectDialog());
    if (!ws || !choice) return;
    onBusy(true);
    try {
      const project = await ws.createProject(choice.name, { start: choice.start });
      await openProject(project.id);
    } catch (err: any) {
      console.error('[mahMail] new project failed', err);
      toast(`Couldn't create project: ${err?.message || err}`, { kind: 'error', ms: 6000 });
    } finally {
      onBusy(false);
    }
  }

  /** The projects screen again, where it shows (the palette acts from anywhere). */
  const repaint = async () => {
    if (!root.hidden) await renderProjects();
  };

  /** Name the project and pick what it starts with (the demo email or nothing). */
  async function newProjectDialog(): Promise<{ name: string; start: ProjectStart } | null> {
    let start: ProjectStart = 'demo';
    const input = el('input', { class: `${W}-input`, type: 'text', placeholder: 'Acme newsletters', 'aria-label': 'Name' }) as HTMLInputElement;
    const seg = el('div', { class: `${W}-seg`, role: 'radiogroup', 'aria-label': 'Start with' });
    const options: { value: ProjectStart; label: string; title: string }[] = [
      { value: 'demo', label: 'Demo email', title: 'A sample email built from components (logo header, hero, cards, footer…), ready to change' },
      { value: 'empty', label: 'Empty', title: 'No emails, components or styles: start from scratch' },
    ];
    options.forEach((o) => {
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(o.value === start), title: o.title, 'data-start': o.value }, o.label);
      b.addEventListener('click', () => {
        start = o.value;
        seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      });
      seg.append(b);
    });
    const body = el(
      'div',
      { class: `${W}-form` },
      el('label', { class: `${W}-label` }, 'Name'),
      input,
      el('label', { class: `${W}-label` }, 'Start with'),
      el('div', {}, seg),
    );
    const result = await dialog({ title: 'New project', body, buttons: [{ label: 'Cancel', value: '' }, { label: 'Create', value: 'ok', primary: true }] });
    const name = input.value.trim();
    return result === 'ok' && name ? { name, start } : null;
  }

  function card(info: ProjectInfo) {
    const node = el('div', { class: `${W}-card`, tabindex: '0', role: 'button', 'aria-label': `Open ${info.name}` });
    const thumb = el('div', { class: `${W}-thumb` });
    const meta = el('div', { class: `${W}-card-meta` });
    const count = info.emails.length;
    meta.append(
      el('div', { class: `${W}-card-name`, title: info.name }, info.name),
      el('div', { class: `${W}-card-sub` }, `${count} email${count === 1 ? '' : 's'}${info.updatedAt ? ` · edited ${ago(info.updatedAt)}` : ''}`),
    );
    const more = el('button', { type: 'button', class: `${W}-icon-btn ${W}-card-more`, title: 'More', 'aria-label': `More for ${info.name}` }, icon('more'));
    more.addEventListener('click', (e) => {
      e.stopPropagation();
      menu(more, [
        { label: 'Open', run: () => openProject(info.id) },
        { label: 'Open in VS Code', icon: 'vscode', run: () => openInVsCode(session, { scope: 'project', projectId: info.id }) },
        { separator: true, label: '' },
        { label: 'Rename…', run: () => renameProject(info) },
        { label: 'Duplicate', icon: 'copy', run: () => duplicateProject(info) },
        { separator: true, label: '' },
        { label: 'Delete…', icon: 'trash', danger: true, run: () => deleteProject(info) },
      ], { align: 'right' });
    });
    node.append(thumb, meta, more);
    node.addEventListener('click', () => openProject(info.id));
    node.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openProject(info.id)));
    // Thumbnail: the first email, rendered small.
    (async () => {
      const ws = session.state.workspace;
      if (!ws || !count) return;
      const project = ws.project(info.id);
      thumbProjects.push(project);
      try {
        const [html, ctx] = await Promise.all([thumbnailHtml(project, info.emails[0]), project.libraryContext()]);
        if (!html) return;
        const frame = el('iframe', { class: `${W}-thumb-frame`, tabindex: '-1', 'aria-hidden': 'true', sandbox: 'allow-same-origin', loading: 'lazy' });
        (frame as HTMLIFrameElement).srcdoc = html.replace(/(src|background)="(assets\/[^"]+)"/g, (m, a, p) => {
          const url = ctx.assetUrl?.(p);
          return url ? `${a}="${url}"` : m;
        });
        thumb.append(frame);
      } catch {
        // thumbnail is decoration
      }
    })();
    return node;
  }

  async function renameProject(info: ProjectInfo) {
    const name = await prompt('Rename project', { value: info.name, label: 'Name', ok: 'Rename', hint: 'The folder keeps its name; only the display name changes.' });
    if (!name || !session.state.workspace) return;
    await session.state.workspace.project(info.id).setMeta({ name });
    if (session.state.project?.id === info.id) session.state.projectName = name;
    await repaint();
  }

  async function duplicateProject(info: ProjectInfo) {
    await session.state.workspace?.duplicateProject(info.id);
    toast(`Duplicated “${info.name}”`);
    await repaint();
  }

  async function deleteProject(info: ProjectInfo) {
    const ok = await confirm('Delete project?', `“${info.name}” and its whole version history will be deleted from the folder. This can't be undone.`, 'Delete', true);
    if (!ok || !session.state.workspace) return;
    // The open one: leave it first.
    if (session.state.project?.id === info.id) await goHome();
    await session.state.workspace.deleteProject(info.id);
    toast(`Deleted “${info.name}”`);
    await repaint();
  }

  async function openProject(id: string, file?: OpenFile) {
    show(false);
    try {
      await session.openProject(id, file);
    } catch (err: any) {
      show(true);
      toast(`Couldn't open the project: ${err?.message || err}`, { kind: 'error' });
    }
  }

  async function settings() {
    editor.runCommand(cmdSettings);
  }

  /** Open a project (and file) by address; unknown ones fall back to Projects / the project's first file. */
  async function openRoute(id: string, file?: OpenFile) {
    const ws = session.state.workspace;
    if (!ws) {
      pending = { kind: 'project', id, file };
      return;
    }
    if (id === LIBRARY_ID) await session.library();
    else if (!(await ws.hasProject(id))) {
      toast(`There's no project “${id}” in this folder.`, { kind: 'error' });
      return goHome();
    }
    let target = file;
    if (file) {
      const project = session.state.project?.id === id ? session.state.project : ws.project(id);
      const names = await (file.kind === 'email' ? project.emails() : project.components());
      if (!names.includes(file.name)) {
        toast(`There's no ${file.kind} “${file.name}” in this project.`, { kind: 'error' });
        target = undefined;
      }
    }
    if (session.state.project?.id === id) {
      show(false);
      const open = session.state.file;
      if (target && (open?.kind !== target.kind || open?.name !== target.name)) await session.openFile(target);
      else session.emit();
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
            await session.openProject(last);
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

  setAppMenuContext(editor, { session, isHome: () => !root.hidden, goHome: () => void goHome(), settings: () => void settings() });

  return {
    el: root,
    start,
    show: goHome,
    open: openRoute,
    /** Projects (or the welcome screen) is showing. */
    isShown: () => !root.hidden,
    settings,
    newProject: () => newProject(),
    pickFolder: hasPicker() ? pickFolder : null,
    renameProject,
    duplicateProject,
    deleteProject,
  };
}

export type Home = ReturnType<typeof createHome>;
export { esc };
