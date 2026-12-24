#!/usr/bin/env node
/**
 * Build emails by JSON steps, as a person would, and keep a diary.
 *   node tools/ux/cli.mjs run tools/ux/goals/icon-card [--out docs/ux/icon-card] [--shots dir] [--only expert]
 *   node tools/ux/cli.mjs live [--port 24830] [--save dir] [--start "Example email"]
 *   …then, from another terminal: step '{…}' | see | elements | shot file | whole file | measure file | end
 * `--app http://…` for another copy of the app. A goal is a folder: goal.json and one file per way.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { diaryText, summaryText } from './report.mjs';
import { startSession } from './session.mjs';

const [, , command, ...rest] = process.argv;
const option = (name, or) => {
  const i = rest.indexOf(`--${name}`);
  return i < 0 ? or : rest[i + 1];
};
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

async function run(folder) {
  const goal = readJson(path.join(folder, 'goal.json'));
  const out = option('out', path.join('docs/ux', path.basename(folder)));
  const only = option('only');
  const shots = option('shots');
  const ways = goal.ways.filter((w) => !only || w === only);
  const diaries = [];
  // Two at a time: each has a browser of its own.
  const queue = ways.map((way, i) => ({ way, i }));
  const work = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const way = readJson(path.join(folder, `${job.way}.json`));
      const session = await startSession({ base: option('app'), out: shots && path.join(shots, job.way) });
      try {
        for (const s of way.steps) await session.step(s);
        diaries[job.i] = { who: way.who, about: way.about, ...(await session.finish(goal.texts)) };
      } finally {
        await session.close();
      }
    }
  };
  await Promise.all([work(), work()]);
  fs.mkdirSync(out, { recursive: true });
  ways.forEach((way, i) => fs.writeFileSync(path.join(out, `${way}.md`), diaryText(diaries[i], goal)));
  if (!only) fs.writeFileSync(path.join(out, 'README.md'), summaryText(diaries, goal));
  console.log(only ? diaryText(diaries[0], goal) : summaryText(diaries, goal));
  const broken = diaries.flatMap((d) => d.errors.map((e) => `${d.who}: ${e}`));
  if (broken.length) console.error(`Errors in the app:\n${broken.join('\n')}`);
}

const PORT = Number(option('port', 24830));

async function live() {
  const save = option('save', path.join(os.tmpdir(), 'mah-ux-live'));
  const session = await startSession({ base: option('app'), start: option('start'), out: path.join(save, 'shots') });
  const stop = async () => {
    await session.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const keep = () => fs.writeFileSync(path.join(save, 'diary.json'), JSON.stringify(session.diary, null, 1));
  const routes = {
    step: async (body) => {
      const s = await session.step(JSON.parse(body));
      keep();
      return s;
    },
    see: () => session.see(),
    elements: () => session.diary.elements.Compact.map((e) => `${e.group}: ${e.label}`),
    shot: async (body) => (await session.page.shot(body), { saved: body }),
    measure: async (body) => (fs.writeFileSync(body, JSON.stringify(await session.measure(), null, 1)), { saved: body }),
    whole: async (body) => (await session.whole(body), { saved: body }),
    end: async () => {
      await session.finish();
      keep();
      return { steps: session.diary.steps.length, saved: path.join(save, 'diary.json') };
    },
  };
  http
    .createServer(async (req, res) => {
      let body = '';
      for await (const part of req) body += part;
      const name = req.url.slice(1);
      const send = (code, answer) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer));
      try {
        if (!Object.hasOwn(routes, name)) return void send(404, { error: `Try ${Object.keys(routes).join(', ')}` });
        send(200, await routes[name](body));
      } catch (error) {
        send(400, { error: error.message });
      }
      if (name === 'end') await stop();
    })
    .listen(PORT, '127.0.0.1', () => console.log('ready'));
}

/** Ask the `live` one, and say the answer in few words. */
async function ask(name, body) {
  const answer = await (await fetch(`http://127.0.0.1:${PORT}/${name}`, { method: 'POST', body })).json();
  if (answer.error) return console.log(`Error: ${answer.error}`);
  if (name === 'step') {
    const lines = [
      `Step ${answer.n}: ${answer.failed ? `FAILED: ${answer.failed}` : answer.nothing ? 'nothing changed' : 'done'}`,
      answer.covered && `“${answer.covered}” lay over it and was dismissed first`,
      answer.landed && `Landed: ${answer.landed}${answer.wrong ? ' (not where you aimed)' : ''}`,
      answer.offered?.length && `Offered: ${answer.offered.join(' | ')}`,
      ...answer.changes.map((c) => `${c.kind} ${c.name}: ${c.from || 'none'} -> ${c.to || 'none'}`),
      answer.added.length && `Added: ${answer.added.map((a) => a.kind).join(', ')}`,
      answer.removed.length && `Removed: ${answer.removed.join(', ')}`,
      `Selected: ${answer.selected}`,
      `Picture: ${answer.picture}`,
    ];
    return console.log(lines.filter(Boolean).join('\n'));
  }
  if (name === 'see') {
    console.log(`DEVICE ${answer.device}\n\nEMAIL\n${answer.email}\n\nSELECTED ${answer.selected}`);
    if (answer.offered.length) console.log(`OFFERED ${answer.offered.join(' | ')}`);
    if (answer.dialog) console.log(`OPEN ${JSON.stringify(answer.dialog)}`);
    if (answer.tools.length) console.log(`TOOLBAR ${answer.tools.join(' | ')}`);
    if (answer.spacing.length) console.log(`NUMBERS ON THE CANVAS ${answer.spacing.map((s) => `${s.side} ${s.kind} ${s.value}`).join(', ')}`);
    return console.log(`DESIGN PANEL\n${answer.design.map((r) => `${r.section}${r.under ? ` > ${r.under}` : ''}: ${r.label || '(no label)'} = ${r.value}${r.folded ? ' [folded]' : r.below ? ' [scroll down]' : ''}`).join('\n')}`);
  }
  console.log(Array.isArray(answer) ? answer.join('\n') : JSON.stringify(answer));
}

if (command === 'run' && rest[0]) await run(rest[0]);
else if (command === 'live') await live();
else if (['step', 'see', 'elements', 'shot', 'whole', 'measure', 'end'].includes(command)) await ask(command, rest[0]?.startsWith('--') ? undefined : rest[0]);
else console.log('node tools/ux/cli.mjs run <goal folder> | live | step <json> | see | elements | shot <file> | whole <file> | measure <file> | end');
