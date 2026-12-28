/**
 * Reusable `@pierre/trees`-backed workspace file explorer.
 *
 * Used in the top-bar file switcher (`pages.ts`) and the sidebar of the Code tab (`dock.ts`).
 *
 * Shows project `emails/`, `components/`, `styles/` and the shared `library/`
 * (global `styles/` + shared `components/`), with live git status, search,
 * inline rename, context menus, and direct Monaco stylesheet opening.
 */
import type {
  ContextMenuItem,
  ContextMenuOpenContext,
  FileTree as FileTreeInstance,
  FileTreeRenameEvent,
  FileTreeRowDecoration,
  FileTreeRowDecorationContext,
} from '@pierre/trees';
import type { Editor } from 'grapesjs';
import { tidy, titled } from '../../core/contextMenu';
import { lazy } from '../../core/lazy';
import type { UiIconName } from '../../icons';
import { evCodeStylesheet, getCodeDock } from '../../codeEditor/toggleCodeDock';
import { evFiles, evRenamed, evState, OpenFile, Session } from '../session';
import { followSpacing, treeRowHeight } from '../../ui/spacing';
import { spaced } from '../../ui/spacing/scale';
import { createTreeFilter } from '../../ui/treeFilter';
import { renameInTrail } from '../trail';
import { isMahName } from '../workspace';
import { confirm, dialog, el, icon, menu, MenuItem, prompt, toast, undoToast, W } from './kit';
import { openStylesheetEditor, StylesheetScope } from './stylesheets';
import {
  activeTreePath,
  buildWorkspaceTreeData,
  canRenameTreePath,
  compareWorkspaceTreeEntries,
  LIBRARY_PREFIX,
  renameTargetName,
  TreeEntry,
  WorkspaceTreeData,
} from './treeModel';
import { openInVsCode } from './vscode';

/** What a file is, on top of its menu. */
const KIND_ICON: Record<string, UiIconName> = { folder: 'folder', email: 'mail', component: 'component', stylesheet: 'style' };
const loadTrees = lazy(() => import('@pierre/trees'));

/** Custom SVG icon for `.mah` files inside `@pierre/trees`. */
const MAH_ICON_SPRITE = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">
  <symbol id="mah-file-email" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
    <rect x="2" y="3.2" width="12" height="9.6" rx="1.6"/>
    <path d="M2.6 4.4L8 8.4l5.4-4"/>
  </symbol>
</svg>`;

const TREE_UNSAFE_CSS = `
[data-file-tree-search-container] { display: flex; padding: 7px 8px 5px; box-sizing: border-box; padding-right: 38px; }
[data-file-tree-search-input] { flex: 1; min-width: 0; width: auto; margin: 0; box-sizing: border-box; }
[data-type="item"][data-active-file="true"] {
  font-weight: 600;
  color: var(--trees-accent-override, #7fbbb3);
}
`;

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

/**
 * Shared workspace file actions (create / rename / duplicate / delete / import /
 * copy to or from shared library), reused by the tree context menus and toolbar.
 */
export function createWorkspaceFileActions(editor: Editor, session: Session, onChanged: () => Promise<void>) {
  /** .mah markup: a .mah file, or text with .mah / HTML email tags. */
  const looksLikeMah = (name: string, text: string): boolean => {
    if (/\.mah$/i.test(name)) return true;
    const src = text.replace(/^\uFEFF/, '');
    return /<(?:body|section|box|row|col|btn|head|p|div|table|include)\b/i.test(src);
  };

  async function importOne(name: string, text: string) {
    const project = session.state.project;
    if (!project) return null;
    const stem = name.replace(/\.(mah|vm|txt|html?)$/i, '') || 'Imported';
    if (!looksLikeMah(name, text)) {
      toast(`“${name}” isn't .mah: no recognized email markup found.`, { kind: 'error', ms: 6000 });
      return null;
    }
    await session.flush();
    const cleaned = text.replace(/^\uFEFF/, '');
    return project.createMahEmail(stem, cleaned.endsWith('\n') ? cleaned : `${cleaned}\n`);
  }

  async function importFiles(files: File[]) {
    let last: string | null = null;
    for (const file of files) {
      const name = await importOne(file.name, await file.text());
      if (name) last = name;
    }
    if (!last) return;
    await onChanged();
    getCodeDock(editor)?.closeStylesheet();
    await session.openFile({ kind: 'email', name: last });
    session.refreshStatus();
    toast(files.length > 1 ? `Imported ${files.length} emails` : `Imported “${last}”`, { kind: 'done' });
  }

  function pickFiles() {
    const input = el('input', { type: 'file', accept: '.mah,.vm,.txt,.html,text/plain', multiple: '' }) as HTMLInputElement;
    input.addEventListener('change', () => input.files?.length && importFiles(Array.from(input.files)));
    input.click();
  }

  async function pasteEmail() {
    const project = session.state.project;
    if (!project) return;
    if (project.isLibrary) return toast('Open a project to import emails.');
    const name = el('input', { class: `${W}-input`, type: 'text', placeholder: 'From its title, or “Imported”', 'aria-label': 'Name' }) as HTMLInputElement;
    const code = el('textarea', {
      class: `${W}-input ${W}-code-input`,
      rows: '14',
      spellcheck: 'false',
      placeholder: '<head>…</head><body>…</body>',
      'aria-label': '.mah source',
    }) as HTMLTextAreaElement;
    const body = el(
      'div',
      { class: `${W}-form` },
      el('label', { class: `${W}-label` }, '.mah source'),
      code,
      el('label', { class: `${W}-label` }, 'Name'),
      name,
      el('p', { class: `${W}-hint` }, 'You can also drop .mah files on the tree.'),
    );
    const ok = await dialog({
      title: 'Import email',
      body,
      wide: true,
      buttons: [
        { label: 'Cancel', value: '' },
        { label: 'Import', value: 'ok', primary: true },
      ],
    });
    if (ok !== 'ok' || !code.value.trim()) return;
    const title = /<title[^>]*>([^<]{1,60})<\/title>/i.exec(code.value)?.[1]?.trim();
    const finalName = await importOne(name.value.trim() || title || 'Imported', code.value);
    if (!finalName) return;
    await onChanged();
    getCodeDock(editor)?.closeStylesheet();
    await session.openFile({ kind: 'email', name: finalName });
    session.refreshStatus();
  }

  async function newEmail() {
    const project = session.state.project;
    if (!project) return;
    const name = await prompt('New email', { label: 'Name', value: '', placeholder: 'Monthly update', ok: 'Create' });
    if (!name) return;
    const finalName = await project.createMahEmail(name);
    await onChanged();
    getCodeDock(editor)?.closeStylesheet();
    await session.openFile({ kind: 'email', name: finalName });
    session.refreshStatus();
  }

  async function newMahDemo() {
    const project = session.state.project;
    if (!project) return;
    const finalName = await project.createMahDemo();
    await onChanged();
    getCodeDock(editor)?.closeStylesheet();
    await session.openFile({ kind: 'email', name: finalName });
    session.refreshStatus();
  }

  async function newComponent() {
    const project = session.state.project;
    if (!project) return;
    const name = await prompt('New component', { label: 'Name', placeholder: 'Footer', ok: 'Create', hint: 'Creates a reusable .mah component with a content area.' });
    if (!name) return;
    const finalName = await project.createMahComponent(name);
    await session.refreshLibrary();
    await onChanged();
    getCodeDock(editor)?.closeStylesheet();
    await session.openFile({ kind: 'component', name: finalName });
    session.refreshStatus();
  }

  async function newStylesheet(scope: StylesheetScope = 'project', prefix = '') {
    const project = session.state.project;
    if (!project) return;
    const isGlobal = scope === 'library' || project.isLibrary;
    const name = await prompt(isGlobal ? 'New shared library stylesheet' : 'New stylesheet', {
      label: 'Name',
      value: prefix,
      placeholder: isGlobal ? 'brand-tokens' : 'campaign',
      ok: 'Create',
      hint: isGlobal
        ? 'Saved in the shared library’s styles/ folder and available across all projects (.scss unless you type .css).'
        : 'Saved in styles/ (.scss unless you type .css). Link it from an email’s <head>, or @use it from system.scss.',
    });
    if (!name) return;
    const target = isGlobal && !project.isLibrary ? await session.library() : project;
    const path = await target.createStylesheet(name);
    await session.refreshLibrary();
    session.filesChanged();
    if (isGlobal) editor.trigger('workspace:library-changed');
    session.refreshStatus();
    await onChanged();
    await openStylesheetEditor(editor, session, path, { scope: isGlobal ? 'library' : 'project' });
  }

  async function renameFile(kind: OpenFile['kind'], name: string, explicitNext?: string) {
    const project = session.state.project;
    if (!project) return;
    const next =
      explicitNext ??
      (await prompt(kind === 'email' ? 'Rename email' : 'Rename component', {
        value: name,
        label: 'Name',
        ok: 'Rename',
        hint: kind === 'component' ? 'Every email that uses it is updated.' : undefined,
      }));
    if (!next || next === name) return;
    await session.flush();
    const finalName = kind === 'email' ? await project.renameEmail(name, next) : await project.renameComponent(name, next);
    renameInTrail(session, kind, name, finalName);
    if (session.state.file?.kind === kind && session.state.file.name === name) {
      session.state.file = { kind, name: finalName };
      editor.trigger(evRenamed, session.state.file);
    }
    kind === 'component' ? await session.reload() : await onChanged();
    session.refreshStatus();
  }

  async function renameStylesheetEntry(stylePath: string, scope: StylesheetScope, explicitNext?: string) {
    const project = session.state.project;
    if (!project) return;
    const isGlobal = scope === 'library' || project.isLibrary;
    const currentRel = stylePath.startsWith('styles/') ? stylePath.slice('styles/'.length) : stylePath;
    const next =
      explicitNext ??
      (await prompt(isGlobal ? 'Rename shared stylesheet' : 'Rename stylesheet', {
        value: currentRel,
        label: 'Name',
        ok: 'Rename',
        hint: isGlobal ? 'Renames this stylesheet in the shared library for all projects.' : 'Direct <link> tags in this project’s emails are updated.',
      }));
    if (!next || next === currentRel || next === stylePath) return;
    if (
      isGlobal &&
      !(await confirm(
        'Rename shared library stylesheet?',
        `Renaming “${stylePath}” affects every project that links or imports it from the shared style system.`,
        'Rename for all projects',
        true,
      ))
    ) {
      await onChanged();
      return;
    }
    const target = isGlobal && !project.isLibrary ? await session.library() : project;
    const finalPath = await target.renameStylesheet(stylePath, next);
    await session.refreshLibrary();
    session.filesChanged();
    if (isGlobal) editor.trigger('workspace:library-changed');
    session.refreshStatus();
    await onChanged();
    const open = getCodeDock(editor)?.getOpenStylesheet();
    if (open && open.path === stylePath && open.scope === scope) {
      await openStylesheetEditor(editor, session, finalPath, { scope });
    }
    toast(isGlobal ? `Renamed shared stylesheet to “${finalPath}” across all projects` : `Renamed to ${finalPath}`, { kind: 'done' });
  }

  async function duplicate(name: string) {
    const project = session.state.project;
    if (!project) return;
    await session.flush();
    const copy = await project.duplicateEmail(name);
    await onChanged();
    getCodeDock(editor)?.closeStylesheet();
    await session.openFile({ kind: 'email', name: copy });
    session.refreshStatus();
  }

  async function addComponentToLibrary(name: string) {
    const project = session.state.project;
    if (!project) return;
    await session.flush();
    const library = await session.library();
    const existing = new Set(await library.components());
    if (existing.has(name) && !(await confirm('Replace in library?', `Replace the library’s “${name}” with this one? Projects keep their own copies.`, 'Replace'))) return;
    await library.copyMahComponentFrom(project, name, [name]);
    toast(`Added “${name}” to the library`, { kind: 'done' });
    editor.trigger('workspace:library-changed');
  }

  async function copyComponentFromLibrary(name: string) {
    const project = session.state.project;
    if (!project || project.isLibrary) return;
    const library = await session.library();
    const own = new Set(await project.components());
    if (own.has(name) && !(await confirm('Replace project component?', `This project already has “${name}”. Replace it with the shared library version?`, 'Replace', true))) {
      return;
    }
    if (isMahName(name)) {
      await project.copyMahComponentFrom(library, name, [name]);
    } else {
      await project.writeComponent(name, await library.readComponent(name));
    }
    await session.refreshLibrary();
    session.filesChanged();
    session.refreshStatus();
    await onChanged();
    getCodeDock(editor)?.closeStylesheet();
    await session.openFile({ kind: 'component', name });
    toast(`Copied “${name}” from shared library into this project`, { kind: 'done' });
  }

  async function copyStylesheetToLibrary(stylePath: string) {
    const project = session.state.project;
    if (!project || project.isLibrary) return;
    const library = await session.library();
    const existing = await library.stylesheets();
    const label = stylePath.slice('styles/'.length);
    const msg = existing.includes(stylePath)
      ? `Replacing “${stylePath}” in the shared library overrides the global style system across all projects that use it.`
      : `Copying “${stylePath}” to the shared library makes it available as part of the global style system across all projects.`;
    if (!(await confirm(existing.includes(stylePath) ? 'Override shared library stylesheet?' : 'Promote stylesheet to shared library?', msg, existing.includes(stylePath) ? 'Override for all projects' : 'Add to shared library', existing.includes(stylePath)))) {
      return;
    }
    await library.copyStylesheetFrom(project, stylePath);
    await session.refreshLibrary();
    session.filesChanged();
    editor.trigger('workspace:library-changed');
    await onChanged();
    toast(`Published “${label}” to the shared library style system (all projects)`, { kind: 'done' });
  }

  async function overrideLibraryStylesheetInProject(stylePath: string) {
    const project = session.state.project;
    if (!project || project.isLibrary) return;
    const library = await session.library();
    const own = await project.stylesheets();
    const label = stylePath.slice('styles/'.length);
    if (
      own.includes(stylePath) &&
      !(await confirm('Replace project override?', `This project already has ${stylePath}. Replace it with the shared library copy?`, 'Replace', true))
    ) {
      return;
    }
    await project.copyStylesheetFrom(library, stylePath);
    await session.refreshLibrary();
    session.filesChanged();
    session.refreshStatus();
    await onChanged();
    toast(`Copied “${label}” into this project’s styles/ (local override)`, { kind: 'done' });
    await openStylesheetEditor(editor, session, stylePath, { scope: 'project' });
  }

  async function removeFile(kind: OpenFile['kind'], name: string) {
    const project = session.state.project;
    if (!project) return;
    // Asked first only where other files depend on it: the message has Undo.
    const used = kind === 'component' ? await project.usages(name) : [];
    if (used.length && !(await confirm('Delete component?', `“${name}” is used in ${used.join(', ')}. Those places will show it as missing.`, 'Delete', true))) return;
    await session.flush();
    const wasOpen = session.state.file?.kind === kind && session.state.file.name === name;
    const src = kind === 'email' ? await project.readEmail(name) : await project.readComponent(name);
    const data = await project.readData(kind, name);
    kind === 'email' ? await project.deleteEmail(name) : await project.deleteComponent(name);
    await session.reload();
    undoToast(`Deleted “${name}”`, async () => {
      if ((await (kind === 'email' ? project.emails() : project.components())).includes(name)) throw new Error(`there is a new “${name}”`);
      await (kind === 'email' ? project.writeEmail(name, src) : project.writeComponent(name, src));
      if (data !== null) await project.writeData(kind, name, data);
      if (session.state.project !== project) return;
      await session.flush();
      await session.reload();
      if (wasOpen) await session.openFile({ kind, name });
    });
  }

  async function removeStylesheet(stylePath: string, scope: StylesheetScope) {
    const project = session.state.project;
    if (!project) return;
    const isGlobal = scope === 'library' || project.isLibrary;
    const label = stylePath.slice('styles/'.length);
    const target = isGlobal && !project.isLibrary ? await session.library() : project;
    let message: string;
    if (isGlobal) {
      message = `Deleting “${label}” from the shared library removes it from the global style system across all projects.`;
    } else {
      const used = await project.stylesheetUsages(stylePath);
      const note = used.length ? `${used.join(', ')} link${used.length === 1 ? 's' : ''} it and will lose those styles. ` : '';
      message = `${note}“${label}” is removed from the folder; History keeps earlier versions.`;
    }
    if (!(await confirm(isGlobal ? 'Delete shared stylesheet for all projects?' : 'Delete stylesheet?', message, isGlobal ? 'Delete for all projects' : 'Delete', true))) return;
    const css = await target.readStylesheet(stylePath);
    await target.deleteStylesheet(stylePath);
    const open = getCodeDock(editor)?.getOpenStylesheet();
    if (open && open.path === stylePath && open.scope === scope) {
      getCodeDock(editor)?.closeStylesheet();
    }
    const changed = async () => {
      await session.refreshLibrary();
      session.filesChanged();
      if (isGlobal) editor.trigger('workspace:library-changed');
      session.refreshStatus();
      await onChanged();
    };
    await changed();
    undoToast(isGlobal ? `Deleted shared stylesheet “${label}” across all projects` : `Deleted “${label}”`, async () => {
      await target.writeStylesheet(stylePath, css);
      await changed();
    });
  }

  return {
    importFiles,
    pickFiles,
    pasteEmail,
    newEmail,
    newMahDemo,
    newComponent,
    newStylesheet,
    renameFile,
    renameStylesheetEntry,
    duplicate,
    addComponentToLibrary,
    copyComponentFromLibrary,
    copyStylesheetToLibrary,
    overrideLibraryStylesheetInProject,
    removeFile,
    removeStylesheet,
  };
}

/** Mount a live-synced `@pierre/trees` explorer for the open workspace project + shared library. */
export function createWorkspaceFileTree(editor: Editor, session: Session, opts: WorkspaceTreeOptions = {}): WorkspaceTreeHandle {
  const wrap = el('div', { class: `${W}-tree-wrap`, 'aria-label': opts.ariaLabel || 'Project files' });
  const treeMount = el('div', { class: `${W}-tree-host` });

  let treeData: WorkspaceTreeData = {
    paths: [],
    entries: new Map(),
    gitStatus: [],
    overriddenStylePaths: new Set(),
    initialExpandedPaths: [],
  };
  let currentActivePath: string | null = null;
  let syncingSelection = false;
  let hasMountedTree = false;
  let lastProjectId = '';
  let destroyed = false;
  let offSpacing = () => {};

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
  // Beside the tree's own filter (its field leaves the room: TREE_UNSAFE_CSS).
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

  const menuItemsFor = (item: ContextMenuItem, ctx: ContextMenuOpenContext): MenuItem[] => {
    const project = session.state.project;
    if (!project) return [];
    const entry = treeData.entries.get(item.path) ?? treeData.entries.get(`${item.path}/`);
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
          run: () => {
            ctx.close({ restoreFocus: false });
            if (!tree?.startRenaming(entry.path)) void actions.renameFile('email', entry.name);
          },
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
          run: () => {
            ctx.close({ restoreFocus: false });
            if (!tree?.startRenaming(entry.path)) void actions.renameFile('component', entry.name);
          },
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
          run: () => {
            ctx.close({ restoreFocus: false });
            if (!tree?.startRenaming(entry.path)) void actions.renameStylesheetEntry(entry.stylePath, 'library');
          },
        },
        { separator: true, label: '' },
        { label: 'Delete…', icon: 'trash', danger: true, hint: 'All projects', run: () => void actions.removeStylesheet(entry.stylePath, 'library') },
      ];
    }

    return [
      { label: 'Edit in Monaco', icon: 'code', run: () => void openEntry(entry) },
      {
        label: 'Rename',
        run: () => {
          ctx.close({ restoreFocus: false });
          if (!tree?.startRenaming(entry.path)) void actions.renameStylesheetEntry(entry.stylePath, 'project');
        },
      },
      { label: 'Publish to shared library…', icon: 'upload', hint: 'All projects', run: () => void actions.copyStylesheetToLibrary(entry.stylePath) },
      { separator: true, label: '' },
      { label: 'Delete…', icon: 'trash', danger: true, run: () => void actions.removeStylesheet(entry.stylePath, 'project') },
    ];
  };

  const handleInlineRename = async (ev: FileTreeRenameEvent) => {
    const entry = treeData.entries.get(ev.sourcePath);
    if (!entry || entry.kind === 'folder') {
      await refresh();
      return;
    }
    const nextName = renameTargetName(entry, ev.destinationPath);
    if (!nextName) {
      await refresh();
      return;
    }
    try {
      if (entry.kind === 'email' || entry.kind === 'component') {
        await actions.renameFile(entry.kind, entry.name, nextName);
      } else if (entry.kind === 'stylesheet') {
        await actions.renameStylesheetEntry(entry.stylePath, entry.scope, nextName);
      }
    } catch (err: any) {
      toast(`Couldn't rename: ${err?.message || err}`, { kind: 'error' });
      await refresh();
    }
  };

  const renderRowDecoration = ({ item }: FileTreeRowDecorationContext): FileTreeRowDecoration | null => {
    const entry = treeData.entries.get(item.path) ?? treeData.entries.get(`${item.path}/`);
    if (!entry) return null;
    if (entry.kind === 'folder' && (entry.folder === 'library/styles' || (entry.folder === 'styles' && session.state.project?.isLibrary))) {
      return { text: 'GLOBAL', title: 'Shared library style system — affects all projects' };
    }
    if (entry.kind === 'stylesheet' && entry.scope === 'project' && treeData.overriddenStylePaths.has(entry.stylePath)) {
      return { text: 'LOCAL', title: `Overrides shared library ${entry.stylePath} for this project only` };
    }
    return null;
  };

  let tree: FileTreeInstance | null = null;
  let treePromise: Promise<FileTreeInstance> | null = null;
  const ensureTree = (): Promise<FileTreeInstance> => {
    if (tree) return Promise.resolve(tree);
    return (treePromise ??= loadTrees().then(({ FileTree }) => {
      const instance = new FileTree({
        paths: [],
        flattenEmptyDirectories: false,
        sort: compareWorkspaceTreeEntries,
        density: 'compact',
        itemHeight: treeRowHeight(),
        search: true,
        fileTreeSearchMode: 'expand-matches',
        searchBlurBehavior: 'keep',
        onSearchChange: () => treeFilter.onSearchChange(),
        labels: { searchPlaceholder: 'Filter files…', searchAriaLabel: 'Filter workspace files', contextMenuTrigger: 'Actions' },
        icons: {
          set: 'complete',
          colored: true,
          spriteSheet: MAH_ICON_SPRITE,
          byFileExtension: {
            mah: 'mah-file-email',
          },
        },
        unsafeCSS: spaced(TREE_UNSAFE_CSS),
        getRowAttributes: (row) => (row.kind === 'file' && row.path === currentActivePath ? { 'data-active-file': 'true' } : null),
        renderRowDecoration,
        renaming: {
          canRename: (item) => canRenameTreePath(item.path, item.isFolder, treeData.entries, !!session.state.project?.isLibrary),
          onRename: (ev) => void handleInlineRename(ev),
          onError: (msg) => toast(msg, { kind: 'error' }),
        },
        composition: {
          contextMenu: {
            enabled: true,
            triggerMode: 'both',
            buttonVisibility: 'when-needed',
            onOpen: (item, ctx) => {
              const items = menuItemsFor(item, ctx);
              if (!items.length) {
                ctx.close({ restoreFocus: false });
                return;
              }
              const entry = treeData.entries.get(item.path) ?? treeData.entries.get(`${item.path}/`);
              const name = item.path.replace(/\/$/, '').split('/').pop() || '';
              menu(ctx.anchorRect, tidy([titled(name, KIND_ICON[String(entry?.kind)] || 'mail'), ...items]), {
                align: 'left',
                onClose: () => ctx.close({ restoreFocus: false }),
              });
            },
          },
        },
        onSelectionChange: (selectedPaths) => {
          if (syncingSelection || !selectedPaths.length) return;
          const entry = treeData.entries.get(selectedPaths[0]);
          if (!entry || entry.kind === 'folder') return;
          void openEntry(entry);
        },
      });
      if (destroyed) {
        instance.cleanUp();
      } else {
        tree = instance;
        offSpacing = followSpacing(instance);
      }
      return instance;
    }));
  };

  const treeFilter = createTreeFilter(() => tree, () => syncActiveSelection());
  const syncActiveSelection = () => {
    const project = session.state.project;
    if (!project) {
      currentActivePath = null;
      return;
    }
    const openStyle = getCodeDock(editor)?.getOpenStylesheet() ?? null;
    currentActivePath = activeTreePath({
      isLibrary: project.isLibrary,
      file: session.state.file,
      emailPath: project.emailPath,
      componentPath: project.componentPath,
      openStylesheet: openStyle,
    });
    if (!hasMountedTree || !tree) return;
    syncingSelection = true;
    try {
      if (currentActivePath) {
        const item = tree.getItem(currentActivePath);
        if (item) {
          item.select();
        }
      }
    } finally {
      syncingSelection = false;
    }
  };

  let refreshSeq = 0;
  const refresh = async () => {
    const mine = ++refreshSeq;
    const project = session.state.project;
    if (!project || destroyed) {
      treeData = { paths: [], entries: new Map(), gitStatus: [], overriddenStylePaths: new Set(), initialExpandedPaths: [] };
      if (hasMountedTree) treeFilter.resetPaths([]);
      return;
    }

    const [treeInst, emails, components, styles] = await Promise.all([
      ensureTree(),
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

    const prevExpanded = hasMountedTree && lastProjectId === project.id ? treeFilter.openPaths() : null;
    lastProjectId = project.id;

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

    if (!hasMountedTree) {
      treeInst.render({ containerWrapper: treeMount });
      hasMountedTree = true;
    }

    const expanded = prevExpanded && prevExpanded.length ? prevExpanded : treeData.initialExpandedPaths;
    syncingSelection = true;
    try {
      treeFilter.resetPaths(treeData.paths, { initialExpandedPaths: [...expanded] });
      treeInst.setGitStatus(treeData.gitStatus);
    } finally {
      syncingSelection = false;
    }
    syncActiveSelection();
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
    if (hasMountedTree) void refresh();
  };
  const onState = () => {
    if (!hasMountedTree) {
      if (refreshSeq && session.state.project) void refresh();
      return;
    }
    // Project switched → full reload; same project → update git status + active highlight.
    const id = session.state.project?.id || '';
    if (id !== lastProjectId) {
      void refresh();
      return;
    }
    if (tree && session.state.project) {
      const nextGit = treeData.gitStatus.filter((g) => g.path.startsWith(LIBRARY_PREFIX));
      for (const c of session.state.changes) {
        if (c.state !== 'unmodified' && treeData.entries.has(c.path)) nextGit.push({ path: c.path, status: c.state });
      }
      treeData.gitStatus = nextGit;
      tree.setGitStatus(nextGit);
    }
    syncActiveSelection();
  };
  const onStyle = () => syncActiveSelection();

  editor.on(evFiles, onFiles);
  editor.on(evState, onState);
  editor.on('workspace:library-changed', onFiles);
  editor.on(evCodeStylesheet, onStyle);

  return {
    el: wrap,
    refresh,
    focusActive: () => {
      syncActiveSelection();
      if (!tree) return;
      if (currentActivePath) {
        tree.scrollToPath(currentActivePath, { focus: true, offset: 'nearest' });
      } else {
        tree.focusFirstItem();
      }
      // The tree marks the row; the arrow keys need the focus in it too.
      requestAnimationFrame(() => {
        if (destroyed || wrap.contains(document.activeElement)) return;
        const rows = wrap.querySelector('file-tree-container')?.shadowRoot;
        rows?.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]')?.focus({ preventScroll: true });
      });
    },
    openSearch: () => {
      if (tree) tree.openSearch();
      else void refresh().then(() => tree?.openSearch());
    },
    importEmail: () => actions.pasteEmail(),
    importFiles: (files) => actions.importFiles(files),
    pickFiles: () => actions.pickFiles(),
    destroy: () => {
      destroyed = true;
      offSpacing();
      editor.off(evFiles, onFiles);
      editor.off(evState, onState);
      editor.off('workspace:library-changed', onFiles);
      editor.off(evCodeStylesheet, onStyle);
      tree?.cleanUp();
      wrap.remove();
    },
  };
}
