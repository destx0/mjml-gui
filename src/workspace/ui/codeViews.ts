/**
 * The code view's sidebar, switched from the activity bar at its bottom:
 *
 * - Files: what the open file uses (its source, HTML output, linked
 *   stylesheets with their imports nested, components), then the project tree.
 * - Layers: the open file's sections and blocks, and the bookmarks.
 * - Search: find and replace in every file of the project.
 * - Changes: save a version; changed files open as diffs.
 * - Graph: the versions (the same view as the right panel's History).
 */
import type { Editor } from 'grapesjs';
import { CodeDockHandle, evCodeTab } from '../../codeEditor/dock';
import { evCodeStylesheet } from '../../codeEditor/toggleCodeDock';
import { uiIcon, UiIconName } from '../../icons';
import { getDockHost } from '../../ui/dock/host';
import { mountComponent } from '../../ui/kit';
import ChangesView from '../../versions/ChangesView.svelte';
import GraphView from '../../versions/GraphView.svelte';
import type { FileState } from '../git';
import { relatedFiles, RelatedFiles } from '../related';
import { evFiles, evState, Session } from '../session';
import { openFromHere } from '../trail';
import { baseName } from '../workspace';
import { createWorkspaceFileTree } from './fileTree';
import { el, icon, toast, W } from './kit';
import { createProjectCode } from './projectCode';
import type { ProjectVersions } from './projectVersions';
import { openStylesheetEditor } from './stylesheets';

const USES_OPEN_KEY = 'mjws-code-uses-open';
const LETTER: Record<FileState, string> = { added: 'A', modified: 'M', deleted: 'D', unmodified: '' };
const STATE_TITLE: Record<FileState, string> = {
  added: 'New since the last version',
  modified: 'Changed since the last version',
  deleted: 'Deleted since the last version',
  unmodified: '',
};

const leaf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

const readFlag = (key: string, fallback: boolean) => {
  try {
    const v = globalThis.localStorage?.getItem(key);
    return v === null || v === undefined ? fallback : v === '1';
  } catch {
    return fallback;
  }
};
const writeFlag = (key: string, on: boolean) => {
  try {
    globalThis.localStorage?.setItem(key, on ? '1' : '0');
  } catch {
    // storage unavailable
  }
};

export interface CodeViewsOptions {
  onOpenLibrary?: () => void;
}

export function mountCodeViews(editor: Editor, session: Session, dock: CodeDockHandle, versions: ProjectVersions, opts: CodeViewsOptions = {}) {
  const stateOf = (path: string): FileState => session.state.changes.find((c) => c.path === path)?.state ?? 'unmodified';
  const letter = (state: FileState) =>
    state === 'unmodified' ? null : el('span', { class: `${W}-git ${W}-git-${state}`, title: STATE_TITLE[state] }, LETTER[state]);

  /* ================= Files: "<file> uses", then the tree ================= */
  const uses = el('section', { class: `${W}-uses`, 'aria-label': 'Files the open file uses' });
  let usesOpen = readFlag(USES_OPEN_KEY, false);
  let related: RelatedFiles = { stylesheets: [], components: [] };
  /** Own stylesheets of the project (others come from the shared library). */
  let ownStyles = new Set<string>();
  let relatedKey = '';

  const row = (o: {
    path: string;
    label: string;
    icon: UiIconName;
    title: string;
    active: boolean;
    depth?: number;
    end?: Node | null;
    onOpen: () => unknown;
  }) => {
    const state = stateOf(o.path);
    const b = el(
      'button',
      {
        type: 'button',
        class: `${W}-uses-row${o.active ? ` ${W}-uses-on` : ''}`,
        title: o.title,
        style: o.depth ? `padding-left:${10 + o.depth * 14}px` : undefined,
        'aria-current': o.active ? 'true' : undefined,
      },
      icon(o.icon),
      el('span', { class: `${W}-uses-name${state !== 'unmodified' ? ` ${W}-git-${state}` : ''}` }, o.label),
      el('span', { class: `${W}-uses-end` }, o.end ?? null, letter(state)),
    );
    b.dataset.kind = o.icon;
    b.addEventListener('click', () => {
      Promise.resolve(o.onOpen()).catch((err: any) => toast(`Couldn't open “${o.label}”: ${err?.message || err}`, { kind: 'error' }));
    });
    return b;
  };

  const paintUses = () => {
    uses.innerHTML = '';
    const { project, file } = session.state;
    uses.hidden = !project || !file;
    if (!project || !file) return;
    const path = session.pathOf(file);
    const tab = dock.getActiveTab();
    const openSheet = dock.getOpenStylesheet();

    const head = el(
      'button',
      { type: 'button', class: `${W}-uses-head${usesOpen ? '' : ` ${W}-uses-closed`}`, 'aria-expanded': String(usesOpen), title: 'Its HTML, the stylesheets it links and the components it uses' },
      icon('chevron'),
      el('span', { class: `${W}-uses-title` }, `${file.name} uses`),
    );
    head.addEventListener('click', () => {
      usesOpen = !usesOpen;
      writeFlag(USES_OPEN_KEY, usesOpen);
      paintUses();
    });
    uses.append(head);
    if (!usesOpen) return;

    const list = el('div', { class: `${W}-uses-list` });
    list.append(
      row({
        path,
        label: file.name,
        icon: file.kind === 'email' ? 'mail' : 'component',
        title: `${path} (source)`,
        active: tab === 'source',
        onOpen: () => dock.showTab('source'),
      }),
      row({
        path: `${path}.html`,
        label: `${baseName(file.name)}.html`,
        icon: 'code',
        title: 'Compiled HTML (read-only)',
        active: tab === 'html',
        end: el('span', { class: `${W}-uses-tag` }, 'HTML'),
        onOpen: () => dock.showTab('html'),
      }),
    );
    related.stylesheets.forEach((s) => {
      const library = s.path.startsWith('library/') || !ownStyles.has(s.path);
      const sheet = s.path.replace(/^library\//, '');
      list.append(
        row({
          path: s.path,
          label: leaf(s.path),
          icon: 'palette',
          depth: s.depth,
          title: `${s.via ? `Used by ${leaf(s.via)}` : 'Linked in <head>'}: ${sheet}${library ? ' (shared library)' : ''}`,
          active: tab === 'style' && openSheet?.path === sheet,
          end: library ? el('span', { class: `${W}-uses-tag`, title: 'Shared library: saving updates every project that uses it' }, 'Shared') : null,
          onOpen: () => openStylesheetEditor(editor, session, sheet, { scope: library ? 'library' : 'project' }),
        }),
      );
    });
    related.components.forEach((c) => {
      list.append(
        row({
          path: c.path,
          label: c.name,
          icon: 'component',
          title: `Component, used ${c.count === 1 ? 'once' : `${c.count} times`}: ${c.path}`,
          active: false,
          end: c.count > 1 ? el('span', { class: `${W}-uses-count` }, `×${c.count}`) : null,
          onOpen: () => openFromHere(editor, session, { kind: 'component', name: leaf(c.path) }),
        }),
      );
    });
    uses.append(list);
  };

  let relatedSeq = 0;
  /** Re-read what the open file uses (reads the project's text files). */
  const refreshRelated = async (force = false) => {
    const { project, file } = session.state;
    if (!project || !file) {
      related = { stylesheets: [], components: [] };
      relatedKey = '';
      return paintUses();
    }
    const key = `${project.id}:${session.pathOf(file)}`;
    if (!force && key === relatedKey) return paintUses();
    const seq = ++relatedSeq;
    try {
      const [files, own] = await Promise.all([session.mahFiles(), project.stylesheets().catch(() => [] as string[])]);
      if (seq !== relatedSeq) return;
      const path = session.pathOf(file);
      related = relatedFiles(path, session.readCanvas() || files[path] || '', files);
      ownStyles = new Set(own);
      relatedKey = key;
    } catch {
      related = { stylesheets: [], components: [] };
    }
    paintUses();
  };
  let relatedTimer: ReturnType<typeof setTimeout> | null = null;
  const refreshRelatedSoon = (force = true) => {
    relatedTimer && clearTimeout(relatedTimer);
    relatedTimer = setTimeout(() => void refreshRelated(force), 250);
  };

  const tree = createWorkspaceFileTree(editor, session, {
    ariaLabel: 'Code file explorer',
    onOpenLibrary: opts.onOpenLibrary,
    beforeTree: uses,
  });

  /* ================= Changes and Graph: the project's versions ================= */
  versions.setDock(dock);
  const changesEl = el('div', { class: `${W}-code-view` });
  const graphEl = el('div', { class: `${W}-code-view` });
  const views = [mountComponent(ChangesView, { versions }, changesEl)];
  // Not where the dock has it as History.
  if (!getDockHost(editor)?.hasPanel('history')) views.push(mountComponent(GraphView, { versions }, graphEl));

  /* ================= mount + keep in step ================= */
  const code = createProjectCode(editor, session, dock, versions);
  dock.mountViews([
    { id: 'files', label: 'Files', icon: uiIcon('folder'), el: tree.el, title: 'Files', onShow: () => { void refreshRelated(); void tree.refresh(); } },
    { id: 'layers', label: 'Layers', icon: uiIcon('layers'), el: dock.sections.panel.el, title: 'Layers: the file’s sections, your own marked ones, conditions and pins; follows the code', onShow: () => dock.sections.show() },
    { id: 'search', label: 'Search', icon: uiIcon('search'), el: code.search.el, title: 'Search and replace in every file (Ctrl+Shift+F)', onShow: () => code.search.refresh() },
    { id: 'changes', label: 'Changes', icon: uiIcon('branch'), el: changesEl, title: 'Changes: save a version' },
    { id: 'graph', label: 'Graph', icon: uiIcon('history'), el: graphEl, title: 'Graph: versions and branches', onShow: () => versions.showGraph() },
  ]);

  const paint = () => {
    const { project, file, changes } = session.state;
    dock.setSourceLabel(project && file ? file.name : null);
    dock.setViewBadge('changes', project ? changes.filter((c) => c.state !== 'unmodified').length : null);
    if (dock.isOpen()) {
      dock.refreshChanges();
      void tree.refresh();
    }
    void refreshRelated();
  };
  const reread = () => refreshRelatedSoon();
  editor.on(evState, paint);
  editor.on(evFiles, reread);
  // The open tab changed (source, HTML or a stylesheet): move the highlight; a saved stylesheet may import new files.
  editor.on(evCodeTab, paintUses);
  editor.on(evCodeStylesheet, reread);
  editor.on('workspace:committed', reread);
  paint();

  return {
    tree,
    destroy() {
      relatedTimer && clearTimeout(relatedTimer);
      editor.off(evState, paint);
      editor.off(evFiles, reread);
      editor.off(evCodeTab, paintUses);
      editor.off(evCodeStylesheet, reread);
      editor.off('workspace:committed', reread);
      views.forEach((v) => v.destroy());
      code.destroy();
      tree.destroy();
    },
  };
}
