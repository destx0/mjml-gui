'use strict';

/**
 * The local daemon: what the browser can't do for the app, done by the server
 * on this computer (tools/serve.js, and Vite's dev server). Folders on disk
 * without permission prompts, and news of changes made elsewhere. Node
 * built-ins only. The public copy of the app has none of it (see auth.js);
 * there the browser opens folders itself.
 *
 *   GET  /api/daemon/info            { version, boot, session, platform }; sets the session cookie
 *   GET  /api/daemon/dirs?path=      the folder picker: folders by name, anywhere
 *   POST /api/daemon/open            { path } → { id, name, path }
 *   GET  /api/daemon/workspaces      the ones opened before
 *   GET  /api/daemon/settings        { values }: the app's settings, by name; POST { set } changes some
 *   GET  /api/events                 news, as server-sent events
 *   GET  /api/ws/<id>                its name and path
 *   GET  /api/ws/<id>/file?path=     the file's bytes; ETag is its rev
 *   PUT  /api/ws/<id>/file?path=&expected=   writes it; 409 when it isn't at that rev any more
 *   POST /api/ws/<id>/stat|list|scan|read|mkdir|rename|copy|remove
 *   POST /api/ws/<id>/git            { dir, method, args, context }: one call to a repository (git/)
 *   .../api/render/outlook           real Classic Outlook renders (render.js)
 *
 * This process only routes, streams and tells news: its work is file calls
 * that don't hold it up.
 */
const crypto = require('node:crypto');
const path = require('node:path');
const { createAuth } = require('./auth.js');
const dirs = require('./dirs.js');
const { createEvents } = require('./events.js');
const { createGitService } = require('./git/index.js');
const { HttpError, readBytes, readJson, send, sendError, sendText } = require('./http.js');
const { createRenderGateway } = require('./render.js');
const { createRegistry, createSettings } = require('./state.js');
const vfs = require('./vfs.js');

const MAX_FILE = 64 * 1048576;
const IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.bmp': 'image/bmp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };

const strings = (v, most = 5000) => {
  if (!Array.isArray(v) || v.length > most || v.some((x) => typeof x !== 'string')) throw new HttpError(400, 'EPATHS', 'A list of paths');
  return v;
};

/** @param o.dataDir where its own files are kept  @param o.version the app's  @param o.builtinGit not the computer's Git  @param o.worker, o.wine who draws real Outlook renders (see render.js) */
function createDaemon(o) {
  const log = o.log || ((s) => console.warn(s));
  const boot = crypto.randomBytes(6).toString('hex');
  const auth = createAuth();
  const registry = createRegistry(o.dataDir);
  const settings = createSettings(o.dataDir);
  const events = createEvents({ statOf: vfs.stat, may: auth.may, log });
  const git = createGitService({ log, builtin: o.builtinGit });
  const seen = (ws) => ({ id: ws.id, name: path.basename(ws.path), path: ws.path });

  async function sendFile(req, res, ws, rel, url) {
    const f = await vfs.open(ws, rel);
    const etag = `"${f.rev}"`;
    const headers = {
      // Anything but a picture or font is bytes: a page opened from the folder must not run as this app.
      'Content-Type': IMAGES[path.extname(rel).toLowerCase()] || 'application/octet-stream',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': url.searchParams.get('v') === f.rev ? 'private, max-age=31536000, immutable' : 'private, no-cache',
      ETag: etag,
      'X-Mahmail-Rev': f.rev,
      'X-Mahmail-Mtime': String(f.mtime),
    };
    if (req.headers['if-none-match'] === etag || req.method === 'HEAD') {
      await f.handle.close();
      res.writeHead(req.method === 'HEAD' ? 200 : 304, req.method === 'HEAD' ? { ...headers, 'Content-Length': f.size } : headers);
      return void res.end();
    }
    res.writeHead(200, { ...headers, 'Content-Length': f.size });
    if (!f.size) {
      await f.handle.close();
      return void res.end();
    }
    // `end`: no more than was promised, when it grows meanwhile.
    const stream = f.handle.createReadStream({ start: 0, end: f.size - 1 });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  }

  /** What each needs: looking is for everyone with the folder, changing for an editor. */
  const LOOKS = new Set(['stat', 'list', 'scan', 'read']);
  const allow = (session, role, ws) => {
    if (!auth.may(session, role, ws)) throw new HttpError(403, 'EROLE', role === 'owner' ? 'Only the owner may do that' : 'You can look at this folder, not change it');
  };
  const pageOf = (req, url) => String(req.headers['x-mahmail-client'] || url.searchParams.get('client') || '').slice(0, 64) || null;

  const renders = createRenderGateway({
    dataDir: o.dataDir,
    worker: o.worker,
    wine: o.wine,
    log,
    openFor: (session, id) => {
      allow(session, 'viewer', id);
      return registry.get(id);
    },
  });

  const ops = {
    stat: async (ws, b) => ({ entries: await vfs.stat(ws, strings(b.paths)) }),
    list: async (ws, b) => ({ entries: await vfs.list(ws, b.path ?? '') }),
    scan: (ws, b) => vfs.scan(ws, { ...b, ext: b.ext && strings(b.ext, 100), skip: b.skip && strings(b.skip, 1000) }),
    read: async (ws, b) => ({ files: await vfs.readMany(ws, strings(b.paths, 1000)) }),
    mkdir: async (ws, b) => (await vfs.mkdir(ws, b.path), {}),
    rename: async (ws, b) => (await vfs.rename(ws, b.from, b.to), {}),
    copy: async (ws, b) => (await vfs.copy(ws, b.from, b.to), {}),
    remove: async (ws, b, by) => {
      await vfs.remove(ws, b.path, b.recursive === true);
      events.wrote(ws, vfs.partsOf(b.path).join('/'), null, by);
      return {};
    },
  };

  async function folder(req, res, url, session, id, action) {
    const reads = req.method === 'GET' || req.method === 'HEAD';
    if (action === 'git') {
      if (req.method !== 'POST') throw new HttpError(405, 'EMETHOD', 'POST only');
      const call = git.parse(await readJson(req));
      allow(session, call.looks ? 'viewer' : 'editor', id);
      const at = await registry.get(id);
      events.use(at);
      return sendText(res, await git.call(at, call, auth.may(session, 'editor', id)));
    }
    allow(session, reads || LOOKS.has(action) ? 'viewer' : 'editor', id);
    const ws = await registry.get(id);
    const by = { client: pageOf(req, url), actor: session.actor };
    events.use(ws);
    if (!action && reads) return send(res, 200, seen(ws));
    if (action === 'file') {
      const rel = url.searchParams.get('path') || '';
      if (reads) return sendFile(req, res, ws, rel, url);
      if (req.method !== 'PUT') throw new HttpError(405, 'EMETHOD', 'GET or PUT');
      const bytes = await readBytes(req, MAX_FILE);
      const done = await vfs.write(ws, rel, bytes, url.searchParams.get('expected') ?? undefined);
      events.wrote(ws, vfs.partsOf(rel).join('/'), done.rev, by);
      return send(res, 200, done);
    }
    const op = Object.hasOwn(ops, action) ? ops[action] : null;
    if (!op) throw new HttpError(404, 'ENOENT', 'Not here');
    if (req.method !== 'POST') throw new HttpError(405, 'EMETHOD', 'POST only');
    return send(res, 200, await op(ws, await readJson(req), by));
  }

  const routes = {
    'GET /api/daemon/dirs': async (_req, res, url) => send(res, 200, { ...(await dirs.listDirs(url.searchParams.get('path'))), places: await dirs.places() }),
    'GET /api/daemon/workspaces': async (_req, res) => send(res, 200, { workspaces: (await registry.all()).slice().sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0)).map(seen) }),
    'POST /api/daemon/open': async (req, res) => {
      const ws = await registry.open((await readJson(req)).path);
      events.use(ws);
      send(res, 200, seen(ws));
    },
    'GET /api/daemon/settings': async (_req, res) => send(res, 200, { values: await settings.all() }),
    'POST /api/daemon/settings': async (req, res, url, session) => {
      const values = await settings.set((await readJson(req)).set);
      if (Object.keys(values).length) events.push('settings', { values, by: { client: pageOf(req, url), actor: session.actor } });
      send(res, 200, {});
    },
    'GET /api/events': (req, res, url, session) => events.connect(res, { client: pageOf(req, url), session }, { boot }),
  };

  async function answer(req, res, url) {
    if (!auth.isLocal(req)) throw new HttpError(404, 'ENODAEMON', 'Not here');
    const { pathname } = url;
    if (pathname === '/api/daemon/info') {
      if (req.method !== 'GET') throw new HttpError(405, 'EMETHOD', 'GET only');
      return send(res, 200, { app: 'mahmail-daemon', version: o.version, boot, session: auth.secret, role: 'owner', actor: 'owner', platform: process.platform }, { 'Set-Cookie': auth.cookie(req) });
    }
    const session = auth.sessionOf(req);
    if (!session) throw new HttpError(401, 'ESESSION', 'mahMail was started again: reload the page');
    const m = /^\/api\/ws\/([a-f0-9]{16})(?:\/([a-z]+))?$/.exec(pathname);
    if (m) return folder(req, res, url, session, m[1], m[2]);
    const drawn = /^\/api\/render\/outlook(\/[a-z]+)?$/.exec(pathname);
    if (drawn) {
      const found = renders.route(req.method, drawn[1] || '');
      if (!found) throw new HttpError(404, 'ENOENT', 'Not here');
      allow(session, found[0]);
      return found[1](req, res, session, url);
    }
    const key = `${req.method} ${pathname}`;
    if (!Object.hasOwn(routes, key)) throw new HttpError(404, 'ENOENT', 'Not here');
    // The folder picker and what is opened are the owner's.
    allow(session, pathname === '/api/events' ? 'viewer' : 'owner');
    return routes[key](req, res, url, session);
  }

  const handle = (req, res) => {
    if (!/^\/api\/(daemon|ws|events|render)(?=[/?]|$)/.test(req.url || '')) return false;
    Promise.resolve()
      .then(() => answer(req, res, new URL(req.url, 'http://localhost')))
      .catch((err) => sendError(res, err, log));
    return true;
  };
  handle.shutdown = async () => {
    events.close();
    await git.close();
  };
  handle.events = events;
  handle.git = git;
  handle.renders = renders;
  /** For the server itself: a session with a lesser role (a guest who may only look). No page can ask for one. */
  handle.grant = auth.grant;
  return handle;
}

module.exports = { createDaemon };
