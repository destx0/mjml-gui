/**
 * @vitest-environment node
 */
import * as http from 'http';
import { AddressInfo } from 'net';
import { emailUrls, urlFindings } from '../../src/compat/urlCheck';

const { checkUrls, createUrlCheckApi, openUrl, parseUrls } = require('../../tools/url-check-api.js');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');

const listen = async (handler: http.RequestListener) => {
  const server = http.createServer(handler);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { port: (server.address() as AddressInfo).port, close: () => new Promise((r) => (server.closeAllConnections(), server.close(r))) };
};

describe('links and images of an email', () => {
  test('each web address once; templates, unsubscribe and local ones left out', () => {
    const html = `<a href="https://a.com/x?a=1&amp;b=2">1</a><a class="b" href='https://a.com/x?a=1&amp;b=2'>2</a>
      <a href="mailto:a@b.com">m</a><a href="#top">t</a><a href="https://a.com/\${id}">v</a><a href="https://a.com/unsubscribe?u=1">u</a><a href="http://localhost:3000">l</a>
      <img src="https://a.com/p.png"><img src="cid:logo"><img src="assets/a.png"><td background="https://a.com/bg.png"></td>
      <div style="background-image: url('https://a.com/hero.jpg')"></div><v:rect href="https://a.com/btn"></v:rect>`;
    expect(emailUrls(html)).toEqual({
      urls: [
        { url: 'https://a.com/x?a=1&b=2', kind: 'link' },
        { url: 'https://a.com/btn', kind: 'link' },
        { url: 'https://a.com/p.png', kind: 'image' },
        { url: 'https://a.com/bg.png', kind: 'image' },
        { url: 'https://a.com/hero.jpg', kind: 'image' },
      ],
      templated: 1,
      acts: 1,
    });
  });

  test('says what is wrong, worst first; robots turned away are only a note', () => {
    const urls = ['a', 'b', 'c', 'd', 'e'].map((p) => ({ url: `https://a.com/${p}`, kind: p === 'd' ? ('image' as const) : ('link' as const) }));
    const found = urlFindings(urls, [
      { url: '', status: 200 },
      { url: '', status: 403 },
      { url: '', status: 200, final: 'https://a.com/' },
      { url: '', status: 200, type: 'text/html' },
      { url: '', status: 404 },
    ]);
    expect(found.map((f) => [f.level, f.text])).toEqual([
      ['error', 'Not an image: a.com/d'],
      ['error', 'Dead link (404): a.com/e'],
      ['warn', 'Link ends on the front page: a.com/c'],
      ['info', 'Link answers 403 to a robot: a.com/b'],
    ]);
  });
});

describe('url check server', () => {
  const lookup = undefined;
  const any = { blocked: () => false, lookup };

  test('status, redirects, images; loops and silence end', async () => {
    const site = await listen((req, res) => {
      if (req.url === '/moved') return res.writeHead(302, { Location: '/ok' }).end();
      if (req.url === '/loop') return res.writeHead(302, { Location: '/loop' }).end();
      if (req.url === '/slow') return undefined;
      if (req.url === '/p.png') return res.writeHead(200, { 'Content-Type': 'image/png' }).end(PNG);
      return res.writeHead(req.url === '/ok' ? 200 : 404, { 'Content-Type': 'text/html' }).end('<p>secret</p>');
    });
    const at = (p: string) => `http://127.0.0.1:${site.port}${p}`;
    const out = await checkUrls(['/ok', '/gone', '/moved', '/loop', '/slow'].map((p) => ({ url: at(p), kind: 'link' })).concat([{ url: at('/p.png'), kind: 'image' }]), { ...any, timeout: 400 });
    expect(out.map((r: any) => r.status)).toEqual([200, 404, 200, 0, 0, 200]);
    expect(out[2].final).toBe(at('/ok'));
    expect(out[3].error).toMatch(/circles/);
    expect(out[4].error).toMatch(/in time/);
    expect(out[5]).toMatchObject({ bytes: PNG.length, type: 'image/png' });
    expect(JSON.stringify(out)).not.toContain('secret');
    await site.close();
  });

  test('private addresses are refused, straight, by name and behind a redirect', async () => {
    let hits = 0;
    const inside = await listen((_req, res) => (hits++, res.end('inside')));
    expect((await openUrl(`http://127.0.0.1:${inside.port}/`)).code).toBe('EBLOCKED');
    expect((await openUrl(`http://[::1]:${inside.port}/`)).code).toBe('EBLOCKED');
    expect((await openUrl(`http://localhost:${inside.port}/`)).code).toBe('EBLOCKED');
    const door = await listen((_req, res) => res.writeHead(302, { Location: `http://localhost:${inside.port}/` }).end());
    // Only the first hop is let through here.
    expect((await openUrl(`http://127.0.0.1:${door.port}/`, { blocked: () => false })).code).toBe('EBLOCKED');
    expect(hits).toBe(0);
    await Promise.all([inside.close(), door.close()]);
  });

  test('only http(s), at most 100, and only for the app’s own pages', async () => {
    expect(parseUrls({ urls: [{ url: 'file:///etc/passwd' }] }).error).toBeTruthy();
    expect(parseUrls({ urls: Array.from({ length: 101 }, () => ({ url: 'https://a.com' })) }).error).toBeTruthy();
    const api = createUrlCheckApi();
    const app = await listen((req, res) => void (api(req, res) || res.writeHead(404).end()));
    const post = (origin: string | undefined, body: string) =>
      new Promise<number>((resolve) => {
        const req = http.request({ port: app.port, host: '127.0.0.1', path: '/api/check-urls', method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) } }, (res) => (res.resume(), resolve(res.statusCode!)));
        req.end(body);
      });
    const own = `http://127.0.0.1:${app.port}`;
    expect(await post(undefined, '{}')).toBe(403);
    expect(await post('https://evil.example', '{}')).toBe(403);
    expect(await post(own, 'nope')).toBe(400);
    for (let i = 0; i < 6; i++) expect(await post(own, JSON.stringify({ urls: [{ url: 'http://10.0.0.1/' }] }))).toBe(200);
    await app.close();
  });
});
