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
import { VersionsState } from './state.svelte';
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
    const { all } = s;
    const [graph, own] = await Promise.all([
      all
        ? r.graphLog()
        : Promise.all([r.log(), r.branchRefs(), r.head()]).then(([log, refs, headOid]) => ({ commits: log.map((v): GraphVersion => ({ ...v, refs: refs.filter((b) => b.oid === v.oid) })), headOid })),
      r.isPrivate(),
    ]);
    if (at !== seq || disposed) return;
    s.commits = graph.commits;
    s.head = graph.headOid;
    s.own = own;
    s.loaded = true;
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
    }
    if (now?.key !== was?.key || now?.branch !== was?.branch) stale = true;
    if (stale && now && host.graphShown()) void load();
  }

  /** The graph came on screen. */
  const showGraph = () => void load();

  async function moved(opts: { files?: boolean; committed?: boolean } = {}) {
    stale = true;
    if (opts.files) await host.reload();
    await host.refresh();
    if (host.graphShown()) await load();
    if (opts.committed) host.committed?.();
  }

  async function filesOf(v: GraphVersion): Promise<CommitFileDiff[]> {
    const have = s.files[v.oid];
    if (have) return have;
    const r = repo();
    if (!r) return [];
    s.files = { ...s.files, [v.oid]: null };
    try {
      const diffs = await r.diffCommits(v.parents[0] ?? null, v.oid);
      if (r === repo()) s.files = { ...s.files, [v.oid]: diffs };
      return diffs;
    } catch (err) {
      const { [v.oid]: _, ...rest } = s.files;
      s.files = rest;
      throw err;
    }
  }

  /* ---------------- saving, discarding, restoring ---------------- */
  async function commit(message: string) {
    const r = repo();
    if (!r || s.saving) return false;
    s.saving = true;
    try {
      await host.flush();
      if (!(await r.status()).length) return toast('No changes since the last version.'), false;
      await r.commitAll(message.trim() || host.suggest());
      if (s.message.trim() === message.trim()) s.message = '';
      toast('Version saved', { kind: 'done' });
      await moved({ committed: true });
      return true;
    } catch (err) {
      fail('Couldn’t save the version', err);
      return false;
    } finally {
      s.saving = false;
    }
  }

  let asking = false;
  /** Save version from anywhere: asks for a description (Settings), one dialog at a time. */
  async function saveVersion() {
    const r = repo();
    if (!r || asking) return false;
    asking = true;
    try {
      await host.flush();
      const status = await r.status();
      if (!status.length) return toast('No changes since the last version.'), false;
      const suggested = s.message.trim() || host.suggest();
      if (!pref('versionAsk')) return await commit(suggested);
      const list = el('ul', { class: `${W}-changes` });
      status.forEach((f) => list.append(el('li', {}, el('span', { class: `${W}-dot ${W}-dot-${f.state}` }), el('span', {}, f.path), el('span', { class: `${W}-change-kind` }, f.state))));
      const input = el('input', { class: `${W}-input`, placeholder: 'What changed?', 'aria-label': 'Description', value: suggested });
      const body = el('div', { class: `${W}-form` }, el('label', { class: `${W}-label` }, 'Description'), input, el('label', { class: `${W}-label` }, `${status.length} changed file${status.length === 1 ? '' : 's'}`), list);
      if ((await dialog({ title: 'Save version', body, buttons: [{ label: 'Cancel', value: '' }, { label: 'Save version', value: 'ok', primary: true }] })) !== 'ok') return false;
      return await commit(input.value.trim() || suggested);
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

  /* ---------------- full-screen diffs and previews ---------------- */
  const overlay = (mount: (close: () => void) => { destroy: () => void }) => {
    const close = () => {
      overlays.delete(close);
      mounted.destroy();
    };
    overlays.add(close);
    const mounted = mount(close);
  };
  const openDiff = (view: Omit<DiffView, 'isVisual'>) => overlay((close) => mountComponent(DiffOverlay, { view: { ...view, isVisual: host.isVisual }, close }, document.body));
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
        pair: pair(v.parents[0] ?? null, v.parents[0] ? `Before (${short(v.parents[0])})` : 'Before', v.oid, `${v.message} (${short(v.oid)})`),
      });
    });

  const openCompare = (v: GraphVersion) =>
    tried('Couldn’t compare the versions', async () => {
      const r = repo();
      if (!r) return;
      await host.flush();
      openDiff({
        title: `“${v.message}” and now`,
        sub: `${short(v.oid)} · ${ago(v.timestamp)}`,
        diffs: await r.diffToNow(v.oid),
        path: host.currentPath(),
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

  const branches = createBranches({ host, repo, saveVersion, moved });
  changed();

  return {
    state: s,
    changed,
    showGraph,
    /** The repository or its files were changed from elsewhere. */
    moved,
    branches,
    actions: {
      commit: () => commit(s.message),
      saveVersion,
      discard,
      restore,
      openWorkingDiff,
      openCommitDiff,
      openCompare,
      openPreview,
      open: (path: string) => tried(`Couldn’t open ${leaf(path)}`, async () => ((await host.open(path)) === false ? openWorkingDiff(path) : undefined)),
      setAll(all: boolean) {
        if (s.all === all) return;
        s.all = all;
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
