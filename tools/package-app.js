#!/usr/bin/env node
'use strict';

/**
 * The portable app: `npm run package:app` (builds first) writes
 * dist-pkg/mahmail-app.zip. Unzip it on any PC with Node (Windows too) and
 * run `node serve.js`: no npm install, no internet, no .exe.
 *
 *   mahmail/
 *     serve.js        the one command (tools/launch.js; starts tools/serve.js)
 *     update.js       `node update.js`: the newest build from the mahMail server
 *     package.json    no dependencies (`npm start` works too); version, commit, build time
 *     README.txt
 *     dist-app/       the built app, without source maps and Brotli copies
 *     tools/          the server and its APIs (Node built-ins only)
 *
 * The zip carries the commercial fonts this machine has (fonts/hurme): share
 * its link with care. It never carries a .env: the Resend key, sender and
 * recipients are set in Settings → Sending on the PC it runs on, which writes
 * .env there. It is never committed (dist-pkg/ is git-ignored).
 *
 * Also written: dist-pkg/mahmail-update.zip (the same files),
 * dist-pkg/mahmail-update.br (the same again, packed with Brotli: smaller),
 * dist-pkg/latest.json, which names both, and dist-pkg/mahmail.tgz (the npx
 * installer). The hosted server (tools/serve.js) serves them at /api/update/,
 * which is where `node update.js` on that PC gets them.
 *
 * All of it is made in dist-pkg/.next and moved over at the end: packing takes
 * half a minute, and the server keeps offering the last build meanwhile.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist-app');
const FINAL = path.join(ROOT, 'dist-pkg');
const OUT = path.join(FINAL, '.next');
const STAGE = path.join(OUT, 'mahmail');
const ZIP = path.join(OUT, 'mahmail-app.zip');
const UPDATE_ZIP = path.join(OUT, 'mahmail-update.zip');
const UPDATE_BR = path.join(OUT, 'mahmail-update.br');

/** The server's files: serve.js, what it requires, and what those require. */
// The painted artworks (artwork/) stay out: the app downloads them (tools/artwork-api.js).
const TOOLS = ['serve.js', 'artwork-api.js', 'mail-api.js', 'url-check-api.js', 'xray-api.js', 'xray-browser.js', 'skills.js', 'placeholders.js', 'outlook-render-api.js', 'outlook-worker-host.js', 'wine-outlook-farm.js', 'wine-outlook/driver.js', 'wine-outlook/slot-helper.js',
  // The local daemon and the reviews, every part of them.
  ...['daemon', 'reviews'].flatMap((dir) => fs.readdirSync(path.join(ROOT, 'tools', dir), { recursive: true }).filter((f) => /\.c?js$/.test(f)).map((f) => `${dir}/${f.split(path.sep).join('/')}`)),
  // What agents learn from: served at /skills.
  ...fs.readdirSync(path.join(ROOT, 'tools', 'skills')).map((n) => `skills/${n}/SKILL.md`)];

if (!fs.existsSync(path.join(APP, 'index.html'))) {
  console.error('No build in dist-app/: run `npm run build:app` first (or `npm run package:app`).');
  process.exit(1);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(STAGE, 'tools'), { recursive: true });

fs.cpSync(APP, path.join(STAGE, 'dist-app'), { recursive: true, filter: (src) => !/\.(map|br)$/.test(src) });
for (const file of TOOLS) {
  fs.mkdirSync(path.dirname(path.join(STAGE, 'tools', file)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'tools', file), path.join(STAGE, 'tools', file));
}
const version = require(path.join(ROOT, 'package.json')).version;
let commit = '';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
} catch {
  // not a git checkout
}

const builtAt = new Date().toISOString();
fs.copyFileSync(path.join(ROOT, 'tools', 'update.js'), path.join(STAGE, 'update.js'));
// No .cmd or .bat to start it: an office's security tools stop those. The shortcuts run node.exe (addShortcuts in tools/update.js).
fs.copyFileSync(path.join(ROOT, 'tools', 'launch.js'), path.join(STAGE, 'serve.js'));
fs.writeFileSync(
  path.join(STAGE, 'package.json'),
  JSON.stringify({ name: 'mahmail-app', version, commit, builtAt, private: true, type: 'commonjs', description: `mahMail ${version}${commit ? ` (${commit})` : ''}, packaged`, scripts: { start: 'node serve.js', update: 'node update.js' } }, null, 2) + '\n'
);

// Windows line endings: Notepad shows the readme either way, but this is for Windows.
const readme = `mahMail ${version}${commit ? ` (${commit})` : ''}

Start it (Node.js 18 or newer; nothing to install, works offline):

  node serve.js --open         (--open opens the browser too)

It is at http://localhost:24817/. Ctrl+C stops it.

To start it with a double-click, once (Windows):

  node update.js --shortcuts   adds mahMail to the Start menu and the desktop

Another port:  node serve.js --port 8080
No worker:     node serve.js --no-worker

Test sending (Send) needs a Resend key and internet. The package has no
settings: open Send test and click "Set up sending", or Settings on the
Projects screen, and fill in the key (re_...), the sender and who may
receive tests. They are saved in .env in this folder.

Real Classic Outlook previews (Word / Outlook): on Windows with Office,
pick Word or Outlook on the Classic Outlook preview. serve.js then starts
the render worker itself (Windows PowerShell, in this window); the first
picture takes up to a minute. Never picked: never started. No worker at
all: node serve.js --no-worker.

It doesn't draw? Settings > Emulators > Classic Outlook says why, and can
stop it, start it again or start it in its own window. By hand:

  double-click outlook-worker.cmd (there once the worker ran), or
  dist-app\\outlook-worker\\mahmail-outlook-worker.bat

mahMail uses whichever worker answers on the port. Pictures it drew are kept
in data/render-cache in this folder (Settings says how much).

Folders you open stay where they are on this PC. Your settings are in
data/settings.json in this folder, for every browser on this PC. Projects
made without a folder are kept in the browser, for this address
(http://localhost:24817): use the same one every time. Versions before
1.89.1 opened http://127.0.0.1:24817 instead: work saved there still opens
there.

Install on another PC (Windows PowerShell; no administrator, no .exe):

  irm https://mahmail.pugg.in/install | iex

Update to the newest version (needs internet; keeps your .env):

  node update.js            then restart node serve.js
  node update.js --check    only say whether there is a newer one
  node update.js --zip      download the zip, not the smaller Brotli file

An office network's own certificates and proxy are used (Node 22.15 or
newer); where that isn't enough, Windows PowerShell makes the download.
`;
fs.writeFileSync(path.join(STAGE, 'README.txt'), readme.replace(/\n/g, '\r\n'));

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const zip = (file, ...options) => execFileSync('zip', [...options, '-r', '-q', '-X', file, 'mahmail'], { cwd: OUT, stdio: 'inherit' });

/** The npx install (`npx -y https://mahmail.pugg.in/mahmail.tgz`): a tiny package whose bin is
 * update.js; with no app beside it, it installs a copy (setup()). npm wants the files in package/. */
function packInstaller() {
  const NPX = path.join(OUT, 'npx');
  fs.mkdirSync(path.join(NPX, 'package'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'tools', 'update.js'), path.join(NPX, 'package', 'update.js'));
  fs.writeFileSync(
    path.join(NPX, 'package', 'package.json'),
    JSON.stringify({ name: 'mahmail', version, description: 'Installs or updates mahMail (no administrator, no .exe)', bin: { mahmail: 'update.js' }, engines: { node: '>=18' }, license: 'UNLICENSED' }, null, 2) + '\n'
  );
  execFileSync('tar', ['-czf', path.join(OUT, 'mahmail.tgz'), '-C', NPX, 'package'], { stdio: 'inherit' });
}

/** The same files packed with Brotli: a zip that only holds them, so Brotli sees all of them as one text. */
async function packBrotli() {
  const plain = path.join(OUT, 'plain.zip');
  zip(plain, '-0');
  const bytes = fs.readFileSync(plain);
  const { BROTLI_PARAM_QUALITY, BROTLI_PARAM_LGWIN, BROTLI_PARAM_SIZE_HINT } = zlib.constants;
  // 10, not 11: half the time for 2 % more.
  const packed = await promisify(zlib.brotliCompress)(bytes, { params: { [BROTLI_PARAM_QUALITY]: 10, [BROTLI_PARAM_LGWIN]: 24, [BROTLI_PARAM_SIZE_HINT]: bytes.length } });
  fs.writeFileSync(UPDATE_BR, packed);
  return packed;
}

async function pack() {
  // No .env in any of them (the user's choice, 2026-12-18): the settings are made in the app on the PC it runs on.
  zip(ZIP);
  fs.copyFileSync(ZIP, UPDATE_ZIP);
  packInstaller();
  const br = await packBrotli();
  const bytes = fs.readFileSync(UPDATE_ZIP);
  // `file`, `size` and `sha256` are the zip's: copies from before Brotli, and install.ps1, read only those.
  const latest = {
    app: 'mahmail',
    version,
    commit,
    builtAt,
    file: 'mahmail-update.zip',
    size: bytes.length,
    sha256: sha256(bytes),
    brotli: { file: 'mahmail-update.br', size: br.length, sha256: sha256(br) },
  };
  fs.writeFileSync(path.join(OUT, 'latest.json'), JSON.stringify(latest, null, 2) + '\n');
  for (const name of ['mahmail-app.zip', 'mahmail.tgz', 'mahmail-update.zip', 'mahmail-update.br', 'latest.json']) fs.renameSync(path.join(OUT, name), path.join(FINAL, name));
  fs.rmSync(OUT, { recursive: true, force: true });
  const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
  console.log(`dist-pkg/mahmail-app.zip  ${mb(bytes.length)}, updates ${mb(br.length)}  (mahMail ${version}${commit ? ` ${commit}` : ''})`);
}

pack().catch((err) => {
  console.error(err);
  process.exit(1);
});
