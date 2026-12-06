/**
 * Left panel, above Layers: the project (back to Projects) and its emails and
 * components, like Figma's Pages. Dots mark files changed since the last
 * version.
 */
import type { Editor } from 'grapesjs';
import { Session, evFiles, evState, OpenFile } from '../session';
import { confirm, el, icon, menu, prompt, toast, W } from './kit';
import { openInVsCode } from './vscode';

export function createPages(editor: Editor, session: Session, host: HTMLElement, onHome: () => void) {
  const root = el('section', { class: `${W}-pages`, 'aria-label': 'Project files' });
  host.prepend(root);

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

  let files: { emails: string[]; components: string[] } = { emails: [], components: [] };

  const loadFiles = async () => {
    const project = session.state.project;
    files = project ? { emails: await project.emails(), components: await project.components() } : { emails: [], components: [] };
    paint();
  };

  const changed = (path: string) => session.state.changes.find((c) => c.path === path);

  function group(label: string, kind: OpenFile['kind'], names: string[]) {
    const wrap = el('div', { class: `${W}-pages-group` });
    const gh = el('div', { class: `${W}-pages-group-head` }, el('span', {}, label));
    const add = el('button', { type: 'button', class: `${W}-icon-btn ${W}-icon-btn-sm`, title: kind === 'email' ? 'New email' : 'New component', 'aria-label': kind === 'email' ? 'New email' : 'New component' }, icon('plus'));
    add.addEventListener('click', () => (kind === 'email' ? newEmail() : newComponent()));
    gh.append(add);
    wrap.append(gh);
    if (!names.length) {
      wrap.append(
        el(
          'div',
          { class: `${W}-pages-empty` },
          kind === 'email'
            ? 'No emails yet'
            : session.state.project?.isLibrary
              ? 'Components here can be used in every project. Add one with +, or use Add to library on a project’s component.'
              : 'Select something on the canvas and choose Create component',
        ),
      );
    }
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
  }

  async function newEmail() {
    const project = session.state.project;
    if (!project) return;
    const name = await prompt('New email', { label: 'Name', placeholder: 'Monthly update', ok: 'Create' });
    if (!name) return;
    const finalName = await project.createEmail(name);
    await loadFiles();
    await session.openFile({ kind: 'email', name: finalName });
    session.refreshStatus();
  }

  async function newComponent() {
    const project = session.state.project;
    if (!project) return;
    const name = await prompt('New component', { label: 'Name', placeholder: 'Footer', ok: 'Create', hint: 'Starts as an empty section. Tip: select something on the canvas and use Create component in Design to make one from it.' });
    if (!name) return;
    const finalName = await project.createComponent(name, 'section', '<mj-section>\n      <mj-column>\n        <mj-text>New component</mj-text>\n      </mj-column>\n    </mj-section>');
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
    if (session.state.file?.kind === kind && session.state.file.name === name) session.state.file = { kind, name: finalName };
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
    if (existing.has(name) && !(await confirm('Replace in library?', `The library already has “${name}”. Replace it with this project’s version? Projects that copied it keep their own copy.`, 'Replace'))) return;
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
    toast(`Added “${name}” to the library. Open Library and save a version to keep it in its history.`, { ms: 6000 });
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
  return { el: root, refresh: loadFiles };
}
