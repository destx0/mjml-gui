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
  '.avif': 'image/avif',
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

/**
 * The one-line installs (the page at /install explains them):
 *   PowerShell  irm https://mahmail.pugg.in/install | iex   → tools/install.ps1
 *   CMD         curl.exe -L …/get -o mahmail.zip …           → the newest package
 *   Node        node -e "fetch('…/install.js')…"             → update.js + setup()
 *   npx         npx -y …/mahmail.tgz                         → update.js as a bin
 * A browser asking for /install (Accept: text/html) gets the page instead.
 * Every download is the package without .env.
 */
const INSTALLER = path.join(__dirname, 'install.ps1');
const UPDATE_JS = path.join(__dirname, 'update.js');
const INSTALL_FILES = {
  install: { file: () => INSTALLER, type: 'text/plain; charset=utf-8' },
  'install.ps1': { file: () => INSTALLER, type: 'text/plain; charset=utf-8' },
  get: { file: () => path.join(UPDATES, 'mahmail-update.zip'), type: 'application/zip', name: 'mahmail.zip' },
  'mahmail.tgz': { file: () => path.join(UPDATES, 'mahmail.tgz'), type: 'application/gzip' },
};
function serveInstall(req, res) {
  const m = /^\/(install|install\.ps1|install\.js|get|mahmail\.tgz)(?:[?#]|$)/.exec(req.url || '');
  if (!m || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
  if (m[1] === 'install' && /text\/html/i.test(String(req.headers.accept || ''))) return false; // the page (dist-app/install/)
  const notHere = () => {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not here');
  };
  if (m[1] === 'install.js') {
    // update.js run by `node -e … eval`: its own module scope, then setup() (a new copy, shortcuts, start).
    fs.readFile(UPDATE_JS, 'utf8', (err, text) => {
      if (err) return notHere();
      const host = String(req.headers.host || '');
      const from = !/^[a-z0-9.-]+(:\d+)?$/i.test(host) ? 'https://mahmail.pugg.in' : /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) ? `http://${host}` : `https://${host}`;
      const body =
        `// mahMail installer for: node -e "fetch('${from}/install.js').then(r=>r.text()).then(eval)"\n` +
        `(function (module, exports, __dirname, __filename) {\n${text.replace(/^#!.*\n/, '')}\n;return module.exports.setup({ from: process.env.MAHMAIL_FROM || ${JSON.stringify(from)} });\n})({ exports: {} }, {}, process.cwd(), 'install.js').catch(function (err) {\n  console.error('mahMail: the install failed: ' + (err && err.message ? err.message : err));\n  process.exitCode = 1;\n});\n`;
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(req.method === 'HEAD' ? undefined : body);
    });
    return true;
  }
  const spec = INSTALL_FILES[m[1]];
  const file = spec.file();
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return notHere();
    const headers = { 'Content-Type': spec.type, 'Content-Length': stat.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    if (spec.name) headers['Content-Disposition'] = `attachment; filename="${spec.name}"`;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
  return true;
}

/**
 * Updating this portable copy from the app (menu → Check for updates):
 * GET /api/update/local, POST /api/update/check and /api/update/install. Only
 * in the package (update.js beside serve.js; never on the hosted server) and
 * only for this PC's own pages: a localhost Host, no other Origin, and a
 * custom header (a cross-site form can't send it without a preflight, which
 * is never allowed). After an update of the server's own code, it restarts
 * when started by the package's serve.js (exit code 75 asks it to).
 */
const UPDATER = path.join(__dirname, '..', 'update.js');
const RESTART_CODE = 75;
let updating = false;
function localPage(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const hostOk = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const origin = String(req.headers.origin || '').toLowerCase();
  const originOk = !origin || origin === `http://${host}` || origin === `https://${host}`;
  return hostOk && originOk && req.headers['x-mahmail'] === 'update';
}
function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function serveLocalUpdate(req, res) {
  const m = /^\/api\/update\/(local|check|install)(?:[?#]|$)/.exec(req.url || '');
  if (!m || !fs.existsSync(UPDATER)) return false;
  if (!localPage(req)) {
    sendJson(res, 403, { error: 'Updates are only run from this PC’s own page.' });
    return true;
  }
  let updater;
  try {
    updater = require(UPDATER);
  } catch (err) {
    sendJson(res, 500, { error: `update.js didn’t load (${err.message})` });
    return true;
  }
  const supervised = process.env.MAHMAIL_SUPERVISED === '1';
  if (m[1] === 'local') {
    sendJson(res, 200, { can: true, supervised, here: updater.local(), updating });
    return true;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'POST only' });
    return true;
  }
  if (updating) {
    sendJson(res, 409, { error: 'An update is already running.' });
    return true;
  }
  const from = process.env.MAHMAIL_UPDATE_URL || updater.DEFAULT_FROM;
  if (m[1] === 'check') {
    updater.check(from).then(
      (c) => sendJson(res, 200, { here: c.here, latest: c.latest, available: c.available }),
      (err) => sendJson(res, 502, { error: err.message }),
    );
    return true;
  }
  updating = true;
  console.log('mahMail: updating from the app...');
  updater
    .install(from, { log: (msg) => console.log(`mahMail: ${msg}`) })
    .then((r) => {
      const restart = r.updated && (r.server || r.worker) ? (supervised ? 'auto' : 'manual') : 'none';
      console.log(r.updated ? `mahMail: updated to ${r.latest.version} (${r.latest.commit}), ${r.files} files.` : 'mahMail: already up to date.');
      sendJson(res, 200, { updated: r.updated, here: r.here, latest: r.latest, server: r.server, worker: r.worker, restart });
      if (restart === 'auto') setTimeout(restartForUpdate, 300);
    })
    .catch((err) => {
      console.warn(`mahMail: the update failed: ${err.message}`);
      sendJson(res, 502, { error: err.message });
    })
    .finally(() => (updating = false));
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
  if (serveLocalUpdate(req, res)) return;
  if (serveUpdate(req, res)) return;
  if (serveInstall(req, res)) return;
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

/** `--open` (mahMail.cmd): open the app in the default browser, once (not after an update's restart). */
const OPEN = process.argv.includes('--open') && process.env.MAHMAIL_RESTARTED !== '1';
function openBrowser(url) {
  const { spawn } = require('node:child_process');
  const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => undefined).unref();
  } catch {
    // no browser to open: the address is printed above
  }
}
const appUrl = () => `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/`;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && OPEN) {
    // Started again from the shortcut: mahMail is already running, so just show it.
    console.log(`mahMail is already running: opening ${appUrl()}`);
    openBrowser(appUrl());
    setTimeout(() => process.exit(0), 300);
    return;
  }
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
  console.log(`mahMail serving ${ROOT}\nOpen ${appUrl()}  (Ctrl+C to stop)`);
  startOutlookWorker();
  if (OPEN) openBrowser(appUrl());
});

/**
 * After an update from the app: stop the Outlook worker properly (it closes
 * its Word copies), then exit with RESTART_CODE; the package's serve.js starts
 * the new server, which starts the new worker.
 */
function restartForUpdate() {
  if (stopping) return;
  stopping = true;
  console.log('mahMail: restarting with the new version...');
  const done = () => process.exit(RESTART_CODE);
  const pc = worker
    ? new Promise((resolve) => {
        worker.once('exit', resolve);
        const req = http.request({ host: '127.0.0.1', port: 24818, path: '/quit', method: 'POST', headers: { 'Content-Length': 0 } }, (r) => r.resume());
        req.on('error', () => resolve());
        req.end();
        setTimeout(resolve, 25000).unref();
      })
    : Promise.resolve();
  server.close(() => pc.finally(done));
  server.closeAllConnections?.();
  setTimeout(done, 30000).unref();
}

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
