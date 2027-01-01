'use strict';

/**
 * `node serve.js`, at the top of the portable copy (tools/package-app.js puts
 * this file there): runs the server (tools/serve.js) and starts it again when
 * an update from the app's menu asks for it (exit code 75).
 *
 * Options: --port 24817, --host 127.0.0.1, --no-worker, --open (the browser
 * too), --window (from a shortcut: a window of its own, which stays open when
 * something went wrong).
 */
const { spawn } = require('child_process');
const path = require('path');

const WINDOW = process.argv.includes('--window');
if (WINDOW) process.title = 'mahMail';

const LOCAL = 'localhost,127.0.0.1,::1';
const noProxy = process.env.NO_PROXY || process.env.no_proxy;
const env = {
  // File work at once. Set here: on Windows a process can't change its own in time.
  UV_THREADPOOL_SIZE: '8',
  // An office's own certificates (Zscaler, Forcepoint) and proxy, where this Node knows how (22.19 and 24.6 or newer).
  NODE_USE_SYSTEM_CA: '1',
  NODE_USE_ENV_PROXY: '1',
  ...process.env,
  NO_PROXY: noProxy ? `${noProxy},${LOCAL}` : LOCAL,
  MAHMAIL_SUPERVISED: '1',
};

/** The window closes with the last process in it: the reason is read first. */
function end(code) {
  if (!code || !WINDOW || !process.stdin.isTTY) process.exit(code);
  console.log('\nmahMail stopped. Press Enter to close this window.');
  process.stdin.resume();
  process.stdin.once('data', () => process.exit(code));
}

let child = null;
const start = (again) => {
  // MAHMAIL_RESTARTED: after an update the page reloads itself; --open doesn't open another tab.
  child = spawn(process.execPath, [path.join(__dirname, 'tools', 'serve.js'), ...process.argv.slice(2).filter((a) => a !== '--window')], { stdio: 'inherit', env: { ...env, ...(again ? { MAHMAIL_RESTARTED: '1' } : {}) } });
  child.on('error', (err) => (console.error(err.message), end(1)));
  child.on('exit', (code, signal) => (code === 75 ? start(true) : end(code ?? (signal ? 1 : 0))));
};
// Ctrl+C reaches the server (same console): it stops, then this ends with it.
process.on('SIGINT', () => undefined);
process.on('SIGTERM', () => child && child.kill('SIGTERM'));
start();
