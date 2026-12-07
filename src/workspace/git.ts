/**
 * Local-only git for a project folder (isomorphic-git over the File System
 * Access adapter). No remotes: the repo is a normal `.git`, so the git CLI
 * or any git app can push it.
 *
 * Commits are manual ("Save version"). Merges never write conflict markers
 * into MJML: conflicts are found first (dry run) and resolved per file by
 * keeping one side.
 */
import './buffer';
import git from 'isomorphic-git';
import diff3Merge from 'diff3';
import { createGitFs, DirHandle, exists, joinPath, remove } from './fsa';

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

export function createRepo(root: DirHandle, dir: string, getAuthor: () => Author = () => DEFAULT_AUTHOR) {
  const normDir = joinPath(dir);
  const fs = createGitFs(root, {
    ignoreEntry: (p, name) => p === normDir && name === FALLBACK_GIT_DIR,
  });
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
      try {
        await git.init({ fs, dir, gitdir: primary, defaultBranch: DEFAULT_BRANCH });
        await fs.promises.stat(`${primary}/HEAD`);
        resolvedGitDir = primary;
      } catch {
        await remove(root, primary, true).catch(() => {});
        const fallback = joinPath(normDir, FALLBACK_GIT_DIR);
        await git.init({ fs, dir, gitdir: fallback, defaultBranch: DEFAULT_BRANCH });
        resolvedGitDir = fallback;
      }
      return repo.commitAll(message);
    },

    async status(): Promise<FileStatus[]> {
      const rows = await git.statusMatrix({ ...(await base()) });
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
    async commitAll(message: string, opts: { parents?: string[]; allowEmpty?: boolean } = {}) {
      const ctx = await base();
      const rows = await git.statusMatrix({ ...ctx });
      let changed = false;
      for (const [path, head, workdir, stage] of rows) {
        if (workdir === 0) {
          if (head || stage) {
            await git.remove({ ...ctx, filepath: String(path) });
            changed = true;
          }
        } else if (workdir !== head || stage !== workdir || !head) {
          await git.add({ ...ctx, filepath: String(path) });
          changed = true;
        }
      }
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
      const target = new Set(await repo.filesAt(oid));
      const current = await git.listFiles({ ...ctx, ref: 'HEAD' }).catch(() => [] as string[]);
      for (const path of current) {
        if (!target.has(path)) await fs.promises.unlink(`${dir}/${path}`).catch(() => {});
      }
      for (const path of Array.from(target)) {
        const { blob } = await git.readBlob({ ...ctx, oid, filepath: path });
        await fs.promises.writeFile(`${dir}/${path}`, blob);
      }
    },

    /** Throw away uncommitted changes (all, or some paths). */
    async discard(paths?: string[]) {
      const ctx = await base();
      const status = await repo.status();
      const targets = paths ? status.filter((s) => paths.includes(s.path)) : status;
      const added = targets.filter((s) => s.state === 'added').map((s) => s.path);
      for (const path of added) {
        await fs.promises.unlink(`${dir}/${path}`).catch(() => {});
        await git.remove({ ...ctx, filepath: path }).catch(() => {});
      }
      const rest = targets.filter((s) => s.state !== 'added').map((s) => s.path);
      if (rest.length) await git.checkout({ ...ctx, ref: await repo.currentBranch(), filepaths: rest, force: true });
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
      await git.checkout({ ...(await base()), ref: name });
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
      if (plan.fastForward) {
        await git.writeRef({ ...ctx, ref: `refs/heads/${ours}`, value: plan.theirsOid, force: true });
        await git.checkout({ ...ctx, ref: ours, force: true });
        return { fastForward: true, oid: plan.theirsOid };
      }
      for (const f of plan.files) {
        const bytes = f.conflict ? (choices[f.path] === 'theirs' ? f.theirs : f.ours) : f.result;
        if (bytes) await fs.promises.writeFile(`${dir}/${f.path}`, bytes);
        else await fs.promises.unlink(`${dir}/${f.path}`).catch(() => {});
      }
      const oid = await repo.commitAll(`Merge ${theirs} into ${ours}`, { parents: [plan.oursOid, plan.theirsOid] });
      return { oid };
    },
  };
  return repo;
}

export type Repo = ReturnType<typeof createRepo>;
