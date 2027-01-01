'use strict';

/** Where a repository's calls are answered (see ./index.js): the app's own Git code, over Node's files. */
const fs = require('node:fs/promises');
const path = require('node:path');
const { parentPort, workerData } = require('node:worker_threads');
const { isoGit, openRepoOn } = require('./engine.cjs');
const { patiently } = require('../write.js');
const { isInside } = require('../vfs.js');
const { createCli } = require('./cli.js');
const { createFiles } = require('./files.js');
const { findGit } = require('./find.js');

const PRIVATE = '.mahmail-history';
const MOST_REPOS = 12;
const repos = new Map();
const backs = new Map();
let nextBack = 0;
const cli = workerData?.builtin ? Promise.resolve(null) : findGit().catch(() => null);

/** A repository of another program's around it: a `.git` of its own inside would change what that one sees. */
async function isInRepo(dir) {
  for (let at = path.dirname(dir); ; at = path.dirname(at)) {
    if (await fs.lstat(path.join(at, '.git')).then(() => true, () => false)) return true;
    if (at === path.dirname(at)) return false;
  }
}

/** Browsers keep the history in a folder of mahMail's own, `.git` being closed to them. Here it can have its real name. */
async function adopt(files, dir) {
  const [own, real] = await Promise.all([files.where(`${dir}/${PRIVATE}`), files.where(`${dir}/.git`)]);
  const there = (file) => fs.lstat(file).catch(() => null);
  if (!(await there(own))?.isDirectory() || (await there(real)) || (await isInRepo(path.dirname(own)))) return;
  await patiently(() => fs.rename(own, real));
  await fs.rm(path.join(real, '.gitignore'), { force: true });
}

async function make(root, dir, held) {
  const files = createFiles(root);
  const ground = { ...files, git: isoGit };
  const exe = await cli;
  if (exe) {
    // Its folder is in this one: a `.git` that leads elsewhere isn't followed.
    const real = await fs.realpath(await files.where(`${dir}/.git`)).catch(() => null);
    if (!real || (isInside(root, real) && (await fs.stat(real)).isDirectory())) {
      const git = createCli(exe, files.where);
      Object.assign(ground, { git, native: true, forward: git.forward });
    }
  }
  return openRepoOn(ground, dir, () => held.context);
}

async function open({ root, dir, context, adopts }) {
  const key = `${root}\n${dir}`;
  let held = repos.get(key);
  repos.delete(key);
  held ??= { context, adopted: false };
  repos.set(key, held);
  if (repos.size > MOST_REPOS) repos.delete(repos.keys().next().value);
  held.context = context;
  if (adopts && !held.adopted) {
    held.adopted = true;
    await adopt(createFiles(root), dir);
    held.repo = null;
  }
  return (held.repo ??= await make(root, dir, held));
}

const jobs = {
  async call(job) {
    const repo = await open(job);
    const value = await repo[job.method](...job.args);
    if (typeof value !== 'function') return { value: JSON.stringify({ value: value ?? null }) };
    backs.set(++nextBack, value);
    return { value: nextBack, keep: true };
  },
  async back({ back }) {
    const run = backs.get(back);
    if (!run) throw Object.assign(new Error('What was there before is no longer known'), { code: 'EGONE' });
    await run();
    return { value: '{"value":null}' };
  },
  async forget({ back }) {
    backs.delete(back);
    return { value: '{"value":null}' };
  },
};

/** One at a time for each repository: Git's index takes one writer. */
const turns = new Map();
parentPort.on('message', (job) => {
  const key = `${job.root}\n${job.dir}`;
  const turn = (turns.get(key) || Promise.resolve()).then(() => jobs[job.type](job)).then(
    (done) => parentPort.postMessage({ id: job.id, ...done }),
    (err) => parentPort.postMessage({ id: job.id, error: { message: String(err?.message || err), code: typeof err?.code === 'string' ? err.code : undefined } }),
  );
  turns.set(key, turn);
  void turn.then(() => turns.get(key) === turn && turns.delete(key));
});
