'use strict';

/** The daemon's own files (data/): small JSON, written whole, readable by this user only. */
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { HttpError } = require('./http.js');
const { replaceFile } = require('./write.js');

function createJsonFile(file, clean) {
  let turn = Promise.resolve();
  const read = async () => {
    let raw = null;
    try {
      raw = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (err) {
      // Damaged: put aside, so that the next write doesn't take what could still be saved by hand.
      if (err instanceof SyntaxError) await fs.rename(file, `${file}.broken`).catch(() => undefined);
    }
    return clean(raw && typeof raw === 'object' ? raw : {});
  };
  return {
    read,
    /** Reads, changes and writes, one at a time. Read again each time: a second copy of the app may share the file. */
    update(change) {
      const run = turn.then(async () => {
        const data = await read();
        const result = await change(data);
        await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
        await replaceFile(file, Buffer.from(`${JSON.stringify(data, null, 2)}\n`), { mode: 0o600 });
        return result;
      });
      turn = run.catch(() => undefined);
      return run;
    },
  };
}

const samePath = (a, b) => (process.platform === 'win32' || process.platform === 'darwin' ? a.toLowerCase() === b.toLowerCase() : a === b);

/** The folders that were opened, by id: nothing outside them is ever read or written for a page. */
function createRegistry(dataDir) {
  const file = createJsonFile(path.join(dataDir, 'state.json'), (raw) => ({
    version: 1,
    workspaces: (Array.isArray(raw.workspaces) ? raw.workspaces : []).filter((w) => w && /^[a-f0-9]{16}$/.test(w.id) && typeof w.path === 'string' && path.isAbsolute(w.path)),
  }));
  let known = null;
  const all = async () => (known ??= (await file.read()).workspaces);

  return {
    all,
    async get(id) {
      const ws = (await all()).find((w) => w.id === id) ?? (known = null, (await all()).find((w) => w.id === id));
      if (!ws) throw new HttpError(404, 'ENOWORKSPACE', 'This folder isn’t open any more: open it again');
      return ws;
    },
    async open(folder) {
      if (typeof folder !== 'string' || !folder.trim() || folder.includes('\0')) throw new HttpError(400, 'EPATH', 'Which folder?');
      const wanted = folder.trim().replace(/^~(?=$|[\\/])/, os.homedir());
      if (!path.isAbsolute(wanted)) throw new HttpError(400, 'EPATH', 'The full path of the folder, from the top');
      const real = await fs.realpath(path.resolve(wanted));
      if (!(await fs.stat(real)).isDirectory()) throw new HttpError(409, 'ENOTDIR', 'That is a file, not a folder');
      // The whole disk or the whole home as a workspace would be no fence at all.
      const home = await fs.realpath(os.homedir()).catch(() => os.homedir());
      if (path.parse(real).root === real || samePath(real, home) || !path.relative(real, home).startsWith('..') && !path.isAbsolute(path.relative(real, home))) throw new HttpError(403, 'ETOOWIDE', 'Choose a folder inside it: a whole disk or home folder is too much to open');
      return file.update((data) => {
        let ws = data.workspaces.find((w) => samePath(w.path, real));
        if (!ws) data.workspaces.push((ws = { id: crypto.randomBytes(8).toString('hex'), path: real }));
        ws.openedAt = Date.now();
        known = data.workspaces;
        return ws;
      });
    },
    forget: (id) =>
      file.update((data) => {
        data.workspaces = data.workspaces.filter((w) => w.id !== id);
        known = data.workspaces;
      }),
  };
}

const OURS = /^(mahmail|mah-|mjml-)[\w.:/ -]{0,200}$/;
const isValue = (v) => v === null || (typeof v === 'string' && v.length <= 1048576);

/** The app's settings (settings.json), by the name the browser keeps each under. `null`: taken away, so that no browser brings it back. */
function createSettings(dataDir) {
  const file = createJsonFile(path.join(dataDir, 'settings.json'), (raw) => ({
    version: 1,
    values: Object.fromEntries(Object.entries(raw.values && typeof raw.values === 'object' ? raw.values : {}).filter(([k, v]) => OURS.test(k) && isValue(v))),
  }));
  return {
    all: async () => (await file.read()).values,
    /** What of it was new. */
    async set(changes) {
      const wanted = Object.entries(changes && typeof changes === 'object' ? changes : {});
      if (wanted.length > 1000 || wanted.some(([k, v]) => !OURS.test(k) || !isValue(v))) throw new HttpError(400, 'ESETTING', 'Not a setting of mahMail');
      return file.update((data) => {
        const made = Object.fromEntries(wanted.filter(([k, v]) => data.values[k] !== v));
        Object.assign(data.values, made);
        return made;
      });
    },
  };
}

module.exports = { createJsonFile, createRegistry, createSettings };
