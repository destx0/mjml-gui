'use strict';

/**
 * The computer's own Git, with the calls of isomorphic-git that
 * src/workspace/gitRepo.ts uses. Faster in big repositories, and it follows
 * this computer's settings (line endings, LFS).
 *
 * What a folder brings along is not to be run just because it was opened:
 * no hooks, no fsmonitor, no signing, and no filter commands of the
 * repository's own config (Git LFS's excepted).
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

const SAFE = ['core.fsmonitor=false', 'core.hooksPath=/dev/null', 'commit.gpgSign=false', 'log.showSignature=false', 'submodule.recurse=false', 'core.quotePath=false', 'gc.auto=0', 'maintenance.auto=false', 'i18n.logOutputEncoding=UTF-8', 'i18n.commitEncoding=UTF-8'].flatMap((c) => ['-c', c]);
const LFS = /^git[- ]lfs (clean|smudge|filter-process)( --skip)?( (-- )?%f)?$/;
const MOST_BYTES = 512 * 1048576;
const SLOW_MS = 120000;
/** Refs are asked for once for everything one look at the repository needs. */
const REFS_MS = 400;
/** A command line: Windows takes 32,767 characters. */
const LINE = 24000;

class GitError extends Error {
  constructor(message, code = 'EGIT') {
    super(message);
    this.code = code;
  }
}

const ENV = (() => {
  const env = { LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
  for (const [k, v] of Object.entries(process.env)) if (!/^(GIT_|LC_ALL$|LANG)/i.test(k)) env[k] = v;
  return env;
})();

/** Runs it to its end; what it says, as bytes. */
function run(exe, args, { cwd, input, env } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { cwd, env: { ...ENV, ...env }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    let size = 0;
    let said = '';
    let why = '';
    const stop = (reason) => ((why = reason), child.kill('SIGKILL'));
    const timer = setTimeout(() => stop('Git took too long'), SLOW_MS);
    child.stdout.on('data', (b) => ((size += b.length) > MOST_BYTES ? stop('That is too much for one answer') : out.push(b)));
    child.stderr.on('data', (b) => said.length < 20000 && (said += b));
    child.on('error', (err) => (clearTimeout(timer), reject(new GitError(`Git didn’t start: ${err.message}`, 'ENOGIT'))));
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && !why) return resolve(Buffer.concat(out));
      reject(Object.assign(new GitError(why || said.replace(/^(fatal|error): /gm, '').trim().split('\n').slice(0, 6).join('\n') || `Git stopped (${code})`), { exit: code }));
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}

/** `git cat-file --batch`, kept for what is asked close together: one process for hundreds of files. */
function createReader(start) {
  let child = null;
  let waiting = [];
  let had = [];
  let size = 0;
  let idle = null;

  const end = (why) => {
    clearTimeout(idle);
    const left = waiting;
    waiting = [];
    had = [];
    size = 0;
    child = null;
    left.forEach((w) => w.reject(new GitError(why)));
  };
  const take = () => {
    while (waiting.length && size) {
      let all = had.length > 1 ? Buffer.concat(had) : had[0];
      had = [all];
      const nl = all.indexOf(10);
      if (nl < 0) return;
      const head = all.subarray(0, nl).toString();
      const m = /^([0-9a-f]{40,64}) (\w+) (\d+)$/.exec(head);
      const needs = m ? nl + 1 + Number(m[3]) + 1 : nl + 1;
      if (size < needs) {
        waiting[0].needs = needs;
        return;
      }
      const w = waiting.shift();
      m ? w.resolve({ oid: m[1], type: m[2], bytes: Buffer.from(all.subarray(nl + 1, needs - 1)) }) : w.reject(Object.assign(new GitError(`Not in this repository: ${w.what}`), { code: 'NotFoundError' }));
      all = all.subarray(needs);
      size -= needs;
      had = size ? [all] : [];
    }
    if (!waiting.length && child) {
      clearTimeout(idle);
      const mine = child;
      idle = setTimeout(() => mine.stdin.end(), 3000);
    }
  };
  return (what) =>
    new Promise((resolve, reject) => {
      if (/[\n\r]/.test(what)) return reject(new GitError('That name can’t be read'));
      clearTimeout(idle);
      if (!child || child.stdin.writableEnded) {
        const mine = start();
        child = mine;
        mine.stdout.on('data', (b) => {
          if (child !== mine) return;
          had.push(b);
          size += b.length;
          // A big one: put together once it is all there.
          if (size >= (waiting[0]?.needs ?? 0)) take();
        });
        mine.stderr.resume();
        mine.stdin.on('error', () => undefined);
        mine.on('error', (err) => child === mine && end(err.message));
        mine.on('close', () => child === mine && end('Git stopped'));
      }
      waiting.push({ what, resolve, reject });
      child.stdin.write(`${what}\n`);
    });
}

const list = (bytes) => bytes.toString('utf8').split('\0').filter(Boolean);

function parseTree(bytes, oidBytes) {
  const tree = [];
  for (let i = 0; i < bytes.length; ) {
    const sp = bytes.indexOf(32, i);
    const nul = bytes.indexOf(0, sp);
    const mode = bytes.toString('latin1', i, sp);
    tree.push({ mode: mode.padStart(6, '0'), path: bytes.toString('utf8', sp + 1, nul), oid: bytes.toString('hex', nul + 1, nul + 1 + oidBytes), type: mode === '40000' ? 'tree' : mode === '160000' ? 'commit' : 'blob' });
    i = nul + 1 + oidBytes;
  }
  return tree;
}

/** `git status --porcelain=v2` as rows of isomorphic-git's statusMatrix; only what differs. */
function parseStatus(bytes) {
  const rows = new Map();
  for (const line of list(bytes)) {
    if (line[0] === '?') {
      const file = line.slice(2);
      // Removed from the index only: the file is still there.
      rows.set(file, rows.has(file) ? [file, 1, 2, 0] : [file, 0, 2, 0]);
    } else if (line[0] === '1') {
      const [, xy] = line.split(' ', 2);
      const file = line.split(' ').slice(8).join(' ');
      const [x, y] = xy;
      const head = x === 'A' ? 0 : 1;
      if (y === 'D') rows.set(file, [file, head, 0, x === '.' ? 1 : 3]);
      else if (x === 'D') rows.set(file, [file, 1, 0, 0]);
      else rows.set(file, [file, head, 2, y === '.' ? 2 : x === '.' ? 1 : 3]);
    } else if (line[0] === 'u') {
      const file = line.split(' ').slice(10).join(' ');
      rows.set(file, [file, 1, 2, 3]);
    }
  }
  return [...rows.values()];
}

/** In a few goes, each with a command line that isn't too long. */
function* inLines(files) {
  let some = [];
  let long = 0;
  for (const f of files) {
    if (some.length && long + f.length > LINE) {
      yield some;
      some = [];
      long = 0;
    }
    some.push(f);
    long += f.length + 3;
  }
  if (some.length) yield some;
}

/**
 * @param exe Git's full path  @param where a path of the engine's → the disk's
 * Every call gets `dir` (the work tree) and `gitdir`, as the engine names them.
 */
function createCli(exe, where) {
  const readers = new Map();
  const logs = new Map();
  let refs = null;
  let base = null;

  async function place({ dir, gitdir }) {
    const key = `${gitdir}\n${dir}`;
    const [tree, git] = await Promise.all([where(dir), where(gitdir)]);
    const config = await fs.stat(path.join(git, 'config')).then((s) => `${s.mtimeMs}:${s.size}`, () => '');
    if (base?.key === key && base.config === config && base.until > Date.now()) return base.args;
    const args = [...SAFE, '--literal-pathspecs', `--git-dir=${git}`, `--work-tree=${tree}`];
    args.cwd = tree;
    args.push(...(await filtersOff(args, git)));
    base = { key, config, args, until: Date.now() + 5000 };
    return args;
  }
  /** Commands the repository's own config would have run on its files: off, but for Git LFS's. */
  async function filtersOff(args, git) {
    const ask = (scope) => run(exe, [...args, 'config', scope, '--includes', '-z', '--get-regexp', '^filter\\..*\\.(clean|smudge|process)$'], { cwd: args.cwd }).catch(() => Buffer.alloc(0));
    const said = list(await ask('--local'));
    if (await fs.access(path.join(git, 'config.worktree')).then(() => true, () => false)) said.push(...list(await ask('--worktree')));
    const names = new Set();
    for (const entry of said) {
      const at = entry.indexOf('\n');
      if (at > 0 && !LFS.test(entry.slice(at + 1).trim())) names.add(entry.slice(0, at).replace(/\.[^.]*$/, ''));
    }
    if ([...names].some((n) => /[=\n]/.test(n))) throw new GitError('This repository’s config can’t be used safely', 'EUNSAFE');
    return [...names].flatMap((n) => ['-c', `${n}.clean=`, '-c', `${n}.smudge=`, '-c', `${n}.process=`, '-c', `${n}.required=false`]);
  }

  const git = async (at, args, opts) => {
    const first = await place(at);
    return run(exe, [...first, ...args], { cwd: first.cwd, ...opts });
  };
  const text = async (...a) => (await git(...a)).toString('utf8').trim();
  /** Something moved: what is remembered of refs isn't so any more. */
  const moving = async (...a) => {
    refs = null;
    try {
      return await git(...a);
    } finally {
      refs = null;
    }
  };

  const object = async (at, what) => {
    const first = await place(at);
    const key = first.join('\n');
    if (!readers.has(key)) {
      if (readers.size > 8) readers.clear();
      readers.set(key, createReader(() => spawn(exe, [...first, 'cat-file', '--batch'], { cwd: first.cwd, env: ENV, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })));
    }
    return readers.get(key)(what);
  };

  /** Every ref by its full name, and where HEAD is. */
  function look(at) {
    if (refs && refs.key === at.gitdir && refs.until > Date.now()) return refs.read;
    const read = (async () => {
      const [all, head] = await Promise.all([git(at, ['for-each-ref', '--format=%(objectname) %(*objectname) %(refname)']), where(at.gitdir).then((g) => fs.readFile(path.join(g, 'HEAD'), 'utf8'))]);
      const map = new Map();
      for (const line of all.toString('utf8').split('\n')) {
        const m = /^(\S+) (\S*) (.+)$/.exec(line);
        // A tag object: what it stands for.
        if (m) map.set(m[3], m[2] || m[1]);
      }
      let on = /^ref: (.+)$/m.exec(head)?.[1].trim();
      if (on === 'refs/heads/.invalid') on = (await text(at, ['symbolic-ref', '-q', 'HEAD']).catch(() => '')) || undefined;
      return { map, on, head: on ? map.get(on) : /^[0-9a-f]{40,64}$/m.exec(head)?.[0] };
    })();
    refs = { key: at.gitdir, until: Date.now() + REFS_MS, read };
    read.catch(() => (refs = null));
    return read;
  }

  async function resolveRef({ ref, ...at }) {
    if (/^[0-9a-f]{40}([0-9a-f]{24})?$/.test(ref)) return ref;
    const { map, head } = await look(at);
    const oid = ref === 'HEAD' ? head : [ref, `refs/${ref}`, `refs/heads/${ref}`, `refs/tags/${ref}`, `refs/remotes/${ref}`].map((n) => map.get(n)).find(Boolean);
    if (!oid) throw new GitError(`No such version or branch: ${ref}`, 'NotFoundError');
    return oid;
  }

  const person = (a) => ({ GIT_AUTHOR_NAME: a.name, GIT_AUTHOR_EMAIL: a.email, GIT_COMMITTER_NAME: a.name, GIT_COMMITTER_EMAIL: a.email });
  const stdinPaths = (files) => `${[].concat(files).join('\0')}\0`;

  return {
    resolveRef,
    readBlob: async ({ oid, filepath, ...at }) => {
      const o = await object(at, filepath === undefined ? oid : `${oid}:${filepath}`);
      if (o.type !== 'blob') throw new GitError('That is a folder');
      return { oid: o.oid, blob: o.bytes };
    },
    readTree: async ({ oid, filepath, ...at }) => {
      const o = await object(at, filepath ? `${oid}:${filepath}` : `${oid}^{tree}`);
      if (o.type !== 'tree') throw new GitError('That is a file');
      return { oid: o.oid, tree: parseTree(o.bytes, o.oid.length / 2) };
    },
    listFiles: async ({ ref, ...at }) => list(await git(at, ref ? ['ls-tree', '-r', '-z', '--name-only', '--full-tree', await resolveRef({ ...at, ref })] : ['ls-files', '-z'])),
    statusMatrix: async (at) => parseStatus(await git(at, ['status', '--porcelain=v2', '-z', '--no-renames', '--untracked-files=all', '--ignore-submodules=all'])),
    add: async ({ filepath, ...at }) => void (await git(at, ['update-index', '--add', '--remove', '-z', '--stdin'], { input: stdinPaths(filepath) })),
    remove: async ({ filepath, ...at }) => void (await git(at, ['update-index', '--force-remove', '-z', '--stdin'], { input: stdinPaths(filepath) })),
    resetIndex: async ({ filepath, ...at }) => void (await git(at, (await look(at)).head ? ['reset', '-q', 'HEAD', '--', filepath] : ['rm', '-q', '--cached', '--', filepath])),
    async commit({ message, author, parent, ...at }) {
      const { head, on } = await look(at);
      const tree = await text(at, ['write-tree']);
      const parents = parent ?? (head ? [head] : []);
      const oid = await text(at, ['commit-tree', tree, ...parents.flatMap((p) => ['-p', p]), '-F', '-'], { input: message.endsWith('\n') ? message : `${message}\n`, env: person(author) });
      // Only when the branch is still where it was: another Git may have committed meanwhile.
      await moving(at, ['update-ref', '-m', `commit: ${message.split('\n')[0]}`, on || 'HEAD', oid, head || '0'.repeat(oid.length)], { env: person(author) });
      return oid;
    },
    async log({ ref = 'HEAD', depth, ...at }) {
      const oid = await resolveRef({ ...at, ref });
      const key = `${at.gitdir}\n${oid}\n${depth}`;
      if (!logs.has(key)) {
        const out = list(await git(at, ['log', '-z', '--no-show-signature', '--no-color', '--encoding=UTF-8', '--format=%H%x01%P%x01%an%x01%ae%x01%at%x01%B', ...(depth ? [`--max-count=${depth}`] : []), oid, '--']));
        if (logs.size > 60) logs.clear();
        logs.set(key, out.map((line) => {
          const [id, parents, name, email, at_, ...body] = line.split('\x01');
          return { oid: id, commit: { message: body.join('\x01'), parent: parents.split(' ').filter(Boolean), author: { name, email, timestamp: Number(at_), timezoneOffset: 0 } } };
        }));
      }
      return logs.get(key);
    },
    listRemotes: async (at) => (await text(at, ['remote'])).split('\n').filter(Boolean).map((remote) => ({ remote, url: '' })),
    listBranches: async ({ remote, ...at }) => {
      const top = remote ? `refs/remotes/${remote}/` : 'refs/heads/';
      return [...(await look(at)).map.keys()].filter((n) => n.startsWith(top)).map((n) => n.slice(top.length));
    },
    getConfig: async ({ path: name, ...at }) => text(at, ['config', '--get', name]).catch((err) => (err.exit === 1 ? undefined : Promise.reject(err))),
    currentBranch: async (at) => (await look(at)).on?.replace(/^refs\/heads\//, ''),
    async branch({ ref, checkout, ...at }) {
      const { head } = await look(at);
      if (head) await moving(at, ['branch', '--no-track', ref]);
      if (checkout) await moving(at, ['symbolic-ref', 'HEAD', `refs/heads/${ref}`]);
    },
    deleteBranch: async ({ ref, ...at }) => void (await moving(at, ['branch', '-D', ref])),
    renameBranch: async ({ oldref, ref, ...at }) => void (await moving(at, ['branch', '-m', oldref, ref])),
    writeRef: async ({ ref, value, ...at }) => void (await moving(at, ['update-ref', ref, value])),
    async checkout({ ref, filepaths, force, ...at }) {
      if (filepaths) for (const some of inLines(filepaths)) await moving(at, ['checkout', '-q', '-f', 'HEAD', '--', ...some]);
      // The branch it is on already: its files as they are in it.
      else if (force && ref === (await look(at)).on?.replace(/^refs\/heads\//, '')) await moving(at, ['reset', '-q', '--hard', 'HEAD', '--']);
      else await moving(at, ['checkout', '-q', ...(force ? ['-f'] : []), ref, '--']);
    },
    forward: async (at, oid) => void (await moving(at, ['merge', '-q', '--ff-only', '--no-verify-signatures', oid])),
    findMergeBase: async ({ oids, ...at }) => (await text(at, ['merge-base', '--all', ...oids]).catch((err) => (err.exit === 1 ? '' : Promise.reject(err)))).split('\n').filter(Boolean),
    async init({ dir, gitdir, defaultBranch }) {
      const tree = await where(dir);
      refs = base = null;
      // Made as `.git`, whatever it is asked to be called elsewhere.
      if (path.basename(gitdir) !== '.git') throw new GitError('Only as .git');
      await run(exe, [...SAFE, 'init', '-q', '--template=', tree], { cwd: tree });
      const head = path.join(await where(gitdir), 'HEAD');
      // Its first branch: `--initial-branch` is newer than some Gits. One that has versions keeps its own.
      const { head: has, on } = await look({ dir, gitdir });
      if (!has && on && on !== `refs/heads/${defaultBranch}`) await fs.writeFile(head, `ref: refs/heads/${defaultBranch}\n`);
      refs = null;
    },
  };
}

module.exports = { createCli, parseStatus, parseTree };
