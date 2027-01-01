'use strict';

/** What the folder picker shows: folders by name, anywhere on this computer. Nothing is read from them or changed. */
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { HttpError, mapFew } = require('./http.js');

const MOST = 2000;
const isDir = (p) => fs.stat(p).then((s) => s.isDirectory(), () => false);

async function places() {
  const home = os.homedir();
  const named = ['Documents', 'Desktop', 'Downloads'].map((name) => ({ name, path: path.join(home, name) }));
  // OneDrive moves Documents and Desktop on office PCs.
  const cloud = process.env.OneDriveCommercial || process.env.OneDrive;
  if (cloud) named.push({ name: path.basename(cloud), path: cloud });
  const drives = process.platform === 'win32' ? 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((d) => ({ name: `${d}:`, path: `${d}:\\` })) : [{ name: '/', path: '/' }];
  const all = [{ name: 'Home', path: home }, ...named, ...drives];
  const there = await mapFew(all, (p) => isDir(p.path));
  return all.filter((_, i) => there[i]);
}

async function listDirs(wanted) {
  const at = path.resolve(String(wanted || '').trim().replace(/^~(?=$|[\\/])/, os.homedir()) || os.homedir());
  if (at.includes('\0')) throw new HttpError(400, 'EPATH', 'Not a folder');
  const found = [];
  for (const e of await fs.readdir(at, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name.startsWith('$')) continue;
    if (e.isDirectory() || (e.isSymbolicLink() && (await isDir(path.join(at, e.name))))) found.push(e.name);
    if (found.length >= MOST) break;
  }
  found.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  const parent = path.dirname(at);
  return { path: at, name: path.basename(at) || at, parent: parent === at ? null : parent, dirs: found.map((name) => ({ name, path: path.join(at, name) })) };
}

module.exports = { places, listDirs };
