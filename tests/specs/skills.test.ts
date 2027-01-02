/**
 * @vitest-environment node
 * What agents read to learn mahMail (/skills): every address, on this computer and on the public copy.
 */
import http from 'node:http';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { skills, serveSkills } = require('../../tools/skills.js');

let server: http.Server;
let port: number;
beforeAll(async () => {
  server = http.createServer((req, res) => void (serveSkills(req, res) || res.writeHead(418).end()));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  port = (server.address() as any).port;
});
afterAll(() => void server.close());
const get = (path: string, host = 'localhost:24817', method = 'GET') =>
  new Promise<{ status: number; type: string; text: string }>((ok, no) => {
    http.request({ port, host: '127.0.0.1', path, method, headers: { Host: host } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c)).on('end', () => ok({ status: res.statusCode!, type: String(res.headers['content-type']), text }));
    }).on('error', no).end();
  });

test('the list names every skill with an address that answers with it', async () => {
  const { status, type, text } = await get('/skills');
  expect(status).toBe(200);
  expect(type).toBe('text/plain; charset=utf-8');
  const at = [...text.matchAll(/^http:\/\/localhost:24817(\/skills\/([\w-]+)\/SKILL\.md)$/gm)];
  expect(at.map((m) => m[2])).toEqual(Object.keys(skills()));
  for (const [, path, name] of at) expect((await get(path)).text).toMatch(new RegExp(`^---\\nname: ${name}\\n`));
  for (const same of ['/skills/', '/skills.md', '/skills?x=1']) expect((await get(same)).text).toBe(text);
});

test('short addresses, and the setup', async () => {
  const whole = (await get('/skills/email-xray/SKILL.md')).text;
  expect((await get('/skills/email-xray')).text).toBe(whole);
  expect((await get('/skills/email-xray.md')).text).toBe(whole);
  const setup = (await get('/skills/setup.md', 'localhost:8080')).text;
  expect(setup).toContain('name: mahmail-setup');
  expect(setup).toContain('http://localhost:8080/mcp');
  expect(setup).not.toMatch(/24817|\{\{|127\.0\.0\.1/);
});

test('the public copy links to itself, and its agents to their own computer', async () => {
  expect((await get('/skills', 'mahmail.pugg.in')).text).toContain('https://mahmail.pugg.in/skills/setup.md');
  const setup = (await get('/skills/setup.md', 'mahmail.pugg.in')).text;
  expect(setup).toContain('http://localhost:24817/mcp');
  expect((await get('/skills/setup.md', 'evil.test"><script>')).text).toBe(setup);
});

test('nothing else is served', async () => {
  expect((await get('/skills/nothing')).status).toBe(404);
  expect((await get('/skills/constructor')).status).toBe(404);
  for (const path of ['/skills/../skills.js', '/skills/%2e%2e/serve.js', '/skillset', '/skills/email-xray/other.md']) expect((await get(path)).status).toBe(418);
  expect((await get('/skills', 'localhost', 'POST')).status).toBe(418);
  expect((await get('/skills', 'localhost', 'HEAD')).text).toBe('');
});
