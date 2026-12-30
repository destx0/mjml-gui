// @vitest-environment node
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
// @ts-ignore — a build script, plain JS
import { keepReplacedAssets, writeBrotli, writeServiceWorker } from '../../tools/vite-offline.mjs';

const TEMPLATE = path.resolve('tools/sw.js');
const APP_JS = `console.log(${JSON.stringify('mahmail '.repeat(400))});`;

let dir: string;
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mahmail-offline-'));
  write('index.html', '<title>one</title>');
  write('assets/app.0123abcd.js', APP_JS);
  write('assets/app.0123abcd.js.map', '{}');
  write('vendor/chii/front_end/x.js', 'x');
});
afterEach(() => [dir, `${dir}-old`].forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

/** The built worker in a small stand-in for the browser: caches, fetch and its events. */
function browser() {
  const stores = new Map<string, Map<string, Response>>();
  const urlOf = (r: any) => new URL(typeof r === 'string' ? r : r.url, 'https://app.test');
  const find = (store: Map<string, Response>, r: any, o: any = {}) => {
    const url = urlOf(r);
    for (const [key, res] of store) {
      const k = new URL(key);
      if (k.pathname === url.pathname && (o.ignoreSearch || k.search === url.search)) return res.clone();
    }
    return undefined;
  };
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return { match: async (r: any, o: any) => find(store, r, o), put: async (r: any, res: Response) => void store.set(urlOf(r).href, res) };
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (r: any, o: any) => {
      for (const store of stores.values()) {
        const hit = find(store, r, o);
        if (hit) return hit;
      }
      return undefined;
    },
  };
  const net = { up: true, delay: 0, status: 200, asked: [] as string[], queries: [] as string[] };
  const fetch = async (r: any) => {
    const { pathname } = urlOf(r);
    net.asked.push(pathname);
    net.queries.push(pathname + urlOf(r).search);
    if (net.delay) await new Promise((resolve) => setTimeout(resolve, net.delay));
    if (!net.up) throw new TypeError('Failed to fetch');
    if (net.status !== 200) return new Response('no', { status: net.status });
    const file = path.join(dir, pathname);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return new Response(fs.readFileSync(file));
    return path.extname(pathname) ? new Response('Not Found', { status: 404 }) : new Response(fs.readFileSync(path.join(dir, 'index.html')));
  };
  /** Runs the sw.js in `dir`: installs and activates it, and returns its fetch handler. */
  const start = async () => {
    const on: Record<string, (e: any) => void> = {};
    const self = { addEventListener: (type: string, fn: any) => (on[type] = fn), skipWaiting: async () => {}, clients: { claim: async () => {} }, location: { origin: 'https://app.test' } };
    vm.runInNewContext(fs.readFileSync(path.join(dir, 'sw.js'), 'utf8'), { self, caches, fetch, Response, URL, setTimeout, clearTimeout });
    for (const type of ['install', 'activate']) {
      let wait: Promise<unknown> = Promise.resolve();
      on[type]({ waitUntil: (p: Promise<unknown>) => (wait = p) });
      await wait;
    }
    net.asked = [];
    return async (url: string, init: { mode?: string; method?: string } = {}) => {
      let answer: Promise<Response> | null = null;
      on.fetch({
        request: { url: new URL(url, 'https://app.test').href, method: init.method || 'GET', mode: init.mode || 'cors', headers: new Headers() },
        respondWith: (p: Promise<Response>) => (answer = p),
      });
      return answer ? (await (answer as Promise<Response>)).text() : null;
    };
  };
  const build = () => writeServiceWorker(dir, TEMPLATE);
  return { stores, net, start, build };
}

const page = { mode: 'navigate' };

describe('service worker', () => {
  test('opens the app without a server: pages and the build’s files, any address', async () => {
    const b = browser();
    b.build();
    const get = await b.start();
    b.net.up = false;
    expect(await get('/projects/Launch v1.2', page)).toBe('<title>one</title>');
    expect(await get('/studio', page)).toBe('<title>one</title>');
    expect(await get('/', page)).toBe('<title>one</title>');
    expect(await get('/assets/app.0123abcd.js')).toBe(APP_JS);
  });

  test('build files come from the browser’s copy, pages from the server', async () => {
    const b = browser();
    b.build();
    const get = await b.start();
    await get('/assets/app.0123abcd.js');
    expect(b.net.asked).toEqual([]);
    write('index.html', '<title>two</title>');
    expect(await get('/studio', page)).toBe('<title>two</title>');
  });

  test('a server that is slow, failing or being rebuilt gives the cached page', async () => {
    const b = browser();
    b.build();
    const get = await b.start();
    write('index.html', '<title>two</title>');
    for (const status of [502, 404]) {
      b.net.status = status;
      expect(await get('/studio', page)).toBe('<title>one</title>');
    }
    b.net.status = 200;
    b.net.delay = 1500;
    expect(await get('/studio', page)).toBe('<title>one</title>');
  });

  test('leaves the API, installers, downloads and writes alone', async () => {
    const b = browser();
    b.build();
    const get = await b.start();
    for (const url of ['/api/update/local', '/install.js', '/get', '/mahmail.tgz', '/outlook-worker/x.bat', 'https://other.test/assets/app.0123abcd.js']) expect(await get(url)).toBeNull();
    for (const url of ['/install', '/install/', '/why', '/get', '/api/x']) expect(await get(url, page)).toBeNull();
    expect(await get('/assets/app.0123abcd.js', { method: 'POST' })).toBeNull();
  });

  test('an update downloads only what changed and keeps the build before it', async () => {
    const b = browser();
    b.build();
    await b.start();
    write('assets/new.89abcdef.js', 'new');
    fs.rmSync(path.join(dir, 'assets/app.0123abcd.js'));
    write('assets/same.76543210.js', 'same');
    b.build();
    await b.start();
    fs.rmSync(path.join(dir, 'assets/new.89abcdef.js'));
    write('assets/last.aaaabbbb.js', 'last');
    b.build();
    const asked: string[] = [];
    const push = b.net.asked.push.bind(b.net.asked);
    b.net.asked.push = (...a: string[]) => (asked.push(...a), push(...a));
    const get = await b.start();
    expect(asked).toEqual(expect.arrayContaining(['/assets/last.aaaabbbb.js', '/index.html']));
    expect(asked).not.toContain('/assets/same.76543210.js');
    expect(b.stores.size).toBe(2);
    // A tab open on the build before still finds its file; the server no longer has it.
    expect(await get('/assets/new.89abcdef.js')).toBe('new');
  });

  test('files used later are kept; its version follows every served file', async () => {
    const b = browser();
    b.build();
    const first = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
    expect(first).not.toMatch(/__(VERSION|PRECACHE)__|\.map"|"\/vendor\/chii/);
    const get = await b.start();
    await get('/vendor/chii/front_end/x.js?v=1');
    // Past a proxy's copy of the last build; hashed names need no version.
    const version = /VERSION = "([0-9a-f]{16})"/.exec(first)![1];
    expect(b.net.queries).toEqual(expect.arrayContaining([`/vendor/chii/front_end/x.js?v=${version}`, `/index.html?v=${version}`, '/assets/app.0123abcd.js']));
    b.net.up = false;
    expect(await get('/vendor/chii/front_end/x.js')).toBe('x');
    b.build();
    expect(fs.readFileSync(path.join(dir, 'sw.js'), 'utf8')).toBe(first);
    write('vendor/chii/front_end/x.js', 'y');
    b.build();
    expect(fs.readFileSync(path.join(dir, 'sw.js'), 'utf8')).not.toBe(first);
  });
});

describe('Brotli', () => {
  let server: ChildProcess;
  let port = 0;
  let said = '';
  beforeEach(async () => {
    await writeBrotli(dir);
    port = 20000 + Math.floor(Math.random() * 20000);
    server = spawn(process.execPath, ['tools/serve.js', '--port', String(port), '--no-worker'], { env: { ...process.env, ROOT: dir, OUTLOOK_BACKEND: 'off' }, stdio: ['ignore', 'pipe', 'inherit'] });
    said = String(await new Promise((resolve) => server.stdout!.once('data', resolve)));
  });
  afterEach(() => void server.kill('SIGKILL'));

  test('gives the localhost address, and answers on both of its addresses', async () => {
    expect(said).toContain(`http://localhost:${port}/`);
    expect(said).not.toContain('127.0.0.1');
    const status = (host: string) => new Promise((resolve, reject) => http.get({ host, port, path: '/', headers: { host: `localhost:${port}` } }, (res) => resolve(res.resume().statusCode)).on('error', reject));
    expect(await status('127.0.0.1')).toBe(200);
    if (Object.values(os.networkInterfaces()).some((all) => all?.some((a) => a.address === '::1'))) expect(await status('::1')).toBe(200);
  });

  const get = (url: string, encoding: string, method = 'GET', extra: Record<string, string> = {}) =>
    new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
      http
        .request({ port, path: url, method, headers: { 'accept-encoding': encoding, ...extra } }, (res) => {
          const parts: Buffer[] = [];
          res.on('data', (d) => parts.push(d)).on('end', () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) }));
        })
        .on('error', reject)
        .end();
    });

  test('the build’s copy is served to browsers that take it, gzip or plain to the rest', async () => {
    const url = '/assets/app.0123abcd.js';
    expect(fs.existsSync(path.join(dir, `${url}.map.br`))).toBe(false);
    const br = await get(url, 'gzip, deflate, br');
    expect(br.headers).toMatchObject({ 'content-encoding': 'br', vary: 'Accept-Encoding', 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable', 'content-length': String(br.body.length) });
    expect(zlib.brotliDecompressSync(br.body).toString()).toBe(APP_JS);
    const gz = await get(url, 'gzip, br;q=0');
    expect(gz.headers['content-encoding']).toBe('gzip');
    expect(zlib.gunzipSync(gz.body).toString()).toBe(APP_JS);
    const plain = await get(url, 'identity');
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.body.toString()).toBe(APP_JS);
    const head = await get(url, 'br', 'HEAD');
    expect(head.headers['content-encoding']).toBe('br');
    expect(head.body.length).toBe(0);
    expect((await get(url, 'br', 'GET', { 'if-none-match': String(br.headers.etag) })).status).toBe(304);
  });

  test('a tab open on a replaced build still gets its files, for a week', async () => {
    const url = '/assets/app.0123abcd.js';
    keepReplacedAssets(dir);
    fs.rmSync(path.join(dir, 'assets'), { recursive: true });
    const old = await get(url, 'br');
    expect(old.status).toBe(200);
    expect(zlib.brotliDecompressSync(old.body).toString()).toBe(APP_JS);
    expect((await get(`${url}.map`, 'br')).status).toBe(404);
    write('assets/next.89abcdef.js', 'next');
    keepReplacedAssets(dir, Date.now() + 8 * 864e5);
    const gone = await get(url, 'br');
    expect(gone.status).toBe(404);
    expect(gone.headers['cache-control']).toBe('no-store');
    expect(fs.readdirSync(`${dir}-old/assets`)).toEqual(['next.89abcdef.js']);
  });

  test('the service worker is never kept by a proxy', async () => {
    writeServiceWorker(dir, TEMPLATE);
    expect((await get('/sw.js', 'br')).headers['cache-control']).toBe('no-store');
  });

  test('a file changed after the build is not served from its old copy', async () => {
    const file = path.join(dir, 'assets/app.0123abcd.js');
    fs.writeFileSync(file, `${APP_JS}//2`);
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    const res = await get('/assets/app.0123abcd.js', 'gzip, br');
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(zlib.gunzipSync(res.body).toString()).toBe(`${APP_JS}//2`);
  });
});
