/**
 * The code view's sidebar, switched from the activity bar at its bottom:
 *
 * - Files: what the open file uses (its source, HTML output, linked
 *   stylesheets with their imports nested, components), then the project tree.
 * - Layers: the open file's sections and blocks, and the bookmarks.
 * - Search: find and replace in every file of the project.
 * - Changes: save a version; changed files open as diffs.
 * - Graph: the git history (the same view as the right panel's History).
 */
import type { Editor } from 'grapesjs';
import { CodeDockHandle, evCodeTab } from '../../codeEditor/dock';
import { evCodeStylesheet } from '../../codeEditor/toggleCodeDock';
import { uiIcon, UiIconName } from '../../icons';
import type { FileState } from '../git';
import { relatedFiles, RelatedFiles } from '../related';
import { evFiles, evState, Session } from '../session';
import { openFromHere } from '../trail';
import { baseName } from '../workspace';
import { createWorkspaceFileTree } from './fileTree';
import { createHistoryView } from './history';
import { confirm, el, icon, toast, W } from './kit';
import { createProjectCode } from './projectCode';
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
const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const kindIcon = (path: string): UiIconName =>
  /\.(s[ac]ss|css)$/i.test(path) ? 'palette' : path.startsWith('components/') ? 'component' : path.endsWith('.html') ? 'code' : 'mail';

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

export function mountCodeViews(editor: Editor, session: Session, dock: CodeDockHandle, opts: CodeViewsOptions = {}) {
  const stateOf = (path: string): FileState => session.state.changes.find((c) => c.path === path)?.state ?? 'unmodified';
  const letter = (state: FileState) =>
    state === 'unmodified' ? null : el('span', { class: `${W}-git ${W}-git-${state}`, title: STATE_TITLE[state] }, LETTER[state]);

  /* ================= Files: "<file> uses", then the tree ================= */
  const uses = el('section', { class: `${W}-uses`, 'aria-label': 'Files the open file uses' });
  let usesOpen = readFlag(USES_OPEN_KEY, true);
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
    showHeader: true,
    ariaLabel: 'Code file explorer',
    onOpenLibrary: opts.onOpenLibrary,
    beforeTree: uses,
  });

  /* ================= Graph: the git history ================= */
  const history = createHistoryView(editor, session, { isActive: () => dock.isOpen() && dock.getView() === 'graph' });
  history.panel.classList.add(`${W}-code-graph`);

  /* ================= Changes: save a version, changed files ================= */
  const changesEl = el('div', { class: `${W}-changes-view` });
  const message = el('textarea', {
    class: `${W}-commit-msg`,
    placeholder: 'Describe this version',
    'aria-label': 'Version description',
    rows: '2',
    title: 'Ctrl+Enter saves the version',
  }) as HTMLTextAreaElement;
  const commitBtn = el('button', { type: 'button', class: `${W}-btn ${W}-btn-primary ${W}-commit-btn`, title: 'Save a version of the project with every change below' }, icon('check'), 'Save version');
  const diffAllBtn = el('button', { type: 'button', class: `${W}-icon-btn ${W}-icon-btn-sm`, title: 'Show all changes', 'aria-label': 'Show all changes' }, icon('compare'));
  const discardAllBtn = el('button', { type: 'button', class: `${W}-icon-btn ${W}-icon-btn-sm`, title: 'Discard all changes', 'aria-label': 'Discard all changes' }, icon('undo'));
  const countEl = el('span', { class: `${W}-changes-count` });
  const changesList = el('div', { class: `${W}-changes-list`, role: 'list' });
  changesEl.append(
    el('div', { class: `${W}-tree-bar` }, el('span', { class: `${W}-tree-heading` }, 'Changes'), countEl, diffAllBtn, discardAllBtn),
    el('div', { class: `${W}-commit` }, message, commitBtn),
    changesList,
  );

  let committing = false;
  const commit = async () => {
    const { project, file } = session.state;
    if (!project || committing) return;
    committing = true;
    commitBtn.disabled = true;
    try {
      await session.flush();
      if (!(await project.repo.status()).length) return toast('No changes since the last version.');
      await session.commit(message.value.trim() || `Update ${file?.name || 'project'}`);
      message.value = '';
      toast('Version saved');
      editor.trigger('workspace:committed');
    } catch (err: any) {
      toast(`Couldn't save the version: ${err?.message || err}`, { kind: 'error' });
    } finally {
      committing = false;
      paintChanges();
    }
  };
  commitBtn.addEventListener('click', () => void commit());
  message.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void commit();
    }
  });
  diffAllBtn.addEventListener('click', () => void history.openWorkingDiff());

  const discard = async (paths?: string[]) => {
    const project = session.state.project;
    if (!project) return;
    const what = paths ? `“${leaf(paths[0])}” goes` : `${session.state.changes.length} files go`;
    if (!(await confirm('Discard changes?', `${what} back to the last version. This can't be undone.`, 'Discard', true))) return;
    await session.flush();
    await project.repo.discard(paths);
    await session.reload();
    toast('Changes discarded');
  };
  discardAllBtn.addEventListener('click', () => void discard());

  /** Open a changed file in the editor (emails, components and stylesheets). */
  const openPath = async (path: string) => {
    if (/\.(s[ac]ss|css)$/i.test(path) && path.startsWith('styles/')) return openStylesheetEditor(editor, session, path, { scope: 'project' });
    const kind = path.startsWith('components/') ? 'component' : path.startsWith('emails/') ? 'email' : null;
    if (!kind) return history.openWorkingDiff(path);
    dock.closeStylesheet();
    const name = leaf(path);
    const open = session.state.file;
    if (!(open && open.kind === kind && open.name === name)) await session.openFile({ kind, name });
    dock.showTab('source');
  };

  const paintChanges = () => {
    const changes = session.state.changes.filter((c) => c.state !== 'unmodified');
    countEl.textContent = changes.length ? String(changes.length) : '';
    commitBtn.disabled = committing || !changes.length;
    diffAllBtn.disabled = discardAllBtn.disabled = !changes.length;
    changesList.innerHTML = '';
    if (!changes.length) {
      changesList.append(el('p', { class: `${W}-changes-empty` }, 'No changes'));
      return;
    }
    changes.forEach((c) => {
      const item = el('div', { class: `${W}-change-row`, role: 'listitem' });
      const main = el(
        'button',
        { type: 'button', class: `${W}-change-main`, title: `Show changes in ${c.path}` },
        icon(kindIcon(c.path)),
        el('span', { class: `${W}-uses-name` }, leaf(c.path)),
        el('span', { class: `${W}-change-dir` }, dirOf(c.path)),
      );
      main.addEventListener('click', () => void history.openWorkingDiff(c.path));
      const openBtn = el('button', { type: 'button', class: `${W}-change-act`, title: `Open ${leaf(c.path)}`, 'aria-label': `Open ${leaf(c.path)}` }, icon('code'));
      openBtn.addEventListener('click', () => void openPath(c.path).catch((err: any) => toast(String(err?.message || err), { kind: 'error' })));
      openBtn.hidden = c.state === 'deleted';
      const undoBtn = el('button', { type: 'button', class: `${W}-change-act`, title: `Discard changes to ${leaf(c.path)}`, 'aria-label': `Discard changes to ${leaf(c.path)}` }, icon('undo'));
      undoBtn.addEventListener('click', () => void discard([c.path]));
      item.append(main, el('span', { class: `${W}-change-acts` }, openBtn, undoBtn), letter(c.state)!);
      changesList.append(item);
    });
  };

  /* ================= mount + keep in step ================= */
  const code = createProjectCode(editor, session, dock);
  dock.mountViews([
    { id: 'files', label: 'Files', icon: uiIcon('folder'), el: tree.el, title: 'Files', onShow: () => void refreshRelated() },
    { id: 'layers', label: 'Layers', icon: uiIcon('layers'), el: dock.sections.panel.el, title: 'Layers: the file’s sections, your own marked ones, conditions and pins; follows the code', onShow: () => dock.sections.show() },
    { id: 'search', label: 'Search', icon: uiIcon('search'), el: code.search.el, title: 'Search and replace in every file (Ctrl+Shift+F)', onShow: () => code.search.refresh() },
    { id: 'changes', label: 'Changes', icon: uiIcon('branch'), el: changesEl, title: 'Changes: save a version' },
    { id: 'graph', label: 'Graph', icon: uiIcon('history'), el: history.panel, title: 'Graph: versions and branches', onShow: () => void history.refresh() },
  ]);

  const paint = () => {
    const { project, file, changes } = session.state;
    dock.setSourceLabel(project && file ? file.name : null);
    dock.setViewBadge('changes', project ? changes.filter((c) => c.state !== 'unmodified').length : null);
    paintChanges();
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
    history,
    destroy() {
      relatedTimer && clearTimeout(relatedTimer);
      editor.off(evState, paint);
      editor.off(evFiles, reread);
      editor.off(evCodeTab, paintUses);
      editor.off(evCodeStylesheet, reread);
      editor.off('workspace:committed', reread);
      code.destroy();
      tree.destroy();
    },
  };
}
