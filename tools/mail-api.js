'use strict';

/**
 * Test-send endpoint for the hosted app, mounted by `mahmail-serve`.
 *
 *   GET  /api/send   → { enabled, from }
 *   GET  /api/send/settings → { key, keyHint, keyFromEnv, from, allowed, writable }
 *   POST /api/send/settings ← { key?, from?, allowed? }  saves them into .env
 *   POST /api/send   ← { to: string | string[], subject, html?, text?, inline?: [{ cid, filename, contentType, data }],
 *                       attachments?: [{ filename, contentType, data }], replyTo?, fromName?, originalTo? }
 *
 * Sends through the Resend HTTP API. The key only ever lives on the server,
 * in the repo's git-ignored `.env` (see `.env.example`), re-read on each
 * request so edits apply without a restart. Real env vars take precedence:
 *
 *   RESEND_API_KEY       Resend key, "Sending access" only
 *   MAIL_FROM            sender on the verified domain
 *   ALLOWED_RECIPIENTS   comma list of addresses / @domains, or *
 *   SEND_HOURLY_LIMIT    sends per person per hour (default 10; a multi-email send counts once)
 *   SEND_DAILY_LIMIT     recipients per day, whole server (default 90; Resend free is 100/day)
 *   SEND_MAX_RECIPIENTS  per send (default 10)
 *
 * The portable package ships without the key (tools/package-app.js strips it):
 * Settings in the app pastes one in through /api/send/settings. Only requests
 * made on this computer may change it (never through the Cloudflare Tunnel).
 */

const fs = require('fs');
const path = require('path');

const ENV_FILE = path.join(__dirname, '..', '.env');
const MAX_BODY = 15 * 1024 * 1024;
const EMAIL_RE = /^[^\s@<>(),;:"[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/** Parse KEY=value lines (no interpolation); quotes around values are stripped. */
function parseEnv(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    out[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

function readEnvFile(file = ENV_FILE) {
  try {
    return parseEnv(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Set KEY=value lines in a .env text, keeping every other line (and comments)
 * as they are; `''` removes the key. New keys go at the end.
 */
function setEnvValues(text, values) {
  const lines = String(text || '').split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const done = new Set();
  const out = [];
  for (const line of lines) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (m && Object.prototype.hasOwnProperty.call(values, m[1])) {
      if (done.has(m[1])) continue;
      done.add(m[1]);
      if (values[m[1]] !== '') out.push(`${m[1]}=${values[m[1]]}`);
      continue;
    }
    out.push(line);
  }
  for (const [k, v] of Object.entries(values)) if (!done.has(k) && v !== '') out.push(`${k}=${v}`);
  return out.join('\n') + '\n';
}

function writeEnvValues(values, file = ENV_FILE) {
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    // no .env yet
  }
  fs.writeFileSync(file, setEnvValues(text, values), { mode: 0o600 });
}

/** A request made on this computer, not passed on by a proxy or the Cloudflare Tunnel. */
function isLocalRequest(req) {
  const h = req.headers;
  if (h['cf-connecting-ip'] || h['cf-ray'] || h['x-forwarded-for'] || h['x-real-ip'] || h.forwarded) return false;
  const ip = String(req.socket.remoteAddress || '');
  return ip === '::1' || ip === '127.0.0.1' || ip === '::ffff:127.0.0.1';
}

const KEY_RE = /^re_[A-Za-z0-9_-]{8,200}$/;
/** `re_…wxyz`: enough to tell keys apart, never the key. */
const keyHint = (key) => (key ? `re_…${key.slice(-4)}` : '');

function config(env) {
  env = env || { ...readEnvFile(), ...process.env };
  return {
    key: (env.RESEND_API_KEY || '').trim(),
    from: (env.MAIL_FROM || '').trim(),
    allowed: (env.ALLOWED_RECIPIENTS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    hourly: Number(env.SEND_HOURLY_LIMIT) || 10,
    daily: Number(env.SEND_DAILY_LIMIT) || 90,
    maxTo: Number(env.SEND_MAX_RECIPIENTS) || 10,
  };
}

/** `*`, an exact address, or `@domain` (which also matches subdomains). */
function recipientAllowed(to, allowed) {
  const addr = String(to).trim().toLowerCase();
  if (!EMAIL_RE.test(addr)) return false;
  const domain = addr.slice(addr.lastIndexOf('@') + 1);
  return allowed.some((rule) => {
    if (rule === '*') return true;
    if (rule.startsWith('@')) {
      const d = rule.slice(1);
      return domain === d || domain.endsWith(`.${d}`);
    }
    return rule === addr;
  });
}

/** Who is sending: the Cloudflare Access login when there is one, else the client IP. */
function senderId(req) {
  const h = req.headers;
  return String(h['cf-access-authenticated-user-email'] || h['cf-connecting-ip'] || req.socket.remoteAddress || 'unknown').toLowerCase();
}

/** How long one batch (several emails sent with one click) counts as a single send. */
const BATCH_MS = 10 * 60e3;

/**
 * Sliding-window counters, in memory (reset on restart; Resend enforces its own caps too).
 * A `batch` id groups the posts of one multi-email send: it counts once against the
 * hourly limit, while every recipient of every email still counts against the daily one.
 */
function createLimiter(now = () => Date.now()) {
  const hits = new Map();
  const batches = new Map();
  let all = [];
  const prune = (list, ms) => list.filter((t) => now() - t < ms);
  const inBatch = (id, batch) => {
    if (!batch) return false;
    batches.forEach((t, k) => now() - t >= BATCH_MS && batches.delete(k));
    return batches.has(`${id} ${batch}`);
  };
  return {
    /** `n` = recipients in this send (the daily cap counts recipients, the hourly one sends). */
    check(id, { hourly, daily }, n = 1, batch = '') {
      all = prune(all, 864e5);
      const mine = prune(hits.get(id) || [], 36e5);
      hits.set(id, mine);
      if (all.length + n > daily) {
        const left = Math.max(0, daily - all.length);
        return left ? `Only ${left} more test email${left === 1 ? '' : 's'} today. Use fewer recipients.` : 'The team has used today’s test sends. Try again tomorrow.';
      }
      if (mine.length >= hourly && !inBatch(id, batch)) return `You can send ${hourly} tests an hour. Try again in a bit.`;
      return null;
    },
    record(id, n = 1, batch = '') {
      for (let i = 0; i < n; i++) all.push(now());
      if (inBatch(id, batch)) return;
      batch && batches.set(`${id} ${batch}`, now());
      hits.set(id, [...(hits.get(id) || []), now()]);
    },
  };
}

/** `X-Send-Batch`: a short id the app sends with each email of a multi-email send. */
const batchOf = (req) => {
  const v = String(req.headers['x-send-batch'] || '');
  return /^[A-Za-z0-9_-]{6,40}$/.test(v) ? v : '';
};

/** A Content-ID as RFC 2392 wants it (`name@domain`). */
const CID_OK = /^[\w.=+-]+@[\w.-]+$/;

/**
 * Gives every inline part a proper, unique Content-ID (`logo` → `logo@mahmail`)
 * and points the HTML at it, letter for letter: strict clients (Apple Mail)
 * don't match `cid:Logo` with `<logo>`, nor an ID with spaces.
 */
function properCids(html, parts) {
  const exact = new Map();
  const loose = new Map();
  const taken = new Set();
  for (const part of parts) {
    const cid = part.content_id;
    let id = cid;
    if (!CID_OK.test(id) || taken.has(id.toLowerCase())) {
      const base = cid.replace(/@.*$/, '').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80) || 'image';
      id = `${base}@mahmail`;
      for (let n = 2; taken.has(id.toLowerCase()); n++) id = `${base}-${n}@mahmail`;
    }
    taken.add(id.toLowerCase());
    part.content_id = id;
    if (!exact.has(cid)) exact.set(cid, id);
    if (!loose.has(cid.toLowerCase())) loose.set(cid.toLowerCase(), id);
  }
  const find = (name) => exact.get(name) || loose.get(name.toLowerCase());
  const idOf = (ref) => {
    const m = /^\s*cid:(.*)$/is.exec(ref);
    if (!m) return '';
    const name = m[1].replace(/&amp;/gi, '&').trim();
    let plain = name;
    try {
      plain = decodeURIComponent(name);
    } catch {
      // As written.
    }
    return find(name) || find(plain) || '';
  };
  return html
    .replace(/(\s(?:src|background)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi, (m, a, dq, sq, bare) => {
      const id = idOf(dq ?? sq ?? bare ?? '');
      return id ? `${a}"cid:${id}"` : m;
    })
    .replace(/url\(\s*(&quot;|&#39;|['"]?)([^'")\n]*?)\1\s*\)/gi, (m, q, ref) => {
      const id = idOf(ref);
      return id ? `url(${q}cid:${id}${q})` : m;
    });
}

/** Validate the client payload and shape it for Resend. Returns { error } or { message }. */
function buildMessage(body, cfg) {
  if (!body || typeof body !== 'object') return { error: 'Bad request.' };
  const to = parseRecipients(body.to);
  if (!to.length) return { error: 'Add at least one email address.' };
  if (to.length > cfg.maxTo) return { error: `Up to ${cfg.maxTo} recipients per test.` };
  const bad = to.find((addr) => !EMAIL_RE.test(addr));
  if (bad) return { error: `“${bad}” isn’t a valid email address.` };
  const blocked = to.find((addr) => !recipientAllowed(addr, cfg.allowed));
  if (blocked) return { error: `Test emails can't go to ${blocked}.` };
  const html = String(body.html || '');
  const text = String(body.text || '');
  if (!html.trim() && !text.trim()) return { error: 'The email is empty.' };
  const subject = String(body.subject || 'Test email').replace(/[\r\n]+/g, ' ').trim().slice(0, 200) || 'Test email';
  const attachments = [];
  const addPart = (part, inline) => {
    const cid = inline ? String((part && part.cid) || '').slice(0, 127) : '';
    const data = String((part && part.data) || '');
    if ((inline && !cid) || !/^[A-Za-z0-9+/=\s]+$/.test(data)) return false;
    attachments.push({
      filename: String((part && part.filename) || cid || 'attachment').replace(/[\r\n"]+/g, '').slice(0, 200),
      content: data.replace(/\s+/g, ''),
      content_type: String((part && part.contentType) || 'application/octet-stream').replace(/[\r\n]+/g, ''),
      ...(cid ? { content_id: cid } : {}),
    });
    return true;
  };
  for (const part of Array.isArray(body.inline) ? body.inline.slice(0, 50) : []) {
    if (!addPart(part, true)) return { error: 'An embedded image could not be read.' };
  }
  for (const part of Array.isArray(body.attachments) ? body.attachments.slice(0, 20) : []) {
    if (!addPart(part, false)) return { error: 'An attachment could not be read.' };
  }
  const message = { from: fromWithName(cfg.from, body.fromName), to, subject };
  if (html.trim()) message.html = properCids(html, attachments.filter((a) => a.content_id));
  if (text.trim()) message.text = text;
  const replyTo = parseRecipients(body.replyTo || []).filter((a) => EMAIL_RE.test(a)).slice(0, 5);
  if (replyTo.length) message.reply_to = replyTo;
  const original = parseRecipients(body.originalTo || []).filter((a) => EMAIL_RE.test(a)).slice(0, 20).join(', ');
  if (original) message.headers = { 'X-Original-To': original.slice(0, 900) };
  if (attachments.length) message.attachments = attachments;
  return { message };
}

/** The verified sender with the file's display name: `"Shop" <test@verified.dev>`. */
function fromWithName(from, name) {
  const clean = String(name || '').replace(/[\r\n"<>\\]+/g, '').trim().slice(0, 80);
  if (!clean) return from;
  const m = String(from).match(/<([^>]+)>/);
  return `"${clean}" <${m ? m[1] : from}>`;
}

/** A string ("a@x, b@y; c@z") or an array of them → unique, trimmed addresses. */
function parseRecipients(value) {
  const list = (Array.isArray(value) ? value : [value]).flatMap((v) => String(v ?? '').split(/[\s,;]+/));
  const seen = new Set();
  return list
    .map((v) => v.trim())
    .filter((v) => v && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('The email is too large to send (15 MB max).'), { status: 413 }));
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

/** Only accept posts from the app's own pages (blocks other sites riding a colleague's login). */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function createMailApi({ env, envFile = ENV_FILE, fetchImpl = globalThis.fetch, log = console.log, isLocal = isLocalRequest } = {}) {
  const limiter = createLimiter();
  const current = () => config(env || { ...readEnvFile(envFile), ...process.env });

  /** Settings: what's set (never the key itself) and, from this computer, saving it. */
  function settings(req, res) {
    const fromEnv = !env && Boolean((process.env.RESEND_API_KEY || '').trim());
    const writable = !env && isLocal(req);
    const state = () => {
      const c = current();
      return { key: Boolean(c.key), keyHint: keyHint(c.key), keyFromEnv: fromEnv, from: c.from, allowed: c.allowed.join(', '), writable, enabled: Boolean(c.key && c.from && c.allowed.length) };
    };
    if (req.method === 'GET') return json(res, 200, state());
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'GET, POST' });
      return res.end();
    }
    if (!sameOrigin(req) || !/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return json(res, 403, { error: 'Forbidden.' });
    if (!writable) return json(res, 403, { error: 'Sending settings can only be changed on the computer running the server.' });
    readJson(req)
      .then((body) => {
        const values = {};
        if (body && typeof body.key === 'string') {
          const key = body.key.trim();
          if (key && !KEY_RE.test(key)) return json(res, 400, { error: 'That doesn’t look like a Resend key (re_…).' });
          values.RESEND_API_KEY = key;
        }
        if (body && typeof body.from === 'string') {
          const from = body.from.replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
          const addr = (from.match(/<([^>]+)>/) || [, from])[1].trim();
          if (from && !EMAIL_RE.test(addr)) return json(res, 400, { error: `“${from}” isn’t a valid sender.` });
          values.MAIL_FROM = from;
        }
        if (body && typeof body.allowed === 'string') {
          const rules = body.allowed.split(/[\s,;]+/).map((r) => r.trim()).filter(Boolean);
          const bad = rules.find((r) => r !== '*' && !EMAIL_RE.test(r.startsWith('@') ? `x${r}` : r));
          if (bad) return json(res, 400, { error: `“${bad}” isn’t an address, @domain or *.` });
          values.ALLOWED_RECIPIENTS = rules.join(',');
        }
        if (!Object.keys(values).length) return json(res, 400, { error: 'Nothing to save.' });
        writeEnvValues(values, envFile);
        log(`[send] settings saved: ${Object.keys(values).join(', ')}`);
        json(res, 200, { ok: true, ...state() });
      })
      .catch((err) => {
        if (!res.headersSent) json(res, err.status || 500, { error: err.status ? err.message : 'Couldn’t save the settings.' });
        if (!err.status) log(`[send] settings error: ${err.message}`);
      });
  }

  /** Returns true when the request was handled. */
  return function handle(req, res) {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/api/send/settings') return settings(req, res), true;
    if (pathname !== '/api/send') return false;
    const cfg = current();
    const enabled = Boolean(cfg.key && cfg.from && cfg.allowed.length);

    if (req.method === 'GET') {
      json(res, 200, { enabled, from: enabled ? cfg.from : '' });
      return true;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'GET, POST' });
      res.end();
      return true;
    }
    if (!enabled) return json(res, 503, { error: 'Sending isn’t set up on this server.' }), true;
    if (!sameOrigin(req) || !/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) {
      return json(res, 403, { error: 'Forbidden.' }), true;
    }

    const id = senderId(req);
    const batch = batchOf(req);
    const limited = limiter.check(id, cfg, 1, batch);
    if (limited) return json(res, 429, { error: limited }), true;

    readJson(req)
      .then(async (body) => {
        const built = buildMessage(body, cfg);
        if (built.error) return json(res, 400, { error: built.error });
        const n = built.message.to.length;
        const over = n > 1 && limiter.check(id, cfg, n, batch);
        if (over) return json(res, 429, { error: over });
        limiter.record(id, n, batch);
        const r = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(built.message),
        });
        const out = await r.json().catch(() => ({}));
        log(`[send] ${new Date().toISOString()} ${id} -> ${built.message.to.join(', ')} ${r.status}${out.id ? ` ${out.id}` : ''}`);
        if (!r.ok) return json(res, 502, { error: `Resend: ${out.message || `error ${r.status}`}` });
        json(res, 200, { ok: true, id: out.id, to: built.message.to });
      })
      .catch((err) => {
        if (!res.headersSent) json(res, err.status || 500, { error: err.status ? err.message : 'Sending failed.' });
        if (!err.status) log(`[send] error: ${err.message}`);
      });
    return true;
  };
}

module.exports = { createMailApi, parseEnv, setEnvValues, isLocalRequest, parseRecipients, recipientAllowed, buildMessage, createLimiter, config, sameOrigin };
