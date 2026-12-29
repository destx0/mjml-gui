'use strict';

/**
 * GET /api/artwork/<name>.<hash>.webp: Studio's painted artworks. They are not
 * in the app or its package (they would make it 1.7 MB bigger); a browser asks
 * for one when it is chosen and keeps it (src/ui/footArt/download.ts).
 *
 * The hosted server has them in artwork/. A portable copy doesn't: its server
 * gets the picture from the mahMail server, through update.js, which knows the
 * office's proxy. Only names of this shape, only from that address, and only a
 * WebP comes back.
 */
const fs = require('fs');
const path = require('path');

const NAME = /^\/api\/artwork\/([a-z][a-z0-9-]{0,40}\.[0-9a-f]{8}\.webp)(?:\?|$)/;
const MOST = 4 * 1024 * 1024;

const isWebp = (buf) => buf.length > 12 && buf.length <= MOST && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP';

/** `fetchRemote(name)` → Buffer, on a portable copy; without one a missing picture is a 404. */
function remoteFromUpdater() {
  const updater = path.join(__dirname, '..', 'update.js');
  if (!fs.existsSync(updater)) return null;
  return (name) => {
    const { download, DEFAULT_FROM } = require(updater);
    const from = String(process.env.MAHMAIL_UPDATE_URL || DEFAULT_FROM).replace(/\/+$/, '');
    return download(`${from}/api/artwork/${name}`);
  };
}

function createArtworkApi({ dir = path.join(__dirname, '..', 'artwork'), fetchRemote = remoteFromUpdater() } = {}) {
  return function handle(req, res) {
    if (!(req.url || '').startsWith('/api/artwork/')) return false;
    const fail = (status, text) => {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(text);
    };
    const m = NAME.exec(req.url);
    if (!m || (req.method !== 'GET' && req.method !== 'HEAD')) {
      fail(404, 'Not Found');
      return true;
    }
    const send = (buf) => {
      // The name has the picture's hash: it never changes.
      res.writeHead(200, { 'Content-Type': 'image/webp', 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : buf);
    };
    fs.readFile(path.join(dir, m[1]), (err, buf) => {
      if (!err) return send(buf);
      if (!fetchRemote) return fail(404, 'Not Found');
      Promise.resolve(m[1]).then(fetchRemote).then(
        (got) => (isWebp(got) ? send(got) : fail(502, 'The answer was not a picture')),
        (why) => fail(502, `Couldn't download it: ${why.message}`),
      );
    });
    return true;
  };
}

module.exports = { createArtworkApi };
