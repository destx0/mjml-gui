'use strict';

/**
 * Real Classic Outlook renders, all through this server: by the worker on this
 * Windows PC (Word and Outlook, tools/outlook-worker-host.js) or by Outlook
 * under Wine (tools/outlook-render-api.js). The browser never talks to the
 * worker's own port.
 *
 *   GET    /api/render/outlook/status   { worker, wine, cache }; `worker` is its own answer, or null
 *   POST   /api/render/outlook          → image/png, with the X-Outlook-* headers of whoever drew it
 *     { html, mode: 'word' | 'outlook', width, dpi, dark, fresh, backend?: 'worker' | 'wine', port?,
 *       inline: [{ cid, filename, contentType, data }              an image as base64, or
 *                { cid, filename, contentType, file: { ws, path } }] one of an opened folder: read here }
 *   POST   /api/render/outlook/quit     the worker, started by hand, stops
 *   DELETE /api/render/outlook/cache    forgets what was drawn
 *
 * The same email is drawn once: a picture is kept by the hash of all that went
 * into it, and two who ask at once get the same one. A few are drawn at a time;
 * one nobody waits for any more (the next edit asked again) isn't begun.
 */
const crypto = require('node:crypto');
const http = require('node:http');
const path = require('node:path');
const { HttpError, mapFew, readJson, send } = require('./http.js');
const { createRenderCache } = require('./renderCache.js');
const vfs = require('./vfs.js');

const MAX_BODY = 40 * 1048576;
const MAX_IMAGES = 200;
/** All images together: the worker takes 40 MB, and base64 makes them a third larger. */
const MAX_IMAGE_BYTES = 28 * 1048576;
const MAX_ANSWER = 100 * 1048576;
/** Word is given one while it draws another; the Wine farm has four places. */
const AT_ONCE = { worker: 2, wine: 4 };
/** A render that depends on more than its email (Office's own theme, pictures from the web) is drawn again after a day. */
const DAY = 864e5;
const DEFAULT_PORT = 24818;

const clamp = (v, low, high, or) => Math.round(Math.min(high, Math.max(low, Number(v) || or)));

/** One request to the worker: `{ status, headers, body }`; rejects when nothing answers. */
function askWorker(port, method, pathname, body, ms) {
  return new Promise((resolve, reject) => {
    const headers = { 'Content-Length': body ? body.length : 0, ...(body ? { 'Content-Type': 'application/json' } : {}) };
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method, headers, timeout: ms }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_ANSWER) req.destroy(new Error('The picture is too large'));
        else chunks.push(c);
      });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error(`No picture after ${Math.round(ms / 1000)} s: look for a Word or Outlook window that asks something`), { code: 'ESLOW' })));
    req.on('error', reject);
    req.end(body);
  });
}

/** A few at a time; those nobody waits for any more are never begun. */
function createQueue() {
  const running = { worker: 0, wine: 0 };
  const waiting = [];
  const jobs = new Map();
  const next = () => {
    for (let i = 0; i < waiting.length; i++) {
      const job = waiting[i];
      if (running[job.backend] >= AT_ONCE[job.backend]) continue;
      waiting.splice(i--, 1);
      running[job.backend]++;
      job.begun = true;
      job
        .run()
        .then(job.resolve, job.reject)
        .finally(() => {
          running[job.backend]--;
          jobs.delete(job.key);
          next();
        });
    }
  };
  return {
    /** `gone`: a promise that resolves when who asked went away. */
    add(key, backend, run, gone) {
      let job = jobs.get(key);
      if (!job) {
        job = { key, backend, run, wanted: 0, begun: false };
        job.done = new Promise((resolve, reject) => Object.assign(job, { resolve, reject }));
        job.done.catch(() => undefined);
        jobs.set(key, job);
        waiting.push(job);
      }
      job.wanted++;
      void gone.then(() => {
        if (--job.wanted || job.begun) return;
        waiting.splice(waiting.indexOf(job), 1);
        jobs.delete(key);
        job.reject(new HttpError(499, 'EGONE', 'Nobody waits for it'));
      });
      next();
      return job.done;
    },
    size: () => waiting.length,
  };
}

/**
 * @param o.dataDir
 * @param o.worker   the worker's host (tools/outlook-worker-host.js): where it is, and how much may be kept
 * @param o.wine     () => the Wine farm's API (tools/outlook-render-api.js), or null
 * @param o.openFor  (session, ws id) => the opened folder, when that session may look at it
 */
function createRenderGateway({ dataDir, worker = null, wine = () => null, openFor, log }) {
  const cache = createRenderCache({ dir: path.join(dataDir, 'render-cache'), maxBytes: () => (worker?.cacheMB?.() ?? 300) * 1048576 });
  const queue = createQueue();
  /** The worker's version: a newer one draws again what an older one drew. */
  let version = '';

  const isWorker = async (port) => {
    const r = await askWorker(port, 'GET', '/status', null, 2500).catch(() => null);
    try {
      const d = r && r.status === 200 && JSON.parse(r.body.toString('utf8'));
      return d && d.app === 'mahmail-worker' ? d : null;
    } catch {
      return null;
    }
  };
  /** Where it is, and what it says; `wanted`: the port set in Settings. Nothing but the worker is ever talked to. */
  async function findWorker(wanted) {
    const tried = new Set();
    const at = async (port) => {
      if (!port || tried.has(port)) return null;
      tried.add(port);
      const status = await isWorker(port);
      if (status) version = String(status.version || '');
      return status && { port, status };
    };
    if (wanted) return at(wanted);
    return (await at(worker?.port?.() ?? DEFAULT_PORT)) ?? (worker ? await at(await worker.look()) : null);
  }

  async function images(session, list) {
    const wanted = (Array.isArray(list) ? list : []).filter((p) => p && typeof p.cid === 'string').slice(0, MAX_IMAGES);
    let size = 0;
    let lost = 0;
    const read = async ({ ws, path: rel }) => {
      const f = await vfs.open(await openFor(session, String(ws)), rel);
      try {
        size += f.size;
        if (size > MAX_IMAGE_BYTES) throw new HttpError(413, 'ETOOBIG', 'The images of this email are too large together (28 MB at most)');
        return (await f.handle.readFile()).toString('base64');
      } finally {
        await f.handle.close();
      }
    };
    const parts = await mapFew(wanted, async (p) => {
      let data = typeof p.data === 'string' ? p.data : '';
      if (p.file && typeof p.file === 'object') {
        try {
          data = await read(p.file);
        } catch (err) {
          // Gone meanwhile: the email is drawn without it, as an inbox would.
          if (err.code !== 'ENOENT' && err.code !== 'EISDIR') throw err;
        }
      }
      if (!data) lost++;
      return data ? { cid: p.cid, filename: String(p.filename || ''), contentType: String(p.contentType || ''), data } : null;
    });
    return { parts: parts.filter(Boolean), lost };
  }

  /** The email as it is drawn, from what a page sent. */
  async function parse(session, b) {
    const html = typeof b.html === 'string' ? b.html : '';
    if (!html.trim()) throw new HttpError(400, 'EEMPTY', 'The email is empty.');
    const port = Math.round(Number(b.port)) || 0;
    if (port && !(port >= 1024 && port <= 65535)) throw new HttpError(400, 'EPORT', 'That isn’t a port of the worker');
    const { parts, lost } = await images(session, b.inline);
    return {
      html,
      inline: parts,
      mode: b.mode === 'outlook' ? 'outlook' : 'word',
      width: clamp(b.width, 200, 1600, 820),
      dpi: clamp(b.dpi, 96, 192, 96),
      dark: b.dark === true,
      fresh: b.fresh === true,
      backend: b.backend === 'worker' || b.backend === 'wine' ? b.backend : '',
      port,
      lost,
    };
  }
  function keyOf(r) {
    const hash = crypto.createHash('sha256');
    hash.update(JSON.stringify([1, r.backend, r.mode, r.width, r.dpi, r.mode === 'outlook' && r.dark, r.html]));
    for (const p of r.inline) hash.update(`\n${JSON.stringify(p.cid)} `).update(p.data);
    return hash.digest('hex');
  }

  const draw = {
    async worker(r) {
      let found = await findWorker(r.port);
      if (!found && !r.port && worker?.wake) {
        await worker.wake();
        found = await findWorker(0);
      }
      if (!found) throw new HttpError(503, 'EWORKER', 'The Outlook worker isn’t running on this PC');
      const body = Buffer.from(JSON.stringify({ html: r.html, inline: r.inline, mode: r.mode, width: r.width, dpi: r.dpi, dark: r.dark, fresh: r.fresh }));
      const a = await askWorker(found.port, 'POST', '/render', body, 180e3).catch((err) => {
        throw new HttpError(err.code === 'ESLOW' ? 504 : 503, err.code === 'ESLOW' ? 'ESLOW' : 'EWORKER', err.code === 'ESLOW' ? err.message : 'The Outlook worker stopped while it was drawing');
      });
      if (a.status !== 200) {
        let said = {};
        try {
          said = JSON.parse(a.body.toString('utf8'));
        } catch {
          // no reason given
        }
        throw new HttpError(a.status >= 400 ? a.status : 502, 'ERENDER', String(said.error || `The render failed (${a.status})`));
      }
      const headers = {};
      for (const [name, value] of Object.entries(a.headers)) if (name.startsWith('x-outlook-')) headers[name] = String(value);
      return { png: a.body, headers };
    },
    async wine(r) {
      const api = wine();
      if (!api) throw new HttpError(503, 'EWINE', 'Outlook under Wine isn’t set up on this server');
      try {
        const out = await api.render(r);
        return { png: out.png, headers: Object.fromEntries(Object.entries(out.headers).map(([k, v]) => [k.toLowerCase(), String(v)])) };
      } catch (err) {
        if (err.status) throw new HttpError(err.status, err.setup ? 'EWINE' : 'ERENDER', err.message);
        throw err;
      }
    },
  };

  /** The picture of a parsed request: `{ png, headers, kept }`; null when nobody waits for it any more. */
  async function picture(r, gone = new Promise(() => undefined), left = () => false) {
    // Nobody named: the PC's own Office first, else the farm, else what the worker says about itself.
    r.backend ||= (await findWorker(r.port)) || !wine()?.status().online ? 'worker' : 'wine';
    const key = keyOf(r);
    if (!r.fresh) {
      const hit = await cache.get(key);
      const old = hit && ((hit.info.until && Date.now() > hit.info.until) || (version && hit.info.version && hit.info.version !== version));
      if (hit && !old) return { png: hit.png, headers: hit.info.headers, kept: true };
    }
    if (left()) return null;
    return queue.add(
      r.fresh ? `${key} again` : key,
      r.backend,
      async () => {
        const out = await draw[r.backend](r);
        // Without all its pictures: next time they may be there.
        if (!r.lost && !(Number(out.headers['x-outlook-missing']) > 0)) {
          const passing = r.mode === 'outlook' || /(?:src|background)\s*=\s*["']?\s*https?:|url\(\s*["']?\s*https?:/i.test(r.html);
          await cache
            .set(key, out.png, { headers: out.headers, ...(r.backend === 'worker' && version ? { version } : {}), ...(passing ? { until: Date.now() + DAY } : {}) })
            .catch((err) => log(`[daemon] a render couldn’t be kept: ${err.message}`));
        }
        return out;
      },
      gone,
    );
  }

  async function render(req, res, session) {
    const gone = new Promise((resolve) => res.on('close', resolve));
    const r = await parse(session, await readJson(req, MAX_BODY));
    const out = await picture(r, gone, () => res.destroyed);
    if (!out || res.destroyed) return;
    res.writeHead(200, { ...out.headers, ...(out.kept ? { 'x-outlook-cache': 'hit', 'x-outlook-ms': '0' } : {}), 'Content-Type': 'image/png', 'Content-Length': out.png.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(out.png);
  }

  /** For the server itself (tools/review-api.js): `{ html, inline }` as Classic Outlook draws it. */
  const forReview = async ({ html, inline }) => (await picture(await parse(null, { html, inline: inline.filter((p) => p.data), mode: 'word', width: 820 }))).png;
  const canDraw = async () => !!(await findWorker(0)) || !!wine()?.status().online;

  const portOf = (url) => Math.round(Number(url.searchParams.get('port'))) || 0;
  /** What each takes: everyone sees whether renders are there, drawing keeps this PC busy. */
  const routes = {
    'GET /status': ['viewer', async (_req, res, _session, url) => {
      const [found, size] = await Promise.all([findWorker(portOf(url)), cache.size()]);
      send(res, 200, { worker: found && { ...found.status, port: found.port }, wine: wine()?.status() ?? null, cache: size, waiting: queue.size() });
    }],
    'POST ': ['editor', render],
    'POST /quit': ['owner', async (_req, res, _session, url) => {
      const found = await findWorker(portOf(url));
      const a = found && (await askWorker(found.port, 'POST', '/quit', null, 5000).catch(() => null));
      send(res, 200, { ok: a?.status === 200 });
    }],
    'DELETE /cache': ['owner', async (_req, res) => {
      await cache.clear();
      send(res, 200, await cache.size());
    }],
  };

  return {
    route: (method, rest) => (Object.hasOwn(routes, `${method} ${rest}`) ? routes[`${method} ${rest}`] : null),
    cache,
    forReview,
    canDraw,
  };
}

module.exports = { createRenderGateway };
