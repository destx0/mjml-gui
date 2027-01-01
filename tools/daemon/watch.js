'use strict';

/**
 * Tells when files of an opened folder change, whoever changed them. Changes
 * close together are told once: editors save in several steps (Windows ones
 * write beside the file, then swap), and Git touches many files.
 *
 * Windows and macOS watch a whole tree with one handle on its top, which
 * doesn't keep anything below it from being renamed or deleted. Linux has a
 * watch per folder, on those that count.
 */
const fs = require('node:fs');
const path = require('node:path');
const { TEMP } = require('./write.js');

const QUIET_MS = 120;
/** A long run of changes (a checkout) is told in between too. */
const LONGEST_MS = 600;
const MOST_PATHS = 300;
const MOST_DIRS = 4000;
const SKIP = new Set(['node_modules', '.hg', '.svn', '.cache', '.venv', '__pycache__']);
/** What of `.git` says that there is another commit, branch or index. */
const GIT_SIGNS = /^(HEAD|index|packed-refs|ORIG_HEAD|MERGE_HEAD|refs(\/.*)?)$/;
const TREE = process.platform === 'win32' || process.platform === 'darwin';

/** @param tell ({ paths, all, git }) => void: `paths` relative with `/`; `all` when too many to name; `git`: folders whose history moved. */
function watchFolder(root, tell) {
  const watchers = new Map();
  let closed = false;
  let quiet = null;
  let longest = null;
  let again = null;
  let paths = new Set();
  let git = new Set();
  let all = false;

  const flush = () => {
    clearTimeout(quiet);
    clearTimeout(longest);
    quiet = longest = null;
    const news = { paths: all ? [] : [...paths], all, git: [...git] };
    paths = new Set();
    git = new Set();
    all = false;
    if (!closed && (news.all || news.paths.length || news.git.length)) tell(news);
  };
  const soon = () => {
    clearTimeout(quiet);
    quiet = setTimeout(flush, QUIET_MS);
    longest ??= setTimeout(flush, LONGEST_MS);
  };

  const note = (rel) => {
    const parts = rel.split(path.sep).filter(Boolean);
    if (!parts.length || TEMP.test(rel)) return false;
    const g = parts.indexOf('.git');
    if (g >= 0) {
      const inside = parts.slice(g + 1).join('/');
      if (!inside.endsWith('.lock') && GIT_SIGNS.test(inside)) {
        git.add(parts.slice(0, g).join('/'));
        soon();
      }
      return false;
    }
    if (parts.some((p) => SKIP.has(p))) return false;
    if (paths.size >= MOST_PATHS) all = true;
    else paths.add(parts.join('/'));
    soon();
    return true;
  };

  const drop = (dir) => {
    watchers.get(dir)?.close();
    watchers.delete(dir);
  };
  /** The top went away (renamed, unplugged): looked for again now and then. */
  const lost = () => {
    [...watchers.keys()].forEach(drop);
    if (closed) return;
    clearTimeout(again);
    again = setTimeout(() => {
      start();
      if (watchers.size) {
        all = true;
        soon();
      }
    }, 3000);
    again.unref();
  };

  const watchTree = () => {
    const w = fs.watch(root, { recursive: true, persistent: false }, (_type, name) => {
      if (name) return void note(String(name));
      // More at once than the system could name.
      all = true;
      soon();
    });
    w.on('error', lost);
    watchers.set(root, w);
  };

  const watchDir = (dir) => {
    if (closed || watchers.has(dir) || watchers.size >= MOST_DIRS) return;
    let w;
    try {
      w = fs.watch(dir, { persistent: false }, (_type, name) => {
        if (!name) return;
        const full = path.join(dir, String(name));
        if (!note(path.relative(root, full)) && !inGit(full)) return;
        // A new folder is watched with what came with it.
        fs.lstat(full, (err, s) => {
          if (closed) return;
          if (err) drop(full);
          else if (s.isDirectory()) void walk(full, true);
        });
      });
    } catch {
      return;
    }
    w.on('error', () => (dir === root ? lost() : drop(dir)));
    watchers.set(dir, w);
  };
  const inGit = (full) => path.relative(root, full).split(path.sep).includes('.git');
  /** In `.git` only its top and `refs` count. */
  const counts = (full) => {
    const parts = path.relative(root, full).split(path.sep);
    const g = parts.indexOf('.git');
    return g < 0 ? !parts.some((p) => SKIP.has(p)) : parts.length === g + 1 || parts[g + 1] === 'refs';
  };
  const walk = async (dir, fresh = false) => {
    if (closed || !counts(dir)) return;
    watchDir(dir);
    const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full, fresh);
      else if (fresh) note(path.relative(root, full));
    }
  };

  let ready = Promise.resolve();
  function start() {
    try {
      if (TREE) watchTree();
      else if (fs.existsSync(root)) ready = walk(root);
      else lost();
    } catch {
      lost();
    }
  }
  start();

  return {
    ready: () => ready,
    close() {
      closed = true;
      [quiet, longest, again].forEach(clearTimeout);
      [...watchers.keys()].forEach(drop);
    },
  };
}

module.exports = { watchFolder };
