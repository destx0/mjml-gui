'use strict';

/**
 * How agents learn to work with mahMail: the skills in tools/skills/, as plain
 * text at addresses anyone can read, a person too.
 *
 *   GET /skills                    the list, with the address of each
 *   GET /skills/setup.md           how an agent adds the tools and all skills (the skill mahmail-setup)
 *   GET /skills/<name>/SKILL.md    one skill; /skills/<name> and /skills/<name>.md too
 *
 * Nothing private is in them, so the public copy has them as well. Agents
 * always connect to the mahMail on their own computer: `{{local}}` in a text.
 * Node built-ins only: part of the portable package.
 */
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, 'skills');
const HOME = 'http://localhost:24817';
const PUBLIC = 'https://mahmail.pugg.in';
const ON_THIS = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

/** Every skill, `{ name: SKILL.md }`. Never 127.0.0.1 in it: Zscaler and the like flag that. */
function skills(local = HOME) {
  return Object.fromEntries(
    fs
      .readdirSync(DIR)
      .filter((n) => fs.existsSync(path.join(DIR, n, 'SKILL.md')))
      .sort()
      .map((n) => [n, fs.readFileSync(path.join(DIR, n, 'SKILL.md'), 'utf8').replaceAll('{{local}}', local)]),
  );
}
const aboutOf = (text) => /^description: (.*)$/m.exec(text)?.[1] ?? '';

/** Whose words these are: the address it was asked at, and the mahMail an agent connects to. */
function addresses(req) {
  const host = String(req.headers.host || '');
  if (!ON_THIS.test(host)) return { here: PUBLIC, local: HOME };
  const port = /:(\d+)$/.exec(host)?.[1] ?? '80';
  return { here: `http://localhost:${port}`, local: `http://localhost:${port}` };
}

function list(here, all) {
  return [
    '# mahMail skills',
    '',
    `To set up mahMail's tools and all of these in one go, follow ${here}/skills/setup.md`,
    '',
    ...Object.entries(all).map(([name, text]) => `## ${name}\n\n${aboutOf(text)}\n\n${here}/skills/${name}/SKILL.md\n`),
  ].join('\n');
}

function serveSkills(req, res) {
  const m = /^\/skills(?:\.md|\/([a-z0-9-]*)(?:\.md|\/SKILL\.md|\/)?)?(?:[?#]|$)/i.exec(req.url || '');
  if (!m || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
  const { here, local } = addresses(req);
  const all = skills(local);
  const name = (m[1] || '').toLowerCase();
  const own = name === 'setup' ? 'mahmail-setup' : name;
  const text = !own || own === 'index' || own === 'skill' ? list(here, all) : Object.hasOwn(all, own) ? all[own] : null;
  const body = text ?? `No skill "${name}". All of them: ${here}/skills\n`;
  // text/plain: every browser shows it, none downloads it.
  res.writeHead(text === null ? 404 : 200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'HEAD' ? undefined : body);
  return true;
}

module.exports = { skills, serveSkills };
