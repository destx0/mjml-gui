/**
 * Local-only git for a project folder (isomorphic-git over the File System
 * Access adapter). No remotes: the repo is a normal `.git`, so the git CLI
 * or any git app can push it.
 *
 * Commits are manual ("Save version"). Merges never write conflict markers
 * into files: conflicts are found first (dry run) and resolved per file by
 * keeping one side.
 */
import type Git from 'isomorphic-git';
import diff3Merge from 'diff3';
import { lazy } from '../core/lazy';
import { createGitFs, DirHandle, exists, getDir, joinPath, remove, splitPath, writeFile } from './fsa';

const loadGit = lazy(() => import('./gitLib'));
/** isomorphic-git, loaded on the first call: every function of it used here takes one object and returns a promise. */
const git = new Proxy({} as typeof Git, {
  get: (_target, name) => async (args: unknown) => ((await loadGit()).default as any)[name](args),
});

const GIT_DIR = '.git';
/** Fallback git metadata folder when the browser's FSA blocklist rejects `.git`. */
export const FALLBACK_GIT_DIR = '.mahmail-history';

export interface Author {
  name: string;
  email: string;
}

export const DEFAULT_AUTHOR: Author = { name: 'mahMail', email: 'mahmail@localhost' };
export const DEFAULT_BRANCH = 'main';

export interface Version {
  oid: string;
  message: string;
  author: string;
  timestamp: number; // ms
  parents: string[];
}

export interface BranchRef {
  name: string;
  oid: string;
  current: boolean;
}

export interface GraphVersion extends Version {
  /** Local branch tips pointing at this commit. */
  refs: BranchRef[];
}

export interface CommitFileDiff {
  path: string;
  state: 'added' | 'modified' | 'deleted';
  before: string | null;
  after: string | null;
  binary: boolean;
}

export type FileState = 'added' | 'modified' | 'deleted' | 'unmodified';

export interface FileStatus {
  path: string;
  state: FileState;
}

export interface MergeConflict {
  path: string;
  ours: string;
  theirs: string;
}

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const strict = new TextDecoder('utf-8', { fatal: true });

interface MergeFile {
  path: string;
  conflict: boolean;
  /** Merged content (`null`: deleted). */
  result: Uint8Array | null;
  ours: Uint8Array | null;
  theirs: Uint8Array | null;
}

const sameBytes = (a: Uint8Array | null, b: Uint8Array | null) => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

/** Text content, or `null` for binary files (images…). */
const asText = (bytes: Uint8Array) => {
  if (bytes.includes(0)) return null;
  try {
    return strict.decode(bytes);
  } catch {
    return null;
  }
};

/** Three-way merge of text; `conflict` when both sides changed the same lines. */
export function mergeText(base: string, ours: string, theirs: string): { clean: boolean; text: string } {
  const split = (s: string) => s.split('\n');
  const chunks = diff3Merge(split(ours), split(base), split(theirs)) as any[];
  let clean = true;
  const lines: string[] = [];
  chunks.forEach((chunk) => {
    if (chunk.ok) lines.push(...chunk.ok);
    else {
      clean = false;
      lines.push(...chunk.conflict.a);
    }
  });
  return { clean, text: lines.join('\n') };
}

/** What of a folder is versioned; without it, everything (a project). */
export interface RepoScope {
  /** Folders neither read nor versioned (node_modules, build output…). */
  skipDir?: (name: string) => boolean;
  /** Files that are versioned. */
  track?: (path: string) => boolean;
}

export function createRepo(root: DirHandle, dir: string, getAuthor: () => Author = () => DEFAULT_AUTHOR, scope: RepoScope = {}) {
  const normDir = joinPath(dir);
  const isFallback = (p: string, name: string) => p === normDir && name === FALLBACK_GIT_DIR;
  const inGitDir = (p: string) => [GIT_DIR, FALLBACK_GIT_DIR].some((g) => `${p}/`.startsWith(`${joinPath(normDir, g)}/`));
  /** Everything in the folder, for what Git itself writes (checkout). */
  const allFs = createGitFs(root, { ignoreEntry: isFallback });
  const fs = scope.skipDir ? createGitFs(root, { ignoreEntry: (p, name) => isFallback(p, name) || (!inGitDir(p) && scope.skipDir!(name)) }) : allFs;
  const tracked = (path: string) => (!scope.track || scope.track(path)) && (!scope.skipDir || !splitPath(path).slice(0, -1).some(scope.skipDir));
  let resolvedGitDir: string | null = null;
  const gitDirPath = async (): Promise<string> => {
    if (resolvedGitDir) return resolvedGitDir;
    if ((await exists(root, joinPath(normDir, FALLBACK_GIT_DIR))) === 'directory') {
      return (resolvedGitDir = joinPath(normDir, FALLBACK_GIT_DIR));
    }
    if ((await exists(root, joinPath(normDir, GIT_DIR))) === 'directory') {
      return (resolvedGitDir = joinPath(normDir, GIT_DIR));
    }
    return joinPath(normDir, GIT_DIR);
  };
  const base = async () => ({ fs, dir, gitdir: await gitDirPath() });
  const author = () => {
    const a = getAuthor();
    return { name: a.name || DEFAULT_AUTHOR.name, email: a.email || DEFAULT_AUTHOR.email };
  };

  const blobAt = async (oid: string, filepath: string): Promise<Uint8Array | null> => {
    try {
      return (await git.readBlob({ ...(await base()), oid, filepath })).blob;
    } catch {
      return null;
    }
  };

  const matrix = async (ctx: { fs: typeof fs; dir: string; gitdir: string }) => (await git.statusMatrix({ ...ctx })).filter(([path]) => tracked(String(path)));

  /** A checkout sees every file: one outside the scope mustn't look deleted. */
  const checkoutCtx = async () => {
    const ctx = await base();
    return { ...ctx, fs: ctx.gitdir.endsWith(`/${GIT_DIR}`) ? allFs : fs };
  };

  /** Changes in files outside the scope that going to `oid` would overwrite: refused, by name. */
  const keepOthers = async (oid: string) => {
    if (!scope.track && !scope.skipDir) return;
    const ctx = await checkoutCtx();
    const head = await repo.head();
    const lost: string[] = [];
    for (const [path, inHead, workdir] of await git.statusMatrix({ ...ctx })) {
      const file = String(path);
      if (!inHead || workdir === 1 || tracked(file)) continue;
      if (!sameBytes(head ? await blobAt(head, file) : null, await blobAt(oid, file))) lost.push(file);
    }
    if (lost.length) throw Object.assign(new Error(`${lost.slice(0, 3).join(', ')}${lost.length > 3 ? '…' : ''} changed too, and isn’t versioned here: commit it with Git first.`), { code: 'EDIRTY' });
  };

  /**
   * What merging `theirs` into the current branch does, per file (nothing is
   * written). `null`: already merged.
   */
  const mergePlan = async (theirs: string) => {
    const ctx = await base();
    const oursOid = await git.resolveRef({ ...ctx, ref: await repo.currentBranch() });
    const theirsOid = await git.resolveRef({ ...ctx, ref: theirs });
    const [baseOid] = await git.findMergeBase({ ...ctx, oids: [oursOid, theirsOid] });
    if (baseOid === theirsOid) return null;
    const plan = { oursOid, theirsOid, fastForward: baseOid === oursOid, files: [] as MergeFile[], conflicts: [] as MergeConflict[] };
    if (plan.fastForward) return plan;
    const paths = new Set([...(baseOid ? await repo.filesAt(baseOid) : []), ...(await repo.filesAt(oursOid)), ...(await repo.filesAt(theirsOid))]);
    for (const path of Array.from(paths).sort()) {
      const [b, o, t] = await Promise.all([baseOid ? blobAt(baseOid, path) : null, blobAt(oursOid, path), blobAt(theirsOid, path)]);
      if (sameBytes(o, t) || sameBytes(t, b)) continue; // ours already right
      if (sameBytes(o, b)) {
        plan.files.push({ path, conflict: false, result: t, ours: o, theirs: t });
        continue;
      }
      const [bt, ot, tt] = [b ? asText(b) : '', o && asText(o), t && asText(t)];
      if (bt != null && ot != null && tt != null) {
        const merged = mergeText(bt, ot, tt);
        if (merged.clean) {
          plan.files.push({ path, conflict: false, result: encoder.encode(merged.text), ours: o, theirs: t });
          continue;
        }
      }
      plan.files.push({ path, conflict: true, result: null, ours: o, theirs: t });
      const show = (x: Uint8Array | null, text: string | null | undefined) => (x == null ? '' : text ?? '(binary file)');
      plan.conflicts.push({ path, ours: show(o, ot), theirs: show(t, tt) });
    }
    return plan;
  };

  const repo = {
    dir,

    async isRepo() {
      const ctx = await base();
      try {
        await git.resolveRef({ ...ctx, ref: 'HEAD' });
        return true;
      } catch {
        try {
          await fs.promises.stat(ctx.gitdir);
          return true;
        } catch {
          return false;
        }
      }
    },

    async init(message = 'Create project') {
      // Try real `.git` first (works on OPFS and non-blocking browsers).
      // Chromium's File System Access API blocks `.git` on local disk folders,
      // so fall back to `.mahmail-history` inside the project.
      const primary = joinPath(normDir, GIT_DIR);
      // A `.git` that is there but can't be read is somebody's repository: never touched.
      const free = await getDir(root, primary).then(
        () => false,
        (err) => err?.code === 'ENOENT',
      );
      try {
        if (!free && !(await exists(root, primary))) throw new Error('blocked');
        await git.init({ fs, dir, gitdir: primary, defaultBranch: DEFAULT_BRANCH });
        await fs.promises.stat(`${primary}/HEAD`);
        resolvedGitDir = primary;
      } catch {
        if (free) await remove(root, primary, true).catch(() => {});
        const fallback = joinPath(normDir, FALLBACK_GIT_DIR);
        await git.init({ fs, dir, gitdir: fallback, defaultBranch: DEFAULT_BRANCH });
        // A real Git repository around it leaves this folder out.
        await writeFile(root, `${fallback}/.gitignore`, '*\n').catch(() => {});
        resolvedGitDir = fallback;
      }
      return repo.commitAll(message);
    },

    async status(): Promise<FileStatus[]> {
      const rows = await matrix(await base());
      return rows
        .map(([path, head, workdir, stage]) => {
          let state: FileState = 'unmodified';
          if (head === 0 && workdir === 2) state = 'added';
          else if (head === 1 && workdir === 0) state = 'deleted';
          else if (workdir === 2 || stage !== 1) state = 'modified';
          return { path: String(path), state };
        })
        .filter((f) => f.state !== 'unmodified');
    },

    async isDirty() {
      return (await repo.status()).length > 0;
    },

    /** Stage everything and commit. Returns the new commit id (null: nothing to commit). */
    async commitAll(message: string, opts: { parents?: string[]; allowEmpty?: boolean; also?: string[] } = {}) {
      const ctx = await base();
      const rows = await matrix(ctx);
      let changed = false;
      // Files outside the scope that a merge wrote.
      for (const path of (opts.also ?? []).filter((p) => !tracked(p))) {
        if (await exists(root, `${dir}/${path}`)) await git.add({ ...ctx, filepath: path });
        else await git.remove({ ...ctx, filepath: path });
      }
      const adds: string[] = [];
      for (const [path, head, workdir, stage] of rows) {
        if (workdir === 0) {
          if (head || stage) {
            await git.remove({ ...ctx, filepath: String(path) });
            changed = true;
          }
        } else if (workdir !== head || stage !== workdir || !head) {
          adds.push(String(path));
          changed = true;
        }
      }
      // Together: the index is written once per call, not once per file (slow in a synced folder).
      for (let i = 0; i < adds.length; i += 24) await git.add({ ...ctx, filepath: adds.slice(i, i + 24), parallel: true });
      let hasHead = true;
      try {
        await git.resolveRef({ ...ctx, ref: 'HEAD' });
      } catch {
        hasHead = false;
      }
      if (!changed && hasHead && !opts.allowEmpty && !opts.parents) return null;
      return git.commit({ ...ctx, message: message.trim() || 'Update', author: author(), ...(opts.parents ? { parent: opts.parents } : {}) });
    },

    async log(ref = 'HEAD', depth = 200): Promise<Version[]> {
      try {
        const entries = await git.log({ ...(await base()), ref, depth });
        return entries.map((e) => ({
          oid: e.oid,
          message: e.commit.message.trim(),
          author: e.commit.author.name,
          timestamp: e.commit.author.timestamp * 1000,
          parents: e.commit.parent,
        }));
      } catch {
        return [];
      }
    },

    /** All local branches with their tip commit OIDs. */
    async branchRefs(): Promise<BranchRef[]> {
      const ctx = await base();
      const [names, cur] = await Promise.all([
        git.listBranches({ ...ctx }).catch(() => [] as string[]),
        git.currentBranch({ ...ctx, fullname: false }).catch(() => null),
      ]);
      const out: BranchRef[] = [];
      for (const name of names) {
        try {
          const oid = await git.resolveRef({ ...ctx, ref: name });
          out.push({ name, oid, current: name === cur });
        } catch {
          // unborn or dangling branch
        }
      }
      return out.sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name));
    },

    /**
     * Multi-branch commit DAG in topological + reverse-chronological order
     * (every child appears above its parents, ties broken by newest timestamp).
     */
    async graphLog(depth = 200): Promise<{ commits: GraphVersion[]; branches: BranchRef[]; headOid: string | null }> {
      const ctx = await base();
      const [branches, headOid] = await Promise.all([repo.branchRefs(), repo.head()]);
      const byOid = new Map<string, Version>();
      const refsToWalk = new Set<string>(branches.map((b) => b.name));
      if (headOid) refsToWalk.add('HEAD');
      for (const ref of Array.from(refsToWalk)) {
        const entries = await repo.log(ref, depth);
        for (const v of entries) {
          if (!byOid.has(v.oid)) byOid.set(v.oid, v);
        }
      }
      // Kahn's topological sort with a priority order favoring newest timestamps
      // (and keeping HEAD's first-parent line near the top).
      const inDegree = new Map<string, number>();
      byOid.forEach((_, oid) => inDegree.set(oid, 0));
      byOid.forEach((v) => {
        for (const p of v.parents) {
          if (inDegree.has(p)) inDegree.set(p, (inDegree.get(p) || 0) + 1);
        }
      });
      const ready: Version[] = [];
      inDegree.forEach((deg, oid) => {
        if (deg === 0) ready.push(byOid.get(oid)!);
      });
      const refsByOid = new Map<string, BranchRef[]>();
      branches.forEach((b) => {
        const list = refsByOid.get(b.oid) || (refsByOid.set(b.oid, []), refsByOid.get(b.oid)!);
        list.push(b);
      });
      const ordered: GraphVersion[] = [];
      const cmpReady = (a: Version, b: Version) => {
        if (a.oid === headOid && b.oid !== headOid) return -1;
        if (b.oid === headOid && a.oid !== headOid) return 1;
        return b.timestamp - a.timestamp || a.oid.localeCompare(b.oid);
      };
      while (ready.length) {
        ready.sort(cmpReady);
        const next = ready.shift()!;
        ordered.push({ ...next, refs: refsByOid.get(next.oid) || [] });
        for (const p of next.parents) {
          if (!inDegree.has(p)) continue;
          const deg = (inDegree.get(p) || 1) - 1;
          inDegree.set(p, deg);
          if (deg === 0) ready.push(byOid.get(p)!);
        }
      }
      // Guard against cycles/truncated graphs by appending any unvisited commits.
      if (ordered.length < byOid.size) {
        const seen = new Set(ordered.map((c) => c.oid));
        Array.from(byOid.values())
          .filter((v) => !seen.has(v.oid))
          .sort((a, b) => b.timestamp - a.timestamp)
          .forEach((v) => ordered.push({ ...v, refs: refsByOid.get(v.oid) || [] }));
      }
      void ctx;
      return { commits: ordered, branches, headOid };
    },

    /** File-level diffs between two commits (`fromOid = null` diffs a root commit against empty). */
    async diffCommits(fromOid: string | null, toOid: string): Promise<CommitFileDiff[]> {
      const [fromFiles, toFiles] = await Promise.all([
        fromOid ? repo.filesAt(fromOid).catch(() => [] as string[]) : Promise.resolve([] as string[]),
        repo.filesAt(toOid).catch(() => [] as string[]),
      ]);
      const paths = Array.from(new Set([...fromFiles, ...toFiles])).sort();
      const out: CommitFileDiff[] = [];
      for (const path of paths) {
        const [a, b] = await Promise.all([fromOid ? blobAt(fromOid, path) : Promise.resolve(null), blobAt(toOid, path)]);
        if (sameBytes(a, b)) continue;
        const state: CommitFileDiff['state'] = a == null ? 'added' : b == null ? 'deleted' : 'modified';
        const before = a ? asText(a) : null;
        const after = b ? asText(b) : null;
        const binary = (a != null && before == null) || (b != null && after == null);
        out.push({ path, state, before: binary ? null : before, after: binary ? null : after, binary });
      }
      return out;
    },

    /** File-level diffs between `HEAD` and the current working directory. */
    async workingDiff(): Promise<CommitFileDiff[]> {
      const [changes, headOid] = await Promise.all([repo.status(), repo.head()]);
      const out: CommitFileDiff[] = [];
      for (const c of changes) {
        if (c.state === 'unmodified') continue;
        const a = headOid && c.state !== 'added' ? await blobAt(headOid, c.path) : null;
        let b: Uint8Array | null = null;
        if (c.state !== 'deleted') {
          try {
            const raw = await fs.promises.readFile(`${dir}/${c.path}`);
            b = raw instanceof Uint8Array ? raw : encoder.encode(String(raw));
          } catch {
            b = null;
          }
        }
        const before = a ? asText(a) : null;
        const after = b ? asText(b) : null;
        const binary = (a != null && before == null) || (b != null && after == null);
        out.push({ path: c.path, state: c.state, before: binary ? null : before, after: binary ? null : after, binary });
      }
      return out;
    },

    /** File-level diffs between a version and the files as they are now. */
    async diffToNow(oid: string): Promise<CommitFileDiff[]> {
      const [head, working] = await Promise.all([repo.head(), repo.workingDiff()]);
      const changed = new Set(working.map((d) => d.path));
      const out = head ? (await repo.diffCommits(oid, head)).filter((d) => !changed.has(d.path)) : [];
      for (const d of working) {
        const was = await blobAt(oid, d.path);
        const before = was ? asText(was) : null;
        const gone = d.state === 'deleted';
        if (!was && gone) continue;
        const binary = d.binary || (!!was && before == null);
        if (!binary && before === d.after) continue;
        out.push({ path: d.path, state: !was ? 'added' : gone ? 'deleted' : 'modified', before: binary ? null : before, after: binary ? null : d.after, binary });
      }
      return out.sort((a, b) => a.path.localeCompare(b.path));
    },

    /** The history is kept in mahMail's own folder: the browser can't use `.git` here. */
    async isPrivate() {
      return (await gitDirPath()).endsWith(`/${FALLBACK_GIT_DIR}`);
    },

    async head() {
      try {
        return await git.resolveRef({ ...(await base()), ref: 'HEAD' });
      } catch {
        return null;
      }
    },

    /** File content at a commit (`null` when the file isn't in it). */
    async readAt(oid: string, filepath: string): Promise<string | null> {
      try {
        const { blob } = await git.readBlob({ ...(await base()), oid, filepath });
        return decoder.decode(blob);
      } catch {
        return null;
      }
    },

    async filesAt(oid: string) {
      return git.listFiles({ ...(await base()), ref: oid });
    },

    /**
     * Put a version's files back in the working folder (uncommitted — Save
     * version keeps it). Files added since that version are removed.
     */
    async restore(oid: string) {
      const ctx = await base();
      const target = new Set((await repo.filesAt(oid)).filter(tracked));
      const current = (await git.listFiles({ ...ctx, ref: 'HEAD' }).catch(() => [] as string[])).filter(tracked);
      for (const path of current) {
        if (!target.has(path)) await fs.promises.unlink(`${dir}/${path}`).catch(() => {});
      }
      for (const path of Array.from(target)) {
        const { blob } = await git.readBlob({ ...ctx, oid, filepath: path });
        await fs.promises.writeFile(`${dir}/${path}`, blob);
      }
    },

    /** Throw away uncommitted changes (all, or some paths). Returns the way back: the files as they were. */
    async discard(paths?: string[]): Promise<() => Promise<void>> {
      const ctx = await base();
      const status = await repo.status();
      const targets = paths ? status.filter((s) => paths.includes(s.path)) : status;
      const before = await Promise.all(targets.map(async ({ path }) => ({ path, bytes: (await fs.promises.readFile(`${dir}/${path}`).catch(() => null)) as Uint8Array | null })));
      const added = targets.filter((s) => s.state === 'added').map((s) => s.path);
      for (const path of added) {
        await fs.promises.unlink(`${dir}/${path}`).catch(() => {});
        await git.remove({ ...ctx, filepath: path }).catch(() => {});
      }
      const rest = targets.filter((s) => s.state !== 'added').map((s) => s.path);
      if (rest.length) await git.checkout({ ...ctx, ref: await repo.currentBranch(), filepaths: rest, force: true });
      return async () => {
        for (const { path, bytes } of before) {
          if (bytes) await fs.promises.writeFile(`${dir}/${path}`, bytes);
          else await fs.promises.unlink(`${dir}/${path}`).catch(() => {});
        }
      };
    },

    /* ---------------- branches ---------------- */

    async currentBranch() {
      return (await git.currentBranch({ ...(await base()), fullname: false })) || DEFAULT_BRANCH;
    },

    async branches() {
      return git.listBranches({ ...(await base()) });
    },

    /** New branch from the current commit, switched to. */
    async createBranch(name: string) {
      await git.branch({ ...(await base()), ref: name, checkout: true });
    },

    /** Switch branch. Refuses with uncommitted changes (they'd be lost). */
    async switchBranch(name: string) {
      if (await repo.isDirty()) throw Object.assign(new Error('Save or discard your changes before switching branches.'), { code: 'EDIRTY' });
      const ctx = await checkoutCtx();
      await keepOthers(await git.resolveRef({ ...ctx, ref: name }));
      await git.checkout({ ...ctx, ref: name });
    },

    async deleteBranch(name: string) {
      if (name === (await repo.currentBranch())) throw new Error("Can't delete the branch you're on.");
      await git.deleteBranch({ ...(await base()), ref: name });
    },

    async renameBranch(from: string, to: string) {
      await git.renameBranch({ ...(await base()), oldref: from, ref: to, checkout: from === (await repo.currentBranch()) });
    },

    /** Files both branches changed in incompatible ways (nothing is written). */
    async mergeConflicts(theirs: string): Promise<MergeConflict[]> {
      const plan = await mergePlan(theirs);
      return plan ? plan.conflicts : [];
    },

    /**
     * Merge `theirs` into the current branch. Conflicting files keep the side
     * chosen in `choices` (default: ours); a side that deleted the file keeps
     * it deleted. Binary files are never merged line by line. Updates the
     * working folder and commits with both parents.
     */
    async merge(theirs: string, choices: Record<string, 'ours' | 'theirs'> = {}) {
      if (await repo.isDirty()) throw Object.assign(new Error('Save or discard your changes before merging.'), { code: 'EDIRTY' });
      const ctx = await base();
      const ours = await repo.currentBranch();
      const plan = await mergePlan(theirs);
      if (!plan) return { alreadyMerged: true };
      await keepOthers(plan.theirsOid);
      if (plan.fastForward) {
        await git.writeRef({ ...ctx, ref: `refs/heads/${ours}`, value: plan.theirsOid, force: true });
        await git.checkout({ ...(await checkoutCtx()), ref: ours, force: true });
        return { fastForward: true, oid: plan.theirsOid };
      }
      for (const f of plan.files) {
        const bytes = f.conflict ? (choices[f.path] === 'theirs' ? f.theirs : f.ours) : f.result;
        if (bytes) await fs.promises.writeFile(`${dir}/${f.path}`, bytes);
        else await fs.promises.unlink(`${dir}/${f.path}`).catch(() => {});
      }
      const oid = await repo.commitAll(`Merge ${theirs} into ${ours}`, { parents: [plan.oursOid, plan.theirsOid], also: plan.files.map((f) => f.path) });
      return { oid };
    },
  };
  return repo;
}

export type Repo = ReturnType<typeof createRepo>;
