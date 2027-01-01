/**
 * Files, projects and versions: every email, component and stylesheet of the
 * open project, the other projects, the shared library and Studio's files,
 * wherever you are; and what can be done with them.
 */
import type { Editor } from 'grapesjs';
import { getCodeDock } from '../../codeEditor/codeMode';
import { cmdStudio } from '../../core/contracts';
import { PaletteItem, providePlace } from '../../core/palette';
import { UiIconName } from '../../icons';
import { pref } from '../../settings/preferences';
import { isCompatGuideOpen } from '../../compat/guideState';
import { getShell } from '../../ui/shellRef';
import { backTo } from '../../workspace/trail';
import type { Route } from '../../workspace/router';
import { OpenFile, Session, evFiles, evState } from '../../workspace/session';
import { createWorkspaceFileActions } from '../../workspace/ui/fileActions';
import type { Home } from '../../workspace/ui/home';
import type { Topbar } from '../../workspace/ui/topbar';
import { sassToCss } from '../../workspace/ui/sassToCss';
import { openInVsCode } from '../../workspace/ui/vscode';
import { Project, ProjectInfo } from '../../workspace/workspace';
import { boardOf } from '../../mah/variants';
import { bind } from '../catalog';
import { branchStep } from '../steps';
import { TextFile, textRows } from '../textSearch';
import type { Openers } from './open';

export interface FilePlaces {
  editor: Editor;
  session: Session;
  go: (route: Route) => unknown;
  home: Pick<Home, 'isShown' | 'newProject' | 'pickFolder' | 'renameProject' | 'duplicateProject' | 'deleteProject'>;
  topbar: () => Topbar | undefined;
  open: Openers;
}

type Kind = OpenFile['kind'];
type Been = { project: string; file: OpenFile };

const ICON: Record<Kind, UiIconName> = { email: 'mail', component: 'component' };
export const fileItemId = (project: string, kind: string, name: string) => `file:${project}/${kind}/${name}`;
const styleName = (path: string) => path.replace(/^styles\//, '');

/** Studio's files while it is closed: its folder (when still allowed) and what was added by hand. */
async function savedStudioFiles(): Promise<{ id: string; name: string; dir: string; read: () => Promise<string> }[]> {
  const [{ loadSavedFolderHandle, queryFolderPermission, readFolderFile, scanFolder }, { loadFiles }] = await Promise.all([import('../../htmlTools/folderSync'), import('../../htmlTools/store')]);
  const out = (await loadFiles()).map((f) => ({ id: f.id, name: f.name, dir: '', read: async () => f.html }));
  const root = await loadSavedFolderHandle().catch(() => null);
  if (!root || (await queryFolderPermission(root).catch(() => 'denied')) !== 'granted') return out;
  const entries = await scanFolder(root).catch(() => []);
  return entries
    .map((e) => ({ id: e.id, name: e.path.split('/').pop()!, dir: e.path.split('/').slice(0, -1).join('/'), read: async () => (await readFolderFile(e)).text }))
    .concat(out);
}

export function provideFiles({ editor, session, go, home, topbar: getTopbar, open }: FilePlaces): () => void {
  const files = createWorkspaceFileActions(editor, session, async () => {
    session.filesChanged();
    editor.trigger(evFiles);
  });
  const { inEmail, file: openFile, fileAt: openAt, style: openStyle, studio: openInStudio } = open;

  /** The file before this one (Ctrl+Tab's idea): a place to go back to. */
  let now = null as Been | null;
  let before = null as Been | null;
  const onState = () => {
    const { project, file } = session.state;
    if (!project || !file) return;
    if (now && now.project === project.id && now.file.kind === file.kind && now.file.name === file.name) return;
    before = now;
    now = { project: project.id, file: { ...file } };
  };
  editor.on(evState, onState);

  /** → on a file of the open project. */
  const fileActions = (kind: Kind, name: string, library: boolean) => (): PaletteItem[] =>
    [
      { id: 'open', title: 'Open', icon: ICON[kind], run: () => openFile(session.state.project!.id, { kind, name }) },
      { id: 'code', title: 'Open its code', icon: 'code' as const, run: () => openAt(session.state.project!.id, { kind, name }, 1) },
      { id: 'rename', title: 'Rename…', icon: 'tText' as const, run: () => files.renameFile(kind, name) },
      ...(kind === 'email' ? [{ id: 'duplicate', title: 'Duplicate', icon: 'copy' as const, run: () => files.duplicate(name) }] : []),
      ...(kind === 'component' && !library ? [{ id: 'library', title: 'Share in the library', icon: 'component' as const, run: () => files.addComponentToLibrary(name) }] : []),
      { id: 'delete', title: kind === 'email' ? 'Delete' : 'Delete…', icon: 'trash' as const, danger: true, run: () => files.removeFile(kind, name) },
    ] as PaletteItem[];

  const styleActions = (path: string, scope: 'project' | 'library', open: () => unknown) => (): PaletteItem[] =>
    [
      { id: 'open', title: 'Open', icon: 'style' as const, run: open },
      ...(scope === 'project' ? [{ id: 'library', title: 'Share in the library…', icon: 'component' as const, run: () => files.copyStylesheetToLibrary(path) }] : [{ id: 'override', title: 'Copy into this project to change it here', icon: 'copy' as const, run: () => files.overrideLibraryStylesheetInProject(path) }]),
      { id: 'rename', title: 'Rename…', icon: 'tText' as const, run: () => files.renameStylesheetEntry(path, scope) },
      { id: 'delete', title: 'Delete…', icon: 'trash' as const, danger: true, run: () => files.removeStylesheet(path, scope) },
    ] as PaletteItem[];

  async function projectFiles(project: Project, group: string, own: boolean): Promise<PaletteItem[]> {
    const [emails, components, styles] = await Promise.all([project.emails(), project.components(), project.stylesheets().catch(() => [] as string[])]);
    const current = session.state.file;
    const item = (kind: Kind, name: string): PaletteItem => ({
      id: fileItemId(project.id, kind, name),
      title: name,
      detail: kind === 'component' ? 'component' : undefined,
      icon: ICON[kind],
      group,
      keywords: kind,
      checked: own && current?.kind === kind && current.name === name && !home.isShown(),
      run: () => openFile(project.id, { kind, name }),
      runAt: (line) => openAt(project.id, { kind, name }, line),
      actions: own ? fileActions(kind, name, project.isLibrary) : undefined,
    });
    const scope = project.isLibrary ? 'library' : 'project';
    return emails
      .map((n) => item('email', n))
      .concat(components.map((n) => item('component', n)))
      .concat(
        styles.map(
          (path): PaletteItem => ({
            id: fileItemId(project.id, 'style', path),
            title: styleName(path),
            detail: 'stylesheet',
            icon: 'style',
            group,
            keywords: 'css style',
            run: () => openStyle(project.id, path, scope),
            runAt: (line) => openStyle(project.id, path, scope, line),
            actions: session.state.project && (own || project.isLibrary) ? styleActions(path, scope, () => openStyle(project.id, path, scope)) : undefined,
          }),
        ),
      );
  }

  /** The open project's own files. */
  const here = async () => {
    const { project, projectName } = session.state;
    return project ? projectFiles(project, project.isLibrary ? 'Shared library' : projectName || 'This project', true) : [];
  };
  /** Everything else there is. */
  const elsewhere = async (): Promise<PaletteItem[]> => {
    const { workspace, project } = session.state;
    const lists: Promise<PaletteItem[]>[] = [];
    if (workspace && pref('paletteLibrary') && !project?.isLibrary) lists.push(session.library().then((lib) => projectFiles(lib, 'Shared library', false)).catch(() => []));
    if (workspace && pref('paletteOtherProjects'))
      lists.push(
        workspace
          .listProjects()
          .then((all) => Promise.all(all.filter((p) => p.id !== project?.id).map((p) => projectFiles(workspace.project(p.id), p.name, false).catch(() => [] as PaletteItem[]))))
          .then((all) => all.reduce((a, b) => a.concat(b), [])),
      );
    if (pref('paletteStudioFolder') && !editor.Commands.isActive(cmdStudio))
      lists.push(
        savedStudioFiles()
          .then((all) =>
            all.map(
              (f): PaletteItem => ({
                id: `studio:${f.id}`,
                title: f.name,
                detail: f.dir || undefined,
                icon: 'code',
                group: 'Studio',
                keywords: 'studio html vm',
                run: () => openInStudio(f.id),
                runAt: (line) => openInStudio(f.id, line),
              }),
            ),
          )
          .catch(() => []),
      );
    return (await Promise.all(lists)).reduce((a, b) => a.concat(b), []);
  };

  async function projectText(project: Project, group: string): Promise<TextFile[]> {
    const all = await project.mahFiles();
    const kinds: Record<string, Kind> = { emails: 'email', components: 'component' };
    return Object.keys(all)
      .filter((path) => typeof all[path] === 'string')
      .map((path) => {
        const [dir, ...rest] = path.split('/');
        const name = rest.join('/');
        const kind = kinds[dir];
        const style = dir === 'styles';
        return {
          id: `${project.id}/${path}`,
          name: `${style ? styleName(path) : name} · ${group}`,
          icon: style ? 'style' : ICON[kind] || 'code',
          text: all[path],
          open: (line: number) => (style ? openStyle(project.id, path, project.isLibrary ? 'library' : 'project', line) : openAt(project.id, { kind: kind || 'email', name }, line)),
        } as TextFile;
      });
  }
  const text = async (query: string, alive: () => boolean): Promise<PaletteItem[]> => {
    const { workspace, project, projectName } = session.state;
    if (project) await session.flush();
    const sets: TextFile[] = project ? await projectText(project, project.isLibrary ? 'Shared library' : projectName) : [];
    const max = pref('paletteTextFiles');
    const more = () => alive() && sets.length < max;
    if (workspace && more() && pref('paletteLibrary') && !project?.isLibrary) sets.push(...(await session.library().then((lib) => projectText(lib, 'Shared library')).catch(() => [])));
    if (workspace && more() && pref('paletteOtherProjects')) {
      const others = (await workspace.listProjects()).filter((p) => p.id !== project?.id);
      for (const p of others) {
        if (!more()) break;
        sets.push(...(await projectText(workspace.project(p.id), p.name).catch(() => [])));
      }
    }
    if (pref('paletteStudioFolder') && !editor.Commands.isActive(cmdStudio)) {
      for (const f of await savedStudioFiles().catch(() => [])) {
        if (!more()) break;
        const body = await f.read().catch(() => '');
        sets.push({ id: `studio/${f.id}`, name: `${f.name} · Studio`, icon: 'code', text: body, open: (line) => openInStudio(f.id, line) });
      }
    }
    return alive() ? textRows(sets.slice(0, max), query) : [];
  };

  /* ---------------- commands ---------------- */
  const projectItem = (p: ProjectInfo): PaletteItem => ({
    id: `project:${p.id}`,
    title: p.name,
    detail: `${p.emails.length} email${p.emails.length === 1 ? '' : 's'}`,
    icon: 'folder',
    checked: p.id === session.state.project?.id && !home.isShown(),
    run: () => go({ view: 'project', project: p.id }),
    actions: () => [
      { id: 'open', title: 'Open', icon: 'folder', run: () => go({ view: 'project', project: p.id }) },
      { id: 'rename', title: 'Rename…', icon: 'tText', run: () => home.renameProject(p) },
      { id: 'duplicate', title: 'Duplicate', icon: 'copy', run: () => home.duplicateProject(p) },
      { id: 'vscode', title: 'Open in VS Code', icon: 'vscode', run: () => openInVsCode(session, { scope: 'project', projectId: p.id }) },
      { id: 'delete', title: 'Delete…', icon: 'trash', danger: true, run: () => home.deleteProject(p) },
    ],
  });
  const commands = (): PaletteItem[] => {
    const { workspace, project, file, trail, branch, changes } = session.state;
    const showing = inEmail();
    const dock = getCodeDock(editor);
    const shell = getShell(editor);
    const topbar = getTopbar();
    const view = (id: string) => () => {
      if (shell?.dockHost?.hasPanel(id)) shell.dockHost.activatePanel(id);
      else {
        shell?.setCodeOpen(true);
        dock?.setView(id);
      }
    };
    const style = showing ? dock?.getOpenStylesheet() : null;
    const prev = before;
    const title = file?.name;
    // Variants side by side: no file of its own.
    const board = file?.kind === 'component' && !!boardOf(file.name);
    return bind({
      'go.back': showing && trail.length > 0 && { detail: trail[trail.length - 1].name, run: () => backTo(editor, session, trail.length - 1) },
      'go.previous': !!prev && !!workspace && { detail: prev.file.name, run: () => openFile(prev.project, prev.file) },
      'file.newEmail': !!project && showing && (() => files.newEmail()),
      'file.newComponent': !!project && showing && (() => files.newComponent()),
      'file.newStylesheet': !!project && showing && (() => files.newStylesheet('project')),
      'file.newShared': !!project && showing && !project.isLibrary && (() => files.newStylesheet('library')),
      'file.sassToCss': !!project && showing && (() => sassToCss(session)),
      'file.demo': !!project && showing && (() => files.newMahDemo()),
      'file.import': !!project && showing && (() => files.pickFiles()),
      'file.paste': !!project && showing && (() => files.pasteEmail()),
      'file.rename': showing && !!file && !board && { detail: style ? style.path : title, run: () => (style ? files.renameStylesheetEntry(style.path, style.scope) : files.renameFile(file.kind, file.name)) },
      'file.duplicate': showing && file?.kind === 'email' && { detail: title, run: () => files.duplicate(file.name) },
      'file.toLibrary': showing && !board && file?.kind === 'component' && !project?.isLibrary && { detail: title, run: () => files.addComponentToLibrary(file.name) },
      'file.delete': showing && !!file && !board && { detail: style ? style.path : title, danger: true, run: () => (style ? files.removeStylesheet(style.path, style.scope) : files.removeFile(file.kind, file.name)) },
      'file.vscode': showing && !!file && (() => openInVsCode(session, { scope: 'file' })),
      'project.vscode': showing && (() => openInVsCode(session, { scope: 'project' })),
      'workspace.vscode': !!workspace && (() => openInVsCode(session, { scope: 'workspace' })),
      'project.new': !!workspace && (() => home.newProject()),
      'project.open': !!workspace && {
        value: project && !home.isShown() ? session.state.projectName : undefined,
        step: () => ({ title: 'Open project', placeholder: 'Project name', items: async () => (await workspace.listProjects()).map(projectItem) }),
      },
      'workspace.folder': !!home.pickFolder && { detail: workspace?.name, run: () => home.pickFolder!() },
      'version.save': showing && !!topbar && { detail: changes.length ? `${changes.length} changed` : 'nothing changed', run: () => topbar.saveVersion() },
      'version.history': showing && !!shell && {
        run: () => {
          shell?.setRightOpen(true);
          shell?.setRightTab('history');
        },
      },
      'version.changes': showing && !!dock && view('changes'),
      'version.graph': showing && !!dock && view('graph'),
      'version.file': showing && !!topbar && !!file && {
        detail: file.name,
        run: () => {
          shell?.setRightOpen(true);
          shell?.setRightTab('history');
          topbar.versions.actions.setScope('file', session.pathOf(file));
        },
      },
      'branch.switch': showing && !!topbar && { value: branch, step: branchStep('Switch branch', topbar.branches.repo, false, topbar.branches.switchTo) },
      'branch.new': showing && !!topbar && (() => topbar.branches.create()),
      'branch.merge': showing && !!topbar && { detail: `into ${branch}`, step: branchStep(`Merge into ${branch}`, topbar.branches.repo, true, topbar.branches.merge) },
      'branch.delete': showing && !!topbar && { danger: true, step: branchStep('Delete a branch', topbar.branches.repo, true, topbar.branches.remove, true) },
      'code.files': showing && !!dock && view('files'),
      'code.layers': showing && !!dock && view('layers'),
      // Its shortcut works in the code; elsewhere the same keys search from here.
      'code.search': showing && !!dock && { keyWhen: () => dock.el.contains(document.activeElement), run: view('search') },
      'code.closeStyle': !!style && { detail: style.path, run: () => dock?.closeStylesheet() },
    });
  };

  const offs = [
    // This project's files first while its editor is on top; after Studio's own while that is open.
    providePlace({ id: 'project', priority: 20, active: () => !!session.state.project && !isCompatGuideOpen(), commands, files: here, text }),
    providePlace({ id: 'elsewhere', priority: 1, active: () => true, files: elsewhere }),
    // Without an open project its commands (new project, open project) are here still.
    providePlace({ id: 'projects', priority: 2, active: () => !session.state.project || isCompatGuideOpen(), commands, files: here, text }),
  ];
  return () => {
    editor.off(evState, onState);
    offs.forEach((off) => off());
  };
}
