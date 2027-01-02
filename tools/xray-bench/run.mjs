#!/usr/bin/env node
/**
 * Scores the X-ray: long emails whose right answers are known (emails.mjs)
 * are asked about through the app's own server, as an agent does, and every
 * answer is marked right or wrong.
 *
 *   node tools/xray-bench/run.mjs                 the built app in dist-app
 *   node tools/xray-bench/run.mjs --quick         a smaller one
 *   --sizes 300,120v                              sections of each email; v: with Velocity, f: fixed width (300 is a megabyte, and takes minutes)
 *   --root <built app> --seed 5 --out <folder> --url http://localhost:24817
 *
 * The server it starts has data of its own: nothing of yours is touched.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeEmail } from './emails.mjs';
import { score } from './score.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, or) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : or);
const quick = process.argv.includes('--quick');
const seed = Number(arg('seed', 1));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xray-bench-'));
const out = arg('out');

async function server() {
  const given = arg('url');
  if (given) return { url: given, stop() {} };
  const port = 25000 + Math.floor(Math.random() * 9000);
  const child = spawn(process.execPath, [path.join(here, '../serve.js')], {
    env: { ...process.env, PORT: String(port), ROOT: path.resolve(arg('root', path.join(here, '../../dist-app'))), MAHMAIL_DATA: path.join(dir, 'data'), MAHMAIL_WORKER: 'off', OUTLOOK_BACKEND: 'off' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${url}/api/xray`).then((q) => q.ok, () => false)) return { url, stop: () => child.kill() };
    await new Promise((ok) => setTimeout(ok, 100));
  }
  child.kill();
  throw new Error('The server did not start.');
}

const { url, stop } = await server();
const ask = async (tool, args) => {
  const res = await fetch(`${url}/api/xray/${tool}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  return res.json();
};
/** A file an agent would name, with its pictures and data beside it. */
function put(name, email) {
  const file = path.join(dir, `${name}.${email.data ? 'vm' : 'html'}`);
  fs.writeFileSync(file, email.source);
  const gif = Buffer.from('R0lGODlhAQABAIAAAMLCwgAAACwAAAAAAQABAAACAkQBADs=', 'base64');
  for (let i = 1; i <= email.pictures; i++) fs.writeFileSync(path.join(dir, `pic${i}.gif`), Buffer.concat([gif, Buffer.from([i])]));
  const args = { path: file };
  if (email.data) fs.writeFileSync((args.data = path.join(dir, `${name}.json`)), JSON.stringify(email.data));
  return args;
}

// "40v": forty sections, with Velocity. "30f": for desktops only, so a phone shrinks it.
const sizes = arg('sizes', quick ? '8,30v,12f' : '10,40v,40,30f,120v').split(',').map((t) => [parseInt(t, 10), t.includes('v'), t.includes('f')]);
let bad = false;
try {
  const report = await score({ ask, put, make: makeEmail, sizes, seed, quick, log: (s) => console.log(s) });
  if (out) {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1));
    fs.cpSync(dir, path.join(out, 'emails'), { recursive: true, filter: (f) => !f.startsWith(path.join(dir, 'data')) });
  }
  bad = report.total.right < report.total.asked;
} finally {
  stop();
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exitCode = bad ? 1 : 0;
