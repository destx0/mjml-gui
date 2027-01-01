/**
 * @vitest-environment node
 */
import { EventEmitter } from 'events';
import * as fs from 'fs';
import * as http from 'http';
import { AddressInfo } from 'net';
import * as os from 'os';
import * as path from 'path';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createOutlookWorkerHost, cleanOptions, autoWords, workerArgs, reasonOf, pidOnPort } = require('../../tools/outlook-worker-host.js');

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = http.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => resolve(port));
    });
  });

/** What the worker answers on its port. */
function fakeWorker(port: number, onQuit: () => void = () => undefined) {
  const server = http.createServer((req, res) => {
    res.setHeader('Connection', 'close');
    if (req.url === '/quit') {
      res.end('{"ok":true}');
      server.close(onQuit);
      return;
    }
    res.end(JSON.stringify({ app: 'mahmail-worker', version: '1.5' }));
  });
  return new Promise<http.Server>((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

const until = async (ok: () => Promise<boolean> | boolean) => {
  for (let i = 0; i < 200; i++) {
    if (await ok()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('never happened');
};

describe('the Outlook worker, run by the local server', () => {
  let dir = '';
  let script = '';
  const spawned: { cmd: string; args: string[]; opts: any; child: any }[] = [];
  /** What each spawned process does. */
  let act: (child: any, port: number) => void = () => undefined;
  const servers: http.Server[] = [];

  const make = (extra: Record<string, unknown> = {}) =>
    createOutlookWorkerHost({
      script,
      dir,
      platform: 'win32',
      log: () => undefined,
      wait: () => new Promise((r) => setTimeout(r, 5)),
      env: { PATH: '/bin', PSModulePath: 'C:\\Program Files\\PowerShell\\7\\Modules' },
      childProcess: {
        spawn: (cmd: string, args: string[], opts: any) => {
          const child: any = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 4242, kill: vi.fn(), unref: () => child });
          spawned.push({ cmd, args, opts, child });
          const m = /-Port (\d+)/.exec(args.join(' '));
          setTimeout(() => act(child, m ? Number(m[1]) : 24818), 5);
          return child;
        },
        execFile: (_c: string, _a: string[], _o: unknown, done: (e: Error | null, out: string) => void) => done(null, ''),
      },
      ...extra,
    });

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-worker-'));
    script = path.join(dir, 'worker.bat');
    fs.writeFileSync(script, 'x');
    spawned.length = 0;
    act = () => undefined;
  });
  afterEach(() => {
    servers.splice(0).forEach((s) => s.close());
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const keep = (o: Record<string, unknown>) => fs.writeFileSync(path.join(dir, 'outlook-worker.json'), JSON.stringify({ auto: true, ...o }));

  test('starts it without PowerShell 7’s module path, waits for its answer, stops it', async () => {
    const port = await freePort();
    keep({ port, outlook: false });
    act = (child, at) => void fakeWorker(at, () => child.emit('close', 0)).then((s) => servers.push(s));
    const host = make();
    await host.start();
    await until(async () => (await host.status()).state === 'running');
    const { args, opts } = spawned[0];
    // Its own cache is off: the server keeps what it drew.
    expect(args[args.length - 1]).toMatch(new RegExp(`-Port ${port} -WordWorkers [12] -CacheMB 0 -NoOutlook$`));
    expect(Object.keys(opts.env)).not.toContain('PSModulePath');
    expect(opts.env.MAHMAIL_WORKER_FILE).toBe(script);
    expect(fs.readFileSync(path.join(dir, 'outlook-worker.cmd'), 'utf8')).toMatch(new RegExp(`-Port ${port} -WordWorkers [12] -NoOutlook`));
    await host.stop();
    expect((await host.status()).state).toBe('off');
  });

  test('left to itself it starts with the first real render, and not after it was stopped by hand', async () => {
    const port = await freePort();
    keep({ port, auto: false });
    act = (child, at) => void fakeWorker(at, () => child.emit('close', 0)).then((s) => servers.push(s));
    const host = make();
    await host.start();
    expect(spawned).toHaveLength(0);
    expect(fs.existsSync(path.join(dir, 'outlook-worker.cmd'))).toBe(false);
    await Promise.all([host.wake(), host.wake()]);
    expect(spawned).toHaveLength(1);
    expect((await host.status()).state).toBe('running');
    await host.stop();
    await host.wake();
    expect(spawned).toHaveLength(1);
    const off = make({ off: true });
    await off.wake();
    expect(spawned).toHaveLength(1);
  });

  test('a worker that is there already is used, not started twice', async () => {
    const port = await freePort();
    keep({ port });
    servers.push(await fakeWorker(port));
    const host = make();
    await host.start();
    expect(spawned).toHaveLength(0);
    expect(await host.status()).toMatchObject({ state: 'external', url: `http://127.0.0.1:${port}` });
  });

  test('another program has the port: the next free one', async () => {
    const port = await freePort();
    keep({ port });
    servers.push(await new Promise<http.Server>((r) => { const s = http.createServer((_q, a) => a.end('hello')).listen(port, '127.0.0.1', () => r(s)); }));
    const host = make();
    await host.start();
    expect(spawned[0].args.join(' ')).toMatch(/-Port \d+/);
    expect(spawned[0].args.join(' ')).not.toContain(`-Port ${port}`);
  });

  test('it says why it didn’t start', async () => {
    keep({ port: await freePort() });
    act = (child) => {
      child.stderr.emit('data', 'Microsoft Word (desktop Office) is not installed for this user.\r\nAt line:1 char:1\r\n');
      child.emit('close', 1);
    };
    const host = make();
    await host.start();
    await until(async () => (await host.status()).state === 'failed');
    const s = await host.status();
    expect(s.reason).toEqual({ id: 'no-word', line: 'Microsoft Word (desktop Office) is not installed for this user.' });
    expect(s.log.join('\n')).toContain('Microsoft Word');
    // It never ran: starting it over and over wouldn't help.
    expect(spawned).toHaveLength(1);
  });

  test('--no-worker, or “start with mahMail” off: only when asked', async () => {
    await make({ off: true }).start();
    keep({ auto: false });
    await make().start();
    expect(spawned).toHaveLength(0);
  });

  test('the API is for this PC’s own page, and only on Windows', async () => {
    const host = make({ off: true });
    const call = (h: any, headers: Record<string, string>, url = '/api/outlook-worker', method = 'GET') =>
      new Promise<{ taken: boolean; status: number; body: any }>((resolve) => {
        const req: any = Object.assign(new EventEmitter(), { url, method, headers, setEncoding: () => undefined });
        const out = { taken: true, status: 0, body: null as any };
        const res = { writeHead: (s: number) => (out.status = s), end: (b: string) => ((out.body = JSON.parse(b)), resolve(out)) };
        out.taken = h.handle(req, res);
        if (!out.taken) resolve(out);
        else if (method === 'POST') setTimeout(() => (req.emit('data', JSON.stringify({ port: 25000, wordWorkers: 99 })), req.emit('end')), 1);
      });
    const local = { host: '127.0.0.1:24817', 'x-mahmail': 'worker' };
    expect((await call(host, local)).status).toBe(200);
    expect((await call(host, { host: '127.0.0.1:24817' })).status).toBe(403);
    expect((await call(host, { ...local, origin: 'https://evil.example' })).status).toBe(403);
    expect((await call(host, { ...local, host: 'evil.example' })).status).toBe(403);
    expect((await call(host, local, '/api/outlook-worker/stop')).status).toBe(405);
    const saved = await call(host, local, '/api/outlook-worker/options', 'POST');
    expect(saved.body.options).toMatchObject({ port: 25000, wordWorkers: 8 });
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'outlook-worker.json'), 'utf8')).port).toBe(25000);
    expect((await call(make({ platform: 'linux' }), local)).taken).toBe(false);
  });

  test('options, reasons and netstat', () => {
    expect(workerArgs(cleanOptions(null))).toEqual([]);
    expect(workerArgs(cleanOptions({ port: '24917', wordWorkers: 2, cacheMB: 0 }))).toEqual(['-Port', '24917', '-WordWorkers', '2', '-CacheMB', '0']);
    expect(cleanOptions({ port: 'x; calc', outlook: 'no' })).toEqual(cleanOptions(null));
    expect(reasonOf(['PowerShell runs in ConstrainedLanguage mode here; the worker needs FullLanguage.'], 1).id).toBe('locked');
    expect(reasonOf(['Port 24818 is taken: is the worker already running?'], 1).id).toBe('port');
    expect(reasonOf([], 3)).toEqual({ id: 'stopped', line: 'It stopped (code 3).' });
    const out = '\r\n  TCP    127.0.0.1:24817        0.0.0.0:0              LISTENING       11\r\n  TCP    127.0.0.1:24818        0.0.0.0:0              ABHÖREN       912\r\n';
    expect(pidOnPort(out, 24818)).toBe(912);
    expect(pidOnPort(out, 80)).toBe(0);
  });
});
