/**
 * Top bar additions: the brand (at the left), Save version (⌘S), and Open in VS Code (tucked
 * inside the More menu to keep the bar quiet). Where you are: the files you
 * came from and the open file in the bar's centre, the branch at the left
 * of the bottom status bar; without the app shell all of it follows the
 * brand.
 */
import type { Editor } from 'grapesjs';
import { registerMoreMenuItems } from '../../panels';
import { showUnapplied, unappliedCode, unappliedText } from '../../codeEditor/unapplied';
import { evCodeEdits } from '../../core/contracts';
import { keyHint } from '../../core/dom';
import { Session, evState } from '../session';
import { el, icon, toast, W } from './kit';
import { openInVsCode } from './vscode';
import { backTo } from '../trail';
import { paletteButton } from '../../ui/paletteButton';
import { getShell } from '../../ui/shellRef';
import { BRAND_MARK, appMenuButton, setAppMenuContext } from './appMenu';
import { modeSwitch } from './modeSwitch';
import type { ProjectVersions } from './projectVersions';
import type { ViewController } from '../views/types';
import type { BarRoom } from '../../ui/views/bridge';
import { mountViewStrip, placeInBar } from '../../ui/views/ViewStrip';

export { BRAND_MARK } from './appMenu';

export function createTopbar(editor: Editor, session: Session, versions: ProjectVersions, onHome?: () => void, onFiles?: (anchor: HTMLElement) => void, views?: ViewController) {
  const commandsEl = editor.Panels.getPanel('commands')?.view?.el as HTMLElement | undefined;
  const optionsEl = editor.Panels.getPanel('options')?.view?.el as HTMLElement | undefined;

  /* ---------------- brand (top left); file (top centre); branch (status bar) ---------------- */
  /** With nothing to save but code that isn't applied: that code, to apply it. */
  const saveVersion = async () => {
    if (session.state.changes.length || !unappliedCode(editor)) return versions.actions.saveVersion();
    showUnapplied(editor);
    toast('This code isn’t applied yet: apply it, then save a version.');
    return false;
  };
  const center = el('div', { class: `${W}-topleft` });
  const brand = el('button', { type: 'button', class: `${W}-brand`, title: 'All projects', 'aria-label': 'mahMail — all projects' });
  brand.innerHTML = BRAND_MARK;
  brand.addEventListener('click', () => onHome?.());
  const crumb = el('div', { class: `${W}-crumb` });
  const slash = el('span', { class: `${W}-slash`, 'aria-hidden': 'true' }, '/');
  // The open file; click for project files, styles and shared library.
  const fileLabel = el('button', { type: 'button', class: `${W}-crumb-file`, title: 'Project files, styles and shared library', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' });
  fileLabel.addEventListener('click', () => onFiles?.(fileLabel));
  const branchBtn = el('button', { type: 'button', class: `${W}-branch`, title: 'Branch', 'aria-haspopup': 'menu' });
  // Files the open component was opened from (email › component › …): click one to go back.
  const trailEl = el('nav', { class: `${W}-trail`, 'aria-label': 'Opened from' });
  center.append(brand, appMenuButton(editor));
  setAppMenuContext(editor, { session, openFiles: (anchor) => onFiles?.(anchor), saveVersion: () => void saveVersion() });
  branchBtn.addEventListener('click', () => void versions.branches.menu(branchBtn));
  const status = getShell(editor)?.status.left;
  // With the app shell: the files you came from and the open file in the
  // top bar's centre, the branch at the left of the bottom status bar.
  const branchSlot = el('div', { class: `${W}-crumb ${W}-crumb-status` });
  if (status) {
    crumb.classList.add(`${W}-crumb-center`);
    crumb.append(trailEl, fileLabel);
    branchSlot.append(branchBtn);
    status.append(branchSlot);
  } else {
    crumb.append(slash, trailEl, fileLabel, branchBtn);
    center.append(crumb);
  }
  commandsEl?.append(center);
  // After the brand, before the mode switch and the actions: wider or narrower with the font and the page.
  const room = (): BarRoom => {
    const before = center.getBoundingClientRect();
    const after = optionsEl && Array.from(optionsEl.children).map((c) => c.getBoundingClientRect()).find((r) => r.width);
    // In two rows (a narrow window) only Search stands beside it.
    const search = innerWidth <= 800 ? optionsEl?.querySelector('.mah-search')?.getBoundingClientRect() : null;
    if (before.width && innerWidth <= 800) return { left: before.right + 8, right: (search?.width ? search.left : innerWidth) - 12 };
    return before.width && after ? { left: before.right + 8, right: after.left - 12 } : null;
  };
  /** The open file (and `+` beside it) in the bar's middle, as wide as there is room for. */
  const placeCrumb = () => {
    if (!status || crumb.hidden) return;
    crumb.style.maxWidth = 'none';
    placeInBar(crumb, room(), crumb.offsetWidth);
  };
  let multiTabs = false;
  let syncCrumbVisibility = () => {
    crumb.hidden = !session.state.project || multiTabs;
  };
  if (status) {
    commandsEl?.append(crumb);
    if (views) {
      const strip = mountViewStrip(views, {
        inTopbar: true,
        around: [center, optionsEl],
        room,
        onMultiChange: (multi) => {
          multiTabs = multi;
          syncCrumbVisibility();
        },
      });
      // When single-view, tuck the compact strip (+ button / workspace chip) cleanly beside the file crumb.
      const placeStrip = () => {
        const [was, wasIn] = [strip.el.parentElement, strip.el.classList.contains('mah-vstrip-in-topbar')];
        if (multiTabs) {
          strip.el.classList.add('mah-vstrip-in-topbar');
          if (strip.el.parentElement !== commandsEl) commandsEl?.append(strip.el);
        } else {
          strip.el.classList.remove('mah-vstrip-in-topbar');
          if (session.state.project) {
            if (strip.el.parentElement !== crumb) crumb.append(strip.el);
          } else if (strip.el.parentElement !== commandsEl) {
            strip.el.classList.add('mah-vstrip-in-topbar');
            commandsEl?.append(strip.el);
          }
        }
        // Somewhere else: placed for there.
        if (was !== strip.el.parentElement || wasIn !== strip.el.classList.contains('mah-vstrip-in-topbar')) strip.paint();
      };
      const prevSync = syncCrumbVisibility;
      syncCrumbVisibility = () => {
        prevSync();
        placeStrip();
      };
      placeStrip();
      editor.on('destroy', () => strip.destroy());
    }
    const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(placeCrumb);
    [commandsEl, center, optionsEl, crumb].forEach((n) => n && sized?.observe(n));
    editor.on('destroy', () => sized?.disconnect());
  }

  /* ---------------- right: Save version (between undo/redo and Export) ---------------- */
  const saveDot = el('span', { class: `${W}-save-dot`, 'aria-hidden': 'true' }, icon('check'));
  const saveBtn = el('button', { type: 'button', class: `${W}-save` }, saveDot, el('span', { class: `${W}-save-label` }, 'Save'));
  saveBtn.title = `Save a version of the project (${keyHint('S')})`;
  saveBtn.addEventListener('click', () => void saveVersion());

  const exportEl = optionsEl?.querySelector('.mjml-export-btn') as HTMLElement | null;
  const optionsBtns = optionsEl?.querySelector('.gjs-pn-buttons') as HTMLElement | null;
  // Before undo and redo, at the bar's right half.
  optionsEl?.prepend(paletteButton());
  // Canvas or code: first in the bar's right half.
  const mode = status ? modeSwitch(editor) : null;
  mode && optionsEl?.prepend(mode);
  if (exportEl && exportEl.parentNode) {
    exportEl.parentNode.insertBefore(saveBtn, exportEl);
  } else if (optionsBtns) {
    optionsBtns.prepend(saveBtn);
  } else {
    optionsEl?.prepend(saveBtn);
  }

  /* ---------------- VS Code inside the More (⋯) menu ---------------- */
  registerMoreMenuItems(editor, () => {
    if (!session.state.project) return [];
    return [
      'sep',
      { label: 'Open file in VS Code', icon: 'vscode', run: () => openInVsCode(session, { scope: 'file' }) },
      { label: 'Open folder in VS Code', icon: 'folder', run: () => openInVsCode(session, { scope: 'project' }) },
    ];
  });

  const paint = () => {
    const { project, file, branch, changes, saving } = session.state;
    syncCrumbVisibility();
    branchSlot.hidden = !project;
    if (mode) mode.hidden = !project;
    saveBtn.hidden = !project;
    if (exportEl) {
      exportEl.classList.toggle('mjml-sep', !project);
      saveBtn.classList.toggle('mjml-sep', !!project);
    }
    if (!project) return;
    trailEl.innerHTML = '';
    trailEl.hidden = !session.state.trail.length;
    session.state.trail.forEach((step, i) => {
      const b = el(
        'button',
        { type: 'button', class: `${W}-trail-step`, title: `Back to ${step.name}` },
        icon(step.kind === 'email' ? 'mail' : 'component'),
        el('span', { class: `${W}-crumb-name` }, step.name),
      );
      b.addEventListener('click', () =>
        backTo(editor, session, i).catch((err: any) => {
          toast(`Couldn't open “${step.name}”: ${err?.message || err}`, { kind: 'error' });
          session.state.trail = session.state.trail.slice(i + 1);
          paint();
        }),
      );
      trailEl.append(b, el('span', { class: `${W}-trail-sep`, 'aria-hidden': 'true' }, '›'));
    });
    fileLabel.innerHTML = '';
    fileLabel.append(icon(file ? (file.kind === 'email' ? 'mail' : 'component') : 'folder'), el('span', { class: `${W}-crumb-name` }, file ? file.name : session.state.projectName || 'Files'), icon('chevron'));
    branchBtn.innerHTML = '';
    branchBtn.append(icon('branch'), el('span', {}, branch), icon('chevron'));
    const n = changes.length;
    const left = unappliedCode(editor);
    // Saved just now: the tick draws itself. Already saved when it opened: it is simply there.
    saveBtn.classList.toggle('mj-done', !n && !left && (saveBtn.classList.contains(`${W}-save-dirty`) || saveBtn.classList.contains('mj-done')));
    saveBtn.classList.toggle(`${W}-save-dirty`, n > 0 || !!left);
    saveBtn.disabled = !n && !left;
    (saveBtn.querySelector(`.${W}-save-label`) as HTMLElement).textContent = saving ? 'Saving…' : n ? 'Save' : left ? 'Not applied' : 'Saved';
    saveBtn.title = n
      ? `Edits are saved to disk. ${n} file${n === 1 ? '' : 's'} changed since the last version: save a version to keep this point in History (${keyHint('S')}).${left ? ` ${unappliedText(left)}: they won’t be in it.` : ''}`
      : left
        ? `${unappliedText(left)}. Click to see the code and apply it.`
        : 'Everything is in the last version.';
  };
  editor.on(`${evState} ${evCodeEdits}`, paint);
  paint();

  editor.Commands.add('mjws:save-version', { run: () => saveVersion() });
  // ⌘S / Ctrl+S anywhere in the editor (the code view keeps its own ⌘S = Apply).
  editor.Keymaps.add('mjws:save', '⌘+s, ctrl+s', () => session.state.project && saveVersion(), { prevent: true } as any);
  // Canvas shortcuts rest while writing in the email or in a field: there it applies what was typed, then
  // saves (else the browser would offer to save the page).
  const saveWhileTyping = async (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 's' || e.defaultPrevented) return;
    const from = e.target as HTMLElement;
    const inApp = from.ownerDocument === document;
    if (!from.matches('input, textarea, select, [contenteditable="true"]') && !from.isContentEditable) return;
    if (from.closest('.monaco-editor') || (inApp && !from.closest('.gjs-editor-cont'))) return;
    e.preventDefault();
    if (inApp) from.blur();
    else await (editor.getEditing() as any)?.getView?.()?.disableEditing?.();
    session.state.project && saveVersion();
  };
  document.addEventListener('keydown', saveWhileTyping);
  const watched = new WeakSet<Document>();
  const watchFrame = () => {
    const doc = editor.Canvas?.getDocument?.();
    if (!doc || watched.has(doc)) return;
    watched.add(doc);
    doc.addEventListener('keydown', saveWhileTyping);
  };
  editor.on('canvas:frame:load frame:load', watchFrame);
  editor.onReady(watchFrame);
  editor.on('destroy', () => document.removeEventListener('keydown', saveWhileTyping));

  return { saveVersion, paint, branches: versions.branches, versions };
}

export type Topbar = ReturnType<typeof createTopbar>;
