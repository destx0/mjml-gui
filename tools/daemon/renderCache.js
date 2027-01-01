'use strict';

/**
 * Finished renders on disk (data/render-cache/), named by what went into them.
 * Each file is the picture itself, with what was said about it behind its end,
 * where a picture viewer doesn't look. The least used go when it is full.
 */
const fs = require('node:fs/promises');
const path = require('node:path');
const { mapFew } = require('./http.js');
const { TEMP, replaceFile } = require('./write.js');

const NAME = /^([a-f0-9]{64})\.png$/;
const END = Buffer.from('IEND');

/** @param o.dir  @param o.maxBytes () => how much it may take; 0: nothing is kept */
function createRenderCache({ dir, maxBytes }) {
  /** key → { size, at }, the least used first. */
  let known = null;
  let total = 0;
  const fileOf = (key) => path.join(dir, `${key}.png`);

  const look = () =>
    (known ??= (async () => {
      const names = await fs.readdir(dir).catch(() => []);
      const found = await mapFew(names, async (name) => {
        if (TEMP.test(name)) await fs.rm(path.join(dir, name), { force: true }).catch(() => undefined);
        const key = NAME.exec(name)?.[1];
        const s = key && (await fs.stat(path.join(dir, name)).catch(() => null));
        return s && { key, size: s.size, at: s.mtimeMs };
      });
      const map = new Map();
      for (const { key, size, at } of found.filter(Boolean).sort((a, b) => a.at - b.at)) {
        map.set(key, { size, at });
        total += size;
      }
      return map;
    })());

  const drop = async (map, key) => {
    total -= map.get(key)?.size ?? 0;
    map.delete(key);
    await fs.rm(fileOf(key), { force: true }).catch(() => undefined);
  };
  async function trim(map, most) {
    if (total <= most) return;
    // A little more than needed: the next one then fits too.
    for (const key of [...map.keys()]) {
      if (total <= most * 0.9) break;
      await drop(map, key);
    }
  }

  return {
    async get(key) {
      const map = await look();
      if (!map.has(key)) return null;
      try {
        const all = await fs.readFile(fileOf(key));
        const end = all.lastIndexOf(END) + 8;
        const info = JSON.parse(all.subarray(end).toString('utf8'));
        const was = map.get(key);
        map.delete(key);
        map.set(key, { ...was, at: Date.now() });
        // Used just now, also after a restart.
        void fs.utimes(fileOf(key), new Date(), new Date()).catch(() => undefined);
        return { png: all.subarray(0, end), info };
      } catch {
        await drop(map, key);
        return null;
      }
    },
    async set(key, png, info) {
      const most = maxBytes();
      const all = Buffer.concat([png, Buffer.from(JSON.stringify(info))]);
      if (all.length > most / 4) return;
      const map = await look();
      await fs.mkdir(dir, { recursive: true, mode: 0o700 });
      await replaceFile(fileOf(key), all, { mode: 0o600 });
      total += all.length - (map.get(key)?.size ?? 0);
      map.delete(key);
      map.set(key, { size: all.length, at: Date.now() });
      await trim(map, most);
    },
    async clear() {
      const map = await look();
      for (const key of [...map.keys()]) await drop(map, key);
    },
    async size() {
      const map = await look();
      return { files: map.size, bytes: total, maxBytes: maxBytes() };
    },
  };
}

module.exports = { createRenderCache };
