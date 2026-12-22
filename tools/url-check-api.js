'use strict';

/**
 * Opens the links and images of an email and says which ones are dead.
 *
 *   POST /api/check-urls   { urls: [{ url, kind: 'link' | 'image' }] }   (≤ 100)
 *                          → { results: [{ url, status, error?, final?, bytes?, type? }] }
 *
 * The browser can't do this itself (CORS). Public http(s) addresses only:
 * private and loopback ones are refused at connect time, on every redirect
 * too (safeLookup in outlook-render-api.js). Nothing of a page's content is
 * returned, only its status, final address, and an image's size and type.
 * Node built-ins only: part of the portable package.
 */
const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');
const { isPrivateAddress, safeLookup, typeOf } = require('./outlook-render-api.js');
const { sameOrigin } = require('./mail-api.js');

const MAX_URLS = 100;
const MAX_BODY = 256 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;
const PARALLEL = 6;
/** Requests answered at once, whoever asks. */
const MAX_RUNS = 4;
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; email-link-check/1)', Accept: '*/*', 'Accept-Language': 'en' };

/** What went wrong, for people. */
const REASONS = {
  ENOTFOUND: 'No such site',
  EAI_AGAIN: 'Couldn’t look up the site (no internet?)',
  ENETUNREACH: 'No internet',
  ECONNREFUSED: 'The site refused the connection',
  ECONNRESET: 'The site closed the connection',
  ETIMEDOUT: 'No answer in time',
  EBLOCKED: 'Not a public address',
  EREDIRECTS: 'Redirects in circles',
  CERT_HAS_EXPIRED: 'The site’s certificate expired',
  ERR_TLS_CERT_ALTNAME_INVALID: 'The site’s certificate is for another name',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'The site’s certificate isn’t trusted',
  SELF_SIGNED_CERT_IN_CHAIN: 'The site’s certificate isn’t trusted',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'The site’s certificate isn’t trusted',
};
/** No internet at all: not the link's fault. */
const OFFLINE = new Set(['EAI_AGAIN', 'ENETUNREACH']);

/**
 * One address. A link stops at the headers; an image is read (≤ 8 MB) for
 * its size and whether it is one.
 */
function openUrl(url, { kind = 'link', timeout = 10000, redirects = 6, lookup = safeLookup, blocked = isPrivateAddress } = {}) {
  return new Promise((resolve) => {
    let done = false;
    let req = null;
    let timer = null;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      req && req.destroy();
      resolve(r);
    };
    const fail = (code) => finish({ status: 0, code, error: REASONS[code] || 'Couldn’t open it' });
    const visit = (address, left) => {
      if (done) return;
      let u;
      try {
        u = new URL(address);
      } catch {
        return finish({ status: 0, code: 'EURL', error: 'Not a web address' });
      }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return finish({ status: 0, code: 'EURL', error: 'Not a web address' });
      const host = u.hostname.replace(/^\[|\]$/g, '');
      if (net.isIP(host) && blocked(host)) return fail('EBLOCKED');
      u.username = '';
      u.password = '';
      const lib = u.protocol === 'https:' ? https : http;
      const r = lib.get(u, { lookup, headers: HEADERS, agent: false }, (res) => {
        const final = u.toString() === url ? undefined : u.toString();
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          r.destroy();
          if (left <= 0) return fail('EREDIRECTS');
          let next;
          try {
            next = new URL(res.headers.location, u).toString();
          } catch {
            return finish({ status: res.statusCode, final, error: 'Redirects to a broken address' });
          }
          return visit(next, left - 1);
        }
        const type = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        if (kind !== 'image' || res.statusCode < 200 || res.statusCode >= 300) return finish({ status: res.statusCode, final, type });
        const chunks = [];
        let bytes = 0;
        res.on('data', (c) => {
          bytes += c.length;
          if (chunks.length < 1) chunks.push(c);
          if (bytes > MAX_IMAGE) finish({ status: res.statusCode, final, type, bytes });
        });
        res.on('end', () => finish({ status: res.statusCode, final, bytes, type: typeOf(type, chunks[0], '') || type }));
        res.on('error', (e) => fail(e.code));
      });
      req = r;
      // A destroyed first hop's error doesn't count once the next one runs.
      r.on('error', (e) => r === req && fail(e.code));
    };
    timer = setTimeout(() => fail('ETIMEDOUT'), timeout);
    visit(url, redirects);
  });
}

const online = () => new Promise((resolve) => dns.lookup('example.com', (err) => resolve(!err)));

/** Check several, a few at a time, each address once. */
async function checkUrls(list, opts = {}) {
  const out = new Array(list.length);
  const seen = new Map();
  let next = 0;
  let unknown = 0;
  const work = async () => {
    while (next < list.length) {
      const i = next++;
      const { url, kind } = list[i];
      const key = `${kind} ${url.split('#')[0]}`;
      if (!seen.has(key)) seen.set(key, openUrl(url, { ...opts, kind }));
      const { code, ...r } = await seen.get(key);
      if (code === 'ENOTFOUND') unknown++;
      out[i] = { url, ...r, ...(OFFLINE.has(code) ? { offline: true } : {}) };
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, list.length) }, work));
  // Windows says "no such site" for every site when it is offline.
  if (unknown === list.length && !opts.lookup && !(await online())) out.forEach((r) => (r.offline = true));
  return out;
}

/** `{ urls }` → the list to check, or `{ error }`. */
function parseUrls(body) {
  const list = body && Array.isArray(body.urls) ? body.urls : null;
  if (!list || !list.length) return { error: 'No addresses to check.' };
  if (list.length > MAX_URLS) return { error: `At most ${MAX_URLS} addresses at once.` };
  const urls = list.map((x) => ({ url: String((x && x.url) || ''), kind: x && x.kind === 'image' ? 'image' : 'link' }));
  if (urls.some((x) => !/^https?:\/\//i.test(x.url) || x.url.length > 4000)) return { error: 'Only http(s) addresses can be checked.' };
  return { urls };
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}

function createUrlCheckApi(opts = {}) {
  let runs = 0;
  /** Handles the request if it is for this API; else returns false. */
  return (req, res) => {
    if ((req.url || '').split('?')[0] !== '/api/check-urls') return false;
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST' });
      res.end();
      return true;
    }
    if (!sameOrigin(req) || !/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return json(res, 403, { error: 'Forbidden.' }), true;
    if (runs >= MAX_RUNS) return json(res, 429, { error: 'Busy checking other emails: try again in a moment.' }), true;
    runs++;
    const chunks = [];
    let size = 0;
    let over = false;
    let released = false;
    const release = () => {
      if (!released) runs--;
      released = true;
    };
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) over = true;
      else chunks.push(c);
    });
    req.on('error', release);
    req.on('aborted', release);
    req.on('end', async () => {
      try {
        if (over) return json(res, 413, { error: 'Too many addresses.' });
        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          return json(res, 400, { error: 'Not JSON.' });
        }
        const parsed = parseUrls(body);
        if (parsed.error) return json(res, 400, { error: parsed.error });
        json(res, 200, { results: await checkUrls(parsed.urls, opts) });
      } catch {
        if (!res.headersSent) json(res, 500, { error: 'The check failed.' });
      } finally {
        release();
      }
    });
    return true;
  };
}

module.exports = { createUrlCheckApi, checkUrls, openUrl, parseUrls };
