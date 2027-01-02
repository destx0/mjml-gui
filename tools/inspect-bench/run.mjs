#!/usr/bin/env node
/**
 * Scores the Inspector (src/inspect): long and nasty emails (emails.mjs) are
 * opened in it, and what it says of every element is held against what the
 * browser's own DevTools protocol says (truth.mjs). Then hundreds of changes are
 * made in it, and the code is checked byte for byte (edits.mjs).
 *
 *   npm run bench:inspect
 *   -- --quick                  a smaller one
 *   -- --seed 5                 other emails
 *   -- --app <folder>           another copy of mahMail (a git worktree), to compare
 *   -- --file <email>           one of your own, read only: nothing is written
 *   -- --only reading|inbox|edits   --size 3000   --misses 20   --out <folder>
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeEmail, random } from '../xray-bench/emails.mjs';
import { buildPage, servePage } from './build.mjs';
import { scoreEdits } from './edits.mjs';
import { makeHard } from './emails.mjs';
import { marks, scoreInbox, scoreReading } from './score.mjs';

const require = createRequire(import.meta.url);
const { openHidden } = require('../xray-browser.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, or) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : or);
const quick = process.argv.includes('--quick');
const seed = Number(arg('seed', 1));
const size = Number(arg('size', quick ? 120 : 500));
const out = arg('out');

/** An email of one's own, its tags named as the ones made here are. */
function named(text) {
  let n = 0;
  const body = Math.max(0, text.search(/<body[\s>]/i));
  return text.slice(0, body) + text.slice(body).replace(/<!--(?!\[if|<!)[\s\S]*?-->|<(style|title)[\s\S]*?<\/\1>|#set\s*\([^\n]*|##[^\n]*|<(?:[a-z][a-z0-9]*)(?=[\s>])/gi, (t) => (/^<[a-z]/i.test(t) && !/^<(style|title)/i.test(t) ? `${t} data-m="m${++n}"` : t));
}

const CLIENTS = ['gmail', 'gmail-app.iphone', 'outlook-com', 'yahoo', 'apple-mail.iphone', 'aol', 'gmail-app-other', 'outlook-mac'];
const jobs = [];
const job = (kind, name, email, more = {}) => jobs.push({ kind, name, email, width: 1000, ...more });
const hard = (k, more) => makeHard({ seed: seed * 100 + k, size, rules: quick ? 70 : 120, ...more });
if (arg('file')) {
  const source = named(fs.readFileSync(path.resolve(arg('file')), 'utf8'));
  job('reading', 'yours, desktop', { source });
  job('reading', 'yours, phone', { source }, { width: 375 });
  job('inbox', 'yours', { source }, { client: 'gmail' });
  job('edits', 'yours', { source }, { steps: quick ? 20 : 60 });
} else {
  const wide = [1000, 375, 640, 1200];
  const modes = [{}, { velocity: true }, { old: true, newline: '\r\n' }, { velocity: true, old: true }];
  modes.forEach((mode, k) => job('reading', `hard ${Object.keys(mode).join(' ') || 'html'}`, hard(k, mode), { width: wide[k] }));
  const nice = makeEmail({ seed, sections: quick ? 12 : 40, velocity: true });
  job('reading', 'long newsletter', nice, { width: 375 });
  CLIENTS.slice(0, quick ? 3 : undefined).forEach((client, k) => job('inbox', client, hard(10 + k, { velocity: k % 2 === 1, size: Math.min(size, 250) }), { client }));
  modes.forEach((mode, k) => job('edits', `hard ${Object.keys(mode).join(' ') || 'html'}`, hard(30 + k, { ...mode, size: Math.min(size, 160), rules: 60 }), { steps: quick ? 40 : 150 }));
  if (!quick) job('edits', 'long newsletter', makeEmail({ seed: seed + 50, sections: 12 }), { steps: 120 });
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inspect-bench-'));
const sheet = marks();
const times = { pick: [], edit: [], read: [] };
const began = Date.now();
await buildPage(path.resolve(arg('app', path.join(here, '../..'))), dir);
const server = await servePage(dir);
const browser = await openHidden(server.url, { timeout: 120_000 });
const list = jobs.filter((j) => !arg('only') || j.kind === arg('only'));
const queue = [...list];
const failed = [];
/** A few at a time: each page has a process of its own. */
const lane = async () => {
  for (let j = queue.shift(); j; j = queue.shift()) {
    const t = Date.now();
    const page = await browser.page();
    const r = random(seed * 31 + list.indexOf(j));
    const open = (p, more) => p.run(`bench.open(${JSON.stringify({ source: j.email.source, data: j.email.data, width: j.width, ...more })})`);
    const where = { email: `${j.kind}, ${j.name}` };
    const before = sheet.misses.length;
    try {
      if (j.kind === 'inbox') {
        const plain = await browser.page();
        const width = await page.run(`bench.widthOf(${JSON.stringify(j.client)})`);
        await Promise.all([open(page, { width, client: j.client }), open(plain, { width })]);
        await scoreInbox({ page, plain, client: j.client, sheet, random: r, where, pick: quick ? 60 : 200 });
        await plain.close();
      } else {
        await open(page);
        if (j.kind === 'reading') {
          const { slow } = await scoreReading({ page, source: j.email.source, sheet, random: r, where, pick: Number(arg('pick', quick ? 120 : 600)) });
          times.pick.push(...slow);
          times.read.push(await page.run('bench.read()'));
        } else {
          const names = [...new Set((await page.run('bench.shown()')).map((e) => e.m))];
          const { slow } = await scoreEdits({ page, source: j.email.source, names, sheet, random: r, steps: j.steps, where });
          times.edit.push(...slow);
        }
      }
      console.log(`${where.email} (${Math.round(j.email.source.length / 1024)} KB): ${sheet.misses.length - before || 'no'} misses by now, ${((Date.now() - t) / 1000).toFixed(1)} s`);
    } catch (err) {
      failed.push(where.email);
      console.log(`${where.email}: FAILED ${err.stack || err.message}`);
    }
    await page.close();
  }
};
try {
  await Promise.all(Array.from({ length: Math.min(6, Math.max(2, os.cpus().length >> 1)) }, lane));
} finally {
  await browser.close();
  server.stop();
  fs.rmSync(dir, { recursive: true, force: true });
}

let [right, asked] = [0, 0];
console.log('');
for (const [what, t] of Object.entries(sheet.all)) {
  right += t.right;
  asked += t.asked;
  console.log(`${t.right === t.asked ? '  ' : '✗ '}${what.padEnd(32)}${t.right} of ${t.asked}`);
}
const groups = Object.groupBy(sheet.misses, (m) => m.what);
for (const [what, all] of Object.entries(groups)) {
  console.log(`\n✗ ${what}: ${all.length}`);
  const n = Math.min(all.length, Number(arg('misses', 4)));
  for (let i = 0; i < n; i++) console.log(`  ${JSON.stringify({ ...all[Math.floor((i * all.length) / n)], what: undefined }).slice(0, 700)}`);
}
const ms = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? `${s[s.length >> 1].toFixed(1)} ms, at most ${s.at(-1).toFixed(0)} ms` : '-';
};
console.log(`\nA click: ${ms(times.pick)}. A change: ${ms(times.edit)}. Reading the email again: ${ms(times.read)}.`);
console.log(`${right} of ${asked} right (${((right / asked) * 100).toFixed(3)}%) in ${Math.round((Date.now() - began) / 1000)} s${failed.length ? `; ${failed.length} emails FAILED` : ''}`);
if (out) {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ all: sheet.all, misses: sheet.misses }, null, 1));
  list.forEach((j, i) => fs.writeFileSync(path.join(out, `${i}-${j.kind}-${j.name.replace(/\W+/g, '-')}.vm`), j.email.source));
}
process.exitCode = right < asked || failed.length ? 1 : 0;
