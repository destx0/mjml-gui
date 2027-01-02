#!/usr/bin/env node
/**
 * Is what the compiler makes right? Small emails (`cases.mjs`), each with what must be true of it
 * by what its author wrote, are drawn in a hidden browser (`views.mjs`): as a browser does at every
 * width and in the dark, as the inboxes do (`src/clientPreview`), and on the editor's canvas, which
 * has to show the same as the email. `bench:compile` compares outputs with each other; this one
 * says whether the first of them is right.
 *
 *   npm run bench:render
 *   -- --only layout|inbox|canvas   one part of it
 *   -- --case "stack-reverse"       cases with that in their name
 *   -- --view "yahoo"               drawings with that in their name
 *   -- --app <folder>               another copy of mahMail (a git worktree), to compare
 *   -- --all                        every miss, not the first of each kind
 *   -- --save                       keep the misses as the ones others are compared with (a whole run)
 *   -- --out <folder>               report.json, and the emails that missed something
 */
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPage, servePage } from '../inspect-bench/build.mjs';
import { CASES, emailOf } from './cases.mjs';
import { always, same, sheetOf } from './sheet.mjs';
import { CANVAS, INBOXES, PLAIN } from './views.mjs';

const { openHidden } = createRequire(import.meta.url)('../xray-browser.js');
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, or = '') => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : or);
const [only, which, where, out] = ['only', 'case', 'view', 'out'].map((n) => arg(n));
const has = (text, part) => text.toLowerCase().includes(part.toLowerCase());

/** Pictures of any size (`Van-120x80.png`), from another address than the page: “images off” blocks those. */
const pictures = http.createServer((req, res) => {
  const [, w, h] = /-(\d+)x(\d+)\.png$/.exec(req.url) ?? [];
  if (!w) return res.writeHead(404).end();
  res.setHeader('Content-Type', 'image/svg+xml').end(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#7c9"/></svg>`);
});
await new Promise((ok) => pictures.listen(0, '127.0.0.1', ok));
const pics = `http://127.0.0.1:${pictures.address().port}/pic`;

const cases = CASES.filter((c) => has(`${c.group}: ${c.name}`, which)).map((c) => ({ ...c, source: emailOf(c, pics) }));
const jobs = cases.flatMap((c) => [
  ...c.data.flatMap((data) => [...PLAIN.map((view) => ({ part: 'layout', c, data, view })), ...INBOXES.map((view) => ({ part: 'inbox', c, data, view }))]),
  ...(c.canvas === false ? [] : CANVAS.map((view) => ({ part: 'canvas', c, data: c.data[0], view }))),
]).filter((j) => (!only || j.part === only) && has(j.view.id, where));
if (!jobs.length) {
  console.error('Nothing to draw: see --only, --case and --view');
  process.exit(2);
}

const began = Date.now();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'render-bench-'));
const marks = [];
const failed = [];
let browser;
let server;

async function one(page, { part, c, data, view }) {
  const mark = (x) => marks.push({ part, group: c.group, case: c.name, view: view.id, ...(c.data.length > 1 ? { data } : {}), ...x, known: x.known ?? (c.unsure?.view === view.id ? c.unsure.why : undefined) });
  const call = (name, ...a) => page.run(`bench.${name}(${a.map((x) => JSON.stringify(x)).join(',')})`);
  // Said always: without it the page takes this computer's own.
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: part === 'layout' && view.dark ? 'dark' : 'light' }] });
  if (part === 'canvas') {
    const canvas = await call('canvas', c.source, view.width);
    return same(canvas, await call('plain', c.source, data, view.width), mark);
  }
  const m = part === 'inbox' ? await call('inbox', c.source, data, view) : await call('plain', c.source, data, view.width);
  always(m, view, mark);
  try {
    c.see(sheetOf(m, { ...view, width: m.width }, data, (x) => mark({ ...x, known: x.known ?? c.known })));
  } catch (err) {
    mark({ what: err.message, right: false, saw: `there is ${[...Object.keys(m.texts), ...Object.keys(m.pictures)].join(', ')}` });
  }
}

try {
  await buildPage(path.resolve(arg('app', path.join(here, '../..'))), dir, here);
  server = await servePage(dir);
  browser = await openHidden(server.url, { timeout: 60_000 });
  const queue = [...jobs];
  const lane = async () => {
    const page = await browser.page();
    for (let j = queue.shift(); j; j = queue.shift()) await one(page, j).catch((err) => failed.push(`${j.c.group}: ${j.c.name} [${j.view.id}]: ${err.message}`));
  };
  // What the compiler says of an email that is right is a miss too.
  const page = await browser.page();
  for (const c of only && only !== 'layout' ? [] : cases) {
    const said = await page.run(`bench.said(${JSON.stringify(c.source)},${JSON.stringify(c.data[0])})`);
    const right = c.says ? said.some((x) => x.includes(c.says)) : !said.length;
    marks.push({ part: 'layout', group: c.group, case: c.name, view: 'what the compiler says', what: c.says ? `it warns of ${c.says}` : 'nothing to complain about', right, saw: said.join(' ') || 'nothing' });
  }
  await Promise.all(Array.from({ length: Math.min(8, Math.max(2, os.cpus().length - 4)) }, lane));
  if (out) {
    fs.mkdirSync(out, { recursive: true });
    for (const c of cases.filter((x) => marks.some((m) => !m.right && m.group === x.group && m.case === x.name))) {
      const name = `${c.group} ${c.name}`.replace(/\W+/g, '-');
      fs.writeFileSync(path.join(out, `${name}.mah`), c.source);
      fs.writeFileSync(path.join(out, `${name}.html`), await page.run(`bench.html(${JSON.stringify(c.source)},${JSON.stringify(c.data[0])})`));
    }
    fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ marks, failed }, null, 1));
  }
} finally {
  await browser?.close();
  server?.stop();
  pictures.close();
  fs.rmSync(dir, { recursive: true, force: true });
}

const TITLES = { layout: 'The layout, in a browser', inbox: 'The same in the inboxes', canvas: 'The canvas beside the email' };
const misses = marks.filter((m) => !m.right && !m.known);
const keyOf = (m) => [m.part, `${m.group}: ${m.case}`, m.view + (m.data ? ` ${JSON.stringify(m.data)}` : ''), m.what].join(' | ');
const KEPT = path.join(here, 'baseline.json');
const kept = new Set(fs.existsSync(KEPT) ? JSON.parse(fs.readFileSync(KEPT, 'utf8')).misses : []);
const known = marks.filter((m) => !m.right && m.known);
for (const [part, title] of Object.entries(TITLES)) {
  const mine = marks.filter((m) => m.part === part);
  if (!mine.length) continue;
  console.log(`\n${title}`);
  for (const by of part === 'inbox' ? ['view'] : ['group', 'view']) {
    for (const [name, all] of Map.groupBy(mine, (m) => m[by])) {
      const wrong = all.filter((m) => !m.right && !m.known).length;
      console.log(`${wrong ? '✗ ' : '  '}${name.padEnd(32)}${all.length - wrong} of ${all.length}`);
    }
    if (by === 'group') console.log('');
  }
}
// One line for what is wrong in the same way in several drawings. On the canvas all below it moves along: one for each email.
const lines = (list) => [...Map.groupBy(list, (m) => `${m.part} · ${m.group}: ${m.case}${m.part === 'canvas' ? '' : `: ${m.what}`}`)];
const show = process.argv.includes('--all') ? Infinity : 40;
const fresh = misses.filter((m) => !kept.has(keyOf(m)));
const now = new Set(misses.map(keyOf));
const drawn = new Set(marks.map((m) => keyOf({ ...m, what: '' })));
const fixed = [...kept].filter((k) => !now.has(k) && drawn.has(k.slice(0, k.lastIndexOf(' | ') + 3)));
const wrong = [...lines(fresh).map((l) => [...l, 'NEW ']), ...lines(misses.filter((m) => kept.has(keyOf(m)))).map((l) => [...l, ''])];
if (wrong.length) console.log(`\n✗ ${misses.length} misses, ${fresh.length} of them new`);
for (const [what, all, isNew] of wrong.slice(0, show)) {
  const views = [...new Set(all.map((m) => m.view + (m.data ? ` ${JSON.stringify(m.data)}` : '')))];
  console.log(`  ${isNew}${what}\n      ${all[0].part === 'canvas' ? `${all[0].what}: ` : ''}${all[0].saw}   [${views.slice(0, 4).join('; ')}${views.length > 4 ? ` and ${views.length - 4} more` : ''}]`);
}
if (wrong.length > show) console.log(`  … ${wrong.length - show} more: --all`);
if (known.length) console.log('\nKnown, and not counted');
for (const [why, all] of Map.groupBy(known, (m) => m.known)) console.log(`  ${why} (${all.length} times, ${new Set(all.map((m) => m.case)).size} cases; ${all[0].case}: ${all[0].saw})`);
failed.slice(0, show).forEach((f) => console.log(`\nFAILED ${f}`));
console.log(`\n${marks.length - misses.length - known.length} of ${marks.length - known.length} right, ${jobs.length} drawings of ${cases.length} emails in ${Math.round((Date.now() - began) / 1000)} s${failed.length ? `; ${failed.length} FAILED` : ''}`);
if (fixed.length) console.log(`${fixed.length} misses of the kept run are gone${process.argv.includes('--save') ? '' : ': --save keeps this one'}`);
if (process.argv.includes('--save')) {
  if (only || which || where || failed.length) throw new Error('Only a whole run without failures can be kept');
  fs.writeFileSync(KEPT, `${JSON.stringify({ misses: [...now].sort() }, null, 1)}\n`);
}
process.exitCode = fresh.length || failed.length ? 1 : 0;
