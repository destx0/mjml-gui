/** The local daemon on a port of its own, over a folder of its own. */
import fs from 'node:fs/promises';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);

export interface Answer {
  status: number;
  headers: http.IncomingHttpHeaders;
  text: string;
  json: any;
}

export async function startTestDaemon(opts: Record<string, unknown> = {}) {
  const { createDaemon } = require('../../tools/daemon/index.js');
  const top = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'mah-daemon-')));
  const folder = path.join(top, 'emails');
  await fs.mkdir(folder);
  const daemon = createDaemon({ dataDir: path.join(top, 'data'), version: 'test', log: () => undefined, ...opts });
  const server = http.createServer((req, res) => daemon(req, res) || (res.writeHead(404), res.end()));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };
  const host = `localhost:${port}`;

  const raw = (method: string, url: string, { headers = {}, body }: { headers?: Record<string, string>; body?: string | Buffer } = {}) =>
    new Promise<Answer>((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { Host: host, ...headers } }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json: any = null;
          try {
            json = JSON.parse(text);
          } catch {
            // not JSON
          }
          resolve({ status: res.statusCode!, headers: res.headers, text, json });
        });
      });
      req.on('error', reject);
      req.end(body);
    });

  const info = (await raw('GET', '/api/daemon/info')).json;
  const call = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) =>
    raw(method, url, {
      headers: { 'X-Mahmail-Session': info.session, ...(body !== undefined && typeof body !== 'string' ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });

  /** The news, as they come. */
  const listen = async () => {
    const news: any[] = [];
    const req = http.request({ host: '127.0.0.1', port, path: '/api/events', headers: { Host: host, 'X-Mahmail-Session': info.session } });
    req.end();
    await new Promise<void>((ready) =>
      req.on('response', (res) => {
        let rest = '';
        res.setEncoding('utf8');
        res.on('error', () => undefined);
        res.on('data', (d: string) => {
          const parts = (rest + d).split('\n\n');
          rest = parts.pop()!;
          for (const p of parts) {
            const line = p.split('\n').find((l) => l.startsWith('data: '));
            if (line) news.push(JSON.parse(line.slice(6)));
          }
          if (news.length) ready();
        });
      }),
    );
    req.on('error', () => undefined);
    return {
      news,
      async next(test: (n: any) => boolean, ms = 4000) {
        for (const until = Date.now() + ms; Date.now() < until; ) {
          const hit = news.find(test);
          if (hit) return hit;
          await new Promise((r) => setTimeout(r, 20));
        }
        throw new Error(`No such news in ${JSON.stringify(news)}`);
      },
      stop: () => req.destroy(),
    };
  };

  return {
    daemon,
    top,
    folder,
    port,
    host,
    url: `http://${host}`,
    info,
    raw,
    call,
    listen,
    open: async (dir = folder) => (await call('POST', '/api/daemon/open', { path: dir })).json as { id: string; name: string; path: string },
    async stop() {
      await daemon.shutdown();
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
      await fs.rm(top, { recursive: true, force: true });
    },
  };
}

export type TestDaemon = Awaited<ReturnType<typeof startTestDaemon>>;
