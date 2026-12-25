// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

/** `node update.js`: the Brotli file when the server names one, the zip otherwise. */
const updater = createRequire(import.meta.url)(path.resolve(__dirname, '../../tools/update.js'));
const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');

/** A zip as `zip -0` writes it (stored), enough of one for update.js. */
function zipOf(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name);
    const d = Buffer.from(text);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt32LE(d.length, 20);
    c.writeUInt32LE(d.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(at, 42);
    parts.push(head, n, d);
    central.push(c, n);
    at += 30 + n.length + d.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...central, end]);
}

describe('update.js: Brotli or zip', () => {
  const zip = zipOf({ 'mahmail/dist-app/index.html': '<p>new</p>', 'mahmail/tools/serve.js': '// new', 'mahmail/.env': 'KEY=theirs' });
  const br = zlib.brotliCompressSync(zip);
  const zipEntry = { file: 'mahmail-update.zip', size: zip.length, sha256: sha(zip) };
  const brEntry = { file: 'mahmail-update.br', size: br.length, sha256: sha(br) };
  let served: Record<string, Buffer | object>;
  let asked: string[];
  let dir: string;
  let server: http.Server;
  let from: string;

  beforeEach(async () => {
    asked = [];
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mahmail-up-'));
    fs.writeFileSync(path.join(dir, '.env'), 'KEY=mine');
    served = { 'latest.json': { app: 'mahmail', version: '9.0.0', commit: 'new', ...zipEntry, brotli: brEntry }, 'mahmail-update.zip': zip, 'mahmail-update.br': br };
    server = http.createServer((req, res) => {
      const name = req.url!.split('?')[0].split('/').pop()!;
      asked.push(name);
      const body = served[name];
      if (!body) return void res.writeHead(404).end();
      res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    from = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterEach(() => {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const installed = () => {
    expect(fs.readFileSync(path.join(dir, 'dist-app/index.html'), 'utf8')).toBe('<p>new</p>');
    expect(fs.readFileSync(path.join(dir, '.env'), 'utf8')).toBe('KEY=mine');
  };

  test('downloads the Brotli file only', async () => {
    expect((await updater.install(from, { dir })).updated).toBe(true);
    expect(asked).toEqual(['latest.json', 'mahmail-update.br']);
    installed();
  });

  test('zip: true, or a server without Brotli, downloads the zip', async () => {
    await updater.install(from, { dir, zip: true });
    expect(asked).toEqual(['latest.json', 'mahmail-update.zip']);
    installed();
    asked = [];
    served['latest.json'] = { app: 'mahmail', version: '9.0.0', commit: 'new', ...zipEntry };
    await updater.install(from, { dir, force: true });
    expect(asked).toEqual(['latest.json', 'mahmail-update.zip']);
  });

  test.each([
    ['missing', undefined],
    ['damaged', Buffer.from('not it')],
  ])('a %s Brotli file: the zip instead', async (_what, body) => {
    if (body) served['mahmail-update.br'] = body;
    else delete served['mahmail-update.br'];
    await updater.install(from, { dir });
    expect(asked).toEqual(['latest.json', 'mahmail-update.br', 'mahmail-update.zip']);
    installed();
  });

  test('both damaged: nothing is changed', async () => {
    served['mahmail-update.br'] = served['mahmail-update.zip'] = Buffer.from('no');
    await expect(updater.install(from, { dir })).rejects.toThrow(/checksum/);
    expect(fs.readdirSync(dir)).toEqual(['.env']);
  });
});
