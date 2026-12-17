#!/usr/bin/env node
'use strict';

/**
 * The portable app: `npm run package:app` (builds first) writes
 * dist-pkg/mahmail-app.zip. Unzip it on any PC with Node (Windows too) and
 * run `node serve.js`: no npm install, no internet, no .exe.
 *
 *   mahmail/
 *     serve.js        the one command (starts tools/serve.js)
 *     package.json    no dependencies (`npm start` works too)
 *     README.txt
 *     .env            the Resend key etc., copied from the repo when present
 *     dist-app/       the built app, without source maps
 *     tools/          the server and its APIs (Node built-ins only)
 *
 * The zip carries the commercial fonts this machine has (fonts/hurme) and the
 * repo's .env: share its link with care. It is never committed (dist-pkg/ is
 * git-ignored).
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist-app');
const OUT = path.join(ROOT, 'dist-pkg');
const STAGE = path.join(OUT, 'mahmail');
const ZIP = path.join(OUT, 'mahmail-app.zip');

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
const env = path.join(ROOT, '.env');
if (fs.existsSync(env)) fs.copyFileSync(env, path.join(STAGE, '.env'));

const version = require(path.join(ROOT, 'package.json')).version;
let commit = '';
try {
  commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
} catch {
  // not a git checkout
}

fs.writeFileSync(path.join(STAGE, 'serve.js'), "'use strict';\n// mahMail: `node serve.js` (options: --port 24817, --host 127.0.0.1).\nrequire('./tools/serve.js');\n");
fs.writeFileSync(
  path.join(STAGE, 'package.json'),
  JSON.stringify({ name: 'mahmail-app', version, private: true, type: 'commonjs', description: `mahMail ${version}${commit ? ` (${commit})` : ''}, packaged`, scripts: { start: 'node serve.js' } }, null, 2) + '\n'
);

// Windows line endings: Notepad shows the readme either way, but this is for Windows.
const readme = `mahMail ${version}${commit ? ` (${commit})` : ''}

Start it (Node.js 18 or newer; nothing to install, works offline):

  node serve.js

Then open http://127.0.0.1:24817/ in the browser. Ctrl+C stops it.

Another port:  node serve.js --port 8080
No worker:     node serve.js --no-worker

Test sending (Send) uses the Resend key in .env and needs internet.

Real Classic Outlook previews (Word / Outlook): on Windows with Office,
serve.js starts the render worker itself (Windows PowerShell, in this
window), so there is no .bat to run. Pick Word or Outlook on the Classic
Outlook preview. Already running the .bat? Start with --no-worker.

Your emails and projects are kept in this browser's storage for this
address (http://127.0.0.1:24817), not in this folder: use the same
address and port every time.
`;
fs.writeFileSync(path.join(STAGE, 'README.txt'), readme.replace(/\n/g, '\r\n'));

execFileSync('zip', ['-r', '-q', '-X', ZIP, 'mahmail'], { cwd: OUT, stdio: 'inherit' });
fs.rmSync(STAGE, { recursive: true, force: true });

const mb = (fs.statSync(ZIP).size / 1048576).toFixed(1);
console.log(`${path.relative(ROOT, ZIP)}  ${mb} MB  (mahMail ${version}${commit ? ` ${commit}` : ''})`);
