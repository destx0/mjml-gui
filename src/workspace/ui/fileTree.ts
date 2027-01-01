/**
 * The project's files (ui/tree): in the top bar's file switcher (`pages.ts`)
 * and the Files panel of the code view (`dock.ts`).
 *
 * `emails/`, `components/`, `styles/` and the shared `library/`, with live git
 * status, a filter, renaming in place and a menu on every row.
 */
import type { Editor } from 'grapesjs';
import { tidy, titled } from '../../core/contextMenu';
import type { UiIconName } from '../../icons';
import { evCodeStylesheet, getCodeDock } from '../../codeEditor/toggleCodeDock';
import { mountFileTree, type TreeLook } from '../../ui/tree';
import { evFiles, evState, Session } from '../session';
import { createWorkspaceFileActions } from './fileActions';
import { el, icon, menu, MenuItem, toast, W } from './kit';
import { openStylesheetEditor } from './stylesheets';
import { activeTreePath, buildWorkspaceTreeData, canRenameTreePath, LIBRARY_PREFIX, renameTargetName, TreeEntry, WorkspaceTreeData } from './treeModel';
import { openInVsCode } from './vscode';

/** What a file is, on top of its menu. */
const KIND_ICON: Record<string, UiIconName> = { folder: 'folder', email: 'mail', component: 'component', stylesheet: 'style' };
/** In the packs without colours of their own. */
const KIND_COLOR: Record<string, string> = { email: 'var(--mj-accent)', component: 'var(--mj-fg-3)', stylesheet: 'var(--mj-override)' };

export interface WorkspaceTreeOptions {
  /** Called after the user opens a file from the tree (e.g. close the top-bar dropdown). */
  onPicked?: () => void;
  /** Optional accessible label for the tree container. */
  ariaLabel?: string;
  /** Optional callback to open the shared Library project itself. */
  onOpenLibrary?: () => void;
  /** Shown between the header strip and the tree (e.g. the open file's related files). */
  beforeTree?: HTMLElement;
}

export interface WorkspaceTreeHandle {
  el: HTMLElement;
  refresh: () => Promise<void>;
  focusActive: () => void;
  openSearch: () => void;
  importEmail: () => Promise<void>;
  importFiles: (files: File[]) => Promise<void>;
  pickFiles: () => void;
  destroy: () => void;
}

export function createWorkspaceFileTree(editor: Editor, session: Session, opts: WorkspaceTreeOptions = {}): WorkspaceTreeHandle {
  const wrap = el('div', { class: `${W}-tree-wrap`, 'aria-label': opts.ariaLabel || 'Project files' });
  const treeMount = el('div', { class: `${W}-tree-host` });

  let treeData: WorkspaceTreeData = {
    paths: [],
    entries: new Map(),
    gitStatus: new Map(),
    overriddenStylePaths: new Set(),
    initialExpandedPaths: [],
  };
  let currentActivePath: string | null = null;
  /** Drawn once: from then on it follows the project. */
  let filled = false;
  let lastProjectId = '';
  let destroyed = false;

  const actions = createWorkspaceFileActions(editor, session, async () => {
    await refresh();
  });

  const addBtn = el(
    'button',
    { type: 'button', class: `${W}-icon-btn ${W}-tree-add`, title: 'New file or import', 'aria-label': 'New file or import' },
    icon('plus'),
  );
  addBtn.addEventListener('click', () => {
    const isLib = !!session.state.project?.isLibrary;
    const items: MenuItem[] = isLib
      ? [
          { label: 'New shared component…', icon: 'component', run: () => actions.newComponent() },
          { label: 'New shared stylesheet…', icon: 'palette', hint: 'All projects', run: () => actions.newStylesheet('library') },
        ]
      : [
          { label: 'Blank email', icon: 'mail', run: () => actions.newEmail() },
          { label: 'Demo email', icon: 'layout', hint: 'Nest', run: () => actions.newMahDemo() },
          { label: 'New component…', icon: 'component', run: () => actions.newComponent() },
          { separator: true, label: '' },
          { label: 'New project stylesheet…', icon: 'palette', hint: 'styles/', run: () => actions.newStylesheet('project') },
          { label: 'New shared library stylesheet…', icon: 'palette', hint: 'All projects', run: () => actions.newStylesheet('library') },
          { separator: true, label: '' },
          { label: 'Import file…', icon: 'import', hint: '.mah .vm', run: () => actions.pickFiles() },
          { label: 'Paste .mah…', icon: 'code', run: () => actions.pasteEmail() },
        ];
    menu(addBtn, items, { align: 'right' });
  });
  opts.beforeTree && wrap.append(opts.beforeTree);
  // Beside the tree's filter, which leaves the room (`--tree-tools`).
  treeMount.append(addBtn);
  wrap.append(treeMount);

  const openEntry = async (entry: TreeEntry) => {
    const project = session.state.project;
    if (!project || entry.kind === 'folder') return;
    if (entry.kind === 'stylesheet') {
      await openStylesheetEditor(editor, session, entry.stylePath, { scope: entry.scope });
      opts.onPicked?.();
      return;
    }
    if (entry.kind === 'component' && entry.scope === 'library' && !project.isLibrary) {
      await actions.copyComponentFromLibrary(entry.name);
      opts.onPicked?.();
      return;
    }
    getCodeDock(editor)?.closeStylesheet();
    if (!(session.state.file?.kind === entry.kind && session.state.file.name === entry.name)) {
      await session.openFile({ kind: entry.kind, name: entry.name });
    }
    opts.onPicked?.();
  };

  const menuItemsFor = (path: string): MenuItem[] => {
    const project = session.state.project;
    if (!project) return [];
    const entry = treeData.entries.get(path);
    if (!entry) return [];

    if (entry.kind === 'folder') {
      if (entry.folder === 'emails') {
        return [
          { label: 'Blank email', icon: 'plus', run: () => actions.newEmail() },
          { label: 'Demo email', icon: 'layout', hint: 'Nest', run: () => actions.newMahDemo() },
          { separator: true, label: '' },
          { label: 'Import file…', icon: 'import', hint: '.mah .vm', run: () => actions.pickFiles() },
          { label: 'Paste .mah…', icon: 'code', run: () => actions.pasteEmail() },
        ];
      }
      if (entry.folder === 'components') {
        return [{ label: 'New component…', icon: 'plus', run: () => actions.newComponent() }];
      }
      if (entry.folder === 'styles') {
        return [
          {
            label: project.isLibrary ? 'New shared stylesheet…' : 'New stylesheet…',
            icon: 'plus',
            hint: project.isLibrary ? 'All projects' : 'styles/',
            run: () => actions.newStylesheet(project.isLibrary ? 'library' : 'project'),
          },
        ];
      }
      if (entry.folder === 'library' || entry.folder === 'library/styles') {
        return [
          { label: 'New shared stylesheet…', icon: 'plus', hint: 'All projects', run: () => actions.newStylesheet('library') },
          ...(opts.onOpenLibrary ? [{ separator: true, label: '' }, { label: 'Open Library project', icon: 'folder' as const, run: () => opts.onOpenLibrary?.() }] : []),
        ];
      }
      if (entry.folder === 'library/components') {
        return opts.onOpenLibrary ? [{ label: 'Open Library project', icon: 'folder', run: () => opts.onOpenLibrary?.() }] : [];
      }
      // Nested styles subfolder (e.g. `styles/brand/` or `library/styles/brand/`)
      const isLibSub = entry.scope === 'library';
      const relPrefix = entry.path
        .replace(new RegExp(`^${LIBRARY_PREFIX}`), '')
        .replace(/^styles\//, '');
      return [
        {
          label: isLibSub ? 'New shared stylesheet here…' : 'New stylesheet here…',
          icon: 'plus',
          run: () => actions.newStylesheet(isLibSub ? 'library' : 'project', relPrefix),
        },
      ];
    }

    if (entry.kind === 'email') {
      return [
        { label: 'Open', icon: 'mail', run: () => void openEntry(entry) },
        {
          label: 'Rename',
          run: () => void (tree.startRenaming(entry.path) || actions.renameFile('email', entry.name)),
        },
        { label: 'Duplicate', icon: 'copy', run: () => void actions.duplicate(entry.name) },
        {
          label: 'Open in VS Code',
          icon: 'vscode',
          run: async () => {
            if (!(session.state.file?.kind === 'email' && session.state.file.name === entry.name)) {
              await session.openFile({ kind: 'email', name: entry.name });
            }
            openInVsCode(session, { scope: 'file' });
          },
        },
        { separator: true, label: '' },
        { label: 'Delete', icon: 'trash', danger: true, run: () => void actions.removeFile('email', entry.name) },
      ];
    }

    if (entry.kind === 'component') {
      if (entry.scope === 'library' && !project.isLibrary) {
        return [
          { label: 'Copy to this project', icon: 'copy', run: () => void actions.copyComponentFromLibrary(entry.name) },
          ...(opts.onOpenLibrary ? [{ label: 'Open Library project', icon: 'folder' as const, run: () => opts.onOpenLibrary?.() }] : []),
        ];
      }
      return [
        { label: 'Open', icon: 'component', run: () => void openEntry(entry) },
        {
          label: 'Rename',
          run: () => void (tree.startRenaming(entry.path) || actions.renameFile('component', entry.name)),
        },
        ...(!project.isLibrary ? [{ label: 'Add to shared library', icon: 'upload' as const, hint: 'All projects', run: () => void actions.addComponentToLibrary(entry.name) }] : []),
        {
          label: 'Open in VS Code',
          icon: 'vscode',
          run: async () => {
            if (!(session.state.file?.kind === 'component' && session.state.file.name === entry.name)) {
              await session.openFile({ kind: 'component', name: entry.name });
            }
            openInVsCode(session, { scope: 'file' });
          },
        },
        { separator: true, label: '' },
        { label: 'Delete…', icon: 'trash', danger: true, run: () => void actions.removeFile('component', entry.name) },
      ];
    }

    // Stylesheet (project or shared library)
    if (entry.scope === 'library') {
      return [
        { label: 'Edit in Monaco', icon: 'code', hint: 'All projects', run: () => void openEntry(entry) },
        ...(!project.isLibrary
          ? [{ label: 'Override in this project', icon: 'copy' as const, hint: 'styles/', run: () => void actions.overrideLibraryStylesheetInProject(entry.stylePath) }]
          : []),
        {
          label: 'Rename',
          hint: 'All projects',
          run: () => void (tree.startRenaming(entry.path) || actions.renameStylesheetEntry(entry.stylePath, 'library')),
        },
        { separator: true, label: '' },
        { label: 'Delete…', icon: 'trash', danger: true, hint: 'All projects', run: () => void actions.removeStylesheet(entry.stylePath, 'library') },
      ];
    }

    return [
      { label: 'Edit in Monaco', icon: 'code', run: () => void openEntry(entry) },
      {
        label: 'Rename',
        run: () => void (tree.startRenaming(entry.path) || actions.renameStylesheetEntry(entry.stylePath, 'project')),
      },
      { label: 'Publish to shared library…', icon: 'upload', hint: 'All projects', run: () => void actions.copyStylesheetToLibrary(entry.stylePath) },
      { separator: true, label: '' },
      { label: 'Delete…', icon: 'trash', danger: true, run: () => void actions.removeStylesheet(entry.stylePath, 'project') },
    ];
  };

  const renameTo = async (path: string, to: string) => {
    const entry = treeData.entries.get(path);
    const nextName = entry && entry.kind !== 'folder' && renameTargetName(entry, to);
    if (!nextName) return;
    try {
      if (entry.kind === 'stylesheet') await actions.renameStylesheetEntry(entry.stylePath, entry.scope, nextName);
      else await actions.renameFile(entry.kind, entry.name, nextName);
    } catch (err: any) {
      toast(`Couldn't rename: ${err?.message || err}`, { kind: 'error' });
    }
  };

  const look = (path: string): TreeLook => {
    const entry = treeData.entries.get(path);
    if (!entry) return {};
    if (entry.kind === 'folder') {
      const global = entry.folder === 'library/styles' || (entry.folder === 'styles' && session.state.project?.isLibrary);
      return global ? { mark: { text: 'GLOBAL', title: 'Shared library style system — affects all projects' } } : {};
    }
    const local = entry.kind === 'stylesheet' && entry.scope === 'project' && treeData.overriddenStylePaths.has(entry.stylePath);
    return {
      icon: KIND_ICON[entry.kind],
      color: KIND_COLOR[entry.kind],
      active: path === currentActivePath,
      mark: local ? { text: 'LOCAL', title: `Overrides shared library ${entry.stylePath} for this project only` } : null,
    };
  };

  const files = mountFileTree(treeMount, {
    label: opts.ariaLabel || 'Project files',
    searchLabel: 'Filter workspace files',
    look,
    onPick: (path) => {
      const entry = treeData.entries.get(path);
      if (entry) void openEntry(entry);
    },
    onMenu: (path, anchor, done) => {
      const items = menuItemsFor(path);
      if (!items.length) return false;
      const name = path.replace(/\/$/, '').split('/').pop() || '';
      menu(anchor, tidy([titled(name, KIND_ICON[String(treeData.entries.get(path)?.kind)] || 'mail'), ...items]), { align: 'left', onClose: done });
      return true;
    },
    rename: {
      can: (path) => canRenameTreePath(path, treeData.entries, !!session.state.project?.isLibrary),
      run: (path, to) => void renameTo(path, to),
      refuse: (why) => toast(why, { kind: 'error' }),
    },
  });
  const { tree } = files;

  const syncActive = () => {
    const project = session.state.project;
    currentActivePath = project
      ? activeTreePath({
          isLibrary: project.isLibrary,
          file: session.state.file,
          emailPath: project.emailPath,
          componentPath: project.componentPath,
          openStylesheet: getCodeDock(editor)?.getOpenStylesheet() ?? null,
        })
      : null;
    if (!filled) return;
    tree.select(currentActivePath);
    tree.repaint();
  };

  let refreshSeq = 0;
  const refresh = async () => {
    const mine = ++refreshSeq;
    const project = session.state.project;
    if (!project || destroyed) {
      treeData = { paths: [], entries: new Map(), gitStatus: new Map(), overriddenStylePaths: new Set(), initialExpandedPaths: [] };
      tree.setPaths([]);
      return;
    }

    const [emails, components, styles] = await Promise.all([
      project.isLibrary ? Promise.resolve([] as string[]) : project.emails(),
      project.components(),
      project.stylesheets(),
    ]);

    let libraryComponents: string[] = [];
    let libraryStyles: string[] = [];
    let libraryChanges = undefined;
    if (!project.isLibrary && session.state.workspace) {
      try {
        const lib = await session.library();
        [libraryComponents, libraryStyles, libraryChanges] = await Promise.all([
          lib.components(),
          lib.stylesheets(),
          lib.repo.status().catch(() => []),
        ]);
      } catch {
        // shared library unavailable — show empty library/styles folder
      }
    }

    if (destroyed || mine !== refreshSeq) return;

    treeData = buildWorkspaceTreeData({
      isLibrary: project.isLibrary,
      emails,
      components,
      styles,
      libraryComponents,
      libraryStyles,
      changes: session.state.changes,
      libraryChanges,
      emailPath: project.emailPath,
      componentPath: project.componentPath,
    });
    const sameProject = filled && lastProjectId === project.id;
    lastProjectId = project.id;
    filled = true;
    tree.setPaths(treeData.paths, sameProject ? undefined : treeData.initialExpandedPaths);
    tree.setStatus(treeData.gitStatus);
    syncActive();
  };

  // Drag-and-drop .mah / .vm files onto the tree to import.
  wrap.addEventListener('dragover', (e) => {
    if (!session.state.project || session.state.project.isLibrary || !e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    wrap.classList.add(`${W}-pages-drop`);
  });
  wrap.addEventListener('dragleave', (e) => !wrap.contains(e.relatedTarget as Node) && wrap.classList.remove(`${W}-pages-drop`));
  wrap.addEventListener('drop', (e) => {
    wrap.classList.remove(`${W}-pages-drop`);
    const dropped = Array.from(e.dataTransfer?.files || []);
    if (!dropped.length || !session.state.project || session.state.project.isLibrary) return;
    e.preventDefault();
    void actions.importFiles(dropped);
  });

  const onFiles = () => {
    if (filled) void refresh();
  };
  const onState = () => {
    if (!filled) {
      if (refreshSeq && session.state.project) void refresh();
      return;
    }
    // Project switched → full reload; same project → update git status + active highlight.
    if ((session.state.project?.id || '') !== lastProjectId) return void refresh();
    const next = new Map([...treeData.gitStatus].filter(([path]) => path.startsWith(LIBRARY_PREFIX)));
    for (const c of session.state.changes) if (c.state !== 'unmodified' && treeData.entries.has(c.path)) next.set(c.path, c.state);
    treeData.gitStatus = next;
    tree.setStatus(next);
    syncActive();
  };
  const onStyle = () => syncActive();

  editor.on(evFiles, onFiles);
  editor.on(evState, onState);
  editor.on('workspace:library-changed', onFiles);
  editor.on(evCodeStylesheet, onStyle);

  return {
    el: wrap,
    refresh,
    focusActive: () => {
      syncActive();
      if (currentActivePath) tree.focus(currentActivePath);
      files.focus();
    },
    openSearch: () => files.openSearch(),
    importEmail: () => actions.pasteEmail(),
    importFiles: (files) => actions.importFiles(files),
    pickFiles: () => actions.pickFiles(),
    destroy: () => {
      destroyed = true;
      editor.off(evFiles, onFiles);
      editor.off(evState, onState);
      editor.off('workspace:library-changed', onFiles);
      editor.off(evCodeStylesheet, onStyle);
      files.destroy();
      wrap.remove();
    },
  };
}
