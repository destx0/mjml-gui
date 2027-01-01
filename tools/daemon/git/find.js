'use strict';

/** The Git installed on this computer, if any: looked for in PATH by its full name, never run from the current folder. */
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

/** The oldest one whose answers this knows. */
const OLDEST = [2, 20];

/** macOS has a `git` that only offers to install the real one, in a window. */
const isStub = (file) => process.platform === 'darwin' && file === '/usr/bin/git' && !fs.existsSync('/Library/Developer/CommandLineTools') && !fs.existsSync('/Applications/Xcode.app');

function inPath(env = process.env) {
  const name = process.platform === 'win32' ? 'git.exe' : 'git';
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).map((d) => d.replace(/^"(.*)"$/, '$1')).filter((d) => path.isAbsolute(d));
  if (process.platform === 'win32') for (const top of [env.ProgramFiles, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')]) if (top) dirs.push(path.join(top, 'Git', 'cmd'));
  return dirs.map((d) => path.join(d, name)).find((file) => {
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return fs.statSync(file).isFile() && !isStub(file);
    } catch {
      return false;
    }
  });
}

/** Its full path, or null. `MAHMAIL_GIT`: another one, or `builtin` for none. */
async function findGit(env = process.env) {
  if (env.MAHMAIL_GIT === 'builtin') return null;
  const file = env.MAHMAIL_GIT && path.isAbsolute(env.MAHMAIL_GIT) ? env.MAHMAIL_GIT : inPath(env);
  if (!file) return null;
  const said = await new Promise((done) => execFile(file, ['--version'], { timeout: 10000, windowsHide: true, cwd: path.dirname(file) }, (err, out) => done(err ? '' : String(out))));
  const [, major, minor] = /(\d+)\.(\d+)/.exec(said) || [];
  return major && (major > OLDEST[0] || (Number(major) === OLDEST[0] && minor >= OLDEST[1])) ? file : null;
}

module.exports = { findGit };
