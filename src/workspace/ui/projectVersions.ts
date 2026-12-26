/**
 * The open project's versions (src/versions), for its History tab, the code
 * view's Changes and Graph, the top bar and the command palette.
 */
import type { Editor } from 'grapesjs';
import type { CodeDockHandle } from '../../codeEditor/dock';
import { resolveAssets, standInImages } from '../../library/context';
import { compileMah } from '../../mah';
import { ensureSass } from '../../mah/editor';
import { pref } from '../../settings/preferences';
import { placeholderTemplateImages } from '../../templating/templateImages';
import { mountComponent } from '../../ui/kit';
import type { Shell } from '../../ui/shell';
import { createVersions, Versions } from '../../versions/controller';
import GraphView from '../../versions/GraphView.svelte';
import { evState, Session } from '../session';
import { el } from './kit';
import { openStylesheetEditor } from './stylesheets';

const isStylesheet = (path: string) => /\.(s[ac]ss|css)$/i.test(path);

/** A `.mah` file compiled as it was at `oid` (`null`: as it is now). */
async function renderAt(editor: Editor, session: Session, oid: string | null, path: string) {
  const { repo } = session.state.project!;
  let files: Record<string, string> = {};
  if (oid) {
    for (const f of (await repo.filesAt(oid)).filter((p) => p.endsWith('.mah') || isStylesheet(p))) {
      const text = await repo.readAt(oid, f);
      if (text != null) files[f] = text;
    }
  } else {
    await session.flush();
    files = await session.mahFiles();
  }
  if (files[path] == null) return null;
  if (Object.keys(files).some((k) => /\.s[ac]ss$/i.test(k))) await ensureSass();
  const res = compileMah(path, { readFile: (p) => files[p] });
  return standInImages(placeholderTemplateImages(resolveAssets(res.html, editor), editor));
}

export interface ProjectVersions extends Versions {
  /** The code view, once there is one: its Graph is a second place the graph is shown. */
  setDock(dock: CodeDockHandle): void;
}

export function createProjectVersions(editor: Editor, session: Session, shell?: Shell): ProjectVersions {
  let dock: CodeDockHandle | null = null;
  const versions = createVersions({
    read: () => {
      const { project, branch, changes } = session.state;
      return project ? { key: project.id, repo: project.repo, branch, changes } : null;
    },
    flush: () => session.flush(),
    reload: () => session.reload(),
    refresh: () => session.refreshStatus(0),
    graphShown: () => shell?.getRightTab() === 'history' || (!!dock && dock.isOpen() && dock.getView() === 'graph'),
    isVisual: (path) => path.endsWith('.mah'),
    render: (oid, path) => renderAt(editor, session, oid, path),
    async open(path) {
      if (isStylesheet(path) && path.startsWith('styles/')) return void (await openStylesheetEditor(editor, session, path, { scope: 'project' }));
      const kind = path.startsWith('components/') ? 'component' : path.startsWith('emails/') && path.endsWith('.mah') ? 'email' : null;
      if (!kind || !dock) return false;
      dock.closeStylesheet();
      const name = path.slice(path.indexOf('/') + 1);
      const open = session.state.file;
      if (!(open && open.kind === kind && open.name === name)) await session.openFile({ kind, name });
      dock.showTab('source');
    },
    currentPath: () => (session.state.file ? session.pathOf(session.diskFile(session.state.file)) : undefined),
    suggest: () => {
      const { file, projectName } = session.state;
      return pref('versionMessage').replace(/\{file\}/g, file?.name || 'project').replace(/\{project\}/g, projectName || 'project').trim() || `Update ${file?.name || 'project'}`;
    },
    committed: () => editor.trigger('workspace:committed'),
  });

  // The right panel's History tab (Design | Elements | History).
  let unmount = () => {};
  if (shell) {
    const panel = el('div', { class: 'mjf-tabpanel' });
    unmount = mountComponent(GraphView, { versions }, panel).destroy;
    shell.addRightTab('history', 'History', panel, () => versions.showGraph(), { order: 2 });
  }
  const follow = () => {
    versions.changed();
    const open = !!session.state.project;
    const tab = shell?.right.querySelector<HTMLElement>('.mjf-tab[data-tab="history"]');
    if (tab) tab.hidden = !open;
    if (!open && shell?.getRightTab() === 'history') shell.setRightTab('design');
  };
  editor.on(evState, follow);
  editor.on('destroy', () => {
    editor.off(evState, follow);
    unmount();
    versions.dispose();
  });
  follow();
  return Object.assign(versions, { setDock: (d: CodeDockHandle) => void (dock = d) });
}
