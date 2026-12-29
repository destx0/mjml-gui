/** A hidden Chromium of its own, driven over the DevTools protocol: no dependency, and nothing of the user's is touched. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BROWSERS = [process.env.CHROME, '/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium-browser'];

/** Starts it with an empty profile; `close()` ends it and throws the profile away. */
export async function launch() {
  const bin = BROWSERS.find((b) => b && fs.existsSync(b));
  if (!bin) throw new Error('No Chromium found: set CHROME to its path');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-ux-'));
  const child = spawn(bin, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore', detached: true });
  // Also when the script itself fails, or is stopped: a profile is 120 MB, and /tmp is in RAM.
  process.once('exit', () => {
    try {
      // With its helpers, which would put the profile back.
      process.kill(-child.pid, 'SIGKILL');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    } catch {}
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {}
  });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.once(signal, () => {
      // Whoever else listens closes up by themselves.
      if (!process.listenerCount(signal)) process.exit(128 + os.constants.signals[signal]);
    });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !(fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').includes('\n')); i++) await sleep(100);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  const close = async () => {
    const gone = new Promise((r) => child.once('exit', r));
    child.kill();
    await Promise.race([gone, sleep(4000)]);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  return { port, close };
}

/** A page: evaluate, a real mouse and keyboard, pictures. */
export async function openPage(port, url, { width, height }) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => ((ws.onopen = resolve), (ws.onerror = reject)));
  const waiting = new Map();
  const errors = [];
  let id = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const [ok, no] = waiting.get(m.id);
      waiting.delete(m.id);
      m.error ? no(new Error(m.error.message)) : ok(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300));
  };
  const send = (method, params = {}) => new Promise((ok, no) => (waiting.set(++id, [ok, no]), ws.send(JSON.stringify({ id, method, params }))));
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  /** Call a function of `page.js` with plain arguments. */
  const call = (name, ...args) => evaluate(`ux.${name}(${args.map((a) => JSON.stringify(a) ?? 'undefined').join(',')})`);
  const pointer = { x: 0, y: 0 };
  const mouse = (type, p, o = {}) => {
    Object.assign(pointer, { x: p.x, y: p.y });
    return send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...o });
  };
  const hover = (p) => mouse('mouseMoved', p, { button: 'none', buttons: 0 });
  const click = async (p, { count = 1, right = false } = {}) => {
    await hover(p);
    const o = right ? { button: 'right' } : {};
    for (let n = 1; n <= count; n++) {
      await mouse('mousePressed', p, { ...o, buttons: right ? 2 : 1, clickCount: n });
      await mouse('mouseReleased', p, { ...o, clickCount: n });
    }
    await sleep(150);
  };
  /** As a hand does: fast at first, slower near the end, then resting there a moment. */
  const glide = async (to, settle) => {
    const from = { ...pointer };
    const steps = Math.max(8, Math.min(45, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / 20)));
    for (let i = 1; i <= steps; i++) {
      const t = 1 - (1 - i / steps) ** 3;
      await mouse('mouseMoved', { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
      await sleep(14);
    }
    await sleep(settle);
  };
  /** Down at `from`, over to `to`; `look` sees what the preview shows and may give a better place to go on to. */
  const drag = async (from, to, { settle = 60, look } = {}) => {
    await hover(from);
    await mouse('mousePressed', from);
    for (let at = to; at; at = await look?.()) await glide(at, settle);
    await mouse('mouseReleased', pointer);
    await sleep(400);
  };
  const KEYS = { Enter: 13, Escape: 27, Tab: 9, Delete: 46, Backspace: 8, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 };
  /** `Ctrl+D`, `Escape`… */
  const key = async (combo) => {
    const parts = combo.split('+');
    const name = parts.pop();
    const modifiers = (parts.includes('Alt') ? 1 : 0) | (parts.includes('Ctrl') ? 2 : 0) | (parts.includes('Shift') ? 8 : 0);
    const base = { key: name.length === 1 && !parts.includes('Shift') ? name.toLowerCase() : name, code: name.length === 1 ? `Key${name.toUpperCase()}` : name, windowsVirtualKeyCode: KEYS[name] ?? name.toUpperCase().charCodeAt(0), modifiers };
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await sleep(120);
  };
  const type = (text) => send('Input.insertText', { text });
  const shot = async (file) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
  };
  return { send, evaluate, call, hover, click, drag, key, type, shot, pointer, errors };
}
