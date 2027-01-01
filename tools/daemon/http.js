'use strict';

/** Small helpers the daemon's parts share: answers, bodies, errors, and a few jobs at a time. */

class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message || code);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

/** `body`: JSON, made already. */
function sendText(res, body, status = 200, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Length': Buffer.byteLength(body), ...headers });
  res.end(body);
}
const send = (res, status, data, headers) => sendText(res, JSON.stringify(data), status, headers);

/** What the file system says, as an answer. */
const FS_STATUS = { ENOENT: 404, ENOTDIR: 409, EISDIR: 409, EEXIST: 409, ENOTEMPTY: 409, EACCES: 403, EPERM: 403, EROFS: 403, EBUSY: 423, ENOSPC: 507, ENAMETOOLONG: 400 };

function sendError(res, err, log) {
  if (res.headersSent) return void res.destroy();
  if (err instanceof HttpError) return send(res, err.status, { error: err.message, code: err.code, ...err.extra });
  const status = FS_STATUS[err && err.code];
  if (status) return send(res, status, { error: err.message, code: err.code });
  if (log) log(`[daemon] ${(err && err.stack) || err}`);
  return send(res, 500, { error: String((err && err.message) || err), code: 'EFAILED' });
}

function readBytes(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let over = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      // The rest is read and dropped: the answer then reaches the page.
      if (size > limit) {
        over = true;
        chunks.length = 0;
      } else chunks.push(chunk);
    });
    req.on('end', () => (over ? reject(new HttpError(413, 'ETOOBIG', `Too large (${Math.round(limit / 1048576)} MB at most)`)) : resolve(Buffer.concat(chunks))));
    req.on('error', reject);
    req.on('aborted', () => reject(new HttpError(400, 'EABORTED', 'The request was broken off')));
  });
}

async function readJson(req, limit = 8 * 1048576) {
  if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) throw new HttpError(415, 'EJSON', 'JSON only');
  try {
    const data = JSON.parse((await readBytes(req, limit)).toString('utf8') || '{}');
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch (err) {
    if (err instanceof HttpError) throw err;
  }
  throw new HttpError(400, 'EJSON', 'Not a JSON object');
}

/** File work at once: enough for a fast disk, and the virus scanner of a small laptop keeps up. */
const AT_ONCE = 8;

/** `fn` for each item, a few at a time; the results in order. */
async function mapFew(items, fn, atOnce = AT_ONCE) {
  const out = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, run));
  return out;
}

module.exports = { HttpError, send, sendText, sendError, readBytes, readJson, mapFew };
