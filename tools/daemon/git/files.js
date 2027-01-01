'use strict';

/**
 * Node's files for the Git engine: paths as it writes them (`/project/a.txt`,
 * from the top of the opened folder), and nothing outside that folder.
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const { isInside, partsOf } = require('../vfs.js');
const { TEMP, patiently, replaceFile } = require('../write.js');

const outside = (rel) => Object.assign(new Error(`That is outside the opened folder: ${rel}`), { code: 'EOUTSIDE' });
/** How long a folder that was found to be inside counts as that. */
const SURE_MS = 3000;

function createFiles(root) {
  const sure = new Map();
  /** The folder this is in leads nowhere else. */
  async function check(dir, rel) {
    if ((sure.get(dir) ?? 0) > Date.now()) return;
    for (let at = dir; ; at = path.dirname(at)) {
      try {
        if (!isInside(root, await fs.realpath(at))) throw outside(rel);
        break;
      } catch (err) {
        if (err.code !== 'ENOENT' || at === root) throw err;
      }
    }
    if (sure.size > 5000) sure.clear();
    sure.set(dir, Date.now() + SURE_MS);
  }
  /** Where it is on disk. */
  async function where(rel) {
    const full = path.join(root, ...partsOf(rel));
    if (full !== root) await check(path.dirname(full), rel);
    return full;
  }

  const kindOf = async (rel) => {
    const s = await fs.stat(await where(rel)).catch((err) => (['ENOENT', 'ENOTDIR'].includes(err.code) ? null : Promise.reject(err)));
    return s ? (s.isDirectory() ? 'directory' : 'file') : null;
  };
  const writeFile = async (rel, data) => {
    const file = await where(rel);
    await fs.mkdir(path.dirname(file), { recursive: true });
    // An object is new and has its own name; anything else is replaced whole.
    if (/\/objects\/[0-9a-f]{2}\//.test(rel)) await fs.writeFile(file, data);
    else await replaceFile(file, data);
  };

  return {
    where,
    exists: kindOf,
    isFree: async (rel) => !(await fs.lstat(await where(rel)).catch((err) => (err.code === 'ENOENT' ? null : Promise.reject(err)))),
    write: writeFile,
    remove: async (rel) => fs.rm(await where(rel), { recursive: true, force: true, maxRetries: 6, retryDelay: 60 }),
    fs({ ignoreEntry }) {
      const at = (run) => async (rel, ...rest) => run(await where(rel), ...rest);
      return {
        promises: {
          async readFile(rel, opts) {
            const file = await where(rel);
            // A link in the folder can lead out of it.
            if (!isInside(root, await fs.realpath(file))) throw outside(rel);
            return fs.readFile(file, opts);
          },
          writeFile,
          unlink: at((file) => patiently(() => fs.unlink(file))),
          readdir: async (rel) => (await fs.readdir(await where(rel))).filter((name) => !TEMP.test(name) && !ignoreEntry(`/${partsOf(rel).join('/')}`, name)),
          mkdir: at((file) => fs.mkdir(file)),
          rmdir: at((file) => patiently(() => fs.rmdir(file))),
          stat: at((file) => fs.stat(file)),
          lstat: at((file) => fs.lstat(file)),
          readlink: at((file, opts) => fs.readlink(file, opts)),
          symlink: async (target, rel) => fs.symlink(target, await where(rel)),
          chmod: at((file, mode) => fs.chmod(file, mode)),
        },
      };
    },
  };
}

module.exports = { createFiles };
