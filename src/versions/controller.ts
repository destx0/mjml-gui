/**
 * Versions of a project or of Studio's folder: what changed since the last
 * one, saving, discarding and restoring, the graph with its diffs, and
 * branches. The views (ChangesView, GraphView) only show its state.
 */
import { mountComponent } from '../ui/kit';
import { pref } from '../settings/preferences';
import type { CommitFileDiff, GraphVersion } from '../workspace/git';
import { ago, confirm, dialog, el, toast, undoToast, W } from '../workspace/ui/kit';
import { createBranches } from './branches';
import DiffOverlay from './DiffOverlay.svelte';
import PreviewOverlay from './PreviewOverlay.svelte';
import { type GraphScope, VersionsState } from './state.svelte';
import { DiffView, PreviewView, VersionsHost, VersionsNow, leaf } from './types';

const short = (oid: string) => oid.slice(0, 7);
const count = (n: number) => `${n} file${n === 1 ? '' : 's'}`;
const fail = (what: string, err: any) => toast(`${what}: ${err?.message || err}`, { kind: 'error' });

export function createVersions(host: VersionsHost) {
  const s = new VersionsState();
  let now: VersionsNow | null = null;
  let stale = true;
  let seq = 0;
  let disposed = false;
  const overlays = new Set<() => void>();
  const repo = () => now?.repo ?? null;

  /* ---------------- the graph ---------------- */
  async function load() {
    const r = repo();
    if (!r) return;
    const at = ++seq;
    stale = false;
    const { scope } = s;
    const path = scope === 'file' ? s.path : null;
    const [graph, own] = await Promise.all([
      scope === 'all'
        ? r.graphLog()
        : Promise.all([path ? r.fileLog(path) : r.log(), r.branchRefs(), r.head()]).then(([log, refs, headOid]) => ({
            // One file's versions stand under each other: what lies between them left it alone.
            commits: log.map((v, i): GraphVersion => ({ ...v, ...(path ? { was: v.parents[0] ?? null, parents: log[i + 1] ? [log[i + 1].oid] : [] } : {}), refs: refs.filter((b) => b.oid === v.oid) })),
            headOid,
          })),
      r.isPrivate(),
    ]);
    if (at !== seq || disposed) return;
    s.commits = graph.commits;
    s.head = graph.headOid;
    s.own = own;
    s.loaded = true;
  }

  /** Follows the file open in the editor, where the graph shows one file's versions. */
  function follow() {
    const open = (now && host.currentPath()) || null;
    if (open === s.open) return;
    s.open = open;
    if (s.scope !== 'file' || !open || open === s.path) return;
    s.path = open;
    s.selected = '';
    stale = true;
    if (host.graphShown()) void load();
  }

  let trackSeq = 0;
  async function track() {
    const at = ++trackSeq;
    const r = repo();
    const got = r ? await r.tracking().catch(() => null) : null;
    if (at === trackSeq && !disposed) s.tracking = got;
  }

  /** The place it is shown in has other changes, another branch, or another repository. */
  function changed() {
    const was = now;
    now = host.read();
    s.on = !!now;
    s.missing = now ? null : host.missing?.() ?? null;
    s.changes = now ? now.changes.filter((c) => c.state !== 'unmodified') : [];
    s.branch = now?.branch ?? '';
    if (now?.key !== was?.key) {
      seq++;
      s.commits = [];
      s.head = null;
      s.loaded = false;
      s.files = {};
      s.selected = null;
      s.message = '';
      s.left = new Set();
      s.scope = 'all';
      s.path = null;
    }
    if (s.left.size) s.left = new Set(s.changes.map((c) => c.path).filter((p) => s.left.has(p)));
    follow();
    if (now?.key !== was?.key || now?.branch !== was?.branch) {
      stale = true;
      void track();
    }
    if (stale && now && host.graphShown()) void load();
  }

  /** The graph came on screen. */
  const showGraph = () => void load();

  async function moved(opts: { files?: boolean; committed?: boolean } = {}) {
    stale = true;
    if (opts.files) await host.reload();
    await host.refresh();
    void track();
    if (host.graphShown()) await load();
    if (opts.committed) host.committed?.();
  }

  const parentOf = (v: GraphVersion) => (v.was !== undefined ? v.was : v.parents[0] ?? null);

  async function filesOf(v: GraphVersion): Promise<CommitFileDiff[]> {
    const have = s.files[v.oid];
    if (have) return have;
    const r = repo();
    if (!r) return [];
    s.files = { ...s.files, [v.oid]: null };
    try {
      const diffs = await r.diffCommits(parentOf(v), v.oid);
      if (r === repo()) s.files = { ...s.files, [v.oid]: diffs };
      return diffs;
    } catch (err) {
      const { [v.oid]: _, ...rest } = s.files;
      s.files = rest;
      throw err;
    }
  }

  /* ---------------- saving, discarding, restoring ---------------- */
  /** The changed files the next version takes; undefined: all of them. */
  const chosen = () => (s.left.size ? s.changes.map((c) => c.path).filter((p) => !s.left.has(p)) : undefined);

  async function commit(message: string, all = false) {
    const r = repo();
    if (!r || s.saving) return false;
    s.saving = true;
    try {
      await host.flush();
      if (!(await r.status()).length) return toast('No changes since the last version.'), false;
      const only = all ? undefined : chosen();
      if (only && !only.length) return toast('Choose at least one file for the version.'), false;
      await r.commitAll(message.trim() || host.suggest(), { only });
      if (s.message.trim() === message.trim()) s.message = '';
      toast(only ? `Version saved with ${count(only.length)}` : 'Version saved', { kind: 'done' });
      await moved({ committed: true });
      // Nothing but what was left out remains: the next version starts from all of it.
      if (s.changes.every((c) => s.left.has(c.path))) s.left = new Set();
      return true;
    } catch (err) {
      fail('Couldn’t save the version', err);
      return false;
    } finally {
      s.saving = false;
    }
  }

  let asking = false;
  const leaveOut = (paths: string[], out: boolean) => {
    const next = new Set(s.left);
    paths.forEach((p) => (out ? next.add(p) : next.delete(p)));
    s.left = next;
  };

  /** Save version from anywhere: asks for a description (Settings), one dialog at a time. `all`: no file may stay out. */
  async function saveVersion(all = false) {
    const r = repo();
    if (!r || asking) return false;
    asking = true;
    try {
      await host.flush();
      const status = await r.status();
      if (!status.length) return toast('No changes since the last version.'), false;
      const suggested = s.message.trim() || host.suggest();
      // One changed file: there is nothing to choose.
      if (status.length === 1) all = true;
      if (!pref('versionAsk')) return await commit(suggested, all);
      const list = el('ul', { class: `${W}-changes` });
      const total = el('label', { class: `${W}-label` });
      const boxes: HTMLInputElement[] = [];
      const recount = () => {
        const n = boxes.filter((b) => b.checked).length;
        total.textContent = all || n === status.length ? `${status.length} changed file${status.length === 1 ? '' : 's'}` : `${n} of ${status.length} changed files`;
        const save = body.closest(`.${W}-dialog`)?.querySelector<HTMLButtonElement>(`.${W}-btn-primary`);
        if (save) save.disabled = !all && !n;
      };
      status.forEach((f) => {
        const row = el('label', {}, el('span', { class: `${W}-dot ${W}-dot-${f.state}` }), el('span', {}, f.path), el('span', { class: `${W}-change-kind` }, f.state));
        if (!all) {
          const box = el('input', { type: 'checkbox', 'aria-label': `Put ${f.path} in this version` }) as HTMLInputElement;
          box.checked = !s.left.has(f.path);
          box.addEventListener('change', () => {
            leaveOut([f.path], !box.checked);
            recount();
          });
          boxes.push(box);
          row.prepend(box);
        }
        list.append(el('li', {}, row));
      });
      const input = el('input', { class: `${W}-input`, placeholder: 'What changed?', 'aria-label': 'Description', value: suggested });
      const body = el('div', { class: `${W}-form` }, el('label', { class: `${W}-label` }, 'Description'), input, total, list);
      recount();
      if ((await dialog({ title: 'Save version', body, buttons: [{ label: 'Cancel', value: '' }, { label: 'Save version', value: 'ok', primary: true }], onOpen: recount })) !== 'ok') return false;
      return await commit(input.value.trim() || suggested, all);
    } catch (err) {
      fail('Couldn’t save the version', err);
      return false;
    } finally {
      asking = false;
    }
  }

  async function discard(paths?: string[]) {
    const r = repo();
    if (!r) return;
    const what = paths ? `“${leaf(paths[0])}” goes` : `${count(s.changes.length)} go${s.changes.length === 1 ? 'es' : ''}`;
    if (!(await confirm('Discard changes?', `${what} back to the last version. You can undo it for a few seconds.`, 'Discard', true))) return;
    try {
      await host.flush();
      const putBack = await r.discard(paths);
      await moved({ files: true });
      undoToast('Changes discarded', async () => {
        await putBack();
        if (repo() === r) await moved({ files: true });
      });
    } catch (err) {
      fail('Couldn’t discard the changes', err);
    }
  }

  async function restore(v: GraphVersion) {
    const r = repo();
    if (!r) return;
    try {
      await host.flush();
      const dirty = await r.isDirty();
      const ok = await confirm(
        'Restore this version?',
        `Files go back to “${v.message}” as unsaved changes.${dirty ? ' Your current unsaved changes are replaced.' : ''} Every version stays in the graph.`,
        'Restore',
        dirty,
      );
      if (!ok) return;
      await r.restore(v.oid);
      await moved({ files: true });
      toast('Version restored. Save version to keep it.', { action: 'Save version', onAction: () => void saveVersion() });
    } catch (err) {
      fail('Couldn’t restore the version', err);
    }
  }

  /** One file as it was at a version, the others left as they are. */
  async function restoreFile(v: GraphVersion, path: string) {
    const r = repo();
    if (!r) return;
    try {
      await host.flush();
      const name = leaf(path);
      const [was, now] = await Promise.all([r.readAt(v.oid, path), r.diffToNow(v.oid)]);
      if (!now.some((d) => d.path === path)) return void toast(`“${name}” is already as it was then`);
      if (was === null && !(await confirm('Remove the file?', `“${name}” isn’t in “${v.message}”: going back takes it out.`, 'Remove', true))) return;
      const before = await r.keepFiles([path]);
      await r.restore(v.oid, [path]);
      await moved({ files: true });
      undoToast(`“${name}” is as it was ${ago(v.timestamp)}`, async () => {
        await before();
        if (repo() === r) await moved({ files: true });
      });
    } catch (err) {
      fail('Couldn’t restore the file', err);
    }
  }

  /* ---------------- full-screen diffs and previews ---------------- */
  const overlay = (mount: (close: () => void) => { destroy: () => void }, closed?: () => void) => {
    const close = () => {
      overlays.delete(close);
      mounted.destroy();
      closed?.();
    };
    overlays.add(close);
    const mounted = mount(close);
  };
  const openDiff = (view: Omit<DiffView, 'isVisual'>) => overlay((close) => mountComponent(DiffOverlay, { view: { ...view, isVisual: host.isVisual }, close }, document.body), view.closed);
  const openPreviewOf = (view: PreviewView) => overlay((close) => mountComponent(PreviewOverlay, { view, close }, document.body));
  const pair = (from: string | null, fromLabel: string, to: string | null, toLabel: string) => async (path: string) => {
    const [before, after] = await Promise.all([from ? host.render(from, path) : null, host.render(to, path)]);
    return { before: { label: fromLabel, html: before }, after: { label: toLabel, html: after } };
  };

  const tried = async (what: string, run: () => Promise<unknown>) => {
    try {
      await run();
    } catch (err) {
      fail(what, err);
    }
  };

  /** The changes since the last version, starting at `path`. */
  const openWorkingDiff = (path?: string) =>
    tried('Couldn’t read the changes', async () => {
      const r = repo();
      if (!r) return;
      await host.flush();
      const [diffs, head] = await Promise.all([r.workingDiff(), r.head()]);
      openDiff({
        title: 'Uncommitted changes',
        sub: s.branch,
        diffs,
        path: path ?? host.currentPath(),
        pair: pair(head, 'Last version', null, 'Now'),
        action: { label: 'Save version…', primary: true, run: (close) => void saveVersion().then((ok) => ok && close()) },
      });
    });

  const openCommitDiff = (v: GraphVersion, path?: string) =>
    tried('Couldn’t read the version', async () => {
      const diffs = await filesOf(v);
      openDiff({
        title: v.message,
        sub: `${short(v.oid)} · ${v.author} · ${new Date(v.timestamp).toLocaleString()}`,
        diffs,
        path: path ?? host.currentPath(),
        pair: pair(parentOf(v), parentOf(v) ? `Before (${short(parentOf(v)!)})` : 'Before', v.oid, `${v.message} (${short(v.oid)})`),
      });
    });

  const openCompare = (v: GraphVersion, path?: string) =>
    tried('Couldn’t compare the versions', async () => {
      const r = repo();
      if (!r) return;
      await host.flush();
      openDiff({
        title: `“${v.message}” and now`,
        sub: `${short(v.oid)} · ${ago(v.timestamp)}`,
        diffs: await r.diffToNow(v.oid),
        path: path ?? host.currentPath(),
        pair: pair(v.oid, `${v.message} (${short(v.oid)})`, null, 'Now'),
      });
    });

  const openPreview = (v: GraphVersion) =>
    tried('Couldn’t open the version', async () => {
      const r = repo();
      if (!r) return;
      const files = (await r.filesAt(v.oid)).filter(host.isVisual);
      const open = host.currentPath();
      openPreviewOf({
        title: v.message,
        sub: `${short(v.oid)} · ${v.author} · ${new Date(v.timestamp).toLocaleString()}`,
        files,
        path: open && files.includes(open) ? open : files[0] ?? '',
        render: (path) => host.render(v.oid, path),
        action: { label: 'Restore this version', run: (close) => (close(), void restore(v)) },
      });
    });

  const branches = createBranches({ host, state: s, openDiff, repo, saveVersion, moved, showChanges: () => void openWorkingDiff() });
  changed();

  return {
    state: s,
    changed,
    /** Another file is open in the editor. */
    follow,
    showGraph,
    /** The repository or its files were changed from elsewhere. */
    moved,
    branches,
    actions: {
      commit: () => commit(s.message),
      discard,
      restore,
      restoreFile,
      leaveOut,
      openWorkingDiff,
      openCommitDiff,
      openCompare,
      openPreview,
      open: (path: string) => tried(`Couldn’t open ${leaf(path)}`, async () => ((await host.open(path)) === false ? openWorkingDiff(path) : undefined)),
      saveVersion: () => saveVersion(),
      /** `path`: the file, for `'file'` (the open one without it). */
      setScope(scope: GraphScope, path?: string) {
        const file = scope === 'file' ? path ?? s.open : null;
        if ((scope === 'file' && !file) || (s.scope === scope && s.path === file)) return;
        s.scope = scope;
        s.path = file;
        s.selected = '';
        void load();
      },
      select(v: GraphVersion | null) {
        const id = v ? v.oid : null;
        s.selected = s.selected === id ? (v ? null : '') : id;
        if (v && s.selected === id && !(v.oid in s.files)) void tried('Couldn’t read the version', () => filesOf(v));
      },
    },
    dispose() {
      disposed = true;
      Array.from(overlays).forEach((close) => close());
    },
  };
}

export type Versions = ReturnType<typeof createVersions>;
