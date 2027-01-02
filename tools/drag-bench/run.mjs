#!/usr/bin/env node
/**
 * Does a block land where one lets go of it? Drags with a real mouse in hidden
 * browsers (`tasks.mjs`), each from up to three directions, quick and with a
 * pause, at other points of the same place: the same ones every time. Scored
 * by the structure of the email, on the first stop.
 *
 *   npm run bench:drag                  each drag twice: about a minute
 *   npm run bench:drag -- --full        six times: for numbers to keep
 *   npm run bench:drag -- --only "#if"  drags with that in their name
 *   --seed 500  other points than usual: a fix should hold there too
 *   --save      keep the result as the one others are compared with
 *   --shots dir what the first of each showed just before it was let go
 *   --json file everything; --src dir another checkout of the app
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, openPage, sleep } from '../ux/browser.mjs';
import { LAPTOP, newProject } from '../ux/session.mjs';
import { TASKS, EMAILS } from './tasks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, or) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? or : process.argv[i + 1];
};
const has = (name) => process.argv.includes(`--${name}`);
const reps = Number(arg('reps', has('full') ? 6 : 2));
const KEPT = path.join(ROOT, 'tools/drag-bench/baseline.json');
const APP = path.resolve(arg('src', ROOT));
const only = arg('only', '').toLowerCase();
const shots = arg('shots');
const browsers = Number(arg('browsers', Math.max(1, Math.min(4, Math.floor(os.cpus().length / 3)))));

/** What the page tells: the email as a short text, and where things are. */
const inPage = () => {
  const ed = () => window.grapesjs.editors[0];
  const KNOWN = ['Title', 'Alpha', 'Beta', 'Gamma', 'Delta', 'Top', 'One', 'Two', 'Low', 'Left', 'Right', 'Yes', 'No', 'Mid'];
  const isKnown = (text) => KNOWN.includes(text) || /^T\d+$/.test(text);
  const words = (s) => String(s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  const nameOf = (c) => {
    const type = c.get('type');
    if (type === 'mahl-directive') return `#${/^#\{?(\w+)/.exec(words(c.get('mahValue')))?.[1]}`;
    if (c.get('mahTag') === 'img') return (c.get('mahAttrs') || []).find((a) => a.name === 'alt')?.value .replace(/^(?!Pic$|Ico$).*$/, '+') || '+';
    if (!['mahl-text', 'mahl-btn'].includes(type)) return '';
    const text = words(c.get('content')) || words(c.getEl()?.textContent);
    return isKnown(text) ? text : '+';
  };
  const isTop = (c) => c.parent()?.get('type') === 'wrapper';
  const tagOf = (c) => (c.get('mahTag') === 'box' && isTop(c) ? 'section' : c.get('mahTag') || c.get('type'));
  const inside = (c) => c.components().models.filter((k) => k.get('type') !== 'textnode' || words(k.get('content'))).map((k) => nameOf(k) || `${tagOf(k)}(${inside(k)})`).join(' ');
  /** By its words or kind; `box#1`: the second one. */
  const find = (said) => {
    const [, name, n] = /^(#?[^#]+)(?:#(\d+))?$/.exec(said);
    const all = [];
    ed().getWrapper().onAll((c) => void all.push(c));
    return all.filter((c) => c.parent() && (nameOf(c) === name || (!nameOf(c) && tagOf(c) === name)))[n || 0];
  };
  const inApp = (r) => {
    const frame = ed().Canvas.getFrameEl();
    const b = frame.getBoundingClientRect();
    const s = b.width / frame.offsetWidth;
    return { x: b.left + r.left * s, y: b.top + r.top * s, w: r.width * s, h: r.height * s };
  };
  window.dragBench = {
    tree: () => inside(ed().getWrapper()),
    rect: (name) => {
      const el = find(name)?.getEl();
      return el && inApp(el.getBoundingClientRect());
    },
    /** What one takes it by: a condition by its code beside the email. */
    grip: (name) => {
      const c = find(name);
      const code = document.querySelector(`.mah-lg-code[data-line="${c.cid}"]`)?.getBoundingClientRect();
      return code ? { x: code.left, y: code.top, w: code.width, h: code.height } : inApp(c.getEl().getBoundingClientRect());
    },
    /** Where the email shows. */
    view: () => {
      const c = ed().Canvas.getFrameEl().closest('.gjs-cv-canvas').getBoundingClientRect();
      const f = ed().Canvas.getFrameEl().getBoundingClientRect();
      return { top: Math.max(c.top, f.top), bottom: Math.min(c.bottom, f.bottom, innerHeight) };
    },
    picked: () => ed().getSelectedAll().length,
    load: async (src) => {
      const m = await import('/src/mah/editor/index.ts');
      m.loadMahSource(ed(), { path: 'emails/T.mah', src, files: {} });
      ed().Canvas.getWindow().scrollTo(0, 0);
    },
  };
};

const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const tasks = TASKS.map((t, i) => ({ ...t, seed: i * 1000 + 7 + Number(arg('seed', 0)) })).filter((t) => `${t.group} ${t.name}`.toLowerCase().includes(only));
const jobs = Array.from({ length: reps }, (_, rep) => tasks.map((task) => ({ task, rep }))).flat();
const results = [];
const errors = [];

/** From where, and how: the same for every version. */
const WAYS = [
  { from: 'straight', quick: true },
  { from: 'below', quick: false },
  { from: 'above', quick: true },
  { from: 'straight', quick: false },
  { from: 'below', quick: true },
  { from: 'above', quick: false },
];
const PAST = 70;

/** Containers more than there should be, or words that are gone: it became part of something. */
const isCombined = (task, before, now) => {
  const names = (tree) => tree.match(/\b(?:[A-Z][a-z]+|T\d+)\b/g) || [];
  const count = (tree) => tree.split('(').length;
  return count(now) > count(before) + (task.grown || 0) || names(before).some((n) => !names(now).includes(n));
};

async function one(page, { task, rep }) {
  const { evaluate } = page;
  const say = (name, ...a) => evaluate(`dragBench.${name}(${a.map((x) => JSON.stringify(x)).join(',')})`);
  const way = WAYS[rep % WAYS.length];
  const quick = way.quick && !task.rest;
  const rnd = random(task.seed + rep);
  const between = ([a, b]) => a + (b - a) * rnd();
  const device = (tier) => evaluate(`document.querySelector('[role=radio][data-tier=${tier}]').click()`);
  await say('load', EMAILS[task.email]);
  await page.key('Escape');
  if (task.tier) await device(task.tier);
  await sleep(task.tier ? 700 : 350);
  const tab = await page.call('tab', 'Elements');
  if (tab && !tab.open) {
    await page.click(tab);
    await sleep(250);
  }
  const modifiers = task.alt ? 1 : 0;
  const mouse = (type, p, o = {}) => {
    Object.assign(page.pointer, { x: p.x, y: p.y });
    return page.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1, modifiers, ...o });
  };
  const gripOf = async (name) => {
    const g = await say('grip', name);
    return { x: g.x + Math.min(g.w / 2, 20 + rnd() * 30), y: g.y + g.h / 2 };
  };
  let start;
  if (task.add) {
    start = (await page.call('element', task.add))?.at;
    if (!start) throw new Error(`No element “${task.add}”`);
  } else start = await gripOf(task.move);
  if (task.also) {
    await page.click(start);
    const other = await gripOf(task.also);
    await page.hover(other);
    await mouse('mousePressed', other, { modifiers: 2 });
    await mouse('mouseReleased', other, { modifiers: 2 });
    await sleep(200);
    if ((await say('picked')) !== 2) throw new Error('Two blocks are not selected');
  }
  const { at } = task;
  const to = { x: between(at.x), right: at.right ? between(at.right) : 0, y: between(at.y), down: at.down ? between(at.down) : 0 };
  const pause = 250 + rnd() * 450;
  const aim = async () => {
    const r = await say('rect', at.of);
    return r && { x: r.x + r.w * to.x + to.right, y: r.y + r.h * to.y + to.down };
  };
  const before = await say('tree');
  const source = await page.call('source');
  const row = { group: task.group, task: task.name, rep, way: `${way.from}, ${quick ? 'quick' : 'pause'}`, corrections: 0, moved: 0 };
  let goal = await aim();
  const view = await say('view');
  const glide = async (p, ease = 3, track) => {
    const from = { ...page.pointer };
    const steps = Math.max(8, Math.min(45, Math.round(Math.hypot(p.x - from.x, p.y - from.y) / 20)));
    for (let i = 1; i <= steps; i++) {
      const t = 1 - (1 - i / steps) ** ease;
      await mouse('mouseMoved', { x: from.x + (p.x - from.x) * t, y: from.y + (p.y - from.y) * t });
      await sleep(14);
      const now = track && i % 4 === 0 && (await aim());
      if (now) row.moved = Math.max(row.moved, Math.abs(now.y - track.y));
    }
  };
  await page.hover(start);
  await mouse('mousePressed', start, { modifiers: 0 });
  try {
    if (goal.y > view.bottom - 24) {
      // Out of sight: held at the edge until it is there.
      await glide({ x: goal.x, y: view.bottom - 10 });
      for (let i = 0; i < 100 && (await aim())?.y > view.bottom - 60; i++) await sleep(60);
      row.scrolled = true;
      goal = (await aim()) || goal;
    } else if (way.from !== 'straight') {
      const y = goal.y + (way.from === 'below' ? PAST : -PAST);
      if (y > view.top + 45 && y < view.bottom - 45) await glide({ x: goal.x - 30, y }, 1.6);
    }
    for (;;) {
      await glide(goal, quick ? 1.6 : 3, row.first === undefined && !row.scrolled ? goal : undefined);
      if (quick) break;
      await sleep(pause);
      const tree = await say('tree');
      const right = task.escape ? tree !== before : task.right.test(tree);
      if (row.first === undefined) Object.assign(row, { first: right, saw: tree });
      if (right || row.corrections >= 3) break;
      row.corrections++;
      goal = await aim();
      if (!goal) break;
    }
    if (shots && !rep) await page.shot(path.join(shots, `${task.name.replace(/[^\w]+/g, '-')}.png`));
    if (!quick) row.shown = await say('tree');
    if (task.escape) await page.key('Escape');
  } finally {
    await mouse('mouseReleased', { ...page.pointer });
  }
  await sleep(300);
  row.end = await say('tree');
  row.ok = task.right.test(row.end);
  if (row.first === undefined || task.escape) Object.assign(row, { first: row.ok, saw: row.end });
  row.combined = !row.first && !task.together && isCombined(task, before, row.saw);
  // What it showed is what it gives.
  if (row.shown && !task.escape) row.kept = row.shown === row.end;
  const changed = (await page.call('source')) !== source;
  if (task.escape) row.undone = !changed;
  else if (changed) {
    await page.key('Ctrl+Z');
    await sleep(150);
    row.undone = (await page.call('source')) === source;
  }
  if (task.tier) await device('desktop');
  return row;
}

async function worker(url) {
  const browser = await launch();
  try {
    const page = await openPage(browser.port, url, LAPTOP);
    await newProject(page, 'Blank email');
    await page.evaluate(`(${inPage})();1`);
    for (let job; (job = jobs.shift()); ) {
      try {
        results.push(await one(page, job));
      } catch (error) {
        results.push({ group: job.task.group, task: job.task.name, rep: job.rep, error: error.message.slice(0, 200) });
      }
    }
    errors.push(...page.errors);
  } finally {
    await browser.close();
  }
}

// The app from its source, with data of its own: nothing of the user's is touched.
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-drag-'));
process.env.MAHMAIL_DATA = data;
process.env.OUTLOOK_BACKEND = 'off';
const { createServer } = await import('vite');
const server = await createServer({ root: APP, configFile: path.join(APP, 'vite.config.mjs'), server: { port: 0, host: 'localhost', open: false, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const began = Date.now();
try {
  const url = server.resolvedUrls.local[0];
  await Promise.all(Array.from({ length: Math.min(browsers, jobs.length) }, () => worker(url)));
} finally {
  await server.close();
  fs.rmSync(data, { recursive: true, force: true });
}

const count = (list, f) => list.filter(f).length;
const kept = !has('save') && fs.existsSync(KEPT) ? JSON.parse(fs.readFileSync(KEPT, 'utf8')) : undefined;
const share = (n, of) => (of ? Math.round((1000 * n) / of) / 10 : 0);
for (const group of [...new Set(tasks.map((t) => t.group))]) {
  const all = results.filter((r) => r.group === group);
  console.log(`\n${group}: ${count(all, (r) => r.first)} of ${all.length}`);
  for (const t of tasks.filter((x) => x.group === group)) {
    const mine = results.filter((r) => r.task === t.name);
    const was = kept?.tasks[t.name];
    console.log(`  ${count(mine, (r) => r.first)}/${mine.length}  ${t.name}${was ? `   (was ${was[0]}/${was[1]})` : ''}`);
    const wrong = new Map();
    mine.filter((r) => !r.first).forEach((r) => wrong.set(r.error || r.saw, [...(wrong.get(r.error || r.saw) || []), r.way]));
    wrong.forEach((ways, saw) => console.log(`        ${ways.join('; ')}: ${saw}`));
  }
}
const totals = {
  'Right on the first try, %': share(count(results, (r) => r.first), results.length),
  'Combined by mistake, %': share(count(results, (r) => r.combined), results.length),
  'Target moved on the way, px on average': Math.round((10 * results.reduce((n, r) => n + (r.moved || 0), 0)) / results.length) / 10,
  'Drop is not what was shown': count(results, (r) => r.kept === false),
  'Undo is not one step back': count(results, (r) => r.undone === false),
};
const { version } = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8'));
console.log(`\nv${version}: ${results.length} drags${kept ? `, beside v${kept.version} (${kept.drags})` : ''}`);
Object.entries(totals).forEach(([name, n]) => console.log(`  ${name}: ${n}${kept ? ` (was ${kept.totals[name]})` : ''}`));
results.filter((r) => r.kept === false || r.undone === false).forEach((r) => console.log(`  ${r.task} [${r.way}]: ${r.kept === false ? `showed ${r.shown}, gave ${r.end}` : 'undo'}`));
console.log(`  ${Math.round((Date.now() - began) / 1000)} s, errors in the page: ${errors.length}${errors[0] ? ` (${errors[0]})` : ''}`);
const out = arg('json');
if (out) fs.writeFileSync(out, JSON.stringify(results, null, 1));
if (has('save')) fs.writeFileSync(KEPT, `${JSON.stringify({ version, drags: results.length, totals, tasks: Object.fromEntries(tasks.map((t) => [t.name, [count(results, (r) => r.task === t.name && r.first), count(results, (r) => r.task === t.name)]])) }, null, 1)}\n`);
process.exit(0);
