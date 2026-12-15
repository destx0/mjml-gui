/**
 * @jest-environment node
 */
import * as http from 'http';
import { AddressInfo } from 'net';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createOutlookRenderApi, buildMessage, isPrivateAddress, parseRequest, fetchImage, Lru } = require('../../tools/outlook-render-api.js');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');

/** A farm that records jobs and answers with a PNG. */
function fakeFarm() {
  const jobs: any[] = [];
  return {
    jobs,
    render: jest.fn(async (job: any) => {
      jobs.push(job);
      return { png: PNG, headers: { 'X-Outlook-Scale': '1' }, slot: 2, ms: 900, waitedMs: 0 };
    }),
    status: () => ({ activeSlots: 1, busySlots: 0, startingSlots: 0, maxSlots: 4, queueDepth: 0, lastError: '' }),
    shutdown: jest.fn(async () => undefined),
  };
}
const readyDriver = (engines = { word: true, outlook: true }) => ({ check: () => ({ ready: true, reason: '', golden: true, engines, office: '16' }) });

async function serve(api: any) {
  const server = http.createServer((req, res) => {
    if (!api(req, res)) {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { base, close: () => new Promise((r) => server.close(r)) };
}
/** A small HTTP client (the test setup's fetch polyfill needs XHR). */
interface Res {
  status: number;
  headers: { get(name: string): string | null };
  arrayBuffer(): Promise<Buffer>;
  json(): Promise<any>;
}
function request(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Res> {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method: init.method || 'GET', headers: init.headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({
          status: res.statusCode || 0,
          headers: { get: (n) => (res.headers[n.toLowerCase()] as string) ?? null },
          arrayBuffer: async () => buf,
          json: async () => JSON.parse(buf.toString('utf8')),
        });
      });
    });
    req.on('error', reject);
    req.end(init.body);
  });
}
const fetch = (url: string) => request(url);
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

describe('outlook-render API: the message', () => {
  test('cid parts, data: images and fetched images all travel inside the .eml', async () => {
    const html = '<html><head></head><body><img src="cid:logo"><td background="data:image/png;base64,iVBORw0KGgo="><div style="background:url(&quot;https://img.test/a.png&quot;)"></div><img src="cid:ghost"><img src="https://img.test/missing.png"></body></html>';
    const resolve = jest.fn(async (url: string) => (url.endsWith('/a.png') ? { data: PNG, type: 'image/png' } : null));
    const msg = await buildMessage(html, [{ cid: 'LOGO', filename: 'logo.png', contentType: 'image/png', data: PNG.toString('base64') }], { mht: false, subject: 'mahmail-x', resolve });
    const text = msg.bytes.toString('utf8');
    expect(msg.parts).toBe(3);
    expect(msg.missing).toBe(2); // cid:ghost, the 404
    expect(text).toMatch(/^From: mahMail <render@mahmail.invalid>\r\n/);
    expect(text).toContain('Subject: mahmail-x\r\n');
    expect(text).toContain('Content-ID: <image001.png@mahmail>');
    expect(text.match(/Content-ID: </g)).toHaveLength(3);
    const body = Buffer.from(/charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)\r\n--/.exec(text)![1].replace(/\r\n/g, ''), 'base64').toString('utf8');
    expect(body).toContain('<img src="cid:image001.png@mahmail">');
    expect(body).toContain('background="cid:image002.png@mahmail"');
    expect(body).toContain('url(&quot;cid:image003.png@mahmail&quot;)');
    expect(body).toContain('<meta http-equiv="Content-Type" content="text/html; charset=utf-8">');
    expect(resolve).toHaveBeenCalledTimes(2);
  });

  test('.mht for Word links parts by location', async () => {
    const msg = await buildMessage('<p>Hi <img src="cid:a"></p>', [{ cid: 'a', filename: 'a.gif', contentType: '', data: Buffer.from('GIF89a000000').toString('base64') }], { mht: true });
    const text = msg.bytes.toString('utf8');
    expect(text).toMatch(/^MIME-Version: 1.0\r\nContent-Type: multipart\/related/);
    expect(text).toContain('Content-Location: file:///C:/mahmail/email_files/image001.gif');
    const body = Buffer.from(/email\.htm\r\n\r\n([\s\S]*?)\r\n--/.exec(text)![1].replace(/\r\n/g, ''), 'base64').toString('utf8');
    expect(body).toContain('<img src="email_files/image001.gif">');
    expect(body).toMatch(/^<!DOCTYPE html><html><head><meta/);
  });

  test('requests are checked', () => {
    expect(parseRequest({ html: ' ' }).error).toMatch(/empty/);
    expect(parseRequest({ html: 'x', mode: 'gmail' }).error).toMatch(/mode/);
    expect(parseRequest({ html: 'x', width: 5000 }).error).toMatch(/width/);
    expect(parseRequest({ html: 'x' }).value).toMatchObject({ mode: 'outlook', width: 820, dpi: 96, fresh: false });
    expect(parseRequest({ html: 'x', dpi: 120, mode: 'word' }).value).toMatchObject({ mode: 'word', dpi: 120 });
  });

  test('LRU cache', () => {
    const c = new Lru(2);
    c.set('a', 1);
    c.set('b', 2);
    c.get('a');
    c.set('c', 3);
    expect([c.get('a'), c.get('b'), c.get('c')]).toEqual([1, undefined, 3]);
  });
});

describe('outlook-render API: remote images (SSRF)', () => {
  test.each([
    ['127.0.0.1', true],
    ['10.1.2.3', true],
    ['172.20.0.1', true],
    ['192.168.1.1', true],
    ['169.254.169.254', true],
    ['100.64.0.1', true],
    ['0.0.0.0', true],
    ['224.0.0.1', true],
    ['::1', true],
    ['fd00::1', true],
    ['fe80::1', true],
    ['::ffff:127.0.0.1', true],
    ['::ffff:10.0.0.1', true],
    ['8.8.8.8', false],
    ['1.1.1.1', false],
    ['2606:4700:4700::1111', false],
    ['::ffff:8.8.8.8', false],
    ['not-an-ip', true],
  ])('%s private: %s', (ip, priv) => {
    expect(isPrivateAddress(ip)).toBe(priv);
  });

  test('never fetches this machine or the LAN (literal IPs and names)', async () => {
    const hit = jest.fn();
    const local = http.createServer((req, res) => (hit(), res.end('x')));
    await new Promise<void>((r) => local.listen(0, '127.0.0.1', r));
    const port = (local.address() as AddressInfo).port;
    try {
      expect(await fetchImage(`http://127.0.0.1:${port}/a.png`)).toBeNull();
      expect(await fetchImage(`http://localhost:${port}/a.png`)).toBeNull();
      expect(await fetchImage(`http://[::1]:${port}/a.png`)).toBeNull();
      expect(await fetchImage('file:///etc/passwd')).toBeNull();
      expect(hit).not.toHaveBeenCalled();
    } finally {
      await new Promise((r) => local.close(r));
    }
  });
});

describe('outlook-render API: endpoints', () => {
  test('status says why it can’t render yet', async () => {
    const api = createOutlookRenderApi({ env: {}, driver: { check: () => ({ ready: false, reason: 'Office isn’t set up under Wine yet', golden: false, engines: { word: false, outlook: false } }) }, log: () => undefined });
    const s = await serve(api);
    try {
      const st = await (await fetch(`${s.base}/api/outlook-render/status`)).json();
      expect(st).toMatchObject({ app: 'mahmail-wine', enabled: true, online: false, goldenReady: false, maxSlots: 4, activeSlots: 0, reason: expect.stringContaining('set up') });
      const r = await post(`${s.base}/api/outlook-render`, { html: '<p>x</p>' });
      expect(r.status).toBe(503);
      expect(await r.json()).toMatchObject({ setup: true });
    } finally {
      await s.close();
    }
  });

  test('renders a PNG through the farm, then answers the same email from the cache', async () => {
    const farm = fakeFarm();
    const api = createOutlookRenderApi({ env: {}, farm, driver: readyDriver(), log: () => undefined, fetchImage: async () => null });
    const s = await serve(api);
    try {
      const body = { html: '<p>Hi <img src="/placeholders/120x40.png"></p>', width: 700 };
      const r = await post(`${s.base}/api/outlook-render`, body, { Origin: s.base });
      expect(r.status).toBe(200);
      expect(r.headers.get('content-type')).toBe('image/png');
      expect(r.headers.get('x-outlook-cache')).toBe('miss');
      expect(r.headers.get('x-outlook-slot')).toBe('2');
      expect(r.headers.get('x-outlook-missing')).toBe('0');
      expect(Buffer.from(await r.arrayBuffer())).toEqual(PNG);
      expect(farm.jobs[0]).toMatchObject({ mode: 'outlook', width: 700, dpi: 96 });
      // The placeholder was drawn here and went inside the message.
      expect(farm.jobs[0].payload.toString()).toContain('Content-ID: <image001.png@mahmail>');

      const again = await post(`${s.base}/api/outlook-render`, body);
      expect(again.headers.get('x-outlook-cache')).toBe('hit');
      expect(farm.render).toHaveBeenCalledTimes(1);
      const fresh = await post(`${s.base}/api/outlook-render`, { ...body, fresh: true });
      expect(fresh.headers.get('x-outlook-cache')).toBe('miss');
      expect(farm.render).toHaveBeenCalledTimes(2);
      expect((await (await fetch(`${s.base}/api/outlook-render/status`)).json()).cacheSize).toBe(1);
    } finally {
      await s.close();
    }
  });

  test('other sites can’t post; bad requests are 400; Word needs Word', async () => {
    const farm = fakeFarm();
    const api = createOutlookRenderApi({ env: {}, farm, driver: readyDriver({ word: false, outlook: true }), log: () => undefined });
    const s = await serve(api);
    try {
      expect((await post(`${s.base}/api/outlook-render`, { html: 'x' }, { Origin: 'https://evil.test' })).status).toBe(403);
      expect((await post(`${s.base}/api/outlook-render`, { html: '' })).status).toBe(400);
      const w = await post(`${s.base}/api/outlook-render`, { html: 'x', mode: 'word' });
      expect(w.status).toBe(503);
      expect((await w.json()).error).toMatch(/Word/);
      expect((await fetch(`${s.base}/api/outlook-render`)).status).toBe(405);
      expect(farm.render).not.toHaveBeenCalled();
    } finally {
      await s.close();
    }
  });

  test('batch: every email through the farm at once', async () => {
    const farm = fakeFarm();
    const api = createOutlookRenderApi({ env: {}, farm, driver: readyDriver(), log: () => undefined });
    const s = await serve(api);
    try {
      const items = [{ id: 'a', html: '<p>a</p>' }, { id: 'b', html: '<p>b</p>', mode: 'word' }, { id: 'c', html: '' }];
      const r = await post(`${s.base}/api/outlook-render/batch`, { items });
      const { results } = await r.json();
      expect(results.map((x: any) => [x.id, x.ok])).toEqual([
        ['a', true],
        ['b', true],
        ['c', false],
      ]);
      expect(Buffer.from(results[0].pngBase64, 'base64')).toEqual(PNG);
      expect(results[0]).toMatchObject({ slot: 2, cached: false });
      expect(farm.jobs.map((j) => j.mode)).toEqual(['outlook', 'word']);
      expect(farm.jobs[1].payload.toString()).toMatch(/^MIME-Version/);
      expect((await post(`${s.base}/api/outlook-render/batch`, { items: [] })).status).toBe(400);
    } finally {
      await s.close();
    }
  });

  test('OUTLOOK_BACKEND=off turns it off; other paths pass through', async () => {
    const api = createOutlookRenderApi({ env: { OUTLOOK_BACKEND: 'off' }, farm: fakeFarm(), log: () => undefined });
    const s = await serve(api);
    try {
      expect(await (await fetch(`${s.base}/api/outlook-render/status`)).json()).toMatchObject({ enabled: false, online: false });
      expect((await fetch(`${s.base}/api/send`)).status).toBe(404);
    } finally {
      await s.close();
    }
  });
});
