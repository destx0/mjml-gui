'use strict';

/**
 * A hidden Chrome, Edge or Chromium of its own, driven over a pipe: no port
 * is opened, its profile is empty and thrown away, and nothing of the user's
 * own browser is touched. Node built-ins only: part of the portable package.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function browsers() {
  const env = process.env;
  if (env.CHROME) return [env.CHROME];
  if (process.platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
    return [...roots.map((r) => path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe')), ...roots.map((r) => path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))];
  }
  if (process.platform === 'darwin') return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'];
  return ['chromium', 'google-chrome-stable', 'google-chrome', 'chromium-browser', 'microsoft-edge'].map((b) => `/usr/bin/${b}`).concat('/snap/bin/chromium');
}

const FLAGS = ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--force-device-scale-factor=1', 'about:blank'];

/**
 * Opens it. `page()` is one more page on `url`, which works beside the others:
 * `run(expression)` evaluates there, `shot(w, h)` is a PNG of its top left,
 * or from `y` down; `send` and `on` are its DevTools protocol (the Inspector's benchmark).
 */
async function openHidden(url, { timeout = 45000 } = {}) {
  const bin = browsers().find((b) => fs.existsSync(b));
  if (!bin) throw new Error('No Chrome, Edge or Chromium was found on this computer. Install one, or set CHROME to its path and start mahMail again.');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mahmail-xray-'));
  const child = spawn(bin, [`--user-data-dir=${profile}`, ...FLAGS], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], windowsHide: true });
  const [out, back] = [child.stdio[3], child.stdio[4]];
  const waiting = new Map();
  const events = [];
  let id = 0;
  let gone = false;
  const cleanUp = () => {
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // Windows may still hold a file of it: the temp folder is cleaned later
    }
  };
  const end = (why) => {
    if (gone) return;
    gone = true;
    process.removeListener('exit', kill);
    waiting.forEach(({ no }) => no(new Error(why)));
    waiting.clear();
    cleanUp();
  };
  const kill = () => {
    child.kill('SIGKILL');
    cleanUp();
  };
  process.once('exit', kill);
  child.once('error', (err) => end(`The hidden browser didn't start: ${err.message}`));
  child.once('exit', () => end('The hidden browser stopped.'));
  out.on('error', () => undefined);
  back.on('error', () => undefined);
  let chunks = [];
  back.on('data', (data) => {
    for (let at; (at = data.indexOf(0)) >= 0; data = data.subarray(at + 1)) {
      chunks.push(data.subarray(0, at));
      const m = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      chunks = [];
      if (m.id) {
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        if (w) m.error ? w.no(new Error(m.error.message)) : w.ok(m.result);
      } else events.slice().forEach((fn) => fn(m));
    }
    if (data.length) chunks.push(data);
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, no) => {
      if (gone) return no(new Error('The hidden browser stopped.'));
      const n = ++id;
      const timer = setTimeout(() => {
        waiting.delete(n);
        no(new Error(`The hidden browser didn't answer in ${timeout / 1000} seconds.`));
      }, timeout);
      waiting.set(n, { ok: (v) => (clearTimeout(timer), ok(v)), no: (e) => (clearTimeout(timer), no(e)) });
      out.write(`${JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
    });
  const close = async () => {
    if (gone) return;
    const exited = new Promise((r) => child.once('exit', r));
    send('Browser.close').catch(() => undefined);
    await Promise.race([exited, new Promise((r) => setTimeout(r, 2000))]);
    if (!gone) kill();
  };
  const openPage = async () => {
    // A window of its own: in a tab behind another one a screenshot may never come.
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true });
    const closePage = () => send('Target.closeTarget', { targetId }).then(() => undefined, () => undefined);
    try {
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const page = (method, params) => send(method, params, sessionId);
      // Focused, or only the newest page would draw its frames in time.
      await Promise.all([page('Page.enable'), page('Runtime.enable'), page('Emulation.setFocusEmulationEnabled', { enabled: true }), page('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1600, deviceScaleFactor: 1, mobile: false })]);
      const loaded = new Promise((ok, no) => {
        const done = (fn, v) => {
          clearTimeout(timer);
          events.splice(events.indexOf(hear), 1);
          fn(v);
        };
        const hear = (m) => m.sessionId === sessionId && m.method === 'Page.loadEventFired' && done(ok);
        const timer = setTimeout(() => done(no, new Error(`The X-ray page didn't answer in ${timeout / 1000} seconds.`)), timeout);
        events.push(hear);
      });
      await Promise.all([page('Page.navigate', { url }).then((n) => {
        if (n.errorText) throw new Error(`The X-ray page didn't open (${n.errorText}).`);
      }), loaded]);
      const run = async (expression) => {
        const r = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      };
      const shot = async (width, height, y = 0) => Buffer.from((await page('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y, width, height, scale: 1 } })).data, 'base64');
      return { run, shot, send: page, on: (fn) => void events.push((m) => m.sessionId === sessionId && fn(m)), close: closePage };
    } catch (err) {
      await closePage();
      throw err;
    }
  };
  return { page: openPage, close, isGone: () => gone, bin };
}

module.exports = { openHidden, browsers };
