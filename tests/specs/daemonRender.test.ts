// @vitest-environment node
import fs from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { type TestDaemon, startTestDaemon } from '../helpers/daemon';

const require = createRequire(import.meta.url);
const { createRenderCache } = require('../../tools/daemon/renderCache.js');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from('picture '), Buffer.from('IEND'), Buffer.from([0xae, 0x42, 0x60, 0x82])]);

/** The Windows worker, as far as the server sees it. */
async function startWorker() {
  const got: any[] = [];
  const w = { got, app: 'mahmail-worker', version: '1.7', quits: 0, missing: 0, hold: null as Promise<void> | null, origins: [] as unknown[] };
  const server = http.createServer(async (req, res) => {
    w.origins.push(req.headers.origin);
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const json = (status: number, data: unknown) => (res.writeHead(status, { 'Content-Type': 'application/json' }), res.end(JSON.stringify(data)));
    if (req.url === '/status') return json(200, { app: w.app, version: w.version, engines: { word: true, outlook: false } });
    if (req.url === '/quit') return (w.quits++, json(200, { ok: true }));
    const body = JSON.parse(Buffer.concat(chunks).toString());
    got.push(body);
    await w.hold;
    if (body.mode === 'outlook') return json(503, { error: 'Outlook is not available on this PC (use Word).' });
    res.writeHead(200, { 'Content-Type': 'image/png', 'X-Outlook-Mode': 'word', 'X-Outlook-Ms': '1200', 'X-Outlook-Cache': 'miss', 'X-Outlook-Missing': String(w.missing) });
    res.end(PNG);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { ...w, state: w, port: (server.address() as any).port as number, stop: () => new Promise((r) => (server.closeAllConnections(), server.close(r))) };
}

let w: Awaited<ReturnType<typeof startWorker>>;
let d: TestDaemon;
let ws: { id: string };
let port = 0;
const wine = { online: false, drawn: [] as any[] };
beforeEach(async () => {
  w = await startWorker();
  port = w.port;
  Object.assign(wine, { online: false, drawn: [] });
  d = await startTestDaemon({
    worker: { port: () => port, look: async () => port, cacheMB: () => 50 },
    wine: () => ({ status: () => ({ online: wine.online }), render: async (r: any) => (wine.drawn.push(r), { png: PNG, headers: { 'X-Outlook-Worker': 'wine' } }) }),
  });
  ws = await d.open();
});
afterEach(async () => {
  await d.stop();
  await w.stop();
});

const API = '/api/render/outlook';
const draw = (body: object = {}) => d.call('POST', API, { html: '<p>hi</p>', mode: 'word', width: 600, ...body });

it('is for this computer’s own pages, by role', async () => {
  expect((await d.raw('GET', `${API}/status`, { headers: { Host: 'mahmail.pugg.in' } })).status).toBe(404);
  expect((await d.raw('POST', API, { body: '{}', headers: { 'Content-Type': 'application/json' } })).status).toBe(401);
  const { secret } = (d.daemon as any).grant({ role: 'viewer', actor: 'guest' });
  const as = { 'X-Mahmail-Session': secret };
  expect((await d.call('GET', `${API}/status`, undefined, as)).status).toBe(200);
  expect((await d.call('POST', API, { html: 'x' }, as)).status).toBe(403);
  expect((await d.call('POST', `${API}/quit`, {}, as)).status).toBe(403);
});

it('draws an email once, and keeps the picture through a restart and without the worker', async () => {
  const first = await draw();
  expect(first).toMatchObject({ status: 200, headers: { 'content-type': 'image/png', 'x-outlook-cache': 'miss', 'x-outlook-ms': '1200' } });
  expect(w.origins.every((o) => o === undefined)).toBe(true);
  expect((await draw()).headers['x-outlook-cache']).toBe('hit');
  expect(w.got).toHaveLength(1);
  const names = await fs.readdir(path.join(d.top, 'data/render-cache'));
  expect(names).toEqual([expect.stringMatching(/^[a-f0-9]{64}\.png$/)]);
  expect((await draw({ width: 601 })).headers['x-outlook-cache']).toBe('miss');
  expect((await draw({ fresh: true })).headers['x-outlook-cache']).toBe('miss');
  const again = createRenderCache({ dir: path.join(d.top, 'data/render-cache'), maxBytes: () => 1e6 });
  expect((await again.get(names[0].slice(0, 64))).png.equals(PNG)).toBe(true);
  await w.stop();
  expect((await draw()).text).toBe(first.text);
  expect(await draw({ html: 'new' })).toMatchObject({ status: 503, json: { code: 'EWORKER' } });
});

it('a newer worker draws again; one with pictures missing isn’t kept', async () => {
  await draw();
  w.state.version = '1.8';
  await d.call('GET', `${API}/status`);
  expect((await draw()).headers['x-outlook-cache']).toBe('miss');
  w.state.missing = 1;
  for (let i = 0; i < 2; i++) expect((await draw({ html: 'b' })).headers['x-outlook-cache']).toBe('miss');
});

it('reads the pictures of an opened folder itself, and nothing outside it', async () => {
  await fs.mkdir(path.join(d.folder, 'assets'));
  await fs.writeFile(path.join(d.folder, 'assets/logo.png'), 'one');
  await fs.writeFile(path.join(d.top, 'secret.png'), 'secret');
  const part = (file: object) => ({ inline: [{ cid: 'logo', filename: 'logo.png', contentType: 'image/png', data: '', file }] });
  await draw(part({ ws: ws.id, path: 'assets/logo.png' }));
  expect(w.got[0].inline).toEqual([{ cid: 'logo', filename: 'logo.png', contentType: 'image/png', data: Buffer.from('one').toString('base64') }]);
  // By what is in it: the same bytes from the browser are the same email, another picture isn't.
  expect((await draw({ inline: [{ cid: 'logo', data: Buffer.from('one').toString('base64') }] })).headers['x-outlook-cache']).toBe('hit');
  await fs.writeFile(path.join(d.folder, 'assets/logo.png'), 'two');
  expect((await draw(part({ ws: ws.id, path: 'assets/logo.png' }))).headers['x-outlook-cache']).toBe('miss');
  expect((await draw(part({ ws: ws.id, path: '../secret.png' }))).status).toBe(403);
  expect((await draw(part({ ws: 'f'.repeat(16), path: 'assets/logo.png' }))).status).toBe(404);
  expect(w.got).toHaveLength(2);
  // Gone meanwhile: drawn without it, and not kept.
  expect((await draw(part({ ws: ws.id, path: 'assets/gone.png' }))).status).toBe(200);
  expect(w.got[2].inline).toEqual([]);
});

it('draws two at a time, the same email once, and never begins one nobody waits for', async () => {
  let go = () => undefined as void;
  w.state.hold = new Promise<void>((r) => (go = r));
  const until = async (ok: () => unknown) => {
    for (let i = 0; i < 200 && !(await ok()); i++) await new Promise((r) => setTimeout(r, 10));
  };
  const waiting = async () => (await d.call('GET', `${API}/status`)).json.waiting;
  const [a, a2, b] = [draw({ html: 'a' }), draw({ html: 'a' }), draw({ html: 'b' })];
  await until(() => w.got.length === 2);
  const c = http.request({ host: '127.0.0.1', port: d.port, method: 'POST', path: API, headers: { Host: d.host, 'X-Mahmail-Session': d.info.session, 'Content-Type': 'application/json' } });
  c.on('error', () => undefined);
  c.end(JSON.stringify({ html: 'stale' }));
  await until(async () => (await waiting()) === 1);
  const last = draw({ html: 'd' });
  await until(async () => (await waiting()) === 2);
  c.destroy();
  await until(async () => (await waiting()) === 1);
  go();
  expect((await Promise.all([a, a2, b, last])).map((r) => r.status)).toEqual([200, 200, 200, 200]);
  expect(w.got.map((g) => g.html).sort()).toEqual(['a', 'b', 'd']);
});

it('the farm draws where there is no worker, or when asked', async () => {
  wine.online = true;
  expect((await draw()).headers['x-outlook-worker']).toBeUndefined();
  expect((await draw({ backend: 'wine' })).headers['x-outlook-worker']).toBe('wine');
  await w.stop();
  expect((await draw({ html: 'c' })).headers['x-outlook-worker']).toBe('wine');
  expect((await draw({ html: 'c', backend: 'worker' })).status).toBe(503);
});

it('talks to nothing but the worker, says why it failed, and can end it', async () => {
  expect(await draw({ mode: 'outlook' })).toMatchObject({ status: 503, json: { error: expect.stringContaining('use Word') } });
  expect((await d.call('GET', `${API}/status`)).json).toMatchObject({ worker: { version: '1.7', port: w.port }, wine: { online: false } });
  expect((await d.call('POST', `${API}/quit`, {})).json).toEqual({ ok: true });
  expect(w.state.quits).toBe(1);
  w.state.app = 'something else';
  const seen = w.got.length;
  expect((await draw({ html: 'e', port: w.port })).status).toBe(503);
  expect((await d.call('POST', `${API}/quit`, {})).json).toEqual({ ok: false });
  expect([w.got.length, w.state.quits]).toEqual([seen, 1]);
});

it('the cache drops what was used longest ago', async () => {
  const dir = path.join(d.top, 'small');
  const cache = createRenderCache({ dir, maxBytes: () => 1000 });
  const key = (n: number) => String(n).repeat(64);
  const big = Buffer.concat([Buffer.alloc(200), PNG]);
  for (const n of [1, 2, 3, 4]) await cache.set(key(n), big, {});
  await cache.get(key(1));
  await cache.set(key(5), big, {});
  expect([await cache.get(key(1)), await cache.get(key(2)), await cache.get(key(5))].map(Boolean)).toEqual([true, false, true]);
  expect((await cache.size()).bytes).toBeLessThanOrEqual(1000);
  expect((await fs.readdir(dir)).length).toBe((await cache.size()).files);
});
