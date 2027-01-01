/**
 * @vitest-environment node
 * Reviews of a person and an agent (tools/reviews/): the whole round, with a stand-in for the browser that
 * "measures" what is written in the file.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS, GROUPS, PRESETS, clean } from '../../review/prefs';
import { badgeOf, folderOf, isSmall, marksFor, squares, standOf } from '../../review/logic';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createXrayApi } = require('../../tools/xray-api.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createQueue } = require('../../tools/reviews/queue.js');

const CLIENTS = [{ id: 'gmail', name: 'Gmail', width: 820, device: 'desktop', dark: true }, { id: 'phone', name: 'Phone', width: 375, device: 'phone', dark: true }];
const sizeIn = (input: any) => Number(/size:(\d+)/.exec(input.source)?.[1]);
const cornersIn = (input: any) => Number(/corners:(\d+)/.exec(input.source)?.[1] ?? 0);
let busy = 0;
let most = 0;
/** One email as the hidden page would answer: a text, too small below 12. */
function measure({ tool, input, before, args }: any) {
  if (tool === 'clients') return { data: CLIENTS };
  if (tool === 'scene') return { data: { client: args.clients[0], width: 10, height: 10, items: [], gaps: [], notes: [] }, picture: { width: 10, height: 10 } };
  if (input.source.includes('BROKEN')) return { error: 'The Velocity code doesn’t run.' };
  const size = sizeIn(input);
  return {
    data: {
      screens: args.clients.map((client: string) => ({
        client,
        look: 'a',
        width: 375,
        height: 700,
        found: size < 12 ? [{ rule: 'text-small', title: 'Text is very small', detail: `${size} px`, severity: 'medium', n: 2, line: 3, kind: 'text', name: 'Small print' }] : [],
        asked: [],
        changes: before
          ? [
              ...(sizeIn(before) !== size ? [{ n: 2, was: 2, line: 3, wasLine: 3, kind: 'text', name: 'Small print', what: { 'font-size': `${sizeIn(before)} → ${size}` } }] : []),
              ...(cornersIn(before) !== cornersIn(input) ? [{ n: 4, was: 4, line: 9, wasLine: 9, kind: 'button', name: 'Go', what: { corners: `${cornersIn(before)} → ${cornersIn(input)}` } }] : []),
            ]
          : undefined,
      })),
      notes: [],
    },
  };
}
const open = async () => ({
  page: async () => {
    // As the real page: an email it has is only named the next time.
    const had = new Map<string, any>();
    const keep = (id: string, input: any) => (input ? had.set(id, input).get(id) : had.get(id));
    return {
    run: async (js: string) => {
      if (js.startsWith('typeof')) return true;
      const ask = JSON.parse(js.slice(5, -1));
      const [input, before] = [keep(ask.id, ask.input), keep(ask.before, ask.beforeInput)];
      if (ask.id && !input && ask.tool !== 'clients') return { need: ask.id };
      most = Math.max(most, ++busy);
      await new Promise((ok) => setTimeout(ok, 3));
      busy--;
      return measure({ ...ask, input, before });
    },
    shot: async () => Buffer.from('png'),
    close: async () => undefined,
    };
  },
  close: async () => undefined,
  isGone: () => false,
});

let dir: string;
let server: http.Server;
let port: number;
let api: any;
const file = (name: string) => path.join(dir, name);
const write = (name: string, size: number, more = '') => fs.writeFileSync(file(name), `<p>size:${size}</p>${more}`);
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mahmail-reviews-test-'));
  api = createXrayApi({ open, pages: 3, version: '9.9.9', dataDir: path.join(dir, 'data') });
  server = http.createServer((req, res) => void (api(req, res) || res.writeHead(404).end()));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  port = (server.address() as any).port;
});
afterAll(async () => {
  await api.shutdown();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  [busy, most] = [0, 0];
  fs.rmSync(path.join(dir, 'data', 'reviews'), { recursive: true, force: true });
  write('a.html', 10);
  write('b.html', 10);
});

const call = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; body: any }>((ok, no) => {
    const req = http.request({ port, host: '127.0.0.1', path: url, method, headers: { 'Content-Type': 'application/json', ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c)).on('end', () => ok({ status: res.statusCode!, body: /^[[{]/.test(text) ? JSON.parse(text) : text }));
    });
    req.on('error', no);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
const tool = async (name: string, args: unknown) => (await call('POST', `/api/xray/${name}`, args)).body;
const act = (id: string, action: string, body: object = {}) => call('POST', `/api/review/${id}/${action}`, body);
const page = async (id: string) => (await call('GET', `/api/review/${id}`)).body;
const begin = async (more: object = {}) => {
  const made = await tool('review_create', { templates: [{ path: file('a.html') }, { path: file('b.html') }], clients: ['gmail', 'phone'], ...more });
  return { made, id: made.review as string };
};

describe('a round', () => {
  it('lists a problem once, sends it, and checks the fix on every screen', async () => {
    const { made, id } = await begin();
    expect(made.url).toMatch(/\/review\/\w{10}$/);
    expect(made.problems).toMatchObject([{ id: 'P1', title: 'Text is very small', screens: 4 }]);
    expect((await tool('review_read', { review: id })).fixes).toEqual([]);

    await act(id, 'decide', { id: 'P1', decision: 'fix', note: '12 please', scope: 'all', sync: true, from: { t: 0, c: 0 } });
    await act(id, 'send');
    const sent = await tool('review_read', { review: id });
    expect(sent.status).toBe('sent');
    expect(sent.fixes).toMatchObject([{ id: 'P1', instruction: '12 please', sync_other_templates: true, screens: 4, where: [{ path: file('a.html'), lines: [3] }, { path: file('b.html') }] }]);
    expect((await page(id)).problems[0].state).toBe('working');

    // Only one of the two, and something nobody asked for.
    write('a.html', 12, 'corners:9');
    const done = await tool('review_update', { review: id, done: [{ id: 'P1', reply: 'Done' }] });
    expect(done.problems[0]).toMatchObject({ id: 'P1', state: 'check', check: { kind: 'partly', left: 2, total: 4 } });
    expect(done.also_changed).toMatchObject([{ title: 'Button “Go”', screens: 2 }]);

    const rv = await page(id);
    const [p, other] = rv.problems;
    expect(p.changed[0].what).toBe('font-size 10 → 12');
    expect(standOf(p, { t: 0, c: 0, client: 'gmail' }, rv.problems)).toBe('fixed');
    expect(standOf(p, { t: 1, c: 0, client: 'gmail' }, rv.problems)).toBe('not');
    expect(standOf(other, { t: 0, c: 0, client: 'phone' })).toBe('changed');
    const grid = squares(rv, rv.problems, (a) => String(a[0]));
    expect([grid.get('0')!.tone, grid.get('1')!.tone]).toEqual(['other', 'not']);
  });

  it('settles, takes it back, and keeps comments until they are sent', async () => {
    const { id } = await begin();
    await act(id, 'settle', { id: 'P1' });
    expect(folderOf((await page(id)).problems[0])).toBe('settled');
    await act(id, 'unsettle', { id: 'P1' });
    expect(folderOf((await page(id)).problems[0])).toBe('you');
    expect((await act(id, 'send')).status).toBe(422);

    await act(id, 'pin', { t: 0, c: 0, client: 'phone', n: 2, line: 3, kind: 'text', name: 'Small print', text: 'Larger', scope: 'case' });
    expect(folderOf((await page(id)).problems[1])).toBe('queued');
    await act(id, 'send');
    expect((await tool('review_read', { review: id })).pins).toMatchObject([{ id: 'P2', instruction: 'Larger', applies_to: 'only this test case' }]);
    expect((await act(id, 'drop', { id: 'P2' })).status).toBe(422);
  });

  it('remembers what is fine in the next review, and forgets it when that is taken back', async () => {
    const first = await begin();
    await act(first.id, 'decide', { id: 'P1', decision: 'fine' });
    expect((await tool('review_read', { review: first.id })).ignored).toMatchObject([{ id: 'P1' }]);
    expect((await begin()).made.problems).toEqual([]);
    await act(first.id, 'unsettle', { id: 'P1' });
    expect((await begin()).made.problems).toHaveLength(1);
  });

  it('approves, and an email that doesn’t run is a problem of its own', async () => {
    write('b.html', 12, 'BROKEN');
    const { made, id } = await begin();
    expect(made.problems.map((p: any) => p.title)).toContain('The email doesn’t run');
    await act(id, 'approve');
    expect(await tool('review_read', { review: id })).toMatchObject({ status: 'approved', undecided: expect.any(Array) });
  });

  it('an update with a file that is gone changes nothing', async () => {
    const { id } = await begin();
    fs.rmSync(file('b.html'));
    expect((await tool('review_update', { review: id, done: [] })).error).toBeTruthy();
    expect((await page(id)).round).toBe(1);
  });
});

describe('the server', () => {
  it('answers the page of this computer only', async () => {
    expect((await call('GET', '/api/review', undefined, { Host: 'mahmail.example.com' })).status).not.toBe(200);
    expect((await call('GET', '/api/review', undefined, { Origin: 'https://evil.example' })).status).not.toBe(200);
    expect((await call('GET', '/api/review')).status).toBe(200);
    for (const id of ['..%2F..%2Fa', 'nothere000']) expect((await call('GET', `/api/review/${id}`)).status).toBe(422);
  });

  it('draws a picture when it is asked for, once, and none of a screen that isn’t there', async () => {
    const { id } = await begin();
    const url = `/api/review/${id}/shot/1/0/0/gmail/light`;
    const all = await Promise.all([call('GET', `${url}.png`), call('GET', `${url}.json`), call('GET', `${url}.png`)]);
    expect(all.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(all[0].body).toBe('png');
    expect((await call('GET', `/api/review/${id}/shot/1/0/0/width:375/light.png`)).status).toBe(200);
    expect((await call('GET', `/api/review/${id}/shot/1/0/0/width:999/light.png`)).status).toBe(422);
    expect((await call('GET', `/api/review/${id}/shot/1/7/0/gmail/light.png`)).status).toBe(422);
  });

  it('keeps a hidden page free, and refuses more screens than it should draw', async () => {
    const cases = Array.from({ length: 30 }, (_, i) => ({ name: `Case ${i}`, values: { i } }));
    await begin({ cases });
    expect(most).toBeLessThanOrEqual(2);
    const many = await tool('review_create', { path: file('a.html'), cases: Array.from({ length: 61 }, (_, i) => ({ name: String(i) })) });
    expect(many.error).toMatch(/60 test cases/);
  });

  it('the queue takes the newest look first, and drops what nobody waits for', async () => {
    const q = createQueue(1);
    const ran: string[] = [];
    const job = (name: string) => async () => void ran.push(name);
    await Promise.all([q.add(job('first')), q.add(job('measure')), q.add(job('left'), { soon: true, left: () => true }), q.add(job('old look'), { soon: true }), q.add(job('new look'), { soon: true })]);
    expect(ran).toEqual(['first', 'new look', 'old look', 'measure']);
  });
});

describe('the page', () => {
  it('has only settings that exist, in every layout', () => {
    const keys = GROUPS.flatMap((g) => g.options.map((o) => o.key));
    expect(new Set(keys).size).toBe(keys.length);
    expect([...keys, 'inboxWidth'].sort()).toEqual(Object.keys(DEFAULTS).sort());
    for (const p of PRESETS) expect(clean({ ...DEFAULTS, ...p.set })).toEqual({ ...DEFAULTS, ...p.set });
    expect(clean({ inbox: 'top', xray: 'yes', inboxWidth: 9999 } as any)).toEqual(DEFAULTS);
  });

  it('marks the distance a problem is about, not the one beside it', () => {
    const p: any = { kind: 'button', names: ['Go'], title: 'Gap above the button is 56 px', details: ['#32 has 56'], prop: 'gap-below', state: 'new', at: [[0, 0, 'phone', 3, 9, 0]], id: 'P1' };
    const gap = (from: number, to: number, px: number, t: number) => ({ from, to, px, axis: 'y', why: '', box: [0, t, 50, px] });
    const scene: any = { items: [{ n: 3, kind: 'button', name: 'Go', line: 9, box: [0, 156, 50, 40] }], gaps: [gap(3, 4, 32, 196), gap(2, 3, 56, 100)] };
    expect(marksFor(p, { t: 0, c: 0, client: 'phone' }, scene, false, 'is')).toMatchObject([{ gap: true, badge: '56 px', box: [0, 100, 50, 56] }]);
    expect(badgeOf('space below 56 → 24')).toBe('56 → 24 px');
    expect(isSmall({ change: true, small: 1 } as any, { smallPx: '2' })).toBe(true);
  });
});
