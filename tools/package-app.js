#!/usr/bin/env node
'use strict';

/**
 * The portable app: `npm run package:app` (builds first) writes
 * dist-pkg/mahmail-app.zip. Unzip it on any PC with Node (Windows too) and
 * run `node serve.js`: no npm install, no internet, no .exe.
 *
 *   mahmail/
 *     serve.js        the one command (starts tools/serve.js)
 *     update.js       `node update.js`: the newest build from the mahMail server
 *     package.json    no dependencies (`npm start` works too); version, commit, build time
 *     README.txt
 *     .env            sender and recipient settings from the repo's .env, without
 *                     the Resend key (paste it in Settings → Sending on that PC)
 *     dist-app/       the built app, without source maps
 *     tools/          the server and its APIs (Node built-ins only)
 *
 * The zip carries the commercial fonts this machine has (fonts/hurme): share
 * its link with care. It never carries RESEND_API_KEY. It is never committed
 * (dist-pkg/ is git-ignored).
 *
 * Also written: dist-pkg/mahmail-update.zip (the same without .env) and
 * dist-pkg/latest.json, and dist-pkg/mahmail.tgz (the npx installer). The hosted server (tools/serve.js) serves both at
 * /api/update/, which is where `node update.js` on that PC gets them.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist-app');
const OUT = path.join(ROOT, 'dist-pkg');
const STAGE = path.join(OUT, 'mahmail');
const ZIP = path.join(OUT, 'mahmail-app.zip');
const UPDATE_ZIP = path.join(OUT, 'mahmail-update.zip');

/** The server's files: serve.js, what it requires, and what those require. */
const TOOLS = ['serve.js', 'mail-api.js', 'placeholders.js', 'outlook-render-api.js', 'wine-outlook-farm.js', 'wine-outlook/driver.js', 'wine-outlook/slot-helper.js'];

if (!fs.existsSync(path.join(APP, 'index.html'))) {
  console.error('No build in dist-app/: run `npm run build:app` first (or `npm run package:app`).');
  process.exit(1);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(STAGE, 'tools'), { recursive: true });

fs.cpSync(APP, path.join(STAGE, 'dist-app'), { recursive: true, filter: (src) => !src.endsWith('.map') });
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
// Double-click to start it and open the browser (the installer's shortcuts point here; same text in tools/install.ps1).
fs.writeFileSync(path.join(STAGE, 'mahMail.cmd'), '@echo off\r\ncd /d "%~dp0"\r\ntitle mahMail\r\nnode serve.js --open %*\r\nif errorlevel 1 pause\r\n');
// serve.js runs the server (tools/serve.js) and starts it again when an update from the app asks to (exit 75).
fs.writeFileSync(
  path.join(STAGE, 'serve.js'),
  `'use strict';
// mahMail: \`node serve.js\` (options: --port 24817, --host 127.0.0.1, --no-worker, --open).
// Runs the server and starts it again after an update from the app's menu.
const { spawn } = require('child_process');
const path = require('path');
let child = null;
const start = (again) => {
  // MAHMAIL_RESTARTED: after an update the page reloads itself; --open doesn't open another tab.
  child = spawn(process.execPath, [path.join(__dirname, 'tools', 'serve.js'), ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, MAHMAIL_SUPERVISED: '1', ...(again ? { MAHMAIL_RESTARTED: '1' } : {}) } });
  child.on('exit', (code, signal) => (code === 75 ? start(true) : process.exit(code ?? (signal ? 1 : 0))));
};
// Ctrl+C reaches the server (same console): it stops, then this ends with it.
process.on('SIGINT', () => undefined);
process.on('SIGTERM', () => child && child.kill('SIGTERM'));
start();
`
);
fs.writeFileSync(
  path.join(STAGE, 'package.json'),
  JSON.stringify({ name: 'mahmail-app', version, commit, builtAt, private: true, type: 'commonjs', description: `mahMail ${version}${commit ? ` (${commit})` : ''}, packaged`, scripts: { start: 'node serve.js', update: 'node update.js' } }, null, 2) + '\n'
);

// Windows line endings: Notepad shows the readme either way, but this is for Windows.
const readme = `mahMail ${version}${commit ? ` (${commit})` : ''}

Start it (Node.js 18 or newer; nothing to install, works offline):

  double-click mahMail.cmd     (opens the browser too)
  or: node serve.js

Then open http://127.0.0.1:24817/ in the browser. Ctrl+C stops it.

Another port:  node serve.js --port 8080
No worker:     node serve.js --no-worker

Test sending (Send) needs a Resend key and internet. The package has no
key: open Send test and click "Set up sending", or Settings on the
Projects screen, and paste it (re_...). It is saved in .env in this folder.

Real Classic Outlook previews (Word / Outlook): on Windows with Office,
serve.js starts the render worker itself (Windows PowerShell, in this
window), so there is no .bat to run. Pick Word or Outlook on the Classic
Outlook preview. Already running the .bat? Start with --no-worker.

Your emails and projects are kept in this browser's storage for this
address (http://127.0.0.1:24817), not in this folder: use the same
address and port every time.

Install on another PC (Windows PowerShell; no administrator, no .exe):

  irm https://mahmail.pugg.in/install | iex

Update to the newest version (needs internet; keeps your .env):

  node update.js            then restart node serve.js
  node update.js --check    only say whether there is a newer one
`;
fs.writeFileSync(path.join(STAGE, 'README.txt'), readme.replace(/\n/g, '\r\n'));

// The update (`node update.js` on the PC): everything but .env, and what it is.
execFileSync('zip', ['-r', '-q', '-X', UPDATE_ZIP, 'mahmail'], { cwd: OUT, stdio: 'inherit' });
const updateBytes = fs.readFileSync(UPDATE_ZIP);
fs.writeFileSync(
  path.join(OUT, 'latest.json'),
  JSON.stringify({ app: 'mahmail', version, commit, builtAt, file: 'mahmail-update.zip', size: updateBytes.length, sha256: crypto.createHash('sha256').update(updateBytes).digest('hex') }, null, 2) + '\n'
);

// The repo's .env without the Resend key: the key is pasted in Settings on the PC it runs on.
const env = path.join(ROOT, '.env');
if (fs.existsSync(env)) {
  const { setEnvValues } = require('./mail-api.js');
  // Commented-out keys go too: no line that names or holds a key.
  const text = setEnvValues(fs.readFileSync(env, 'utf8'), { RESEND_API_KEY: '' })
    .split('\n')
    .filter((line) => !/RESEND_API_KEY|\bre_[A-Za-z0-9_-]{8,}/.test(line))
    .join('\n');
  fs.writeFileSync(path.join(STAGE, '.env'), text);
}

execFileSync('zip', ['-r', '-q', '-X', ZIP, 'mahmail'], { cwd: OUT, stdio: 'inherit' });
fs.rmSync(STAGE, { recursive: true, force: true });

// The npx install (`npx -y https://mahmail.pugg.in/mahmail.tgz`): a tiny package whose bin is
// update.js; with no app beside it, it installs a copy (setup()). npm wants the files in package/.
const NPX = path.join(OUT, 'npx');
fs.rmSync(NPX, { recursive: true, force: true });
fs.mkdirSync(path.join(NPX, 'package'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'tools', 'update.js'), path.join(NPX, 'package', 'update.js'));
fs.writeFileSync(
  path.join(NPX, 'package', 'package.json'),
  JSON.stringify({ name: 'mahmail', version, description: 'Installs or updates mahMail (no administrator, no .exe)', bin: { mahmail: 'update.js' }, engines: { node: '>=18' }, license: 'UNLICENSED' }, null, 2) + '\n'
);
execFileSync('tar', ['-czf', path.join(OUT, 'mahmail.tgz'), '-C', NPX, 'package'], { stdio: 'inherit' });
fs.rmSync(NPX, { recursive: true, force: true });

const mb = (fs.statSync(ZIP).size / 1048576).toFixed(1);
console.log(`${path.relative(ROOT, ZIP)}  ${mb} MB  (mahMail ${version}${commit ? ` ${commit}` : ''})`);
