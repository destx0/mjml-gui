#!/usr/bin/env node
'use strict';

/**
 * Updates the portable mahMail copy in place: `node update.js`
 *
 * Downloads the newest build from the mahMail server (https://mahmail.pugg.in)
 * and replaces dist-app/, tools/, serve.js, update.js, package.json and
 * README.txt in this folder. Your .env (Resend key, sender) is never touched,
 * and your emails and projects live in the browser, not here.
 *
 *   node update.js            update when there is a newer build
 *   node update.js --check    only say whether there is one
 *   node update.js --force    download and install it again anyway
 *   node update.js --zip      download the zip, not the smaller Brotli file
 *   node update.js --from https://mamail.pugg.in    another mahMail address
 *   node update.js --setup    install a new copy (default %LOCALAPPDATA%\mahMail,
 *                             or --dir <folder>), add the shortcuts, start it
 *   node update.js --shortcuts   mahMail in the Start menu and on the desktop (Windows)
 *
 * The server has each build twice: a zip, which every copy can read, and the
 * same files packed with Brotli, about a quarter smaller. latest.json names
 * both. This file asks for the Brotli one, and for the zip with --zip or when
 * the Brotli one can't be had. Copies from before Brotli know only the zip.
 *
 * Then restart `node serve.js` (Ctrl+C, and start it again).
 *
 * Node built-ins only. Office PCs often reach the internet only through a
 * proxy, with certificates of the office's own. So the download is tried
 * again with Windows's certificates (Node 22.15 or newer) and the proxy set
 * in Windows or in HTTPS_PROXY. Only when that fails too (a proxy that wants
 * your Windows sign-in, or is found by a script) PowerShell makes it.
 *
 * In the repo this is tools/update.js; `npm run package:app` puts it at the
 * package's root, next to serve.js. The app's menu (Check for updates) runs
 * the same code through the local server: `check()` and `install()`. The
 * one-line installs use `setup()`: `npx …/mahmail.tgz` (this file is the
 * package's bin) and `node -e "fetch('…/install.js')…"` (the server wraps this
 * file and calls setup()).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const tls = require('tls');
const crypto = require('crypto');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const HERE = __dirname;
const DEFAULT_FROM = 'https://mahmail.pugg.in';
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const option = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const FROM = String(option('--from') || process.env.MAHMAIL_UPDATE_URL || DEFAULT_FROM).replace(/\/+$/, '');
/** What an update replaces. Everything else in this folder (.env first of all) stays. */
const REPLACED = new Set(['dist-app', 'tools', 'serve.js', 'update.js', 'mahMail.cmd', 'package.json', 'README.txt']);

class UpdateError extends Error {}
function fail(message) {
  throw new UpdateError(message);
}

function local(dir = HERE) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if (pkg.name !== 'mahmail-app') throw new Error('not a mahMail copy');
    return { version: String(pkg.version || ''), commit: String(pkg.commit || ''), builtAt: String(pkg.builtAt || '') };
  } catch {
    return { version: '', commit: '', builtAt: '' };
  }
}

const label = (b) => `${b.version || '?'}${b.commit ? ` (${b.commit})` : ''}`;

/** The proxy for `url` in what Windows has (`reg query`, Internet Settings), or ''. */
function proxyIn(reg, url) {
  const value = (name) => (new RegExp(`^\\s*${name}\\s+REG_\\w+\\s+(.+?)\\s*$`, 'im').exec(reg) || [])[1] || '';
  if (Number(value('ProxyEnable')) !== 1) return '';
  // One for all, or one for each kind: http=a:80;https=b:80.
  const all = value('ProxyServer').split(';').map((p) => p.trim()).filter(Boolean);
  const own = all.find((p) => p.toLowerCase().startsWith(`${new URL(url).protocol.slice(0, -1)}=`));
  const found = own ? own.split('=')[1] : all.find((p) => !p.includes('='));
  return found ? (/^\w+:\/\//.test(found) ? found : `http://${found}`) : '';
}
function proxyFor(url) {
  const named = url.startsWith('https:') ? process.env.HTTPS_PROXY || process.env.https_proxy : process.env.HTTP_PROXY || process.env.http_proxy;
  if (named || process.platform !== 'win32') return named || '';
  try {
    return proxyIn(execFileSync('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }), url);
  } catch {
    return '';
  }
}

/** With this PC's own certificates, and through `proxy` when there is one. */
function downloadAsThisPc(url, proxy = proxyFor(url), redirects = 3) {
  const to = new URL(url);
  const secure = to.protocol === 'https:';
  const ca = typeof tls.getCACertificates === 'function' ? [...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])] : undefined;
  return new Promise((resolve, reject) => {
    const get = (options) => {
      const req = (secure ? https : http).get({ timeout: 60000, ...options, headers: { 'User-Agent': 'mahmail-update', Host: to.host, ...options.headers } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
          res.resume();
          return resolve(downloadAsThisPc(new URL(res.headers.location, to).href, proxy, redirects - 1));
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('error', reject);
        res.on('end', () => (res.statusCode === 200 ? resolve(Buffer.concat(chunks)) : reject(new Error(`${res.statusCode} ${res.statusMessage}`))));
      });
      req.on('timeout', () => req.destroy(new Error('no answer')));
      req.on('error', reject);
    };
    if (!proxy) return get({ host: to.hostname, port: to.port || (secure ? 443 : 80), path: to.pathname + to.search, ...(secure ? { ca } : {}) });
    const via = new URL(proxy);
    const at = { host: via.hostname, port: via.port || 80 };
    const auth = via.username ? { 'Proxy-Authorization': `Basic ${Buffer.from(`${decodeURIComponent(via.username)}:${decodeURIComponent(via.password)}`).toString('base64')}` } : {};
    if (!secure) return get({ ...at, path: url, headers: auth });
    const target = `${to.hostname}:${to.port || 443}`;
    const tunnel = http.request({ ...at, method: 'CONNECT', path: target, headers: { Host: target, ...auth }, timeout: 20000 });
    tunnel.on('connect', (res, socket) => {
      if (res.statusCode !== 200) return socket.destroy(), reject(new Error(`the proxy answered ${res.statusCode}`));
      get({ path: to.pathname + to.search, createConnection: () => tls.connect({ socket, servername: to.hostname, ca }) });
    });
    tunnel.on('timeout', () => tunnel.destroy(new Error('the proxy doesn’t answer')));
    tunnel.on('error', reject);
    tunnel.end();
  });
}

/** PowerShell's WebClient with the PC's proxy and your Windows sign-in (office networks). */
function downloadWithPowerShell(url) {
  const out = path.join(os.tmpdir(), `mahmail-update-${process.pid}-${Date.now()}.bin`);
  const script = [
    "$ErrorActionPreference = 'Stop'",
    '[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12',
    '$wc = New-Object Net.WebClient',
    '$wc.Proxy = [Net.WebRequest]::GetSystemWebProxy()',
    '$wc.Proxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials',
    '$wc.UseDefaultCredentials = $true',
    "$wc.Headers.Add('User-Agent', 'mahmail-update')",
    '$wc.DownloadFile($env:MAHMAIL_URL, $env:MAHMAIL_OUT)',
  ].join('; ');
  try {
    execFileSync('powershell.exe', ['-NoLogo', '-NoProfile', '-Command', script], {
      env: { ...process.env, MAHMAIL_URL: url, MAHMAIL_OUT: out },
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });
    return fs.readFileSync(out);
  } finally {
    fs.rmSync(out, { force: true });
  }
}

async function download(url) {
  let first;
  try {
    if (typeof fetch !== 'function') throw new Error('this Node has no fetch');
    const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`, { headers: { 'User-Agent': 'mahmail-update' } });
    if (res.status === 404) throw Object.assign(new Error(`${url} isn't there (404)`), { final: true });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (err) {
    first = err;
  }
  if (first.final) throw first;
  try {
    return await downloadAsThisPc(url);
  } catch (err) {
    if (process.platform !== 'win32') throw first;
    first = new Error(`${first.message}; with this PC's own network settings: ${err.message}`);
  }
  try {
    return downloadWithPowerShell(url);
  } catch (err) {
    const why = String((err.stderr && err.stderr.toString()) || err.message).trim().split(/\r?\n/)[0];
    throw new Error(`${first.message}; through PowerShell: ${why}`);
  }
}

/** The files of a zip (stored or deflated; what `zip -r` writes). */
function unzip(buf) {
  let end = buf.length - 22;
  const stop = Math.max(0, buf.length - 65557);
  while (end >= stop && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < stop) throw new Error('the download is not a zip');
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const files = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('the zip is damaged');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const xlen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const at = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
    const raw = buf.subarray(start, start + csize);
    const data = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : null;
    if (!data) throw new Error(`${name}: unsupported compression`);
    if (data.length !== usize) throw new Error(`${name}: wrong size`);
    files.push({ name, data });
  }
  return files;
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const CHECKSUM = 'the download is incomplete or changed on the way (checksum)';

/**
 * The newest build's files: the Brotli file (a zip without compression, packed
 * as a whole) when the server has one, unless `zipOnly`; else the zip.
 */
async function fetchFiles(from, latest, zipOnly, log) {
  const get = async (build) => {
    log(`Downloading ${(build.size / 1048576).toFixed(1)} MB...`);
    const data = await download(`${from}/api/update/${build.file}`);
    if (sha256(data) !== build.sha256) throw new Error(CHECKSUM);
    return data;
  };
  const br = latest.brotli;
  if (!zipOnly && br && br.file && br.sha256 && typeof zlib.brotliDecompressSync === 'function') {
    try {
      return unzip(zlib.brotliDecompressSync(await get(br), { maxOutputLength: 512 * 1048576 }));
    } catch (err) {
      log(`The smaller download didn't work (${err.message}): using the zip.`);
    }
  }
  return unzip(await get({ ...latest, file: latest.file || 'mahmail-update.zip' }));
}

/** `src` into `dest`: a rename when it can (one step), else a copy over the old one (a file in use on Windows). */
function put(src, dest, old) {
  if (fs.existsSync(dest)) {
    try {
      fs.renameSync(dest, old);
    } catch {
      fs.cpSync(src, dest, { recursive: true, force: true });
      return;
    }
  }
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.cpSync(src, dest, { recursive: true, force: true });
  }
}

/** This copy, the newest build, and whether it is newer. */
async function check(from = DEFAULT_FROM, dir = HERE) {
  from = String(from).replace(/\/+$/, '');
  const here = local(dir);
  let latest;
  try {
    latest = JSON.parse((await download(`${from}/api/update/latest.json`)).toString('utf8'));
  } catch (err) {
    fail(`couldn't reach ${from} (${err.message}).`);
  }
  if (!latest || latest.app !== 'mahmail' || !latest.sha256) fail(`${from} didn't answer like a mahMail server.`);
  const same = !!here.commit && latest.commit === here.commit && (!latest.builtAt || latest.builtAt === here.builtAt);
  return { from, here, latest, available: !same };
}

const sameBytes = (file, data) => {
  try {
    return fs.readFileSync(file).equals(data);
  } catch {
    return false;
  }
};

/**
 * Download the newest build and put it in place (`.env` and anything else
 * not in REPLACED stays). `server`: the server's own code changed (a restart
 * is needed); `worker`: the Outlook worker script changed.
 */
async function install(from = DEFAULT_FROM, opts = {}) {
  const log = opts.log || (() => undefined);
  const HERE = path.resolve(opts.dir || __dirname);
  const c = await check(from, HERE);
  if (!c.available && !opts.force) return { ...c, updated: false, files: 0, server: false, worker: false };
  const { latest } = c;
  let files;
  try {
    files = await fetchFiles(c.from, latest, opts.zip, log);
  } catch (err) {
    fail(`the download failed (${err.message}). Try again.`);
  }
  const fresh = path.join(HERE, '.update-new');
  const old = path.join(HERE, '.update-old');
  fs.mkdirSync(HERE, { recursive: true });
  fs.rmSync(fresh, { recursive: true, force: true });
  fs.rmSync(old, { recursive: true, force: true });
  let written = 0;
  let server = false;
  let worker = false;
  for (const { name, data } of files) {
    // Entries are mahmail/<path>; only what an update replaces, never .env.
    const rel = name.replace(/\\/g, '/').split('/').slice(1).join('/');
    const top = rel.split('/')[0];
    if (!rel || !REPLACED.has(top) || rel.split('/').some((part) => part === '..' || part === '')) continue;
    const parts = rel.split('/');
    const changed = !sameBytes(path.join(HERE, ...parts), data);
    if (changed && (top === 'tools' || top === 'serve.js')) server = true;
    if (changed && /^dist-app\/outlook-worker\/.+\.bat$/i.test(rel)) worker = true;
    const dest = path.join(fresh, ...parts);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
    written++;
  }
  if (!written || !fs.existsSync(path.join(fresh, 'dist-app', 'index.html'))) {
    fs.rmSync(fresh, { recursive: true, force: true });
    fail('the download has no app in it.');
  }
  fs.mkdirSync(old, { recursive: true });
  for (const item of fs.readdirSync(fresh)) put(path.join(fresh, item), path.join(HERE, item), path.join(old, item));
  for (const dir of [fresh, old]) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // a file still in use (Windows): removed by the next update
    }
  }
  return { ...c, updated: true, files: written, server, worker };
}

/** The folder a new copy goes in: %LOCALAPPDATA%\mahMail (no administrator), ~/mahmail elsewhere. */
function defaultDir() {
  if (process.env.MAHMAIL_DIR) return path.resolve(process.env.MAHMAIL_DIR);
  if (process.platform === 'win32') return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'mahMail');
  return path.join(os.homedir(), 'mahmail');
}

/** mahMail in the Start menu and on the desktop: node.exe with serve.js, no script file between (your own profile: no administrator). Where the first is. */
function addShortcuts(dir) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    '$shell = New-Object -ComObject WScript.Shell',
    "foreach ($place in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {",
    '  if (-not $place) { continue }',
    "  $link = $shell.CreateShortcut((Join-Path $place 'mahMail.lnk'))",
    '  $link.TargetPath = $env:MAHMAIL_NODE',
    "  $link.Arguments = [char]34 + (Join-Path $env:MAHMAIL_HOME 'serve.js') + [char]34 + ' --open --window'",
    '  $link.WorkingDirectory = $env:MAHMAIL_HOME',
    "  $link.Description = 'mahMail (opens it in the browser)'",
    "  $link.IconLocation = $env:MAHMAIL_NODE + ',0'",
    '  $link.Save()',
    '  $link.FullName',
    '}',
  ].join('\n');
  const made = execFileSync('powershell.exe', ['-NoLogo', '-NoProfile', '-Command', script], {
    env: { ...process.env, MAHMAIL_HOME: dir, MAHMAIL_NODE: process.execPath },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    windowsHide: true,
  });
  return made.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
}
const firstLine = (err) => String((err.stderr && err.stderr.toString()) || err.message).trim().split(/\r?\n/)[0];

/**
 * A new copy (or an update of the one there): download it into `dir`, add
 * the shortcuts on Windows, then start it (MAHMAIL_NO_START=1
 * or start: false skips that). Running it again updates and keeps .env.
 */
async function setup(opts = {}) {
  const log = opts.log || ((m) => console.log(`mahMail: ${m}`));
  const dir = path.resolve(opts.dir || defaultDir());
  const from = String(opts.from || process.env.MAHMAIL_FROM || process.env.MAHMAIL_UPDATE_URL || DEFAULT_FROM).replace(/\/+$/, '');
  const had = !!local(dir).commit;
  log(had ? `updating ${dir}` : `installing in ${dir}`);
  const r = await install(from, { dir, log });
  log(r.updated ? `${had ? 'updated to' : 'installed'} ${label(r.latest)}` : `already the newest (${label(r.latest)})`);
  const byHand = `cd "${dir}" && node serve.js --open`;
  let shortcut = '';
  if (process.platform === 'win32') {
    try {
      shortcut = addShortcuts(dir);
      log('added mahMail to the Start menu and the desktop');
    } catch (err) {
      log(`no shortcuts (${firstLine(err)}); start it with: ${byHand}`);
    }
  }
  const start = opts.start !== undefined ? opts.start : process.env.MAHMAIL_NO_START !== '1';
  if (had && r.updated) log('mahMail already open? Close its window and start it again.');
  if (!start) return log(shortcut ? 'done. Start it from the Start menu: mahMail' : `done. Start it with: ${byHand}`);
  const { spawn } = require('child_process');
  if (shortcut) {
    // As a double-click: Explorer opens it in a console of its own, where its messages show, and with
    // the desktop's environment (npx's, or a PowerShell 7's module path, breaks the Outlook worker).
    spawn('explorer.exe', [shortcut], { cwd: dir, detached: true, stdio: 'ignore' })
      .on('error', () => log(`couldn't start it: ${byHand}`))
      .unref();
    log('starting: the browser opens at http://localhost:24817/');
    log('next time: Start menu (or desktop) → mahMail');
  } else {
    log(`starting (Ctrl+C stops it). Next time: ${byHand}`);
    spawn(process.execPath, [path.join(dir, 'serve.js'), '--open'], { cwd: dir, stdio: 'inherit' });
  }
}

async function main() {
  // The npx package (no app beside this file) or --setup: a new copy.
  if (flag('--setup') || !fs.existsSync(path.join(HERE, 'dist-app'))) return setup({ dir: option('--dir'), from: option('--from') });
  if (flag('--shortcuts')) {
    if (process.platform !== 'win32') return console.log('Shortcuts are for Windows. Start it with: node serve.js --open');
    try {
      addShortcuts(HERE);
    } catch (err) {
      fail(`no shortcuts (${firstLine(err)}). Start it with: node serve.js --open`);
    }
    return console.log('mahMail is in the Start menu and on the desktop.');
  }
  console.log(`mahMail here: ${label(local())}`);
  console.log(`Asking ${FROM} for the newest build...`);
  if (flag('--check')) {
    const c = await check(FROM);
    console.log(`Newest: ${label(c.latest)}${c.latest.builtAt ? `, built ${c.latest.builtAt.replace('T', ' ').slice(0, 16)} UTC` : ''}`);
    return console.log(c.available ? '\nAn update is ready: run  node update.js' : '\nUp to date.');
  }
  const r = await install(FROM, { force: flag('--force'), zip: flag('--zip'), log: (m) => console.log(m) });
  console.log(`Newest: ${label(r.latest)}${r.latest.builtAt ? `, built ${r.latest.builtAt.replace('T', ' ').slice(0, 16)} UTC` : ''}`);
  if (!r.updated) return console.log('\nUp to date.');
  console.log(`\nUpdated to ${label(r.latest)} (${r.files} files). Your .env was left as it was.`);
  console.log('Restart the app: Ctrl+C in the serve.js window, then  node serve.js');
}

module.exports = { check, download, downloadAsThisPc, install, local, proxyIn, setup, defaultDir, DEFAULT_FROM };

if (require.main === module) {
  main().catch((err) => {
    console.error(`\nmahMail update: ${err && err.message ? err.message : String(err)}`);
    process.exit(1);
  });
}
