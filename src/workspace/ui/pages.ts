/**
 * File switcher: a dropdown from the file name in the top bar with
 * the project's tree, showing the project's emails, components, styles and the
 * shared library (global styles + shared components) with live git status.
 */
import type { Editor } from 'grapesjs';
import { evState, Session } from '../session';
import { LIBRARY_ID } from '../workspace';
import { createWorkspaceFileTree } from './fileTree';
import { el, icon, menu, prompt, W } from './kit';
import { openInVsCode } from './vscode';

export function createPages(editor: Editor, session: Session, onHome: () => void) {
  const pop = el('div', { class: `${W}-files-pop`, role: 'dialog', 'aria-label': 'Project files', hidden: '' });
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
    // In the filter Escape empties it first, in a new name it leaves the old one.
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && pop.contains(active) && (active.value || !active.closest('[data-tree-filter]'))) return;
    e.stopPropagation();
    close();
    anchorEl?.focus();
  };
  function place() {
    if (!anchorEl) return;
    const r = anchorEl.getBoundingClientRect();
    // From the bottom status bar: open upward, growing from the bar.
    const up = r.top > innerHeight / 2;
    pop.style.top = up ? 'auto' : `${r.bottom + 6}px`;
    pop.style.bottom = up ? `${innerHeight - r.top + 6}px` : 'auto';
    pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8))}px`;
  }
  function open(anchor: HTMLElement) {
    anchorEl = anchor;
    openedOn = fileKey();
    pop.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    place();
    paintHead();
    void tree.refresh().then(() => {
      if (!pop.hidden) tree.focusActive();
    });
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    addEventListener('resize', place);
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

  const head = el('div', { class: `${W}-pages-head` });
  const back = el('button', { type: 'button', class: `${W}-icon-btn`, title: 'All projects', 'aria-label': 'All projects' }, icon('grid'));
  back.addEventListener('click', onHome);
  const title = el('button', { type: 'button', class: `${W}-pages-title`, title: 'Project' });
  head.append(back, title);

  const tree = createWorkspaceFileTree(editor, session, {
    ariaLabel: 'Project and shared library files',
    onPicked: close,
    onOpenLibrary: () => {
      close();
      void session.library().then(() => session.openProject(LIBRARY_ID));
    },
  });

  root.append(head, tree.el);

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

  function paintHead() {
    const project = session.state.project;
    root.hidden = !project;
    if (!project) return;
    title.innerHTML = '';
    title.append(el('span', { class: `${W}-pages-name` }, session.state.projectName || project.id), icon('chevron'));
  }

  editor.on(evState, paintHead);
  editor.on('destroy', () => {
    close();
    tree.destroy();
    pop.remove();
  });

  return {
    el: root,
    refresh: () => tree.refresh(),
    importEmail: () => tree.importEmail(),
    importFiles: (files: File[]) => tree.importFiles(files),
    toggle,
    close,
  };
}
