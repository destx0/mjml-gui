'use strict';

/**
 * Git for the folders that are open: the calls of src/workspace/gitRepo.ts,
 * by name, answered in a worker thread. There the computer's own Git does the
 * work when it is installed; otherwise isomorphic-git, packed in engine.cjs
 * (tools/build-git-engine.mjs).
 *
 * What may be asked is listed here, with what its arguments may be: names of
 * branches and versions never start with `-`, paths stay in the project and
 * out of `.git`.
 */
const path = require('node:path');
const { HttpError } = require('../http.js');
const { isGitDir, partsOf } = require('../vfs.js');
const { createPool } = require('../workers.js');

/** How long what was thrown away can be taken back. */
const BACK_MS = 10 * 60000;

const bad = (what) => new HttpError(400, 'EARGS', what);
const ref = (v) => {
  if (typeof v !== 'string' || !v || v.length > 250 || /^[-/.]|[\0-\x20\x7f~^:?*[\\]|\.\.|@\{|\/\/|\.lock$|[/.]$/.test(v) || v === '@') throw bad('That isn’t a name for a branch or version');
  return v;
};
const file = (v) => {
  const parts = partsOf(v);
  if (!parts.length || parts.some(isGitDir)) throw bad('That isn’t a file of the project');
  return parts.join('/');
};
const files = (v) => {
  if (!Array.isArray(v) || v.length > 20000) throw bad('A list of files');
  return v.map(file);
};
const text = (v) => {
  if (typeof v !== 'string' || v.length > 100000) throw bad('A text');
  return v;
};
const count = (v) => {
  if (!Number.isInteger(v) || v < 1 || v > 5000) throw bad('A number');
  return v;
};
/** May be left out. */
const or = (kind) => (v) => (v === undefined || v === null ? undefined : kind(v));
const nullOr = (kind) => (v) => (v === undefined || v === null ? null : kind(v));
const commitOptions = (v) => ({ allowEmpty: v.allowEmpty === true, ...(v.only ? { only: files(v.only) } : {}) });
const choices = (v) => Object.fromEntries(Object.entries(v).map(([p, side]) => [file(p), side === 'theirs' ? 'theirs' : 'ours']));

const LOOKS = {
  isRepo: [], status: [], isDirty: [], isElsewhere: [], isPrivate: [], head: [], currentBranch: [], branches: [], branchRefs: [], remoteRefs: [], tracking: [], workingDiff: [],
  fileLog: [file, or(count)],
  log: [or(ref), or(count)],
  graphLog: [or(count)],
  diffCommits: [nullOr(ref), ref],
  diffToNow: [ref],
  readAt: [ref, file],
  filesAt: [ref],
  mergeConflicts: [ref],
};
const CHANGES = {
  init: [or(text)],
  commitAll: [text, or(commitOptions)],
  restore: [ref, or(files)],
  keepFiles: [files],
  discard: [or(files)],
  createBranch: [ref],
  switchBranch: [ref],
  deleteBranch: [ref],
  renameBranch: [ref, ref],
  merge: [ref, or(choices)],
};

const pattern = (v) => {
  if (v === undefined || v === null) return undefined;
  if (typeof v.source !== 'string' || v.source.length > 5000) throw bad('A pattern');
  return new RegExp(v.source, /^[imsu]*$/.test(v.flags || '') ? v.flags : '');
};
const name = (v) => (typeof v === 'string' ? v.replace(/[\0-\x1f<>]/g, ' ').trim().slice(0, 200) : '');

function createGitService({ log, builtin } = {}) {
  const pool = createPool(path.join(__dirname, 'worker.js'), { workerData: { builtin } });
  /** number given to the page → { worker, back, ws } */
  const backs = new Map();
  let nextBack = 0;

  return {
    /** What a page asks for, checked. */
    parse(b) {
      if (b.back !== undefined) return { back: b.back, forget: b.forget === true, looks: false };
      const looks = Object.hasOwn(LOOKS, b.method);
      const kinds = looks ? LOOKS[b.method] : Object.hasOwn(CHANGES, b.method) ? CHANGES[b.method] : null;
      if (!kinds) throw new HttpError(404, 'ENOENT', 'No such call');
      const given = Array.isArray(b.args) ? b.args : [];
      const dir = partsOf(b.dir ?? '');
      if (dir.some(isGitDir)) throw bad('Not a project');
      const c = b.context || {};
      const scope = c.scope ? { track: pattern(c.scope.track), skipDir: pattern(c.scope.skipDir) } : undefined;
      return { method: b.method, looks, dir: dir.length ? `/${dir.join('/')}` : '', args: kinds.map((kind, i) => kind(given[i])), context: { author: { name: name(c.author?.name), email: name(c.author?.email) }, ...(scope ? { scope } : {}) } };
    },
    /** `adopts`: a history of mahMail's own may get its real name, `.git`. Resolves with JSON. */
    async call(ws, c, adopts) {
      try {
        if (c.back !== undefined) {
          const held = backs.get(c.back);
          if (!held || held.ws !== ws.id) throw Object.assign(new Error('What was there before is no longer known'), { code: 'EGONE' });
          if (c.forget) backs.delete(c.back);
          return (await pool.run(held.key, { type: c.forget ? 'forget' : 'back', back: held.back, root: ws.path, dir: held.dir }, { worker: held.worker })).value;
        }
        const key = `${ws.id}:${c.dir}`;
        const { value, keep, worker } = await pool.run(key, { type: 'call', root: ws.path, dir: c.dir, method: c.method, args: c.args, context: c.context, adopts });
        if (!keep) return value;
        pool.keep(worker, BACK_MS);
        backs.set(++nextBack, { worker, back: value, ws: ws.id, key, dir: c.dir });
        if (backs.size > 40) backs.delete(backs.keys().next().value);
        return JSON.stringify({ back: nextBack });
      } catch (err) {
        if (err.code === 'EWORKER' && log) log(`[daemon] git: ${err.message}`);
        throw new HttpError(err.code === 'NotFoundError' ? 404 : 409, err.code || 'EGIT', err.message);
      }
    },
    get workers() {
      return pool.size;
    },
    close: () => pool.close(),
  };
}

module.exports = { createGitService };
