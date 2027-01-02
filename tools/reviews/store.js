'use strict';

/**
 * What a review keeps, in `data/reviews/`: `<id>/review.json`, each round's
 * measurements (`r<n>.json`), the emails as they were (`in/`, by their hash:
 * "before" needs them), the pictures drawn (`p/`, made again
 * when gone) and those an agent sent (`shown/`).
 * `deleted/<when>/`: what went, for a week, without its pictures.
 * `fine.json`: what was called fine, per email. Node built-ins only.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

/** Reviews whose pictures stay on disk. */
const KEEP_PICTURES = 12;
const ID = /^[a-z0-9]{10}$/;
/** So long what was deleted can be brought back. */
const KEEP_DELETED = 7 * 24 * 3600_000;

function createStore(dir) {
  const at = (id, ...rest) => {
    if (!ID.test(id)) throw new Error('No such review');
    return path.join(dir, id, ...rest);
  };
  const read = (file, or = null) => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return or;
    }
  };
  /** Whole or not at all, and for this user only. */
  const write = (file, body) => {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const beside = `${file}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(beside, body, { mode: 0o600 });
    fs.renameSync(beside, file);
  };
  const hash = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 24);
  const fineFile = path.join(dir, 'fine.json');
  const optionsFile = path.join(dir, 'options.json');
  const bin = path.join(dir, 'deleted');
  /** What was put aside, the last first; older than a week is gone for good. */
  const stashes = () =>
    (fs.existsSync(bin) ? fs.readdirSync(bin) : [])
      .filter((f) => /^\d{13}$/.test(f))
      .sort()
      .reverse()
      .filter((f) => Date.now() - Number(f) < KEEP_DELETED || (fs.rmSync(path.join(bin, f), { recursive: true, force: true }), false));
  return {
    newId: () => crypto.randomBytes(8).toString('hex').slice(0, 10),
    ids: () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => ID.test(f) && fs.existsSync(path.join(dir, f, 'review.json'))) : []),
    load: (id) => (ID.test(id) ? read(at(id, 'review.json')) : null),
    save: (rv) => write(at(rv.id, 'review.json'), JSON.stringify(rv)),
    round: (id, n) => read(at(id, `r${n}.json`)),
    saveRound: (id, n, data) => write(at(id, `r${n}.json`), JSON.stringify(data)),
    /** Keeps a part of an email; the same one is kept once. */
    put(id, value) {
      const text = JSON.stringify(value);
      const key = hash(text);
      const file = at(id, 'in', `${key}.json`);
      if (!fs.existsSync(file)) write(file, text);
      return key;
    },
    get: (id, key) => read(at(id, 'in', `${key}.json`)),
    pictureFile: (id, key, ext) => at(id, 'p', `${hash(key)}.${ext}`),
    savePicture(file, bytes) {
      write(file, bytes);
    },
    /** A picture the agent sent. */
    putShown(id, bytes, ext) {
      const name = `${hash(bytes)}.${ext}`;
      const file = at(id, 'shown', name);
      if (!fs.existsSync(file)) write(file, bytes);
      return name;
    },
    shownFile: (id, name) => (/^[a-f0-9]{24}\.(png|jpg|gif|webp)$/.test(name) ? at(id, 'shown', name) : null),
    hasShown(id, name) {
      const file = this.shownFile(id, name);
      return !!file && fs.existsSync(file);
    },
    fine: () => read(fineFile, {}),
    saveFine: (all) => write(fineFile, JSON.stringify(all, null, 1)),
    options: () => read(optionsFile, {}),
    saveOptions: (o) => write(optionsFile, JSON.stringify(o)),
    isFile: (file) => !!fs.statSync(file, { throwIfNoEntry: false })?.isFile(),
    /** A copy of these as they are, before something in them is deleted. */
    stash(ids) {
      let when = Date.now();
      while (fs.existsSync(path.join(bin, String(when)))) when++;
      const to = path.join(bin, String(when));
      fs.mkdirSync(to, { recursive: true, mode: 0o700 });
      for (const id of ids) fs.cpSync(at(id), path.join(to, id), { recursive: true, filter: (f) => f !== at(id, 'p') });
      if (fs.existsSync(fineFile)) fs.copyFileSync(fineFile, path.join(to, 'fine.json'));
      stashes();
    },
    /** The last of them back in its place: the ids, or null when there is none. */
    unstash() {
      const [last] = stashes();
      if (!last) return null;
      const from = path.join(bin, last);
      const ids = fs.readdirSync(from).filter((f) => ID.test(f));
      for (const id of ids) {
        fs.rmSync(at(id), { recursive: true, force: true });
        fs.cpSync(path.join(from, id), at(id), { recursive: true });
      }
      // What was called fine since then stays fine.
      write(fineFile, JSON.stringify(mergeFine(read(path.join(from, 'fine.json'), {}), read(fineFile, {})), null, 1));
      fs.rmSync(from, { recursive: true, force: true });
      return ids;
    },
    remove: (id) => fs.rmSync(at(id), { recursive: true, force: true }),
    /** Older reviews keep everything but their pictures. */
    tidy() {
      const all = this.ids().map((id) => ({ id, t: fs.statSync(at(id, 'review.json')).mtimeMs }));
      for (const { id } of all.sort((a, b) => b.t - a.t).slice(KEEP_PICTURES)) fs.rmSync(at(id, 'p'), { recursive: true, force: true });
    },
  };
}

const mergeFine = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, { ...a[k], ...b[k] }]));

module.exports = { createStore };
