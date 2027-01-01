'use strict';

/**
 * Real Classic Outlook renders on this server: the Wine farm
 * (tools/wine-outlook-farm.js), mounted by `mahmail-serve` and the dev server.
 *
 *   GET  /api/outlook-render/status → { app: 'mahmail-wine', enabled, online, goldenReady, engines, reason,
 *                                       activeSlots, busySlots, maxSlots, queueDepth, cacheSize }
 *   POST /api/outlook-render        ← { html, inline?: [{ cid, filename, contentType, data }], mode?: 'outlook'|'word',
 *                                       width?: 820, dpi?: 96|120, fresh? }
 *                                   → image/png (X-Outlook-Mode, -Ms, -Cache, -Slot, -Missing, -Fallback, -Scale)
 *   POST /api/outlook-render/batch  ← { items: [{ id, html, inline?, mode?, width?, dpi? }] }
 *                                   → { results: [{ id, ok, pngBase64?, ms?, cached?, slot?, error? }] }
 *
 * The email's images go to Office inside the message: `cid:` parts from the
 * request, `data:` images unpacked, this server's `/placeholders/…` drawn
 * here, and remote http(s) images fetched once here (public addresses only,
 * 5 MB each), so Outlook under Wine never goes online.
 *
 * Settings (env or the repo's .env): WINE_MAX_WORKERS (4), WINE_MAX_RSS_MB,
 * WINE_IDLE_TTL_MS, WINE_RECYCLE_AFTER, WINE_JOB_TIMEOUT_MS, WINE_GOLDEN_PREFIX,
 * WINE_WORK_DIR, OUTLOOK_CACHE_MAX (200), OUTLOOK_BACKEND (wine | off).
 */

const crypto = require('crypto');
const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');
const path = require('path');

const MAX_BODY = 20 * 1024 * 1024;
const MAX_BATCH_BODY = 60 * 1024 * 1024;
const MAX_BATCH = 60;
const MAX_IMAGE = 5 * 1024 * 1024;
const MAX_IMAGES = 80;
const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/svg+xml': 'svg' };

/* ---------------- addresses ---------------- */

function v4Private(ip) {
  const p = ip.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !(n >= 0 && n <= 255))) return true;
  const [a, b] = p;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && p[2] === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

/** Loopback, private, link-local, CGNAT, multicast, reserved: never fetched. */
function isPrivateAddress(ip) {
  const kind = net.isIP(ip);
  if (kind === 4) return v4Private(ip);
  if (kind !== 6) return true;
  const s = ip.toLowerCase();
  const mapped = /^(?:0*:)*(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(s) || /^64:ff9b::(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (mapped) return v4Private(mapped[1]);
  if (s === '::' || s === '::1') return true;
  const first = parseInt(s.split(':')[0] || '0', 16);
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00 || s.startsWith('::ffff:') || s.startsWith('2001:db8');
}

/** dns.lookup that refuses names resolving to a private address (checked at connect time: no rebinding). */
function safeLookup(hostname, options, cb) {
  if (typeof options === 'function') (cb = options), (options = {});
  dns.lookup(hostname, { all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) return cb(Object.assign(new Error(`${hostname} is not a public address`), { code: 'EBLOCKED' }));
    if (options && options.all) return cb(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  });
}

/** A remote image (public http(s) only, ≤ 5 MB, ≤ 3 redirects): `{ data, type }` or null. */
function fetchImage(url, { redirects = 3, timeout = 8000 } = {}) {
  return new Promise((resolve) => {
    let u;
    try {
      u = new URL(url);
    } catch {
      return resolve(null);
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return resolve(null);
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && isPrivateAddress(host)) return resolve(null);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(u, { lookup: safeLookup, timeout, headers: { 'User-Agent': 'mahmail-render/1', Accept: 'image/*' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume();
        return resolve(fetchImage(new URL(res.headers.location, u).toString(), { redirects: redirects - 1, timeout }));
      }
      if (res.statusCode !== 200) return res.resume(), resolve(null);
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_IMAGE) {
          req.destroy();
          resolve(null);
        } else chunks.push(c);
      });
      res.on('end', () => {
        const data = Buffer.concat(chunks);
        const type = typeOf(res.headers['content-type'], data, u.pathname);
        resolve(type ? { data, type } : null);
      });
      res.on('error', () => resolve(null));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}

/* ---------------- the message ---------------- */

function typeOf(header, d, name) {
  const h = String(header || '').split(';')[0].trim().toLowerCase();
  if (h.startsWith('image/')) return h;
  if (d && d.length >= 12) {
    if (d[0] === 0x89 && d[1] === 0x50) return 'image/png';
    if (d[0] === 0xff && d[1] === 0xd8) return 'image/jpeg';
    if (d.slice(0, 3).toString('latin1') === 'GIF') return 'image/gif';
    if (d.slice(0, 4).toString('latin1') === 'RIFF' && d.slice(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  }
  let ext = path.extname(String(name || '')).slice(1).toLowerCase();
  if (ext === 'jpeg') ext = 'jpg';
  return Object.keys(MIME_EXT).find((k) => MIME_EXT[k] === ext) || '';
}

const ATTR_RE = /(\s(?:src|background)\s*=\s*)(["'])([^"']*)\2/gi;
const CSS_RE = /url\(\s*(&quot;|['"]?)([^\n]*?)\1\s*\)/gi;
const DATA_RE = /^data:(image\/[\w.+-]+)(?:;[^,]*)?;base64,(.*)$/is;
const decodeRef = (s) => s.replace(/&amp;|&#38;/g, '&').trim();

/** Every image the email names (attributes, VML, CSS url()). */
function imageRefs(html) {
  const seen = new Set();
  for (const m of html.matchAll(ATTR_RE)) m[3].trim() && seen.add(m[3]);
  for (const m of html.matchAll(CSS_RE)) m[2].trim() && seen.add(m[2]);
  return [...seen];
}

function withCharset(html) {
  if (/<meta[^>]+charset/i.test(html)) return html;
  const meta = '<meta http-equiv="Content-Type" content="text/html; charset=utf-8">';
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + meta);
  return `<!DOCTYPE html><html><head>${meta}</head><body>${html}</body></html>`;
}

const wrap76 = (buf) => buf.toString('base64').replace(/.{76}(?=.)/g, '$&\r\n');

/**
 * The email with every image inside it: `.mht` (Word) or `.eml` (Outlook).
 * `resolve(url)` → `{ data, type }` or null, for anything not `cid:`/`data:`.
 */
async function buildMessage(html, inline, { mht, subject = '', resolve = async () => null }) {
  let missing = 0;
  const parts = [];
  const map = new Map();
  const byCid = new Map();
  for (const p of Array.isArray(inline) ? inline : []) {
    if (!p || typeof p.cid !== 'string' || typeof p.data !== 'string') continue;
    const key = p.cid.toLowerCase();
    if (!byCid.has(key)) byCid.set(key, p);
  }
  const add = (data, type, name) => {
    const ext = MIME_EXT[type] || path.extname(String(name || '')).slice(1).toLowerCase() || 'bin';
    const file = `image${String(parts.length + 1).padStart(3, '0')}.${ext}`;
    const part = { data, type: type || 'application/octet-stream', file, cid: `${file}@mahmail` };
    parts.push(part);
    return part;
  };
  const pending = [];
  for (const raw of imageRefs(html).slice(0, MAX_IMAGES * 2)) {
    const url = decodeRef(raw);
    if (/^cid:/i.test(url)) {
      const p = byCid.get(url.slice(4).toLowerCase());
      if (!p) {
        missing++;
        continue;
      }
      const data = Buffer.from(p.data, 'base64');
      map.set(raw, add(data, typeOf(p.contentType, data, p.filename), p.filename));
    } else if (/^data:image\//i.test(url)) {
      const m = DATA_RE.exec(url);
      if (m) map.set(raw, add(Buffer.from(m[2], 'base64'), m[1].toLowerCase(), ''));
      else missing++;
    } else if (pending.length < MAX_IMAGES) {
      pending.push(raw);
    }
  }
  const got = await Promise.all(pending.map((raw) => Promise.resolve(resolve(decodeRef(raw))).catch(() => null)));
  pending.forEach((raw, i) => {
    const r = got[i];
    if (r && r.data && r.type) map.set(raw, add(r.data, r.type, ''));
    else if (/^(https?:)?\/\//i.test(decodeRef(raw)) || decodeRef(raw).startsWith('/')) missing++;
  });

  const link = (p) => (mht ? `email_files/${p.file}` : `cid:${p.cid}`);
  const body = withCharset(
    html.replace(ATTR_RE, (m, a, q, v) => (map.has(v) ? `${a}${q}${link(map.get(v))}${q}` : m)).replace(CSS_RE, (m, q, v) => (map.has(v) ? `url(${q}${link(map.get(v))}${q})` : m)),
  );

  const boundary = `----=_mahmail_${crypto.randomBytes(12).toString('hex')}`;
  const o = [];
  if (mht) {
    o.push(`MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="${boundary}"; type="text/html"\r\n\r\n`);
    o.push(`--${boundary}\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/mahmail/email.htm\r\n\r\n`);
    o.push(`${wrap76(Buffer.from(body, 'utf8'))}\r\n`);
    for (const p of parts) {
      o.push(`--${boundary}\r\nContent-Type: ${p.type}\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/mahmail/email_files/${p.file}\r\n\r\n${wrap76(p.data)}\r\n`);
    }
  } else {
    o.push(`From: mahMail <render@mahmail.invalid>\r\nTo: preview@mahmail.invalid\r\nSubject: ${String(subject).replace(/[\r\n]+/g, ' ')}\r\n`);
    o.push(`Date: ${new Date().toUTCString()}\r\nMessage-ID: <${crypto.randomBytes(16).toString('hex')}@mahmail>\r\nMIME-Version: 1.0\r\n`);
    o.push(`Content-Type: multipart/related; boundary="${boundary}"; type="text/html"\r\n\r\n`);
    o.push(`--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(Buffer.from(body, 'utf8'))}\r\n`);
    for (const p of parts) {
      o.push(
        `--${boundary}\r\nContent-Type: ${p.type}; name="${p.file}"\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <${p.cid}>\r\nContent-Disposition: inline; filename="${p.file}"\r\n\r\n${wrap76(p.data)}\r\n`,
      );
    }
  }
  o.push(`--${boundary}--\r\n`);
  return { bytes: Buffer.from(o.join(''), 'utf8'), missing, parts: parts.length };
}

/* ---------------- cache ---------------- */

class Lru {
  constructor(max) {
    this.max = max;
    this.map = new Map();
  }
  get(k) {
    const v = this.map.get(k);
    if (v === undefined) return undefined;
    this.map.delete(k);
    this.map.set(k, v);
    return v;
  }
  set(k, v) {
    this.map.delete(k);
    this.map.set(k, v);
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
  get size() {
    return this.map.size;
  }
}

const cacheKey = (r) => crypto.createHash('sha256').update(JSON.stringify([r.html, (r.inline || []).map((p) => [p.cid, p.data]), r.mode, r.width, r.dpi])).digest('hex');

/* ---------------- requests ---------------- */

/** A render request, checked: `{ value }` or `{ error }`. */
function parseRequest(body, defaults = {}) {
  if (!body || typeof body !== 'object') return { error: 'Bad request.' };
  const html = typeof body.html === 'string' ? body.html : '';
  if (!html.trim()) return { error: 'The email is empty.' };
  if (html.length > 8 * 1024 * 1024) return { error: 'The email is too large (8 MB max).' };
  const mode = body.mode === undefined ? defaults.mode || 'outlook' : body.mode;
  if (mode !== 'outlook' && mode !== 'word') return { error: 'mode is outlook or word.' };
  const width = body.width === undefined ? 820 : Math.round(Number(body.width));
  if (!(width >= 200 && width <= 1600)) return { error: 'width is 200 to 1600.' };
  const dpi = Number(body.dpi) === 120 ? 120 : 96;
  const inline = (Array.isArray(body.inline) ? body.inline : [])
    .filter((p) => p && typeof p.cid === 'string' && typeof p.data === 'string')
    .slice(0, MAX_IMAGES)
    .map((p) => ({ cid: p.cid, filename: String(p.filename || ''), contentType: String(p.contentType || ''), data: p.data }));
  return { value: { html, inline, mode, width, dpi, fresh: Boolean(body.fresh), id: body.id === undefined ? undefined : String(body.id).slice(0, 200) } };
}

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error(`The request is too large (${Math.round(limit / 1048576)} MB max).`), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Bad request.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}

/** Posts only from the app's own pages (no Origin: a CLI on the server). */
function sameOriginOrNone(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

/**
 * @param {object} [o]
 * @param {object} [o.env]       settings (default: process.env over the repo's .env)
 * @param {object} [o.farm]      a Farm (tests); default: made on first use with the Wine driver
 * @param {object} [o.driver]    the farm's driver (default WineDriver)
 * @param {Function} [o.fetchImage]  remote image fetcher (tests)
 * @param {Function} [o.log]
 */
function createOutlookRenderApi(o = {}) {
  const env = o.env || { ...readDotEnv(), ...process.env };
  const enabled = String(env.OUTLOOK_BACKEND || 'wine').toLowerCase() !== 'off';
  const log = o.log || ((s) => console.log(s));
  const cache = new Lru(Math.max(0, Number(env.OUTLOOK_CACHE_MAX) || 200));
  const getImage = o.fetchImage || fetchImage;
  let placeholders = null;
  try {
    placeholders = require('./placeholders.js');
  } catch {
    // no placeholders
  }

  let driver = o.driver || null;
  let farm = o.farm || null;
  const getDriver = () => {
    if (driver) return driver;
    const { WineDriver } = require('./wine-outlook/driver.js');
    const { farmConfig } = require('./wine-outlook-farm.js');
    driver = new WineDriver({ ...farmConfig(env), env: { ...process.env } });
    return driver;
  };
  const getFarm = () => {
    if (farm) return farm;
    const { Farm, farmConfig } = require('./wine-outlook-farm.js');
    const cfg = farmConfig(env);
    farm = new Farm({ driver: getDriver(), ...cfg });
    farm.on('error-log', (s) => log(`[outlook-render] ${s}`));
    farm.on('slot', (e) => e.state !== 'stopping' && e.ms && log(`[outlook-render] slot ${e.n} ready in ${(e.ms / 1000).toFixed(1)} s (${e.dpi} dpi)`));
    return farm;
  };
  const check = () => {
    if (!enabled) return { ready: false, reason: 'Turned off on this server (OUTLOOK_BACKEND=off)', engines: { word: false, outlook: false } };
    try {
      return getDriver().check();
    } catch (err) {
      return { ready: false, reason: err.message, engines: { word: false, outlook: false } };
    }
  };

  /** Images that aren't `cid:`/`data:`: this server's placeholders, or public http(s). */
  const resolveImage = (url) => {
    const ph = /^(?:https?:\/\/[^/]+)?\/placeholders\/([^/?#]+)$/i.exec(url);
    if (ph && placeholders) {
      let spec = null;
      try {
        spec = placeholders.parseName(ph[1]);
      } catch {
        // malformed escape
      }
      if (spec) return { data: placeholders.placeholderPng(...spec), type: 'image/png' };
    }
    if (/^\/\//.test(url)) return getImage(`https:${url}`);
    if (/^https?:\/\//i.test(url)) return getImage(url);
    return null;
  };

  /** One render: `{ png, headers }` (cached by content; `keep: false` for who keeps them already). */
  async function renderOne(r, { keep = true } = {}) {
    const st = check();
    if (!st.ready) throw Object.assign(new Error(st.reason), { status: 503, setup: true });
    if (!st.engines[r.mode]) throw Object.assign(new Error(`${r.mode === 'word' ? 'Word' : 'Outlook'} isn’t installed in the server’s Office.`), { status: 503, setup: true });
    const key = cacheKey(r);
    const hit = keep && !r.fresh && cache.get(key);
    if (hit) return { png: hit.png, headers: { ...hit.headers, 'X-Outlook-Cache': 'hit', 'X-Outlook-Ms': '0' } };
    const id = crypto.randomBytes(6).toString('hex');
    const msg = await buildMessage(r.html, r.inline, { mht: r.mode === 'word', subject: `mahmail-${id}`, resolve: resolveImage });
    const out = await getFarm().render({ id, mode: r.mode, width: r.width, dpi: r.dpi, payload: msg.bytes });
    const headers = {
      'X-Outlook-Mode': r.mode,
      'X-Outlook-Ms': String(out.ms),
      'X-Outlook-Cache': 'miss',
      'X-Outlook-Missing': String(msg.missing),
      'X-Outlook-Slot': String(out.slot),
      'X-Outlook-Dark': 'off',
      'X-Outlook-Worker': 'wine',
      ...(out.headers || {}),
    };
    if (keep) cache.set(key, { png: out.png, headers });
    log(`[outlook-render] ${r.mode} ${r.width}px slot ${out.slot} ${out.ms} ms${out.waitedMs > 50 ? ` (+${out.waitedMs} ms queued)` : ''}${msg.missing ? ` ${msg.missing} image(s) missing` : ''}`);
    return { png: out.png, headers };
  }

  function status() {
    const st = check();
    const f = farm ? farm.status() : { activeSlots: 0, busySlots: 0, startingSlots: 0, queueDepth: 0, maxSlots: Number(require('./wine-outlook-farm.js').farmConfig(env).maxWorkers), lastError: '' };
    return {
      app: 'mahmail-wine',
      enabled,
      backend: 'wine',
      online: st.ready,
      goldenReady: Boolean(st.golden),
      engines: st.engines,
      office: st.office || '',
      reason: st.reason || '',
      activeSlots: f.activeSlots,
      busySlots: f.busySlots,
      startingSlots: f.startingSlots,
      maxSlots: f.maxSlots,
      queueDepth: f.queueDepth,
      lastError: f.lastError || '',
      cacheSize: cache.size,
    };
  }

  function handle(req, res) {
    const pathname = (req.url || '').split('?')[0];
    if (pathname !== '/api/outlook-render' && !pathname.startsWith('/api/outlook-render/')) return false;

    if (pathname === '/api/outlook-render/status') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET' }), res.end(), true;
      json(res, 200, status());
      return true;
    }
    const batch = pathname === '/api/outlook-render/batch';
    if (!batch && pathname !== '/api/outlook-render') return json(res, 404, { error: 'Not found.' }), true;
    if (req.method !== 'POST') return res.writeHead(405, { Allow: 'POST' }), res.end(), true;
    if (!sameOriginOrNone(req) || !/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return json(res, 403, { error: 'Forbidden.' }), true;

    readJson(req, batch ? MAX_BATCH_BODY : MAX_BODY)
      .then(async (body) => {
        if (!batch) {
          const p = parseRequest(body, { mode: env.WINE_DEFAULT_MODE });
          if (p.error) return json(res, 400, { error: p.error });
          const out = await renderOne(p.value);
          res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': out.png.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...out.headers });
          return res.end(out.png);
        }
        const items = Array.isArray(body && body.items) ? body.items : null;
        if (!items || !items.length) return json(res, 400, { error: 'items is a list of emails.' });
        if (items.length > MAX_BATCH) return json(res, 400, { error: `At most ${MAX_BATCH} emails per batch.` });
        const st = check();
        if (!st.ready) return json(res, 503, { error: st.reason, setup: true });
        const results = await Promise.all(
          items.map(async (item, i) => {
            const id = item && item.id !== undefined ? String(item.id) : String(i);
            const p = parseRequest(item, { mode: env.WINE_DEFAULT_MODE });
            if (p.error) return { id, ok: false, error: p.error };
            try {
              const out = await renderOne(p.value);
              return { id, ok: true, pngBase64: out.png.toString('base64'), ms: Number(out.headers['X-Outlook-Ms']) || 0, cached: out.headers['X-Outlook-Cache'] === 'hit', slot: Number(out.headers['X-Outlook-Slot']) || 0, missing: Number(out.headers['X-Outlook-Missing']) || 0, fallback: out.headers['X-Outlook-Fallback'] || '' };
            } catch (err) {
              return { id, ok: false, error: err.message };
            }
          }),
        );
        json(res, 200, { results });
      })
      .catch((err) => {
        if (res.headersSent) return;
        json(res, err.status || 500, { error: err.status ? err.message : 'The render failed.', ...(err.setup ? { setup: true } : {}) });
        if (!err.status) log(`[outlook-render] error: ${err.stack || err.message}`);
      });
    return true;
  }

  handle.status = status;
  /** For the daemon (tools/daemon/render.js), which keeps what was drawn on disk. */
  handle.render = async (body) => {
    const p = parseRequest(body, { mode: env.WINE_DEFAULT_MODE });
    if (p.error) throw Object.assign(new Error(p.error), { status: 400 });
    return renderOne(p.value, { keep: false });
  };
  handle.getFarm = getFarm;
  handle.shutdown = async () => {
    if (farm) await farm.shutdown();
    if (driver && driver.releaseLock) driver.releaseLock();
  };
  /** Connect-style, for the Vite dev server. */
  handle.middleware = (req, res, next) => (handle(req, res) ? undefined : next());
  return handle;
}

function readDotEnv() {
  try {
    return require('./mail-api.js').parseEnv(require('fs').readFileSync(path.join(__dirname, '..', '.env'), 'utf8'));
  } catch {
    return {};
  }
}

module.exports = { createOutlookRenderApi, buildMessage, imageRefs, isPrivateAddress, safeLookup, fetchImage, parseRequest, cacheKey, Lru, typeOf };
