/**
 * Top bar additions: the brand (at the left), Save version (⌘S), and Open in VS Code (tucked
 * inside the More menu to keep the bar quiet). Where you are: the files you
 * came from and the open file in the bar's centre, the branch at the left
 * of the bottom status bar; without the app shell all of it follows the
 * brand.
 */
import type { Editor } from 'grapesjs';
import { registerMoreMenuItems } from '../../panels';
import { MergeConflict } from '../git';
import { Session, evState } from '../session';
import { confirm, dialog, el, esc, icon, menu, prompt, toast, W } from './kit';
import { openInVsCode } from './vscode';
import { backTo } from '../trail';
import { paletteButton } from '../../ui/paletteButton';
import { getShell } from '../../ui/shell';
import { pref } from '../../settings/preferences';
import { BRAND_MARK, appMenuButton, setAppMenuContext } from './appMenu';
import { modeSwitch } from './modeSwitch';

export { BRAND_MARK } from './appMenu';

export function createTopbar(editor: Editor, session: Session, onHome?: () => void, onFiles?: (anchor: HTMLElement) => void) {
  const commandsEl = editor.Panels.getPanel('commands')?.view?.el as HTMLElement | undefined;
  const optionsEl = editor.Panels.getPanel('options')?.view?.el as HTMLElement | undefined;

  /* ---------------- brand (top left); file (top centre); branch (status bar) ---------------- */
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
  if (status) commandsEl?.append(crumb);

  /* ---------------- right: Save version (between undo/redo and Export) ---------------- */
  const saveDot = el('span', { class: `${W}-save-dot`, 'aria-hidden': 'true' });
  const saveBtn = el('button', { type: 'button', class: `${W}-save` }, saveDot, el('span', { class: `${W}-save-label` }, 'Save'));
  saveBtn.title = 'Save a version of the project (⌘S)';
  saveBtn.addEventListener('click', () => saveVersion());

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
    crumb.hidden = !project;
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
    saveBtn.classList.toggle(`${W}-save-dirty`, n > 0);
    saveBtn.disabled = !n;
    (saveBtn.querySelector(`.${W}-save-label`) as HTMLElement).textContent = saving ? 'Saving…' : n ? 'Save' : 'Saved';
    saveBtn.title = n
      ? `Edits are saved to disk. ${n} file${n === 1 ? '' : 's'} changed since the last version: save a version to keep this point in History (⌘S).`
      : 'Everything is in the last version.';
  };
  editor.on(evState, paint);
  paint();

  /* ---------------- save version ---------------- */
  let savingVersion = false;
  /** One Save version dialog at a time (⌘S pressed twice). */
  async function saveVersion() {
    if (savingVersion) return;
    savingVersion = true;
    try {
      await saveVersionNow();
    } finally {
      savingVersion = false;
    }
  }
  async function saveVersionNow() {
    const { project, changes, file } = session.state;
    if (!project) return;
    await session.flush();
    await session.refreshStatus(0);
    const status = await project.repo.status();
    if (!status.length) return toast('No changes since the last version.');
    const save = async (message: string) => {
      try {
        await session.commit(message);
        toast('Version saved');
        editor.trigger('workspace:committed');
      } catch (err: any) {
        toast(`Couldn't save the version: ${err?.message || err}`, { kind: 'error' });
      }
    };
    const suggested = pref('versionMessage').replace(/\{file\}/g, file?.name || 'project').replace(/\{project\}/g, session.state.projectName || 'project').trim() || `Update ${file?.name || 'project'}`;
    if (!pref('versionAsk')) return save(suggested);
    const list = el('ul', { class: `${W}-changes` });
    status.forEach((s) => list.append(el('li', {}, el('span', { class: `${W}-dot ${W}-dot-${s.state}` }), el('span', {}, s.path), el('span', { class: `${W}-change-kind` }, s.state))));
    const input = el('input', { class: `${W}-input`, placeholder: 'What changed?', value: file ? suggested : '' });
    const body = el('div', { class: `${W}-form` }, el('label', { class: `${W}-label` }, 'Description'), input, el('label', { class: `${W}-label` }, `${status.length} changed file${status.length === 1 ? '' : 's'}`), list);
    void changes;
    if ((await dialog({ title: 'Save version', body, buttons: [{ label: 'Cancel', value: '' }, { label: 'Save version', value: 'ok', primary: true }] })) !== 'ok') return;
    await save(input.value.trim() || suggested);
  }

  /* ---------------- branches ---------------- */
  branchBtn.addEventListener('click', async () => {
    const project = session.state.project;
    if (!project) return;
    const [branches, current] = await Promise.all([project.repo.branches(), project.repo.currentBranch()]);
    const others = branches.filter((b) => b !== current);
    menu(branchBtn, [
      { label: 'Branches', heading: true },
      ...branches.map((b) => ({ label: b, checked: b === current, run: () => b !== current && switchTo(b) })),
      { separator: true, label: '' },
      { label: 'New branch…', icon: 'plus' as const, run: newBranch },
      ...(others.length ? [{ label: 'Merge into current', heading: true }, ...others.map((b) => ({ label: `Merge “${b}” into “${current}”`, icon: 'merge' as const, run: () => merge(b) }))] : []),
      ...(others.length ? [{ separator: true, label: '' }, ...others.map((b) => ({ label: `Delete “${b}”…`, icon: 'trash' as const, danger: true, run: () => deleteBranch(b) }))] : []),
    ]);
  });

  /** Branch operations need a clean folder: offer to save or discard first. */
  async function ensureClean(action: string) {
    const project = session.state.project!;
    await session.flush();
    const status = await project.repo.status();
    if (!status.length) return true;
    const choice = await dialog({
      title: 'Unsaved changes',
      body: el('p', {}, `${status.length} file${status.length === 1 ? ' has' : 's have'} changed since the last version. Save a version or discard the changes before you ${action}.`),
      buttons: [
        { label: 'Cancel', value: '' },
        { label: 'Discard changes', value: 'discard', danger: true },
        { label: 'Save version…', value: 'save', primary: true },
      ],
    });
    if (choice === 'save') {
      await saveVersion();
      return !(await project.repo.status()).length;
    }
    if (choice === 'discard') {
      await project.repo.discard();
      await session.reload();
      return true;
    }
    return false;
  }

  async function switchTo(branch: string) {
    if (!(await ensureClean('switch branches'))) return;
    try {
      await session.state.project!.repo.switchBranch(branch);
      await session.reload();
      toast(`Switched to “${branch}”`);
    } catch (err: any) {
      toast(err?.message || String(err), { kind: 'error' });
    }
  }

  async function newBranch() {
    const name = await prompt('New branch', { label: 'Name', placeholder: 'redesign', ok: 'Create', hint: 'Starts from the current version. Your unsaved changes come along.' });
    if (!name) return;
    const ref = name.trim().replace(/\s+/g, '-').replace(/[^\w./-]/g, '');
    try {
      await session.flush();
      await session.state.project!.repo.createBranch(ref);
      session.refreshStatus(0);
      toast(`Created and switched to “${ref}”`);
    } catch (err: any) {
      toast(`Couldn't create the branch: ${err?.message || err}`, { kind: 'error' });
    }
  }

  async function chooseSides(conflicts: MergeConflict[], theirs: string, ours: string) {
    const body = el('div', { class: `${W}-form` });
    body.append(el('p', {}, `Changed on both branches. Pick a side for each file; everything else merges.`));
    const picks: Record<string, 'ours' | 'theirs'> = {};
    conflicts.forEach((c) => {
      picks[c.path] = 'ours';
      const row = el('div', { class: `${W}-conflict` }, el('span', { class: `${W}-conflict-path` }, c.path));
      const seg = el('div', { class: `${W}-seg`, role: 'radiogroup', 'aria-label': c.path });
      (['ours', 'theirs'] as const).forEach((side) => {
        const b = el('button', { type: 'button', role: 'radio', 'aria-checked': side === 'ours' ? 'true' : 'false' }, side === 'ours' ? `Keep “${ours}”` : `Take “${theirs}”`);
        b.addEventListener('click', () => {
          picks[c.path] = side;
          seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        });
        seg.append(b);
      });
      row.append(seg);
      body.append(row);
    });
    const ok = await dialog({ title: `Merge “${theirs}”`, body, wide: true, buttons: [{ label: 'Cancel', value: '' }, { label: 'Merge', value: 'ok', primary: true }] });
    return ok === 'ok' ? picks : null;
  }

  async function merge(theirs: string) {
    const project = session.state.project!;
    if (!(await ensureClean('merge'))) return;
    const ours = await project.repo.currentBranch();
    try {
      const conflicts = await project.repo.mergeConflicts(theirs);
      let picks: Record<string, 'ours' | 'theirs'> = {};
      if (conflicts.length) {
        const chosen = await chooseSides(conflicts, theirs, ours);
        if (!chosen) return;
        picks = chosen;
      }
      await project.repo.merge(theirs, picks);
      await session.reload();
      toast(`Merged “${theirs}” into “${ours}”`);
      editor.trigger('workspace:committed');
    } catch (err: any) {
      toast(`Couldn't merge: ${err?.message || err}`, { kind: 'error' });
    }
  }

  async function deleteBranch(branch: string) {
    if (!(await confirm('Delete branch?', `“${esc(branch)}” is deleted. Versions only on that branch are lost unless merged.`, 'Delete', true))) return;
    try {
      await session.state.project!.repo.deleteBranch(branch);
      toast(`Deleted “${branch}”`);
    } catch (err: any) {
      toast(err?.message || String(err), { kind: 'error' });
    }
  }

  editor.Commands.add('mjws:save-version', { run: () => saveVersion() });
  // ⌘S / Ctrl+S anywhere in the editor (the code view keeps its own ⌘S = Apply).
  editor.Keymaps.add('mjws:save', '⌘+s, ctrl+s', () => session.state.project && saveVersion(), { prevent: true } as any);

  return { saveVersion, paint, branches: { switchTo, create: newBranch, merge, remove: deleteBranch } };
}

export type Topbar = ReturnType<typeof createTopbar>;
