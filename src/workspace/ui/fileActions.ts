/** What can be done with the project's files: made, renamed, copied to and from the shared library, deleted (with Undo). */
import type { Editor } from 'grapesjs';
import { getCodeDock } from '../../codeEditor/toggleCodeDock';
import { evRenamed, type OpenFile, type Session } from '../session';
import { renameInTrail } from '../trail';
import { isMahName } from '../workspace';
import { confirm, dialog, el, prompt, toast, undoToast, W } from './kit';
import { openStylesheetEditor, type StylesheetScope } from './stylesheets';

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
