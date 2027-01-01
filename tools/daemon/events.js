'use strict';

/**
 * `GET /api/events`: one stream of news for the app's pages. Folders are
 * watched while someone listens, and a little after (a reload).
 *
 * Each change says who made it: `by: { client, actor }`, the page and the
 * person; `{ client: null, actor: 'disk' }` for another program.
 */
const { watchFolder } = require('./watch.js');

const BEAT_MS = 25000;
const LINGER_MS = 20000;
/** Most folders watched: the ones used last. */
const MOST_FOLDERS = 8;
/** A change this soon after a page's own write, with the same rev, is that write. */
const OWN_MS = 5000;

function createEvents({ statOf, may, log }) {
  /** response → the session and page behind it. */
  const clients = new Map();
  const DISK = { client: null, actor: 'disk' };
  /** id → { ws, watcher } in the order last used. */
  const folders = new Map();
  /** `<id>:<path>` → who wrote it, and what it was then. */
  const writes = new Map();
  let beat = null;
  let linger = null;

  /** About a folder: to who may look at it. About anything else: to the owner. */
  const push = (type, data) => {
    const text = `data: ${JSON.stringify({ type, ...data })}\n\n`;
    for (const [res, who] of clients) if (data.ws ? may(who.session, 'viewer', data.ws) : may(who.session, 'owner')) res.write(text);
  };

  const begin = (f) => {
    f.watcher ??= watchFolder(f.ws.path, (news) => void told(f.ws, news).catch((err) => log(`[daemon] watch: ${err.message}`)));
  };
  const end = (f) => {
    f.watcher?.close();
    f.watcher = null;
  };

  async function told(ws, { paths, all, git }) {
    if (all || paths.length) {
      // Who did it, so that the page that saved a file doesn't read it again.
      let by = DISK;
      const now = Date.now();
      for (const [key, w] of writes) if (now - w.at > OWN_MS) writes.delete(key);
      if (!all) {
        const own = paths.map((p) => writes.get(`${ws.id}:${p}`));
        if (own.every((w) => w && w.by.client === own[0].by.client)) {
          const revs = await statOf(ws, paths);
          if (own.every((w, i) => (revs[i]?.rev ?? null) === w.rev)) by = own[0].by;
        }
      }
      push('files', { ws: ws.id, paths, ...(all ? { all: true } : {}), by });
    }
    if (git.length) push('git', { ws: ws.id, dirs: git });
  }

  return {
    push,
    /** A page uses this folder: watched from now on. */
    use(ws) {
      const f = folders.get(ws.id) ?? { ws, watcher: null };
      folders.delete(ws.id);
      folders.set(ws.id, f);
      if (clients.size) begin(f);
      if (folders.size > MOST_FOLDERS) {
        const [id, oldest] = folders.entries().next().value;
        end(oldest);
        folders.delete(id);
      }
    },
    /** `rev` null: it was removed. */
    wrote(ws, rel, rev, by) {
      if (by.client) writes.set(`${ws.id}:${rel}`, { rev, by, at: Date.now() });
    },
    ready: (id) => folders.get(id)?.watcher?.ready(),
    connect(res, who, hello) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Connection: 'keep-alive' });
      res.write(`retry: 1500\ndata: ${JSON.stringify({ type: 'hello', client: who.client, actor: who.session.actor, role: who.session.role, ...hello })}\n\n`);
      clients.set(res, who);
      clearTimeout(linger);
      folders.forEach(begin);
      beat ??= setInterval(() => clients.forEach((_, c) => c.write(':\n\n')), BEAT_MS);
      beat.unref();
      const gone = () => {
        if (!clients.delete(res) || clients.size) return;
        clearInterval(beat);
        beat = null;
        linger = setTimeout(() => folders.forEach(end), LINGER_MS);
        linger.unref();
      };
      res.on('close', gone);
      res.on('error', gone);
    },
    close() {
      clearInterval(beat);
      clearTimeout(linger);
      folders.forEach(end);
      folders.clear();
      clients.forEach((_, c) => c.end());
      clients.clear();
    },
  };
}

module.exports = { createEvents };
