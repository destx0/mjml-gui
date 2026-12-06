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
import { createGitFs, DirHandle } from './fsa';

export interface Author {
  name: string;
  email: string;
}

export const DEFAULT_AUTHOR: Author = { name: 'MJML Studio', email: 'studio@localhost' };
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
  const fs = createGitFs(root);
  const base = { fs, dir };
  const author = () => {
    const a = getAuthor();
    return { name: a.name || DEFAULT_AUTHOR.name, email: a.email || DEFAULT_AUTHOR.email };
  };

  const repo = {
    dir,

    async isRepo() {
      try {
        await git.resolveRef({ ...base, ref: 'HEAD' });
        return true;
      } catch {
        try {
          await fs.promises.stat(`${dir}/.git`);
          return true;
        } catch {
          return false;
        }
      }
    },

    async init(message = 'Create project') {
      await git.init({ ...base, defaultBranch: DEFAULT_BRANCH });
      return repo.commitAll(message);
    },

    async status(): Promise<FileStatus[]> {
      const rows = await git.statusMatrix({ ...base });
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
      const rows = await git.statusMatrix({ ...base });
      let changed = false;
      for (const [path, head, workdir, stage] of rows) {
        if (workdir === 0) {
          if (head || stage) {
            await git.remove({ ...base, filepath: String(path) });
            changed = true;
          }
        } else if (workdir !== head || stage !== workdir || !head) {
          await git.add({ ...base, filepath: String(path) });
          changed = true;
        }
      }
      let hasHead = true;
      try {
        await git.resolveRef({ ...base, ref: 'HEAD' });
      } catch {
        hasHead = false;
      }
      if (!changed && hasHead && !opts.allowEmpty && !opts.parents) return null;
      return git.commit({ ...base, message: message.trim() || 'Update', author: author(), ...(opts.parents ? { parent: opts.parents } : {}) });
    },

    async log(ref = 'HEAD', depth = 200): Promise<Version[]> {
      try {
        const entries = await git.log({ ...base, ref, depth });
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
        return await git.resolveRef({ ...base, ref: 'HEAD' });
      } catch {
        return null;
      }
    },

    /** File content at a commit (`null` when the file isn't in it). */
    async readAt(oid: string, filepath: string): Promise<string | null> {
      try {
        const { blob } = await git.readBlob({ ...base, oid, filepath });
        return decoder.decode(blob);
      } catch {
        return null;
      }
    },

    async filesAt(oid: string) {
      return git.listFiles({ ...base, ref: oid });
    },

    /**
     * Put a version's files back in the working folder (uncommitted — Save
     * version keeps it). Files added since that version are removed.
     */
    async restore(oid: string) {
      const target = new Set(await repo.filesAt(oid));
      const current = await git.listFiles({ ...base, ref: 'HEAD' }).catch(() => [] as string[]);
      for (const path of current) {
        if (!target.has(path)) await fs.promises.unlink(`${dir}/${path}`).catch(() => {});
      }
      for (const path of Array.from(target)) {
        const { blob } = await git.readBlob({ ...base, oid, filepath: path });
        await fs.promises.writeFile(`${dir}/${path}`, blob);
      }
    },

    /** Throw away uncommitted changes (all, or some paths). */
    async discard(paths?: string[]) {
      const status = await repo.status();
      const targets = paths ? status.filter((s) => paths.includes(s.path)) : status;
      const added = targets.filter((s) => s.state === 'added').map((s) => s.path);
      for (const path of added) {
        await fs.promises.unlink(`${dir}/${path}`).catch(() => {});
        await git.remove({ ...base, filepath: path }).catch(() => {});
      }
      const rest = targets.filter((s) => s.state !== 'added').map((s) => s.path);
      if (rest.length) await git.checkout({ ...base, ref: await repo.currentBranch(), filepaths: rest, force: true });
    },

    /* ---------------- branches ---------------- */

    async currentBranch() {
      return (await git.currentBranch({ ...base, fullname: false })) || DEFAULT_BRANCH;
    },

    async branches() {
      return git.listBranches({ ...base });
    },

    /** New branch from the current commit, switched to. */
    async createBranch(name: string) {
      await git.branch({ ...base, ref: name, checkout: true });
    },

    /** Switch branch. Refuses with uncommitted changes (they'd be lost). */
    async switchBranch(name: string) {
      if (await repo.isDirty()) throw Object.assign(new Error('Save or discard your changes before switching branches.'), { code: 'EDIRTY' });
      await git.checkout({ ...base, ref: name });
    },

    async deleteBranch(name: string) {
      if (name === (await repo.currentBranch())) throw new Error("Can't delete the branch you're on.");
      await git.deleteBranch({ ...base, ref: name });
    },

    async renameBranch(from: string, to: string) {
      await git.renameBranch({ ...base, oldref: from, ref: to, checkout: from === (await repo.currentBranch()) });
    },

    /** Files both branches changed in incompatible ways (nothing is written). */
    async mergeConflicts(theirs: string): Promise<MergeConflict[]> {
      const oursOid = await git.resolveRef({ ...base, ref: await repo.currentBranch() });
      const theirsOid = await git.resolveRef({ ...base, ref: theirs });
      const [baseOid] = await git.findMergeBase({ ...base, oids: [oursOid, theirsOid] });
      if (!baseOid || baseOid === theirsOid || baseOid === oursOid) return []; // up to date / fast-forward
      const files = new Set([...(await repo.filesAt(oursOid)), ...(await repo.filesAt(theirsOid))]);
      const conflicts: MergeConflict[] = [];
      for (const path of Array.from(files).sort()) {
        const [b, o, t] = await Promise.all([repo.readAt(baseOid, path), repo.readAt(oursOid, path), repo.readAt(theirsOid, path)]);
        if (o === t || t === b || o === b) continue; // one side unchanged
        if (o === null || t === null || !mergeText(b ?? '', o, t).clean) conflicts.push({ path, ours: o ?? '', theirs: t ?? '' });
      }
      return conflicts;
    },

    /**
     * Merge `theirs` into the current branch. Conflicting files keep the side
     * chosen in `choices` (default: ours). Updates the working folder.
     */
    async merge(theirs: string, choices: Record<string, 'ours' | 'theirs'> = {}) {
      if (await repo.isDirty()) throw Object.assign(new Error('Save or discard your changes before merging.'), { code: 'EDIRTY' });
      const ours = await repo.currentBranch();
      // The merge driver only gets a basename: match conflicts by content.
      const conflicts = await repo.mergeConflicts(theirs);
      const result = await git.merge({
        ...base,
        ours,
        theirs,
        author: author(),
        message: `Merge ${theirs} into ${ours}`,
        mergeDriver: ({ contents, path }) => {
          const [b, o, t] = contents;
          const merged = mergeText(b, o, t);
          if (merged.clean) return { cleanMerge: true, mergedText: merged.text };
          const conflict = conflicts.find((c) => c.ours === o && c.theirs === t && (c.path === path || c.path.endsWith(`/${path}`)));
          return { cleanMerge: true, mergedText: conflict && choices[conflict.path] === 'theirs' ? t : o };
        },
      });
      await git.checkout({ ...base, ref: ours, force: true });
      return result;
    },
  };
  return repo;
}

export type Repo = ReturnType<typeof createRepo>;
