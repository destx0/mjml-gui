/**
 * Local-only git for a project folder. No remotes: the repo is a normal
 * `.git`, so the git CLI or any git app can push it.
 *
 * What it stands on is given to it (`RepoGround`): in the browser
 * isomorphic-git over the File System Access adapter; in the app's own server
 * (tools/daemon/git) Node's files, and the computer's Git where there is one.
 *
 * Commits are manual ("Save version"). Merges never write conflict markers
 * into files: conflicts are found first (dry run) and resolved per file by
 * keeping one side.
 */
import type Git from 'isomorphic-git';
import type { TreeEntry } from 'isomorphic-git';
import { lazy } from '../core/lazy';
import { mergeLines } from '../core/merge3';
import { createGitFs, DirHandle, exists, getDir, joinPath, remove, splitPath, writeFile } from './fsa';
import { FALLBACK_GIT_DIR, DEFAULT_AUTHOR, DEFAULT_BRANCH, type Version, type BranchRef, type Tracking, type GraphVersion, type CommitFileDiff, type FileState, type FileStatus, type MergeConflict, type RepoContext } from './gitTypes';

const loadGit = lazy(() => import('./gitLib'));
/**
 * What isomorphic-git read of a repository's packs and index, kept while it is
 * used: without it a repository with packed objects (any cloned one) reads the
 * whole pack again for every file. Thrown away half a minute after the last use.
 */
const caches = new WeakMap<object, { cache: object; timer: ReturnType<typeof setTimeout> }>();
const cacheOf = (owner: object) => {
  const had = caches.get(owner);
  if (had) clearTimeout(had.timer);
  const cache = had?.cache ?? {};
  const timer = setTimeout(() => caches.delete(owner), 30_000);
  (timer as { unref?: () => void }).unref?.();
  caches.set(owner, { cache, timer });
  return cache;
};
/** isomorphic-git, loaded on the first call: every function of it used here takes one object and returns a promise. */
export const isoGit = new Proxy({} as typeof Git, {
  get: (_target, name) => async (args: { fs: object }) => ((await loadGit()).default as any)[name]({ ...args, cache: cacheOf(args.fs) }),
});

const GIT_DIR = '.git';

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
  const parts = mergeLines(...([base, ours, theirs].map((s) => s.split('\n')) as [string[], string[], string[]]));
  return { clean: parts.every((p) => 'ok' in p), text: parts.flatMap((p) => ('ok' in p ? p.ok : p.ours)).join('\n') };
}

/** Git's own setting, as this file system adds it to the repository's when it is read (never on disk). */
const CRLF_CONFIG = '\n[core]\n\tautocrlf = true\n';
/** Windows line endings against a version without them say nothing: only the rest is compared. */
const likeBefore = (before: string | null, now: string | null) => (before !== null && now !== null && !before.includes('\r') ? now.replace(/\r\n/g, '\n') : now);

type GitFs = { promises: ReturnType<typeof createGitFs>['promises'] };

/** The files and the Git a repository works with. Paths are POSIX, from the top of the opened folder. */
export interface RepoGround {
  fs(opts: { ignoreEntry: (dir: string, name: string) => boolean }): GitFs;
  exists(path: string): Promise<'file' | 'directory' | null>;
  /** Nothing is there (a folder the browser may not look into is not that). */
  isFree(path: string): Promise<boolean>;
  write(path: string, data: string): Promise<void>;
  remove(path: string): Promise<void>;
  git: typeof Git;
  /** Git itself: it knows this computer's settings, line endings among them. */
  native?: boolean;
  /** Moves the branch to a later version and brings the files along; other local changes stay as they are. */
  forward?(at: { dir: string; gitdir: string }, oid: string): Promise<void>;
}

const browserGround = (root: DirHandle): RepoGround => ({
  fs: (opts) => createGitFs(root, opts),
  exists: (path) => exists(root, path),
  isFree: (path) =>
    getDir(root, path).then(
      () => false,
      (err) => err?.code === 'ENOENT',
    ),
  write: (path, data) => writeFile(root, path, data),
  remove: (path) => remove(root, path, true),
  git: isoGit,
});

/** The repository on this thread. The app asks for one in `git.ts`, which has it in a worker. */
export const openRepo = (root: DirHandle, dir: string, context: () => RepoContext) => openRepoOn(browserGround(root), dir, context);

export function openRepoOn(ground: RepoGround, dir: string, context: () => RepoContext) {
  const { git, exists } = ground;
  const scope = () => context().scope ?? {};
  const scoped = !!context().scope;
  const skips = (name: string) => scope().skipDir?.test(name) ?? false;
  const normDir = joinPath(dir);
  const isFallback = (p: string, name: string) => p === normDir && name === FALLBACK_GIT_DIR;
  const inGitDir = (p: string) => [GIT_DIR, FALLBACK_GIT_DIR].some((g) => `${p}/`.startsWith(`${joinPath(normDir, g)}/`));
  /**
   * Git for Windows checks files out with Windows line endings, told to by a
   * setting of the whole computer, which the browser can't read. Seen in the
   * files (see `status`), it is added to what the repository's own config says.
   */
  let crlf = false;
  const gitFs = (ignoreEntry: (p: string, name: string) => boolean) => {
    const { promises } = ground.fs({ ignoreEntry });
    const isConfig = (path: string) => joinPath(path) === joinPath(normDir, GIT_DIR, 'config');
    return {
      promises: {
        ...promises,
        async readFile(path: string, opts?: { encoding?: string } | string) {
          const data = await promises.readFile(path, opts);
          if (!crlf || !isConfig(path)) return data;
          return typeof data === 'string' ? data + CRLF_CONFIG : encoder.encode(decoder.decode(data) + CRLF_CONFIG);
        },
        writeFile: (path: string, data: string | Uint8Array) =>
          promises.writeFile(path, crlf && isConfig(path) ? (typeof data === 'string' ? data : decoder.decode(data)).replace(CRLF_CONFIG, '') : data),
      },
    };
  };
  /** Everything in the folder, for what Git itself writes (checkout). */
  const allFs = gitFs(isFallback);
  const fs = scoped ? gitFs((p, name) => isFallback(p, name) || (!inGitDir(p) && skips(name))) : allFs;
  const tracked = (path: string) => (scope().track?.test(path) ?? true) && !splitPath(path).slice(0, -1).some(skips);
  let resolvedGitDir: string | null = null;
  const gitDirPath = async (): Promise<string> => {
    if (resolvedGitDir) return resolvedGitDir;
    if ((await exists(joinPath(normDir, FALLBACK_GIT_DIR))) === 'directory') {
      return (resolvedGitDir = joinPath(normDir, FALLBACK_GIT_DIR));
    }
    // A `.git` file only points at a repository elsewhere (a worktree, a submodule): the browser can't follow it.
    if ((await exists(joinPath(normDir, GIT_DIR))) === 'directory') {
      return (resolvedGitDir = joinPath(normDir, GIT_DIR));
    }
    return joinPath(normDir, GIT_DIR);
  };
  const base = async () => ({ fs, dir, gitdir: await gitDirPath() });
  /** A file of a version goes in the folder. Never one Git itself would read: a version can name any path. */
  const placeOf = (path: string) => {
    if (splitPath(path).some((p) => p === '..' || /^(\.git|git~\d+)[. ]*$/i.test(p))) throw new Error(`That name isn’t allowed in a version: ${path}`);
    return `${dir}/${path}`;
  };
  const put = (path: string, bytes: Uint8Array) => fs.promises.writeFile(placeOf(path), bytes);
  const drop = async (path: string) => void (await fs.promises.unlink(placeOf(path)).catch(() => {}));
  /** Who saves: Settings' name, else the repository's own, else mahMail. */
  const author = async () => {
    const a = context().author;
    const own = async (key: 'name' | 'email') => String((await git.getConfig({ ...(await base()), path: `user.${key}` }).catch(() => '')) || '');
    return { name: a.name || (await own('name')) || DEFAULT_AUTHOR.name, email: a.email || (await own('email')) || DEFAULT_AUTHOR.email };
  };

  /** The id of a file at a commit, without reading it (`null`: not in it). */
  const idAt = async (oid: string, path: string): Promise<string | null> => {
    const at = path.lastIndexOf('/');
    try {
      const { tree } = await git.readTree({ ...(await base()), oid, ...(at > 0 ? { filepath: path.slice(0, at) } : {}) });
      return tree.find((e) => e.path === path.slice(at + 1) && e.type === 'blob')?.oid ?? null;
    } catch {
      return null;
    }
  };

  const blobAt = async (oid: string, filepath: string): Promise<Uint8Array | null> => {
    try {
      return (await git.readBlob({ ...(await base()), oid, filepath })).blob;
    } catch {
      return null;
    }
  };

  /** What is not the same in two commits: folders that are aren't looked into. */
  const changedPaths = async (from: string | null, to: string): Promise<string[]> => {
    const ctx = await base();
    const out: string[] = [];
    const treeOf = async (oid: string | null) => new Map(oid ? (await git.readTree({ ...ctx, oid }).catch(() => ({ tree: [] as TreeEntry[] }))).tree.map((e) => [e.path, e]) : []);
    const walk = async (a: string | null, b: string | null, at: string): Promise<void> => {
      if (a === b) return;
      const [was, now] = await Promise.all([treeOf(a), treeOf(b)]);
      for (const name of new Set([...was.keys(), ...now.keys()])) {
        const [x, y] = [was.get(name), now.get(name)];
        if (x?.oid === y?.oid) continue;
        const tree = (e: typeof x) => (e?.type === 'tree' ? e.oid : null);
        if (tree(x) || tree(y)) await walk(tree(x), tree(y), `${at}${name}/`);
        if (x?.type === 'blob' || y?.type === 'blob') out.push(at + name);
      }
    };
    await walk(from, to, '');
    return out.sort();
  };

  const matrix = async (ctx: { fs: typeof fs; dir: string; gitdir: string }) => (await git.statusMatrix({ ...ctx })).filter(([path]) => tracked(String(path)));

  /** Changed files that have Windows line endings only here: `core.autocrlf` is on for this computer. */
  const looksCrlf = async (paths: string[]) => {
    const head = paths.length ? await repo.head() : null;
    if (!head || ground.native || (await gitDirPath()).endsWith(`/${FALLBACK_GIT_DIR}`)) return false;
    if ((await git.getConfig({ ...(await base()), path: 'core.autocrlf' }).catch(() => 'no')) !== undefined) return false;
    for (const path of paths.slice(0, 12)) {
      const was = await blobAt(head, path);
      const now = (await fs.promises.readFile(`${dir}/${path}`).catch(() => null)) as Uint8Array | null;
      const [before, after] = [was && asText(was), now && asText(now)];
      if (!before || !after || before.includes('\r') || !after.includes('\r\n')) continue;
      if (!/(^|[^\r])\n/.test(after)) return true;
    }
    return false;
  };

  /** A checkout sees every file: one outside the scope mustn't look deleted. */
  const checkoutCtx = async () => {
    const ctx = await base();
    return { ...ctx, fs: ctx.gitdir.endsWith(`/${GIT_DIR}`) ? allFs : fs };
  };

  /** Changes in files outside the scope that going to `oid` would overwrite: refused, by name. */
  const keepOthers = async (oid: string) => {
    if (!scoped) return;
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
          return (await fs.promises.stat(ctx.gitdir)).isDirectory();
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
      const free = await ground.isFree(primary);
      try {
        if (!free && !(await exists(primary))) throw new Error('blocked');
        await git.init({ fs, dir, gitdir: primary, defaultBranch: DEFAULT_BRANCH });
        await fs.promises.stat(`${primary}/HEAD`);
        resolvedGitDir = primary;
      } catch {
        if (free) await ground.remove(primary).catch(() => {});
        const fallback = joinPath(normDir, FALLBACK_GIT_DIR);
        await git.init({ fs, dir, gitdir: fallback, defaultBranch: DEFAULT_BRANCH });
        // A real Git repository around it leaves this folder out.
        await ground.write(`${fallback}/.gitignore`, '*\n').catch(() => {});
        resolvedGitDir = fallback;
      }
      return repo.commitAll(message);
    },

    async status(): Promise<FileStatus[]> {
      let rows = await matrix(await base());
      if (!crlf && (await looksCrlf(rows.filter(([, head, workdir]) => head === 1 && workdir === 2).map(([path]) => String(path))))) {
        crlf = true;
        rows = await matrix(await base());
      }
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

    /** The folder's `.git` is a file: its repository is in another folder (a worktree, a submodule). */
    async isElsewhere() {
      return (await exists(joinPath(normDir, GIT_DIR))) === 'file';
    },

    /** Stage everything (or `only` some files) and commit. Returns the new commit id (null: nothing to commit). */
    async commitAll(message: string, opts: { parents?: string[]; allowEmpty?: boolean; also?: string[]; only?: string[] } = {}) {
      const ctx = await base();
      const rows = await matrix(ctx);
      let changed = false;
      // Files outside the scope that a merge wrote.
      for (const path of (opts.also ?? []).filter((p) => !tracked(p))) {
        if (await exists(`${dir}/${path}`)) await git.add({ ...ctx, filepath: path });
        else await git.remove({ ...ctx, filepath: path });
      }
      const adds: string[] = [];
      const chosen = opts.only && new Set(opts.only);
      for (const [path, head, workdir, stage] of rows) {
        if (chosen && !chosen.has(String(path))) {
          // Staged by Git elsewhere, but not chosen here: it waits for its own version.
          if (stage !== head) await git.resetIndex({ ...ctx, filepath: String(path) });
        } else if (workdir === 0) {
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
      return git.commit({ ...ctx, message: message.trim() || 'Update', author: await author(), ...(opts.parents ? { parent: opts.parents } : {}) });
    },

    /** The versions of the current branch that changed a file, newest first. */
    async fileLog(path: string, depth = 400): Promise<Version[]> {
      const log = await repo.log('HEAD', depth);
      const here = new Set(log.map((v) => v.oid));
      const ids = new Map<string, Promise<string | null>>();
      const id = (oid: string) => ids.get(oid) ?? (ids.set(oid, idAt(oid, path)), ids.get(oid)!);
      const out: Version[] = [];
      for (const v of log) {
        const now = await id(v.oid);
        // Older than what is read: not known.
        if (v.parents.some((p) => !here.has(p))) continue;
        const before = await Promise.all(v.parents.map(id));
        // A merge that took one side as it was changed nothing itself.
        if (before.length ? before.every((b) => b !== now) : now !== null) out.push(v);
      }
      return out;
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

    /** The servers' branches (`origin/main`), as of the last push or fetch. */
    async remoteRefs(): Promise<BranchRef[]> {
      const ctx = await base();
      const out: BranchRef[] = [];
      for (const { remote } of await git.listRemotes({ ...ctx }).catch(() => [])) {
        for (const name of await git.listBranches({ ...ctx, remote }).catch(() => [] as string[])) {
          if (name === 'HEAD') continue;
          const oid = await git.resolveRef({ ...ctx, ref: `refs/remotes/${remote}/${name}` }).catch(() => null);
          if (oid) out.push({ name: `${remote}/${name}`, oid, current: false, remote: true });
        }
      }
      return out;
    },

    /** How far the branch is from its server's copy (`null`: it has none). Nothing is fetched. */
    async tracking(): Promise<Tracking | null> {
      const ctx = await base();
      const branch = await git.currentBranch({ ...ctx, fullname: false }).catch(() => null);
      if (!branch) return null;
      const config = async (key: string) => String((await git.getConfig({ ...ctx, path: `branch.${branch}.${key}` }).catch(() => '')) || '');
      const remote = (await config('remote')) || 'origin';
      const name = `${remote}/${((await config('merge')) || branch).replace(/^refs\/heads\//, '')}`;
      const theirs = await git.resolveRef({ ...ctx, ref: `refs/remotes/${name}` }).catch(() => null);
      if (!theirs) return null;
      if (theirs === (await repo.head())) return { name, ahead: 0, behind: 0 };
      const depth = 500;
      const [a, b] = await Promise.all([repo.log('HEAD', depth), repo.log(theirs, depth)]);
      const missing = (from: Version[], other: Version[]) => {
        const has = new Set(other.map((v) => v.oid));
        // Past what was read of the other one nothing is known.
        const since = other.length < depth ? 0 : Math.min(...other.map((v) => v.timestamp));
        return from.filter((v) => !has.has(v.oid) && v.timestamp >= since).length;
      };
      return { name, ahead: missing(a, b), behind: missing(b, a) };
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
      const [branches, remotes, headOid] = await Promise.all([repo.branchRefs(), repo.remoteRefs(), repo.head()]);
      // The server's copy of a branch says something only where it is another version.
      const elsewhere = remotes.filter((r) => !branches.some((b) => b.oid === r.oid && r.name.endsWith(`/${b.name}`)));
      const byOid = new Map<string, Version>();
      const refsToWalk = new Set<string>([...branches.map((b) => b.name), ...elsewhere.map((r) => r.oid)]);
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
      [...branches, ...elsewhere].forEach((b) => {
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
      const paths = await changedPaths(fromOid, toOid);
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
        out.push({ path: c.path, state: c.state, before: binary ? null : before, after: binary ? null : likeBefore(before, after), binary });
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
        const after = likeBefore(before, d.after);
        if (!binary && before === after) continue;
        out.push({ path: d.path, state: !was ? 'added' : gone ? 'deleted' : 'modified', before: binary ? null : before, after: binary ? null : after, binary });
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
     * version keeps it). Files added since that version are removed. `only`:
     * just these files.
     */
    async restore(oid: string, only?: string[]) {
      const ctx = await base();
      if (only) {
        for (const path of only) {
          const was = await blobAt(oid, path);
          if (was) await put(path, was);
          else await drop(path);
        }
        return;
      }
      const target = new Set((await repo.filesAt(oid)).filter(tracked));
      const current = (await git.listFiles({ ...ctx, ref: 'HEAD' }).catch(() => [] as string[])).filter(tracked);
      for (const path of current) {
        if (!target.has(path)) await drop(path);
      }
      for (const path of Array.from(target)) {
        const { blob } = await git.readBlob({ ...ctx, oid, filepath: path });
        await put(path, blob);
      }
    },

    /** Holds on to files as they are now; the result puts them back. */
    async keepFiles(paths: string[]): Promise<() => Promise<void>> {
      const before = await Promise.all(paths.map(async (path) => ({ path, bytes: (await fs.promises.readFile(`${dir}/${path}`).catch(() => null)) as Uint8Array | null })));
      return async () => {
        for (const { path, bytes } of before) {
          if (bytes) await put(path, bytes);
          else await drop(path);
        }
      };
    },

    /** Throw away uncommitted changes (all, or some paths). Returns the way back: the files as they were. */
    async discard(paths?: string[]): Promise<() => Promise<void>> {
      const ctx = await base();
      const status = await repo.status();
      const targets = paths ? status.filter((s) => paths.includes(s.path)) : status;
      const putBack = await repo.keepFiles(targets.map((t) => t.path));
      const added = targets.filter((s) => s.state === 'added').map((s) => s.path);
      for (const path of added) {
        await drop(path);
        await git.remove({ ...ctx, filepath: path }).catch(() => {});
      }
      const rest = targets.filter((s) => s.state !== 'added').map((s) => s.path);
      if (rest.length) await git.checkout({ ...ctx, filepaths: rest, force: true });
      return putBack;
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
      if (plan.fastForward && ground.forward) {
        await ground.forward({ dir, gitdir: ctx.gitdir }, plan.theirsOid);
        return { fastForward: true, oid: plan.theirsOid };
      }
      if (plan.fastForward) {
        await git.writeRef({ ...ctx, ref: `refs/heads/${ours}`, value: plan.theirsOid, force: true });
        await git.checkout({ ...(await checkoutCtx()), ref: ours, force: true });
        return { fastForward: true, oid: plan.theirsOid };
      }
      for (const f of plan.files) {
        const bytes = f.conflict ? (choices[f.path] === 'theirs' ? f.theirs : f.ours) : f.result;
        if (bytes) await put(f.path, bytes);
        else await drop(f.path);
      }
      const oid = await repo.commitAll(`Merge ${theirs} into ${ours}`, { parents: [plan.oursOid, plan.theirsOid], also: plan.files.map((f) => f.path) });
      return { oid };
    },
  };
  return repo;
}

export type LocalRepo = ReturnType<typeof openRepo>;
