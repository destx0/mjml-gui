/** Branches: switch, create, merge and delete, with their questions. Shared by projects and Studio. */
import type { MergeConflict, Repo } from '../workspace/git';
import { confirm, dialog, el, menu, prompt, toast, W } from '../workspace/ui/kit';
import type { VersionsState } from './state.svelte';
import type { VersionsHost } from './types';

type Sides = Record<string, 'ours' | 'theirs'>;

async function chooseSides(conflicts: MergeConflict[], theirs: string, ours: string): Promise<Sides | null> {
  const body = el('div', { class: `${W}-form` });
  body.append(el('p', {}, 'Changed on both branches. Pick a side for each file; everything else merges.'));
  const picks: Sides = {};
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

export interface BranchDeps {
  host: VersionsHost;
  state: VersionsState;
  /** The open repository; nothing runs without one. */
  repo: () => Repo | null;
  saveVersion: (all?: boolean) => Promise<unknown>;
  showChanges: () => void;
  /** The files or branches are other ones now. */
  moved: (opts?: { files?: boolean; committed?: boolean }) => Promise<unknown>;
}

export function createBranches({ host, state: s, repo, saveVersion, showChanges, moved }: BranchDeps) {
  const fail = (what: string) => (err: any) => toast(`${what}${err?.message || err}`, { kind: 'error' });

  /** Branch operations need a clean folder: offer to save or discard first. */
  async function ensureClean(r: Repo, action: string) {
    await host.flush();
    const { length } = await r.status();
    if (!length) return true;
    const choice = await dialog({
      title: 'Unsaved changes',
      body: el('p', {}, `${length} file${length === 1 ? ' has' : 's have'} changed since the last version. Save a version or discard the changes before you ${action}.`),
      buttons: [
        { label: 'Cancel', value: '' },
        { label: 'Discard changes', value: 'discard', danger: true },
        { label: 'Save version…', value: 'save', primary: true },
      ],
    });
    if (choice === 'save') {
      await saveVersion(true);
      return !(await r.status()).length;
    }
    if (choice !== 'discard') return false;
    await r.discard();
    await moved({ files: true });
    return true;
  }

  async function switchTo(name: string) {
    const r = repo();
    if (!r) return;
    try {
      if (!(await ensureClean(r, 'switch branches'))) return;
      await r.switchBranch(name);
      await moved({ files: true });
      toast(`Switched to “${name}”`, { kind: 'done' });
    } catch (err) {
      fail('')(err);
    }
  }

  async function create() {
    const r = repo();
    if (!r) return;
    const name = await prompt('New branch', { label: 'Name', placeholder: 'redesign', ok: 'Create', hint: 'Starts from the current version. Your unsaved changes come along.' });
    const ref = name?.trim().replace(/\s+/g, '-').replace(/[^\w./-]/g, '');
    if (!ref) return;
    try {
      await host.flush();
      await r.createBranch(ref);
      await moved();
      toast(`Created and switched to “${ref}”`, { kind: 'done' });
    } catch (err) {
      fail('Couldn’t create the branch: ')(err);
    }
  }

  async function merge(theirs: string) {
    const r = repo();
    if (!r) return;
    try {
      if (!(await ensureClean(r, 'merge'))) return;
      const ours = await r.currentBranch();
      const conflicts = await r.mergeConflicts(theirs);
      const picks = conflicts.length ? await chooseSides(conflicts, theirs, ours) : {};
      if (!picks) return;
      const done = await r.merge(theirs, picks);
      if (done.alreadyMerged) return toast(`“${ours}” already has everything in “${theirs}”`);
      await moved({ files: true, committed: true });
      toast(`Merged “${theirs}” into “${ours}”`, { kind: 'done' });
    } catch (err) {
      fail('Couldn’t merge: ')(err);
    }
  }

  async function remove(name: string) {
    const r = repo();
    if (!r || !(await confirm('Delete branch?', `“${name}” is deleted. Versions only on that branch are lost unless merged.`, 'Delete', true))) return;
    try {
      await r.deleteBranch(name);
      await moved();
      toast(`Deleted “${name}”`, { kind: 'done' });
    } catch (err) {
      fail('')(err);
    }
  }

  async function openMenu(anchor: HTMLElement) {
    const r = repo();
    if (!r) return;
    const [all, current] = await Promise.all([r.branches(), r.currentBranch()]);
    const others = all.filter((b) => b !== current);
    const n = s.changes.length;
    const ahead = s.tracking?.ahead ?? 0;
    menu(anchor, [
      ...(n
        ? [
            { label: 'Save version…', icon: 'history' as const, hint: `${n} changed`, run: () => void saveVersion() },
            { label: 'Show changes', icon: 'compare' as const, run: showChanges },
            { separator: true, label: '' },
          ]
        : []),
      { label: 'Branches', heading: true },
      ...all.map((b) => ({ label: b, checked: b === current, run: () => void (b !== current && switchTo(b)) })),
      { separator: true, label: '' },
      { label: 'New branch…', icon: 'plus' as const, run: () => void create() },
      ...(others.length ? [{ label: 'Merge into current', heading: true }, ...others.map((b) => ({ label: `Merge “${b}” into “${current}”`, icon: 'merge' as const, run: () => void merge(b) }))] : []),
      ...(others.length ? [{ separator: true, label: '' }, ...others.map((b) => ({ label: `Delete “${b}”…`, icon: 'trash' as const, danger: true, run: () => void remove(b) }))] : []),
      ...(ahead
        ? [
            { separator: true, label: '' },
            {
              label: 'Copy “git push”',
              icon: 'copy' as const,
              hint: `${ahead} not on ${s.tracking!.name}`,
              run: () => navigator.clipboard?.writeText('git push').then(() => toast('Copied. Run it in a terminal in this folder: the browser can’t push itself.')),
            },
          ]
        : []),
    ]);
  }

  return { repo, menu: openMenu, switchTo, create, merge, remove };
}

export type Branches = ReturnType<typeof createBranches>;
