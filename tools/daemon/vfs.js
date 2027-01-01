'use strict';

/**
 * The files of an opened folder. Every path is relative to it, and checked
 * twice: as written (no `..`, no drive, no stream names) and as the disk has it
 * (a link that leads out of the folder isn't followed).
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const { HttpError, mapFew } = require('./http.js');
const { TEMP, patiently, replaceFile } = require('./write.js');

const WIN = process.platform === 'win32';
const outside = () => new HttpError(403, 'EOUTSIDE', 'That is outside the opened folder');
const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** What Git runs by itself: nothing is written there. Its folder, under its short Windows name too. */
const isHook = (part, i, parts) => /^(\.git|git~\d+)$/i.test(part) && /^(hooks|hooks~\d+)$/i.test(parts[i + 1] ?? '') && parts.length > i + 2;

/** The parts of a relative path, or an error. `/` and `.` are the folder itself. */
function partsOf(rel) {
  if (typeof rel !== 'string' || rel.includes('\0') || rel.length > 4096) throw outside();
  if (WIN ? /[\\:]/.test(rel) : false) throw outside();
  const parts = rel.split('/').filter((p) => p && p !== '.');
  if (parts.includes('..')) throw outside();
  if (WIN && parts.some((p) => DEVICE.test(p) || /[. ]$/.test(p))) throw new HttpError(400, 'ENAME', 'Windows doesn’t take that name');
  return parts;
}

const isInside = (root, file) => {
  const rel = path.relative(root, file);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
};

/**
 * Where `rel` is on disk. `link`: the entry itself, when it is a link (to
 * remove or rename it); otherwise what it leads to, which must be inside.
 */
async function locate(ws, rel, { write = false, link = false } = {}) {
  const parts = partsOf(rel);
  if (write && !parts.length) throw new HttpError(403, 'EROOT', 'Not the opened folder itself');
  if (write && parts.some(isHook)) throw new HttpError(403, 'EGITDIR', 'What Git runs by itself isn’t changed here');
  const full = path.join(ws.path, ...parts);
  if (!isInside(ws.path, full)) throw outside();
  // The nearest thing that exists says where this really is.
  let at = link ? path.dirname(full) : full;
  const rest = link ? [path.basename(full)] : [];
  for (;;) {
    try {
      const real = await fs.realpath(at);
      if (!isInside(ws.path, real)) throw outside();
      return path.join(real, ...rest);
    } catch (err) {
      if (err.code !== 'ENOENT' || at === ws.path) throw err;
      // A link to something that isn't there: writing would make it, wherever that is.
      if (await fs.lstat(at).then((s) => s.isSymbolicLink(), () => false)) throw outside();
      rest.unshift(path.basename(at));
      at = path.dirname(at);
    }
  }
}

const revOf = (s) => `${s.mtimeNs.toString(36)}-${s.size.toString(36)}`;
const meta = (s) => ({ kind: s.isDirectory() ? 'directory' : 'file', size: Number(s.size), mtime: Number(s.mtimeMs), rev: revOf(s) });
const statFile = (file) => fs.stat(file, { bigint: true });

/** One writer per file at a time, so that a check of what is there holds until it is written. */
const turns = new Map();
function inTurn(file, run) {
  const next = (turns.get(file) || Promise.resolve()).then(run, run);
  const settled = next.catch(() => undefined).then(() => turns.get(file) === settled && turns.delete(file));
  turns.set(file, settled);
  return next;
}

async function stat(ws, paths) {
  return mapFew(paths, async (rel) => {
    try {
      return meta(await statFile(await locate(ws, rel)));
    } catch (err) {
      if (['ENOENT', 'ENOTDIR', 'EOUTSIDE'].includes(err.code)) return null;
      throw err;
    }
  });
}

/** What is in a folder; links count as what they lead to, those that lead out of it aren't there. */
async function entriesOf(ws, dir, rel) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (TEMP.test(e.name)) continue;
    let kind = e.isDirectory() ? 'directory' : e.isFile() ? 'file' : '';
    if (e.isSymbolicLink()) kind = (await stat(ws, [rel ? `${rel}/${e.name}` : e.name]))[0]?.kind || '';
    if (kind) out.push({ name: e.name, kind, link: e.isSymbolicLink() });
  }
  return out;
}

async function list(ws, rel) {
  const dir = await locate(ws, rel);
  const all = await entriesOf(ws, dir, partsOf(rel).join('/'));
  return all.map(({ name, kind }) => ({ name, kind }));
}

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

/**
 * Every file below `rel` with one of the endings `ext`, with size, time and
 * rev, never its content. Hidden folders and `skip` are left out.
 */
async function scan(ws, { path: rel = '', ext, skip = [], depth = 8, max = 2000 }) {
  const top = partsOf(rel).join('/');
  const ends = Array.isArray(ext) ? ext.map((e) => String(e).toLowerCase()) : null;
  const skipped = new Set(skip.map((s) => String(s).toLowerCase()));
  const limit = Math.min(20000, Math.max(1, Number(max) || 2000));
  const out = [];
  let level = [top];
  const found = [];
  for (let d = 0; d <= Math.min(20, Number(depth) || 0) && level.length && found.length < limit; d++) {
    const dirs = await mapFew(level, async (at) => {
      try {
        return { at, entries: (await entriesOf(ws, await locate(ws, at), at)).sort(byName) };
      } catch (err) {
        if (at === top) throw err;
        return { at, entries: [] };
      }
    });
    level = [];
    for (const { at, entries } of dirs) {
      for (const e of entries) {
        const full = at ? `${at}/${e.name}` : e.name;
        if (e.kind === 'directory') {
          // A linked folder could lead round in a circle.
          if (!e.link && !e.name.startsWith('.') && !skipped.has(e.name.toLowerCase())) level.push(full);
        } else if (!ends || ends.some((x) => e.name.toLowerCase().endsWith(x))) found.push(full);
      }
    }
  }
  const files = found.slice(0, limit);
  (await stat(ws, files)).forEach((m, i) => m && out.push({ path: files[i], size: m.size, mtime: m.mtime, rev: m.rev }));
  return { files: out, truncated: found.length > limit };
}

/** A file opened for reading, with what it is at that moment: content and rev belong together. */
async function open(ws, rel) {
  const handle = await fs.open(await locate(ws, rel), 'r');
  try {
    const s = await handle.stat({ bigint: true });
    if (!s.isFile()) throw Object.assign(new Error('That is a folder'), { code: 'EISDIR' });
    return { handle, ...meta(s) };
  } catch (err) {
    await handle.close();
    throw err;
  }
}

/** Several text files at once, up to `budget` bytes: those that didn't fit, or aren't there, come back without text. */
async function readMany(ws, paths, budget = 32 * 1048576) {
  let left = budget;
  return mapFew(paths, async (rel) => {
    try {
      const f = await open(ws, rel);
      try {
        if (f.size > left) return { path: rel, code: 'ETOOBIG' };
        left -= f.size;
        return { path: rel, text: await f.handle.readFile('utf8'), rev: f.rev, mtime: f.mtime, size: f.size };
      } finally {
        await f.handle.close();
      }
    } catch (err) {
      return { path: rel, code: err.code || 'EFAILED' };
    }
  });
}

/** `expected`: the rev it was read at, or `none` for a file that mustn't be there yet. */
async function write(ws, rel, bytes, expected) {
  const file = await locate(ws, rel, { write: true });
  return inTurn(file, async () => {
    if (expected !== undefined) {
      const now = await statFile(file).then(meta, (err) => (err.code === 'ENOENT' ? null : Promise.reject(err)));
      if (expected === 'none' ? now : now?.rev !== expected) throw new HttpError(409, 'ECONFLICT', `${rel} changed on disk`, { current: now });
    }
    await fs.mkdir(path.dirname(file), { recursive: true });
    await replaceFile(file, bytes);
    return meta(await statFile(file));
  });
}

async function mkdir(ws, rel) {
  await fs.mkdir(await locate(ws, rel, { write: true }), { recursive: true });
}

async function remove(ws, rel, recursive) {
  const file = await locate(ws, rel, { write: true, link: true });
  return inTurn(file, async () => {
    const s = await fs.lstat(file);
    if (!s.isDirectory()) return patiently(() => fs.unlink(file));
    if (!recursive) return patiently(() => fs.rmdir(file));
    return fs.rm(file, { recursive: true, maxRetries: 6, retryDelay: 60 });
  });
}

async function rename(ws, from, to) {
  const a = await locate(ws, from, { write: true, link: true });
  const b = await locate(ws, to, { write: true, link: true });
  if (a === b) return;
  const [was, there] = await Promise.all([fs.lstat(a), fs.lstat(b).catch(() => null)]);
  // Only the case of its name changes: on Windows and macOS that is the same file.
  if (there && !(there.ino === was.ino && a.toLowerCase() === b.toLowerCase())) throw Object.assign(new Error(`${to} is there already`), { code: 'EEXIST' });
  if (was.isDirectory() && b.startsWith(a + path.sep)) throw new HttpError(409, 'EINSIDE', 'A folder can’t go into itself');
  await fs.mkdir(path.dirname(b), { recursive: true });
  await patiently(() => fs.rename(a, b));
}

async function copy(ws, from, to) {
  const a = await locate(ws, from);
  const b = await locate(ws, to, { write: true });
  if (a === b || b.startsWith(a + path.sep)) throw new HttpError(409, 'EINSIDE', 'A folder can’t be copied into itself');
  const files = [];
  const walk = async (src, dst) => {
    if (!(await fs.stat(src)).isDirectory()) return void files.push([src, dst]);
    await fs.mkdir(dst, { recursive: true });
    for (const e of await fs.readdir(src, { withFileTypes: true })) {
      // Links stay behind: what they lead to may be outside.
      if (!e.isSymbolicLink() && !TEMP.test(e.name)) await walk(path.join(src, e.name), path.join(dst, e.name));
    }
  };
  await fs.mkdir(path.dirname(b), { recursive: true });
  await walk(a, b);
  await mapFew(files, ([src, dst]) => fs.copyFile(src, dst));
}

module.exports = { partsOf, isInside, locate, revOf, stat, list, scan, open, readMany, write, mkdir, remove, rename, copy };
