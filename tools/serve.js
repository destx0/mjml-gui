#!/usr/bin/env node
'use strict';

/**
 * mahMail's server: the built app (dist-app/) plus its small APIs (test send,
 * placeholder images, real Outlook renders). Node built-ins only — no npm
 * install. Runs from the repo (mahmail.service) and from the packaged copy
 * (`npm run package:app` → `node serve.js` on any OS).
 *
 *   node tools/serve.js [--port 24817] [--host 127.0.0.1] [--no-worker]
 *
 * Env: PORT, HOST, ROOT (the built app; default ../dist-app). The APIs read
 * ../.env (Resend key etc.).
 */

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const zlib = require('node:zlib');

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const HOST = arg('host') || process.env.HOST || '127.0.0.1';
const PORT = Number(arg('port') || process.env.PORT || 24817);
const ROOT = path.resolve(process.env.ROOT || path.join(__dirname, '..', 'dist-app'));

// Outlook under Wine is Linux-only; on Windows the PC's own Outlook worker does real renders.
if (process.platform === 'win32' && !process.env.OUTLOOK_BACKEND) process.env.OUTLOOK_BACKEND = 'off';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

const COMPRESSIBLE = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.map',
  '.svg',
  '.txt',
]);

// Test-send API (/api/send) lives in the repo: tools/mail-api.js.
let mailApi = null;
try {
  mailApi = require('./mail-api.js').createMailApi();
} catch (err) {
  console.warn(`mahMail: test sending disabled (${err.message})`);
}

// Placeholder images of any size (/placeholders/600x300.png): tools/placeholders.js.
let servePlaceholder = null;
try {
  servePlaceholder = require('./placeholders.js').servePlaceholder;
} catch (err) {
  console.warn(`mahMail: placeholder images limited to the built set (${err.message})`);
}

// Real Classic Outlook renders, Outlook under Wine (/api/outlook-render): tools/outlook-render-api.js.
let outlookApi = null;
try {
  outlookApi = require('./outlook-render-api.js').createOutlookRenderApi();
} catch (err) {
  console.warn(`mahMail: real Outlook renders disabled (${err.message})`);
}

// Updates for the portable copy (`node update.js` on the office PC): the newest package
// without .env, from this checkout's dist-pkg/ (written by `npm run package:app`).
const UPDATES = path.resolve(process.env.MAHMAIL_UPDATES || path.join(__dirname, '..', 'dist-pkg'));
const UPDATE_FILES = { 'latest.json': 'application/json; charset=utf-8', 'mahmail-update.zip': 'application/zip' };
function serveUpdate(req, res) {
  const m = /^\/api\/update\/([^/?#]+)(?:[?#]|$)/.exec(req.url || '');
  if (!m) return false;
  const type = UPDATE_FILES[m[1]];
  const file = type && path.join(UPDATES, m[1]);
  if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return true;
  }
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('No update here');
      return;
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': stat.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
  return true;
}

const HASHED_ASSET_RE = /\.[0-9a-f]{8,}\.(js|css|woff2?|png|svg|webp)$/i;

function resolveFilePath(urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(urlPath.split('?')[0]);
  } catch {
    return { error: 400 };
  }
  if (pathname.includes('\0')) return { error: 400 };
  if (pathname === '/') pathname = '/index.html';

  const resolved = path.resolve(ROOT, '.' + pathname);
  const rel = path.relative(ROOT, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return { error: 403 };
  }
  return { filePath: resolved };
}

/** A page address (no file extension, not the API), as opposed to a missing asset. */
function isAppRoute(urlPath) {
  const pathname = urlPath.split('?')[0];
  if (pathname.startsWith('/api/')) return false;
  // Email and project names may contain dots ("Launch v1.2").
  return /^\/(projects|library|can-i-email)(\/|$)/.test(pathname) || path.extname(pathname) === '';
}

const server = http.createServer((req, res) => {
  if (mailApi && mailApi(req, res)) return;
  if (outlookApi && outlookApi(req, res)) return;
  if (servePlaceholder && servePlaceholder(req, res)) return;
  if (serveUpdate(req, res)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  const resolved = resolveFilePath(req.url || '/');
  if (resolved.error) {
    res.writeHead(resolved.error, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(resolved.error === 403 ? 'Forbidden' : 'Bad Request');
    return;
  }

  let filePath = resolved.filePath;
  fs.stat(filePath, (statErr, stat) => {
    if (statErr && isAppRoute(req.url || '/')) {
      // App routes (/projects/…, /can-i-email/…): the single page handles them.
      const index = path.join(ROOT, 'index.html');
      fs.stat(index, (idxErr, idxStat) => {
        if (idxErr || !idxStat.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        sendFile(req, res, index, idxStat);
      });
      return;
    }
    if (statErr) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      fs.stat(filePath, (idxErr, idxStat) => {
        if (idxErr || !idxStat.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not Found');
          return;
        }
        sendFile(req, res, filePath, idxStat);
      });
      return;
    }

    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    sendFile(req, res, filePath, stat);
  });
});

function sendFile(req, res, filePath, stat) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  const cacheControl = HASHED_ASSET_RE.test(path.basename(filePath))
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';

  const headers = {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    ETag: etag,
    'Last-Modified': stat.mtime.toUTCString(),
    'X-Content-Type-Options': 'nosniff',
  };

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const useGzip = COMPRESSIBLE.has(ext) && stat.size > 1024 && /\bgzip\b/i.test(acceptEncoding);

  if (COMPRESSIBLE.has(ext)) {
    headers.Vary = 'Accept-Encoding';
  }

  if (req.method === 'HEAD') {
    if (useGzip) {
      headers['Content-Encoding'] = 'gzip';
    } else {
      headers['Content-Length'] = stat.size;
    }
    res.writeHead(200, headers);
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal Server Error');
  });

  if (useGzip) {
    headers['Content-Encoding'] = 'gzip';
    res.writeHead(200, headers);
    const gzip = zlib.createGzip();
    gzip.on('error', () => res.destroy());
    stream.pipe(gzip).pipe(res);
  } else {
    headers['Content-Length'] = stat.size;
    res.writeHead(200, headers);
    stream.pipe(res);
  }
}

server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is in use: try --port ${PORT + 1}` : err.message);
  process.exit(1);
});

/**
 * On Windows, the real Classic Outlook render worker (Word/Outlook over COM)
 * starts with the server: the same script as the downloadable .bat, run by
 * Windows' own PowerShell 5.1 in this console. The browser talks to it at
 * http://127.0.0.1:24818 as before. `--no-worker` (or MAHMAIL_WORKER=off)
 * skips it, e.g. when the .bat already runs.
 */
let worker = null;
function startOutlookWorker() {
  if (process.platform !== 'win32' || process.argv.includes('--no-worker') || /^(off|0|false)$/i.test(process.env.MAHMAIL_WORKER || '')) return;
  const script = path.join(ROOT, 'outlook-worker', 'mahmail-outlook-worker.bat');
  if (!fs.existsSync(script)) return console.warn(`mahMail: no Outlook worker at ${script}; real Outlook previews are off`);
  const { spawn } = require('node:child_process');
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const ps = path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const args = ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-Command', '& ([scriptblock]::Create([IO.File]::ReadAllText($env:MAHMAIL_WORKER_FILE)))'];
  worker = spawn(fs.existsSync(ps) ? ps : 'powershell.exe', args, { stdio: 'inherit', windowsHide: true, env: { ...process.env, MAHMAIL_WORKER_FILE: script } });
  worker.on('error', (err) => {
    console.warn(`mahMail: the Outlook worker didn't start (${err.message}); real Outlook previews are off`);
    worker = null;
  });
  worker.on('exit', (code) => {
    if (worker && !stopping && code) console.warn(`mahMail: the Outlook worker stopped (code ${code}); the app keeps running. Port 24818 busy? Then the .bat already runs it.`);
    worker = null;
  });
}

server.listen(PORT, HOST, () => {
  console.log(`mahMail serving ${ROOT}\nOpen http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/  (Ctrl+C to stop)`);
  startOutlookWorker();
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  // Wine slots (Xvfb, wineserver, Outlook) go down with the server.
  const farm = outlookApi ? outlookApi.shutdown().catch(() => undefined) : Promise.resolve();
  // The Windows worker gets the console's Ctrl+C itself and closes its Word copies: wait for it.
  const pc = worker ? new Promise((resolve) => worker.once('exit', resolve)) : Promise.resolve();
  if (worker && process.platform !== 'win32') worker.kill();
  server.close(() => Promise.all([farm, pc]).finally(() => process.exit(0)));
  setTimeout(() => {
    if (worker) worker.kill();
    process.exit(0);
  }, 8000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
