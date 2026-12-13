/**
 * File switcher: a dropdown from the file name in the top bar with the
 * project (back to Projects) and its emails and components, like Figma's
 * Pages. Dots mark files changed since the last version.
 */
import type { Editor } from 'grapesjs';
import { Session, evFiles, evRenamed, evState, OpenFile } from '../session';
import { isMahName } from '../workspace';
import { confirm, dialog, el, icon, menu, prompt, toast, W } from './kit';
import { openStylesheetEditor } from './stylesheets';
import { openInVsCode } from './vscode';
import { renameInTrail } from '../trail';

export function createPages(editor: Editor, session: Session, onHome: () => void) {
  const pop = el('div', { class: `${W}-files-pop`, role: 'dialog', 'aria-label': 'Emails and components', hidden: '' });
  const root = el('section', { class: `${W}-pages`, 'aria-label': 'Project files' });
  pop.append(root);
  document.body.append(pop);

  /* ---------------- dropdown ---------------- */
  let anchorEl: HTMLElement | null = null;
  let openedOn = '';
  const fileKey = () => (session.state.file ? `${session.state.file.kind}/${session.state.file.name}` : '');
  /** Clicks in menus, dialogs and toasts the dropdown opened keep it open. */
  const inKit = (t: EventTarget | null) => t instanceof Element && !!t.closest(`.${W}-menu, .${W}-backdrop, .${W}-toasts`);
  const onDown = (e: MouseEvent) => !pop.contains(e.target as Node) && !anchorEl?.contains(e.target as Node) && !inKit(e.target) && close();
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || document.querySelector(`.${W}-menu, .${W}-backdrop`)) return;
    e.stopPropagation();
    close();
    anchorEl?.focus();
  };
  function place() {
    if (!anchorEl) return;
    const r = anchorEl.getBoundingClientRect();
    pop.style.top = `${r.bottom + 6}px`;
    pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8))}px`;
  }
  function open(anchor: HTMLElement) {
    anchorEl = anchor;
    openedOn = fileKey();
    pop.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    place();
    loadFiles();
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    addEventListener('resize', place);
    setTimeout(() => (root.querySelector<HTMLElement>(`.${W}-page-active .${W}-page-open`) || root.querySelector<HTMLElement>('button'))?.focus());
  }
  function close() {
    if (pop.hidden) return;
    pop.hidden = true;
    anchorEl?.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('resize', place);
  }
  const toggle = (anchor: HTMLElement) => (pop.hidden ? open(anchor) : close());
  // Another file opened (picked, created, imported…): done here.
  editor.on(evState, () => !pop.hidden && fileKey() !== openedOn && close());
  // Up/down between rows.
  pop.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = Array.from(pop.querySelectorAll<HTMLElement>(`.${W}-page-open`));
    if (!rows.length) return;
    e.preventDefault();
    const i = rows.indexOf(document.activeElement as HTMLElement);
    rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length].focus();
  });

  const head = el('div', { class: `${W}-pages-head` });
  const back = el('button', { type: 'button', class: `${W}-icon-btn`, title: 'All projects', 'aria-label': 'All projects' }, icon('grid'));
  back.addEventListener('click', onHome);
  const title = el('button', { type: 'button', class: `${W}-pages-title`, title: 'Project' });
  head.append(back, title);

  const list = el('div', { class: `${W}-pages-list`, role: 'list' });
  root.append(head, list);

  title.addEventListener('click', () =>
    menu(title, [
      { label: 'Rename project…', run: renameProject },
      { label: 'Open project in VS Code', icon: 'vscode', run: () => openInVsCode(session, { scope: 'project' }) },
      { separator: true, label: '' },
      { label: 'All projects', icon: 'grid', run: onHome },
    ]),
  );

  async function renameProject() {
    const project = session.state.project;
    if (!project) return;
    const name = await prompt('Rename project', { value: session.state.projectName, label: 'Name', ok: 'Rename' });
    if (!name) return;
    await project.setMeta({ name });
    session.state.projectName = name;
    session.refreshStatus(0);
    session.emit();
  }

  let files: { emails: string[]; components: string[]; styles: string[] } = { emails: [], components: [], styles: [] };

  const loadFiles = async () => {
    const project = session.state.project;
    files = project
      ? { emails: await project.emails(), components: await project.components(), styles: project.isLibrary ? [] : await project.stylesheets() }
      : { emails: [], components: [], styles: [] };
    paint();
  };

  const changed = (path: string) => session.state.changes.find((c) => c.path === path);

  function group(label: string, kind: OpenFile['kind'], names: string[]) {
    const wrap = el('div', { class: `${W}-pages-group` });
    const gh = el('div', { class: `${W}-pages-group-head` }, el('span', {}, label));
    const add = el('button', { type: 'button', class: `${W}-icon-btn ${W}-icon-btn-sm`, title: kind === 'email' ? 'New email or import' : session.state.project?.isLibrary ? 'New component, shared with every project' : 'New component\nOr select something and use Create component (⌥⌘K)', 'aria-label': kind === 'email' ? 'New email' : 'New component' }, icon('plus'));
    add.addEventListener('click', () =>
      kind === 'email'
        ? menu(add, [
            { label: 'Blank email', icon: 'plus', run: () => newEmail(false, true) },
            { label: 'Demo email', icon: 'layout', hint: 'Nest', run: newMahDemo },
            { separator: true, label: '' },
            { label: 'Import file…', icon: 'import', hint: '.mah .mjml .vm', run: pickFiles },
            { label: 'Paste MJML / .mah…', icon: 'code', run: pasteEmail },
          ], { align: 'right' })
        : newComponent(),
    );
    gh.append(add);
    wrap.append(gh);
    // An empty Components list says nothing: + explains itself on hover.
    if (!names.length && kind === 'email') wrap.append(el('div', { class: `${W}-pages-empty` }, 'No emails yet'));
    names.forEach((name) => {
      const project = session.state.project!;
      const path = kind === 'email' ? project.emailPath(name) : project.componentPath(name);
      const active = session.state.file?.kind === kind && session.state.file.name === name;
      const row = el('div', { class: `${W}-page${active ? ` ${W}-page-active` : ''}`, role: 'listitem' });
      const open = el('button', { type: 'button', class: `${W}-page-open`, 'aria-current': active ? 'page' : undefined, title: name });
      open.append(icon(kind === 'email' ? 'mail' : 'component'), el('span', { class: `${W}-page-name` }, name));
      const change = changed(path);
      change && open.append(el('span', { class: `${W}-dot ${W}-dot-${change.state}`, title: change.state === 'added' ? 'New since the last version' : 'Changed since the last version' }));
      open.addEventListener('click', () => session.openFile({ kind, name }));
      open.addEventListener('dblclick', () => renameFile(kind, name));
      const more = el('button', { type: 'button', class: `${W}-icon-btn ${W}-icon-btn-sm ${W}-page-more`, title: 'More', 'aria-label': `More for ${name}` }, icon('more'));
      more.addEventListener('click', () =>
        menu(more, [
          { label: 'Rename…', run: () => renameFile(kind, name) },
          { label: 'Duplicate', icon: 'copy', disabled: kind !== 'email', run: () => duplicate(name) },
          ...(kind === 'component' && !project.isLibrary ? [{ label: 'Add to library', icon: 'upload' as const, hint: 'All projects', run: () => addToLibrary(name) }] : []),
          { label: 'Open in VS Code', icon: 'vscode', run: async () => {
            if (!(session.state.file?.kind === kind && session.state.file.name === name)) await session.openFile({ kind, name });
            openInVsCode(session, { scope: 'file' });
          } },
          { separator: true, label: '' },
          { label: 'Delete…', icon: 'trash', danger: true, run: () => removeFile(kind, name) },
        ], { align: 'right' }),
      );
      row.append(open, more);
      wrap.append(row);
    });
    return wrap;
  }

  function paint() {
    const project = session.state.project;
    root.hidden = !project;
    if (!project) return;
    title.innerHTML = '';
    title.append(el('span', { class: `${W}-pages-name` }, session.state.projectName || project.id), icon('chevron'));
    list.innerHTML = '';
    if (!project.isLibrary) list.append(group('Emails', 'email', files.emails));
    list.append(group('Components', 'component', files.components));
    if (!project.isLibrary) list.append(stylesGroup(files.styles));
  }

  /** Stylesheets (`styles/`): what .mah emails link. Opens in the stylesheet editor. */
  function stylesGroup(paths: string[]) {
    const project = session.state.project!;
    const wrap = el('div', { class: `${W}-pages-group` });
    const add = el('button', { type: 'button', class: `${W}-icon-btn ${W}-icon-btn-sm`, title: 'New stylesheet in styles/', 'aria-label': 'New stylesheet' }, icon('plus'));
    add.addEventListener('click', newStylesheet);
    wrap.append(el('div', { class: `${W}-pages-group-head` }, el('span', {}, 'Styles'), add));
    if (!paths.length) wrap.append(el('div', { class: `${W}-pages-empty` }, 'No stylesheets yet'));
    paths.forEach((path) => {
      const label = path.slice('styles/'.length);
      const row = el('div', { class: `${W}-page`, role: 'listitem' });
      const open = el('button', { type: 'button', class: `${W}-page-open`, title: path });
      open.append(icon('palette'), el('span', { class: `${W}-page-name` }, label));
      const change = changed(path);
      change && open.append(el('span', { class: `${W}-dot ${W}-dot-${change.state}`, title: change.state === 'added' ? 'New since the last version' : 'Changed since the last version' }));
      open.addEventListener('click', () => openStylesheetEditor(editor, session, path));
      const more = el('button', { type: 'button', class: `${W}-icon-btn ${W}-icon-btn-sm ${W}-page-more`, title: 'More', 'aria-label': `More for ${label}` }, icon('more'));
      more.addEventListener('click', () =>
        menu(more, [
          { label: 'Edit…', icon: 'code', run: () => openStylesheetEditor(editor, session, path) },
          { separator: true, label: '' },
          {
            label: 'Delete…',
            icon: 'trash',
            danger: true,
            run: async () => {
              const used = await project.stylesheetUsages(path);
              const note = used.length ? `${used.join(', ')} link${used.length === 1 ? 's' : ''} it and will lose those styles. ` : '';
              if (!(await confirm('Delete stylesheet?', `${note}“${label}” is removed from the folder; History keeps earlier versions.`, 'Delete', true))) return;
              await project.deleteStylesheet(path);
              await session.refreshLibrary();
              session.refreshStatus();
              await loadFiles();
              toast(`Deleted “${label}”`);
            },
          },
        ], { align: 'right' }),
      );
      row.append(open, more);
      wrap.append(row);
    });
    return wrap;
  }

  async function newStylesheet() {
    const project = session.state.project;
    if (!project) return;
    const name = await prompt('New stylesheet', { label: 'Name', placeholder: 'campaign', ok: 'Create', hint: 'Saved in styles/ (.scss unless you type .css). Link it from an email’s <head>, or @use it from system.scss.' });
    if (!name) return;
    const path = await project.createStylesheet(name);
    await session.refreshLibrary();
    session.refreshStatus();
    await loadFiles();
    openStylesheetEditor(editor, session, path);
  }

  async function newEmail(demo = false, mah = false) {
    const project = session.state.project;
    if (!project) return;
    const name = await prompt(demo ? 'New demo email' : 'New email', { label: 'Name', value: demo ? 'Demo' : '', placeholder: 'Monthly update', ok: 'Create' });
    if (!name) return;
    const finalName = demo ? await project.createDemoEmail(name) : mah ? await project.createMahEmail(name) : await project.createEmail(name);
    // The demo may add presets and its footer component.
    demo && (await session.refreshLibrary());
    await loadFiles();
    await session.openFile({ kind: 'email', name: finalName });
    session.refreshStatus();
  }

  /** The Nest email in .mah, with its components and stylesheets (the new format, in preview). */
  async function newMahDemo() {
    const project = session.state.project;
    if (!project) return;
    const finalName = await project.createMahDemo();
    await loadFiles();
    await session.openFile({ kind: 'email', name: finalName });
    session.refreshStatus();
  }

  /* ---------------- import: always a new .mah email ---------------- */
  /** MJML source from an imported file or paste; null when it isn't MJML. */
  const toMjml = (text: string): string | null => {
    const src = text.replace(/^\uFEFF/, '');
    if (/<mjml[\s>]/i.test(src)) return src;
    // A body fragment (sections, or a whole <mj-body>): wrap it.
    if (/<mj-body[\s>]/i.test(src)) return `<mjml>\n${src.trim()}\n</mjml>\n`;
    if (/<(?:mj|mah)-[a-z]/i.test(src)) return `<mjml>\n  <mj-body>\n${src.trim()}\n  </mj-body>\n</mjml>\n`;
    return null;
  };

  /** True when the file/text looks like .mah source (HTML/layout tags, not MJML). */
  const looksLikeMah = (name: string, text: string): boolean => {
    if (/\.mah$/i.test(name)) return true;
    const src = text.replace(/^\uFEFF/, '');
    return !/<(?:mjml|mj-|mah-)/i.test(src) && /<(?:body|section|box|row|col|btn|head|p|div|table|include)\b/i.test(src);
  };

  async function importEmail(name: string, text: string) {
    const project = session.state.project;
    if (!project) return null;
    const stem = name.replace(/\.(mah|mjml|vm|txt|html?)$/i, '') || 'Imported';
    if (looksLikeMah(name, text)) {
      await session.flush();
      const cleaned = text.replace(/^\uFEFF/, '');
      return project.createMahEmail(stem, cleaned.endsWith('\n') ? cleaned : `${cleaned}\n`);
    }
    const src = toMjml(text);
    if (src == null) {
      toast(`“${name}” isn't .mah or MJML: no recognized email markup found.`, { kind: 'error', ms: 6000 });
      return null;
    }
    await session.flush();
    const res = await project.importMjmlEmail(stem, src);
    if (res.warnings.length) toast(`Imported “${res.name}” with ${res.warnings.length} note${res.warnings.length === 1 ? '' : 's'}`, { ms: 5000 });
    return res.name;
  }

  async function importFiles(files: File[]) {
    let last: string | null = null;
    for (const file of files) {
      const name = await importEmail(file.name, await file.text());
      if (name) last = name;
    }
    if (!last) return;
    await loadFiles();
    await session.openFile({ kind: 'email', name: last });
    session.refreshStatus();
    toast(files.length > 1 ? `Imported ${files.length} emails to .mah` : `Imported “${last}”`);
  }

  function pickFiles() {
    const input = el('input', { type: 'file', accept: '.mah,.mjml,.vm,.txt,.html,text/plain', multiple: '' }) as HTMLInputElement;
    input.addEventListener('change', () => input.files?.length && importFiles(Array.from(input.files)));
    input.click();
  }

  async function pasteEmail() {
    const project = session.state.project;
    if (!project) return;
    if (project.isLibrary) return toast('Open a project to import emails.');
    const name = el('input', { class: `${W}-input`, type: 'text', placeholder: 'From its title, or “Imported”', 'aria-label': 'Name' }) as HTMLInputElement;
    const code = el('textarea', { class: `${W}-input ${W}-code-input`, rows: '14', spellcheck: 'false', placeholder: '<mjml>…</mjml> or <head>…</head><body>…</body>', 'aria-label': 'MJML or .mah' }) as HTMLTextAreaElement;
    const body = el(
      'div',
      { class: `${W}-form` },
      el('label', { class: `${W}-label` }, 'MJML or .mah'),
      code,
      el('label', { class: `${W}-label` }, 'Name'),
      name,
      el('p', { class: `${W}-hint` }, 'MJML is converted one-way to .mah. You can also drop files on Emails.'),
    );
    const ok = await dialog({ title: 'Import email', body, wide: true, buttons: [{ label: 'Cancel', value: '' }, { label: 'Import', value: 'ok', primary: true }] });
    if (ok !== 'ok' || !code.value.trim()) return;
    const title = /<(?:mj-)?title[^>]*>([^<]{1,60})<\/(?:mj-)?title>/i.exec(code.value)?.[1]?.trim();
    const finalName = await importEmail(name.value.trim() || title || 'Imported', code.value);
    if (!finalName) return;
    await loadFiles();
    await session.openFile({ kind: 'email', name: finalName });
    session.refreshStatus();
  }

  // Drop .mjml / .vm files anywhere on the project files list.
  root.addEventListener('dragover', (e) => {
    if (!session.state.project || session.state.project.isLibrary || !e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    root.classList.add(`${W}-pages-drop`);
  });
  root.addEventListener('dragleave', (e) => !root.contains(e.relatedTarget as Node) && root.classList.remove(`${W}-pages-drop`));
  root.addEventListener('drop', (e) => {
    root.classList.remove(`${W}-pages-drop`);
    const files = Array.from(e.dataTransfer?.files || []);
    if (!files.length || !session.state.project || session.state.project.isLibrary) return;
    e.preventDefault();
    importFiles(files);
  });

  async function newComponent() {
    const project = session.state.project;
    if (!project) return;
    const name = await prompt('New component', { label: 'Name', placeholder: 'Footer', ok: 'Create', hint: 'Creates a reusable .mah component with a content area.' });
    if (!name) return;
    const finalName = project.isLibrary
      ? await project.createComponent(name, 'section', '<mj-section>\n      <mj-column>\n        <mj-text>New component</mj-text>\n      </mj-column>\n    </mj-section>')
      : await project.createMahComponent(name);
    await session.refreshLibrary();
    await loadFiles();
    await session.openFile({ kind: 'component', name: finalName });
    session.refreshStatus();
  }

  async function renameFile(kind: OpenFile['kind'], name: string) {
    const project = session.state.project;
    if (!project) return;
    const next = await prompt(kind === 'email' ? 'Rename email' : 'Rename component', {
      value: name,
      label: 'Name',
      ok: 'Rename',
      hint: kind === 'component' ? 'Every email that uses it is updated.' : undefined,
    });
    if (!next || next === name) return;
    await session.flush();
    const finalName = kind === 'email' ? await project.renameEmail(name, next) : await project.renameComponent(name, next);
    renameInTrail(session, kind, name, finalName);
    if (session.state.file?.kind === kind && session.state.file.name === name) {
      session.state.file = { kind, name: finalName };
      editor.trigger(evRenamed, session.state.file);
    }
    kind === 'component' ? await session.reload() : await loadFiles();
    session.refreshStatus();
  }

  async function duplicate(name: string) {
    const project = session.state.project;
    if (!project) return;
    await session.flush();
    const copy = await project.duplicateEmail(name);
    await loadFiles();
    await session.openFile({ kind: 'email', name: copy });
    session.refreshStatus();
  }

  /** Copy a component (and the ones it uses) into the shared library. */
  async function addToLibrary(name: string) {
    const project = session.state.project;
    if (!project) return;
    await session.flush();
    const library = await session.library();
    const existing = new Set(await library.components());
    if (existing.has(name) && !(await confirm('Replace in library?', `Replace the library’s “${name}” with this one? Projects keep their own copies.`, 'Replace'))) return;
    if (isMahName(name)) {
      // The component and the .mah components it includes (the library keeps its own nested ones).
      await library.copyMahComponentFrom(project, name, [name]);
      toast(`Added “${name}” to the library`);
      editor.trigger('workspace:library-changed');
      return;
    }
    const queue = [name];
    const done = new Set<string>();
    while (queue.length) {
      const next = queue.shift()!;
      if (done.has(next)) continue;
      done.add(next);
      const src = await project.readComponent(next).catch(() => null);
      if (src == null) continue;
      if (next !== name && existing.has(next)) continue; // keep the library's own nested components
      await library.writeComponent(next, src);
      queue.push(...Array.from(src.matchAll(/<mj-component\b[^>]*\bref="([^"]+)"/g), (m) => m[1]));
    }
    toast(`Added “${name}” to the library`);
    editor.trigger('workspace:library-changed');
  }

  async function removeFile(kind: OpenFile['kind'], name: string) {
    const project = session.state.project;
    if (!project) return;
    let message = `“${name}” is removed from the folder. Earlier versions keep it, so you can restore it from History.`;
    if (kind === 'component') {
      const used = await project.usages(name);
      if (used.length) message = `“${name}” is used in ${used.join(', ')}. Those places will show it as missing. ${message}`;
    }
    if (!(await confirm(kind === 'email' ? 'Delete email?' : 'Delete component?', message, 'Delete', true))) return;
    kind === 'email' ? await project.deleteEmail(name) : await project.deleteComponent(name);
    toast(`Deleted “${name}”`);
    await session.reload();
  }

  editor.on(evFiles, loadFiles);
  editor.on(evState, paint);
  return { el: root, refresh: loadFiles, importEmail: pasteEmail, importFiles: pickFiles, toggle, close };
}
