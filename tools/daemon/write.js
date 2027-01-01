'use strict';

/** Writing a file whole: beside it first, then moved over it. A crash, or a reader meanwhile, never sees half of it. */
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

/** What is being written: never listed, never reported as a change. */
const TEMP = /\.mahtmp$/;
const LOCKED = new Set(['EPERM', 'EACCES', 'EBUSY']);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** On Windows a virus scanner or an open editor holds a file for a moment: tried again for a second or so. */
async function patiently(run, tries = process.platform === 'win32' ? 7 : 1) {
  for (let i = 1; ; i++) {
    try {
      return await run();
    } catch (err) {
      if (i >= tries || !LOCKED.has(err.code)) throw err;
      await wait(10 * 2 ** i);
    }
  }
}

async function replaceFile(file, bytes, { mode } = {}) {
  const was = mode ?? (await fs.stat(file).then((s) => s.mode & 0o777, () => undefined));
  const temp = path.join(path.dirname(file), `.${crypto.randomBytes(6).toString('hex')}.mahtmp`);
  try {
    await fs.writeFile(temp, bytes, { flag: 'wx', ...(was === undefined ? {} : { mode: was }) });
    await patiently(() => fs.rename(temp, file));
  } catch (err) {
    await fs.rm(temp, { force: true }).catch(() => undefined);
    // Held open by something that lets it be written but not replaced, or a folder that takes no new files.
    if (!LOCKED.has(err.code) || was === undefined) throw err;
    await fs.writeFile(file, bytes);
  }
}

module.exports = { TEMP, patiently, replaceFile };
