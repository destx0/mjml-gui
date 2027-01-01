'use strict';

/**
 * A few worker threads for work that would hold this process up: none until
 * there is some, one as a rule, a second only while the first is busy, and
 * none again a while after the last of it.
 */
const { Worker } = require('node:worker_threads');

const IDLE_MS = 75000;
const LONGEST_MS = 5 * 60000;

/** @param file the worker's script; it gets `{ id, ...job }` and answers `{ id, value }` or `{ id, error }` */
function createPool(file, { most = 2, idleMs = IDLE_MS, longestMs = LONGEST_MS, workerData } = {}) {
  const all = new Set();
  let nextId = 0;
  let closed = false;

  function begin() {
    const w = { thread: new Worker(file, { workerData, resourceLimits: { maxOldGenerationSizeMb: 512 } }), jobs: new Map(), keys: new Set(), timer: null, keepUntil: 0 };
    const gone = (why) => {
      if (!all.delete(w)) return;
      clearTimeout(w.timer);
      for (const job of w.jobs.values()) {
        clearTimeout(job.timer);
        job.reject(Object.assign(new Error(why), { code: 'EWORKER' }));
      }
      w.jobs.clear();
      void w.thread.terminate();
    };
    w.gone = gone;
    w.thread.on('message', (msg) => {
      const job = w.jobs.get(msg.id);
      if (!job) return;
      w.jobs.delete(msg.id);
      clearTimeout(job.timer);
      msg.error ? job.reject(Object.assign(new Error(msg.error.message), { code: msg.error.code })) : job.resolve({ value: msg.value, keep: msg.keep, worker: w });
      rest(w);
    });
    w.thread.on('error', (err) => gone(err.message));
    w.thread.on('exit', () => gone('It stopped'));
    // The server's end doesn't wait for it.
    w.thread.unref();
    all.add(w);
    return w;
  }
  const rest = (w) => {
    clearTimeout(w.timer);
    if (w.jobs.size) return;
    w.timer = setTimeout(() => w.gone('It rests'), Math.max(idleMs, w.keepUntil - Date.now()));
    w.timer.unref();
  };
  /** What a worker knows of `key` already stays useful: the same one again. */
  const choose = (key) => {
    const has = [...all].find((w) => w.keys.has(key));
    if (has) return has;
    const free = [...all].sort((a, b) => a.jobs.size - b.jobs.size)[0];
    return free && (!free.jobs.size || all.size >= most) ? free : begin();
  };

  return {
    /** `worker`: the one that must do it (gone: refused). `keepMs`: what it makes is asked for again within this time. */
    run(key, job, { worker } = {}) {
      if (closed || (worker && !all.has(worker))) return Promise.reject(Object.assign(new Error('It is no longer known'), { code: 'EGONE' }));
      const w = worker ?? choose(key);
      w.keys.add(key);
      clearTimeout(w.timer);
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        w.jobs.set(id, { resolve, reject, timer: setTimeout(() => w.gone('It took too long'), longestMs).unref() });
        w.thread.postMessage({ id, ...job });
      });
    },
    keep: (w, ms) => {
      w.keepUntil = Math.max(w.keepUntil, Date.now() + ms);
      rest(w);
    },
    get size() {
      return all.size;
    },
    async close() {
      closed = true;
      for (const w of [...all]) w.gone('The server stops');
    },
  };
}

module.exports = { createPool };
