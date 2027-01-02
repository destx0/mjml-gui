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
import { labelsOf, linesFor, stylesOf } from '../../review/xray';
import { diff, without } from '../../review/inspect/changes';
import { studioDoc } from '../../src/inspect/studioHost';
import { clock, entriesOf, timeline } from '../../review/timeline';
import { mapOf, mapText, templatesIn } from '../../review/map';
import { snoozeTimes } from '../../review/snooze';
import { groupsOf, inOrder, matesOf } from '../../review/groups';
import { around, measured } from '../../review/measure';
import { paneAt, paneMenu } from '../../review/panes.svelte';
import { spacesOf } from '../../review/spaces';
import { home } from '../../review/home.svelte';
import { badgeOf, between, folderOf, isSmall, marksFor, opensAt, showFor, shownOn, standOf, together } from '../../review/logic';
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
        asked: (args.asked ?? []).filter((a: any) => a.element !== 'Nowhere').map((a: any) => ({ i: a.i, at: a.element === undefined ? [] : [{ n: client === 'phone' ? 5 : 2, line: 3, kind: 'text', name: String(a.element) }] })),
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

describe('a problem that is only in some test cases', () => {
  const cases = ['Standard', 'No savings', 'Gold', 'Overdue'].map((name, i) => ({ name, values: { i } }));
  const has = (p: any) => [...new Set(p.at.map((a: any) => a[1]))];
  const first = { t: 0, c: 0, client: 'gmail' };

  it('is tagged with them by the agent, and opens in the first of them', async () => {
    const { made, id } = await begin({ templates: [{ path: file('a.html') }], cases, auto: false, findings: [{ title: 'Too close', element: 'Hi', cases: ['gold', '4'], show: [{ element: 'Hi', label: 'Here' }] }, { title: 'Old way', element: 'Hi', case: 'Gold' }] });
    expect(made.problems).toMatchObject([{ id: 'P1', screens: 4, cases: ['Gold', 'Overdue'] }, { id: 'P2', screens: 2, cases: ['Gold'] }]);
    expect(made.in_every_case).toBeUndefined();
    const rv = await page(id);
    const p = rv.problems[0];
    expect([has(p), templatesIn(rv, p)]).toEqual([[2, 3], [{ t: 0, cases: [2, 3] }]]);
    // The map: those that have it first, then the others.
    const map = mapOf(rv, p, 0);
    expect([map.rows.map((r) => r.cases[0]), map.has, map.same]).toEqual([[2, 3, 0, 1], 2, null]);
    expect(map.rows[0].cells.every((c) => c.stand === 'is' && c.n === 1)).toBe(true);
    expect(map.rows[2].cells.every((c) => c.stand === 'same' && c.n === 0)).toBe(true);
    expect(mapText(rv, p)).toBe('2 of 4 cases, all 2 inboxes');
    const wide = { ...p, at: [0, 1, 2, 3].map((c) => [0, c, 'gmail', 1, 1, 0]) };
    expect(mapOf(rv, wide, 0).same?.cells.map((c) => c.n).sort()).toEqual([0, 1]);
    expect(mapText(rv, wide)).toBe('All 4 cases, 1 of 2 inboxes');
    const fixed = { ...p, state: 'check', verdict: { kind: 'partly' }, before: p.at, left: p.at.filter((a: any) => a[1] === 3) };
    expect(mapOf(rv, fixed, 0).rows.slice(0, 2).map((r) => r.cells[0].stand)).toEqual(['fixed', 'not']);
    expect(opensAt(p, 1, first, null)).toMatchObject({ t: 0, c: 2 });
    // Without a mark: where one is, if it is there too, else the first that has it.
    expect(opensAt(rv.problems[1], 1, first, null)).toEqual({ t: 0, c: 2, client: 'gmail' });
    expect(opensAt({ ...p, show: undefined }, 1, { t: 0, c: 3, client: 'phone' }, null)).toEqual({ t: 0, c: 3, client: 'phone' });
    // Fixed in the one it was shown in: on to where it still is.
    expect(opensAt({ ...p, state: 'check', verdict: { kind: 'partly' }, left: [[0, 3, 'gmail', 2, 3, 0]] } as any, 1, first, null)).toMatchObject({ c: 3 });
  });

  it('a name that isn’t there is said, with those that are', async () => {
    const made = await tool('review_create', { path: file('a.html'), cases, findings: [{ title: 'Too close', element: 'Hi', cases: ['Silver'] }] });
    expect(made.error).toMatch(/names the test case "Silver".*"Standard", "No savings", "Gold", "Overdue"/);
  });

  it('without a tag it is in all, the agent is told, and can still say which', async () => {
    const { made, id } = await begin({ templates: [{ path: file('a.html') }], cases, findings: [{ title: 'Too close', element: 'Hi', show: [{ element: 'Hi', label: 'Here' }] }] });
    const mine = made.problems.find((p: any) => p.title === 'Too close');
    expect(mine.cases).toBeUndefined();
    expect(made.in_every_case).toContain(mine.id);
    const before = (await page(id)).problems.find((p: any) => p.id === mine.id);
    expect(before.show.marks[0].at.c).toBe(0);

    expect((await tool('review_update', { review: id, say: [{ id: mine.id, cases: ['Silver'] }] })).error).toMatch(/Silver/);
    const other = made.problems.find((p: any) => p.found_by === 'mahmail');
    expect((await tool('review_update', { review: id, say: [{ id: other.id, cases: ['Gold'] }] })).error).toMatch(/isn't a problem an agent found/);
    const said = await tool('review_update', { review: id, say: [{ id: mine.id, cases: ['Overdue'] }] });
    expect(said.in_every_case).toBeUndefined();
    const rv = await page(id);
    const p = rv.problems.find((q: any) => q.id === mine.id);
    expect([has(p), p.show.marks[0].at.c, p.thread.length, rv.round]).toEqual([[3], 3, before.thread.length, 1]);
    // It stays so in the next round.
    write('a.html', 12);
    await tool('review_update', { review: id, done: [] });
    expect(has((await page(id)).problems.find((q: any) => q.id === mine.id))).toEqual([3]);

    const more = await tool('review_tasks', { review: id, add: [{ title: 'Another', element: 'Hi' }, { title: 'One', element: 'Hi', cases: ['Gold'] }] });
    expect(more.added).toMatchObject([{ title: 'Another' }, { title: 'One', cases: ['Gold'] }]);
    expect(more.in_every_case).toHaveLength(1);
  });
});

describe('snoozed, for later', () => {
  const list = async () => (await call('GET', '/api/review')).body.reviews;
  const first = async (id: string) => (await page(id)).problems[0];

  it('one goes out of Pending, and comes back unread at its time', async () => {
    const { id } = await begin();
    const before = (await page(id)).updated;
    await act(id, 'snooze', { id: 'P1', until: Date.now() + 400 });
    expect(folderOf(await first(id))).toBe('snoozed');
    expect((await first(id)).unread).toBe(false);
    expect((await page(id)).updated).toBe(before);
    expect((await list())[0].problems.some((p: any) => p.snoozed > 0)).toBe(true);
    await new Promise((ok) => setTimeout(ok, 700));
    expect(await first(id)).toMatchObject({ unread: true, state: 'new' });
    expect(folderOf(await first(id))).toBe('you');
  });

  it('a whole review, until it is brought back; a decision ends it too', async () => {
    const { id } = await begin();
    await act(id, 'snooze', { all: true });
    expect((await page(id)).problems.every((p: any) => p.snoozed === true)).toBe(true);
    await act(id, 'decide', { id: 'P1', decision: 'fix', scope: 'all', from: { t: 0, c: 0 } });
    expect((await first(id)).snoozed).toBeUndefined();
    expect((await call('POST', `/api/review/${id}/snooze`, { id: 'P1' })).status).not.toBe(200);
    await act(id, 'unsnooze', { all: true });
    expect((await page(id)).problems.some((p: any) => p.snoozed)).toBe(false);
  });

  it('offers times that are still to come', () => {
    for (const day of [3, 4, 9]) {
      const now = new Date(2027, 0, day, 22, 0).getTime();
      const times = snoozeTimes(now);
      expect(times.every((t) => t.until === true || t.until > now)).toBe(true);
      expect(new Set(times.map((t) => t.until)).size).toBe(times.length);
    }
    expect(new Date(snoozeTimes(new Date(2027, 0, 2, 12).getTime())[2].until as number).getDay()).toBe(1);
  });
});

describe('clearing up, when the user asks for it', () => {
  const clear = (args: object) => tool('review_clear', args);
  const names = async () => (await call('GET', '/api/review')).body.reviews.map((r: any) => r.title).sort();
  const one = (name: string, more: object = {}) => begin({ templates: [{ path: file(name) }], title: name, ...more });

  it('single problems, and they stay away in the next round', async () => {
    const { id } = await one('a.html', { findings: [{ title: 'Too close', element: 'Hi' }, { title: 'Keep', element: 'Hi' }] });
    const ids = (await page(id)).problems.filter((p: any) => p.title !== 'Keep').map((p: any) => p.id);
    expect((await clear({ what: 'problems', review: id, ids: [...ids, 'P99'] })).error).toMatch(/P99.*Nothing was deleted/);
    expect((await clear({ what: 'problems', review: id, ids })).deleted.problems).toHaveLength(2);
    expect((await page(id)).problems.map((p: any) => p.title)).toEqual(['Keep']);
    write('a.html', 10, 'again');
    await tool('review_update', { review: id, done: [] });
    expect((await page(id)).problems.filter((p: any) => !p.change).map((p: any) => p.title)).toEqual(['Keep']);
  });

  it('the history: what is over, not what is open or sent', async () => {
    const { id: a } = await one('a.html', { findings: [{ title: 'Open', element: 'Hi' }] });
    const { id: b } = await one('b.html');
    await act(a, 'settle', { id: (await page(a)).problems.find((p: any) => p.who === 'mahmail').id });
    await act(b, 'decide', { id: 'P1', decision: 'fix', scope: 'all', from: { t: 0, c: 0 } });
    await act(b, 'send');
    await act(b, 'close');
    const got = await clear({ what: 'history' });
    expect(got.deleted).toEqual({ settled_problems: 1 });
    expect(await names()).toEqual(['a.html', 'b.html']);
    expect((await page(a)).problems.map((p: any) => p.title)).toEqual(['Open']);
    await act(b, 'settle', { id: 'P1' });
    await act(b, 'close');
    expect((await clear({ what: 'history' })).deleted).toEqual({ reviews: ['b.html'] });
    expect(await names()).toEqual(['a.html']);
    expect((await clear({ what: 'history' })).deleted).toBe('nothing');
  });

  it('everything, and back again', async () => {
    const { id } = await one('a.html');
    await one('b.html');
    await act(id, 'decide', { id: 'P1', decision: 'fine', scope: 'all', from: { t: 0, c: 0 } });
    const waiting = tool('review_read', { review: id, wait: 20 });
    await new Promise((ok) => setTimeout(ok, 50));
    expect((await clear({ what: 'everything' })).deleted.reviews).toHaveLength(2);
    // Whoever waited for the user's answer hears of it.
    expect((await waiting).error).toMatch(/may have been deleted/);
    expect(await names()).toEqual([]);
    expect(fs.readFileSync(file('a.html'), 'utf8')).toContain('size:10');
    expect((await clear({ what: 'undo' })).restored).toHaveLength(2);
    expect(await names()).toEqual(['a.html', 'b.html']);
    expect((await page(id)).problems[0]).toMatchObject({ id: 'P1', decision: 'fine' });
    expect((await clear({ what: 'undo' })).error).toMatch(/nothing to bring back/);
  });

  it('starts again from the files as they are now, under a new id', async () => {
    const { id } = await one('a.html', { cases: [{ name: 'One', values: { a: 1 } }, { name: 'Two' }], auto: true });
    await act(id, 'decide', { id: 'P1', decision: 'fine', scope: 'all', from: { t: 0, c: 0 } });
    write('a.html', 9);
    const got = await clear({ what: 'everything', restart: true });
    expect(got.started_again).toMatchObject([{ title: 'a.html', status: 'reviewing' }]);
    const rv = await page(got.started_again[0].review);
    expect(rv).toMatchObject({ round: 1, clients: ['gmail', 'phone'], templates: [{ cases: ['One', 'Two'] }], problems: [{ id: 'P1', state: 'new', decision: null, details: ['9 px'] }] });
    expect((await call('GET', `/api/review/${id}`)).body.error).toMatch(/no review/);
    fs.rmSync(file('a.html'));
    expect((await clear({ what: 'reviews', review: rv.id, restart: true })).error).toMatch(/Nothing was deleted/);
    expect(await names()).toEqual(['a.html']);
  });

  it('asks for what it needs', async () => {
    const { id } = await one('a.html');
    for (const args of [{}, { what: 'all' }, { what: 'problems', review: id }, { what: 'reviews' }, { what: 'everything', review: id }, { what: 'history', restart: true }, { what: 'everything', project: 'No such' }]) expect((await clear(args)).error, JSON.stringify(args)).toBeTruthy();
    expect(await names()).toEqual(['a.html']);
  });
});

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

describe('what the agent shows', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

  it('puts marks and a screenshot on its finding, kept with the review', async () => {
    fs.writeFileSync(file('shot.png'), PNG);
    const show = [{ element: 'Small print', label: 'This line', client: 'phone' }, { gap: ['Small print', 'Go'], label: '56 px' }, { image: file('shot.png'), label: 'In the app', marks: [{ area: [0, 0, 1, 1], label: 'Cut off' }] }];
    const { made, id } = await begin({ auto: false, findings: [{ title: 'Hard to read', show }] });
    fs.rmSync(file('shot.png'));
    expect(made.problems).toMatchObject([{ id: 'P1' }]);
    expect(made.next).toMatch(/#v=problem&p=<its id>/);
    expect(made.only_words ?? made.not_shown).toBeUndefined();
    const [p] = (await page(id)).problems;
    expect(p.show).toMatchObject({ round: 1, marks: [{ label: 'This line', at: { t: 0, c: 0, client: 'phone' }, hits: [[{ n: { gmail: 2, phone: 5 } }]] }, { hits: [[{}], [{}]] }], pictures: [{ label: 'In the app' }] });
    expect((await call('GET', `/api/review/${id}/shown/${p.show.pictures[0].file}`)).status).toBe(200);
    for (const bad of ['..%2Freview.json', 'review.json']) expect((await call('GET', `/api/review/${id}/shown/${bad}`)).status).toBe(422);
  });

  it('asks for a place when there are only words, and takes it without drawing again', async () => {
    const { made, id } = await begin({ auto: false, findings: [{ title: 'Something is off' }, { title: 'And here', show: { element: 'Small print' } }] });
    expect(made.only_words).toMatch(/where P1 is/);
    const said = await tool('review_update', { review: id, say: [{ id: 'P1', text: 'Here', show: [{ element: 'Nowhere' }] }] });
    expect(said.only_words).toBeUndefined();
    expect(said.not_shown).toEqual([expect.stringMatching(/^P1: no "Nowhere" in a\.html/)]);
    const rv = await page(id);
    expect(rv.round).toBe(1);
    expect(rv.problems[0].thread).toMatchObject([{ who: 'agent', text: 'Here', show: { round: 1 } }]);
  });

  it('refuses what is no picture, no place and no such inbox', async () => {
    const { id } = await begin();
    fs.writeFileSync(file('not.png'), 'secret words');
    for (const show of [{ image: file('not.png') }, { image: file('a.html') }, { image: 'shot.png' }, { area: [1, 2, 3] }, { label: 'Where?' }, { element: 'Go', client: 'nope' }]) expect((await tool('review_update', { review: id, say: [{ id: 'P1', show: [show] }] })).error).toBeTruthy();
    expect((await page(id)).problems[0].thread).toEqual([]);
  });

  it('marks the same thing on other screens, and lets go of it after an answer', () => {
    const show: any = { round: 1, pictures: [], marks: [{ label: 'Here', at: { t: 0, c: 0, client: 'gmail' }, hits: [[{ kind: 'text', name: 'Hi Sam', line: 4, n: { gmail: 7 } }]] }, { label: 'Spot', area: [1, 2, 3, 4], at: { t: 0, c: 0, client: 'gmail' } }] };
    const p: any = { show, thread: [] };
    const scene = (n: number, name: string): any => ({ items: [{ n, kind: 'text', name, line: 4, box: [0, 10, 50, 20] }], gaps: [] });
    expect(shownOn(p, { t: 0, c: 0, client: 'gmail' }, scene(7, 'Hi Sam'), 1, 1).map((m) => [m.n, m.lit])).toEqual([[1, false], [2, true]]);
    expect(shownOn(p, { t: 0, c: 3, client: 'phone' }, scene(9, 'Hi Alexandria'), 1)).toMatchObject([{ n: 1, box: [0, 10, 50, 20], badge: 'Here' }]);
    p.thread.push({ who: 'agent', round: 2, answer: true });
    expect([showFor(p, 1), showFor(p, 2)]).toEqual([show, null]);
    expect(between([0, 0, 100, 20], [20, 60, 40, 20])).toEqual([20, 20, 40, 40]);
    expect(together([{ box: [0, 0, 9, 9], tone: 'plan' }], [{ box: [1, 0, 9, 9], tone: 'bad' }, { box: [50, 0, 9, 9], tone: 'bad' }])).toHaveLength(2);
    expect(together([{ box: [0, 0, 9, 9], tone: 'plan', badge: 'Here' }], [{ box: [0, 0, 9, 9], tone: 'good', badge: '56 → 24 px' }], true)).toMatchObject([{ tone: 'good', badge: 'Here: 56 → 24 px' }]);
  });
});

describe('several at once', () => {
  const list = async () => (await call('GET', '/api/review')).body;
  const one = async (id: string) => (await list()).reviews.find((b: any) => b.id === id);

  it('belong to the project of their emails, which can be renamed', async () => {
    fs.mkdirSync(path.join(dir, 'shop', '.git'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'shop', '.git', 'HEAD'), 'ref: refs/heads/spacing\n');
    fs.mkdirSync(path.join(dir, 'shop', 'emails'), { recursive: true });
    // A worktree is the same project.
    fs.mkdirSync(path.join(dir, 'tree'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'shop', '.git', 'worktrees', 'tree'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'tree', '.git'), `gitdir: ${path.join(dir, 'shop', '.git', 'worktrees', 'tree')}\n`);
    write('shop/emails/a.html', 10);
    write('tree/a.html', 10);
    const made = (name: string, more: object = {}) => tool('review_create', { path: file(name), clients: ['gmail'], ...more });
    const [a, b] = [await made('shop/emails/a.html', { session: 'Spacing' }), await made('tree/a.html')];
    expect(await one(a.review)).toMatchObject({ project: 'shop', branch: 'spacing', session: 'Spacing', problems: [{ title: 'Text is very small', state: 'new', screens: 2, at: [] }] });
    expect((await one(b.review)).project).toBe('shop');
    await call('POST', '/api/review/project', { from: 'shop', to: 'Shop letters' });
    expect((await list()).reviews.map((x: any) => x.project)).toEqual(['Shop letters', 'Shop letters']);
    // The next one goes there too; its own project is only for that one.
    write('shop/emails/b.html', 10);
    expect((await one((await made('shop/emails/b.html')).review)).project).toBe('Shop letters');
    await act(b.review, 'about', { project: 'Trees', title: 'Mine' });
    expect(await one(b.review)).toMatchObject({ project: 'Trees', title: 'Mine' });
    expect((await one(a.review)).project).toBe('Shop letters');
  });

  it('the list answers once something changes', async () => {
    const { id } = await begin();
    const { rev } = await list();
    expect((await call('GET', `/api/review?since=${rev}&wait=0`)).body).toEqual({ rev, same: true });
    const waiting = call('GET', `/api/review?since=${rev}`);
    await act(id, 'settle', { id: 'P1' });
    expect((await waiting).body.reviews[0].problems[0].state).toBe('settled');
  });

  it('close, open again, and make way for a newer one only when nothing was decided', async () => {
    const { id } = await begin();
    await act(id, 'close');
    expect((await one(id)).closed.at).toBeGreaterThan(0);
    await act(id, 'reopen');
    expect((await one(id)).closed).toBeFalsy();

    const second = await begin();
    expect((await one(id)).closed.by).toBe(second.id);
    await act(second.id, 'decide', { id: 'P1', decision: 'fix', scope: 'all', from: { t: 0, c: 0 } });
    await begin();
    expect((await one(second.id)).closed).toBeFalsy();
  });

  it('an agent that lost the id finds its review again', async () => {
    const { id } = await begin({ title: 'Letters', session: 'Dark mode' });
    expect((await tool('review_read', {})).reviews).toMatchObject([{ review: id, title: 'Letters', session: 'Dark mode', status: 'reviewing' }]);
  });
});

describe('changes tried in the Inspector', () => {
  const html = `<html><head><style>
.cta { padding: 4px 8px }
@media (max-width: 480px) { .cta { padding: 2px } }
</style></head><body>
<h1 style="margin: 0; color: #222">Hello $name</h1>
<a class="cta" href="https://x.y" style="border-radius: 0px">Open <b>it</b></a>
<div><!--[if mso]><table><tr><td><![endif]--><p>Words</p><!--[if mso]></td></tr></table><![endif]--></div>
</body></html>`;
  const changed = (...to: [string, string][]) => diff(studioDoc(html), studioDoc(to.reduce((t, [a, b]) => t.replace(a, b), html)), new Set());

  it('are said element by element', () => {
    expect(changed()).toEqual([]);
    expect(changed(['border-radius: 0px', 'border-radius: 8px'], ['; color: #222', '; font-size: 20px'])).toEqual([
      { what: 'style', element: 'h1 "Hello $name"', line: 5, property: 'color', from: '#222', to: null },
      { what: 'style', element: 'h1 "Hello $name"', line: 5, property: 'font-size', from: null, to: '20px' },
      { what: 'style', element: expect.stringContaining('a.cta'), line: 6, property: 'border-radius', from: '0px', to: '8px' },
    ]);
    expect(changed(['padding: 2px', 'padding: 6px'])).toMatchObject([{ what: 'class', element: '.cta', property: 'padding', from: '2px', to: '6px', media: '@media (max-width: 480px)' }]);
    expect(changed(['Hello $name', 'Dear $name'])).toMatchObject([{ what: 'text', from: 'Hello $name', to: 'Dear $name' }]);
    expect(changed(['https://x.y', 'https://x.z'])).toMatchObject([{ what: 'attribute', property: 'href', to: 'https://x.z' }]);
  });
  it('name the lines when no element fits, never a whole email', () => {
    expect(changed(['<p>Words</p>', '<p>Words <i>more</i></p>'])).toEqual([{ what: 'code', element: 'the email', line: 7, from: expect.stringContaining('<p>Words</p>'), to: expect.stringContaining('<i>more</i>') }]);
  });
  it('an element taken out is one change, and the rest still fits', () => {
    const [base, link] = [studioDoc(html), '<a class="cta" href="https://x.y" style="border-radius: 0px">Open <b>it</b></a>'];
    const gone = without(base, base, new Set(), base.nodes.find((n) => n.tag === 'a')!);
    expect(gone.size).toBe(2);
    expect(diff(base, studioDoc(html.replace(link, '').replace('margin: 0', 'margin: 4px')), gone)).toMatchObject([{ what: 'removed', line: 6 }, { element: 'h1 "Hello $name"', property: 'margin', to: '4px' }]);
  });

  it('reach the agent exactly, for a problem and as a comment', async () => {
    const { id } = await begin();
    expect((await call('GET', `/api/review/${id}/email/1/1/0`)).body.source).toBe('<p>size:10</p>');
    expect((await call('GET', `/api/review/${id}/email/1/7/0`)).status).toBe(422);
    const edit = { what: 'style', element: 'p', line: 3, property: 'font-size', from: '10px', to: '12px' };
    await act(id, 'decide', { id: 'P1', decision: 'fix', scope: 'all', from: { t: 0, c: 0 }, edits: [edit, 'nonsense', { what: 5 }] });
    await act(id, 'pin', { t: 0, c: 0, client: 'phone', text: '', scope: 'case', edits: [{ ...edit, property: 'color', from: null, to: 'red' }] });
    await act(id, 'send');
    const sent = await tool('review_read', { review: id });
    expect(sent.fixes[0].exact_changes).toEqual([edit]);
    expect(sent.pins[0].exact_changes).toMatchObject([{ property: 'color', from: null, to: 'red' }]);
    expect(sent.about_exact_changes).toMatch(/exactly this/);
    // The files are as they were: only the agent writes them.
    expect(fs.readFileSync(file('a.html'), 'utf8')).toBe('<p>size:10</p>');
  });
});

describe('messages', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64').toString('base64');
  const read = (id: string, more: object = {}) => tool('review_read', { review: id, ...more });

  it('reach a waiting agent at once, with tags and pictures, and are read once', async () => {
    const { id } = await begin();
    const waits = read(id, { wait: 20 });
    const { file: picture } = (await act(id, 'picture', { data: `data:image/png;base64,${PNG}` })).body;
    const label = (await page(id)).templates[0].cases[0];
    await act(id, 'say', {
      text: 'Is this right?',
      pictures: [picture, '../secret.png'],
      tags: [{ kind: 'case', label }, { kind: 'case', label: 'no such' }, { kind: 'problem', id: 'P1' }, { kind: 'inbox', client: 'phone' }, { kind: 'element', t: 0, c: 0, client: 'gmail', n: 2, line: 3, what: 'text', name: 'Small print', box: [1, 2, 3, 4] }, { kind: 'element', t: 9, c: 0, client: 'gmail', box: [1, 2, 3, 4] }],
      from: { t: 0, c: 0, client: 'phone' },
    });
    const got = await waits;
    expect(got.status).toBe('reviewing');
    expect(got.messages).toHaveLength(1);
    const [m] = got.messages;
    expect(m).toMatchObject({ text: 'Is this right?', looking_at: { path: file('a.html'), client: 'phone' } });
    expect(m.about).toMatchObject([{ test_case: label, in: 'every template' }, { problem: 'P1' }, { client: 'phone' }, { element: 'text "Small print"', line: 3 }]);
    expect(m.pictures).toHaveLength(1);
    expect(fs.existsSync(m.pictures[0])).toBe(true);

    expect((await read(id)).messages).toBeUndefined();
    await act(id, 'say', { text: 'And this?' });
    expect(await read(id)).toMatchObject({ messages: [{ text: 'And this?' }], said_before: [{ text: 'Is this right?' }] });
  });

  it('are answered without drawing, or with a new version', async () => {
    const { id } = await begin();
    await tool('review_update', { review: id, message: 'Do you mean this?', message_show: [{ element: 'Small print', label: 'Here' }] });
    let rv = await page(id);
    expect(rv.round).toBe(1);
    expect(rv.talk).toMatchObject([{ who: 'agent', text: 'Do you mean this?', unread: true, show: { marks: [{ label: 'Here' }] } }]);
    expect((await call('GET', '/api/review')).body.reviews[0].news).toBe(1);
    await act(id, 'heard');
    expect((await page(id)).talk[0].unread).toBeUndefined();

    write('a.html', 12);
    await tool('review_update', { review: id, done: [], message: 'Done' });
    rv = await page(id);
    expect([rv.round, rv.talk.at(-1).text]).toEqual([2, 'Done']);
  });

  it('refuses what is empty, and what is no picture', async () => {
    const { id } = await begin();
    expect((await act(id, 'say', { text: ' ' })).status).toBe(422);
    expect((await act(id, 'picture', { data: Buffer.from('<svg/>').toString('base64') })).status).toBe(422);
    expect((await act(id, 'send')).status).toBe(422);
  });

  it('a fix and a comment carry tags and pictures too', async () => {
    const { id } = await begin();
    const { file: picture } = (await act(id, 'picture', { data: PNG })).body;
    await act(id, 'decide', { id: 'P1', decision: 'fix', note: 'So', scope: 'all', from: { t: 0, c: 0 }, tags: [{ kind: 'inbox', client: 'gmail' }], pictures: [picture] });
    await act(id, 'pin', { t: 0, c: 0, client: 'gmail', n: 2, x: 1, y: 1, pictures: [picture] });
    await act(id, 'send');
    const got = await read(id);
    expect(got.fixes[0]).toMatchObject({ about: [{ client: 'gmail' }], pictures: [expect.stringContaining(picture)] });
    expect(got.pins[0].pictures).toHaveLength(1);
    expect((await page(id)).problems[0].thread.at(-1)).toMatchObject({ tags: [{ kind: 'inbox' }], pictures: [picture] });
  });
});

describe('alike problems', () => {
  const lines = (all: any[]) => all.map((l) => `${l.of === one ? 1 : 2}${l.p.id}`);
  let one: string;
  let two: string;
  const both = async () => {
    const find = { auto: false, findings: [{ title: 'Square', element: 'Go', group: 'Corners' }, { title: 'Gap', element: 'Hi' }] };
    one = (await begin({ templates: [{ path: file('a.html') }], session: 'Shop', ...find })).id;
    two = (await begin({ templates: [{ path: file('b.html') }], session: 'Letters', ...find })).id;
    home.list = (await call('GET', '/api/review')).body.reviews;
    home.all = false;
    return (await page(one)).problems;
  };

  it('of several reviews are grouped by their name, by the agent or the person, and taken apart again', async () => {
    const own = await both();
    expect(own.map((p: any) => p.group)).toEqual(['Corners', undefined]);
    const done = await tool('review_tasks', { group: [{ name: 'Gaps', review: one, ids: ['p2'] }, { name: 'Gaps', review: two, ids: ['P2'] }] });
    expect(done.grouped).toEqual([{ review: one, name: 'Gaps', ids: ['P2'] }, { review: two, name: 'Gaps', ids: ['P2'] }]);
    const before = (await page(two)).status;
    await act(two, 'group', { ids: ['P1', 'P2'], name: '' });
    const rv = await page(two);
    expect([rv.problems.map((p: any) => p.group), rv.status]).toEqual([[undefined, undefined], before]);
  });

  it('one that isn’t there is said, and nothing is moved', async () => {
    await both();
    const said = await tool('review_tasks', { group: [{ name: 'X', review: one, ids: ['P1'] }, { name: 'X', review: two, ids: ['P9'] }] });
    expect(said.error).toMatch(/No problem "P9"/);
    expect((await page(one)).problems[0].group).toBe('Corners');
    expect((await tool('review_tasks', { group: [{ name: 'X', ids: ['P1'] }] })).error).toMatch(/which "review"/);
  });

  it('are gone through first, also into another session, and the list stays where it was', async () => {
    const own = await both();
    expect(groupsOf(one, own, 'you', DEFAULTS).map((g) => [g.name, lines(g.lines), g.total])).toEqual([['Corners', ['1P1', '2P1'], 2]]);
    expect(lines(inOrder(one, own, 'you', DEFAULTS))).toEqual(['1P1', '2P1', '1P2']);
    expect(lines(matesOf(one, own[0], own))).toEqual(['2P1']);
    home.walk(one, two);
    const there = (await page(two)).problems;
    expect(lines(inOrder(two, there, 'you', DEFAULTS))).toEqual(['1P1', '2P1', '1P2']);
    expect([home.base(two), home.base(one)]).toEqual([one, one]);
    home.walk(two, null);
    expect(lines(inOrder(two, there, 'you', DEFAULTS))).toEqual(['1P1', '2P1', '2P2']);
  });

  it('sessions have an icon each, and a chosen one stays', async () => {
    await both();
    const spaces = spacesOf(home.list!, {});
    expect(spaces.map((s) => s.list[0].id)).toEqual([one, two]);
    expect(new Set(spaces.map((s) => s.icon)).size).toBe(2);
    expect(spacesOf(home.list!, { [spaces[1].key]: spaces[0].icon }).map((s) => s.icon)[1]).toBe(spaces[0].icon);
    expect(home.beside(one, 1)).toBe(two);
  });

  it('beside an email: only what was chosen is different, the same case by its name', () => {
    const rv: any = { id: 'r', inboxes: CLIENTS, templates: [{ name: 'A', cases: ['Ana', 'Bo'] }, { name: 'B', cases: ['Bo', 'Ana', 'Cy'] }] };
    const main = { t: 0, c: 1, client: 'gmail' };
    expect(paneAt({ key: 1, client: 'phone' }, rv, main)?.at).toEqual({ t: 0, c: 1, client: 'phone' });
    expect(paneAt({ key: 1, t: 1 }, rv, main)?.at).toEqual({ t: 1, c: 0, client: 'gmail' });
    expect(paneAt({ key: 1, c: 0 }, rv, { ...main, t: 1 })?.at).toEqual({ t: 1, c: 0, client: 'gmail' });
    expect(paneAt({ key: 1, of: 'not here yet' }, rv, main)).toBeNull();
    home.list = [];
    expect(paneMenu(rv, main, null, () => undefined).map((i) => i.label)).toEqual(['Test case', 'Inbox', 'Template']);
  });

  it('Alt measures to the picked thing, or to what it is in', () => {
    const item = (n: number, box: number[]) => ({ n, box, kind: 'text', name: '', facts: '' }) as any;
    const [box, a, b] = [item(1, [10, 10, 200, 200]), item(2, [20, 30, 50, 20]), item(3, [20, 90, 50, 20])];
    const scene: any = { width: 300, height: 400, items: [box, a, b] };
    expect([around(scene, a), around(scene, box)]).toEqual([box.box, [0, 0, 300, 400]]);
    expect(measured(scene, a, null).gaps.map((g) => g.px).sort((x, y) => x - y)).toEqual([10, 20, 140, 160]);
    expect(measured(scene, b, a).gaps.map((g) => g.px)).toContain(40);
  });
});

describe('one session', () => {
  test('archived: out of the way, what was sent goes on, and news brings it back', async () => {
    const one = async (id: string) => (await call('GET', '/api/review')).body.reviews.find((b: any) => b.id === id);
    const { id } = await begin();
    const [a] = (await page(id)).problems;
    await act(id, 'seen', { id: a.id });
    expect((await one(id)).problems.find((p: any) => p.id === a.id).unread).toBe(false);
    await act(id, 'seen', { all: true, unread: true });
    expect((await one(id)).problems.every((p: any) => p.unread)).toBe(true);
    await act(id, 'close');
    expect((await tool('review_read', { review: id })).status).toBe('closed');
    await act(id, 'decide', { id: a.id, decision: 'fix' });
    await act(id, 'send');
    await act(id, 'close');
    expect(await one(id)).toMatchObject({ problems: [], left: { queued: 0, agent: 1, sent: 1 } });
    const got = await tool('review_read', { review: id });
    expect(got).toMatchObject({ status: 'sent' });
    expect(got.fixes).toHaveLength(1);
    await tool('review_update', { review: id, message: 'Which colour?' });
    expect((await one(id)).closed).toBeFalsy();
  });

  it('an agent adds a task without a new round, and takes its own back', async () => {
    const { id } = await begin();
    const got = await tool('review_tasks', { path: file('a.html'), add: [{ title: 'Wrong word', element: 'Small print' }, { title: 'Add a line about fees' }, { title: 'Not there', element: 'Nowhere' }], session: 'Copy' });
    expect(got.added).toMatchObject([{ review: id, title: 'Wrong word', screens: 2 }, { title: 'Add a line about fees', screens: 2 }]);
    let rv = await page(id);
    expect(rv.round).toBe(1);
    expect(rv.problems.filter((p: any) => p.who === 'agent')).toHaveLength(got.added.length);

    const [one, two] = got.added;
    await tool('review_tasks', { remove: [{ review: id, id: one.id, why: 'Same as another' }] });
    rv = await page(id);
    expect(rv.problems.find((p: any) => p.id === one.id)).toMatchObject({ state: 'settled', how: 'back' });
    // What the user wants, and what mahMail found, no agent takes away.
    await act(id, 'decide', { id: two.id, decision: 'fix', scope: 'all', from: { t: 0, c: 0 } });
    expect((await tool('review_tasks', { remove: [{ review: id, id: two.id }] })).error).toMatch(/wants/);
    expect((await tool('review_tasks', { remove: [{ review: id, id: 'P1' }] })).error).toMatch(/mahMail found/);
    // The next round doesn't bring it back.
    await act(id, 'send');
    await tool('review_update', { review: id, done: [{ id: two.id, reply: 'Added' }] });
    expect((await page(id)).problems.find((p: any) => p.id === one.id).state).toBe('settled');
  });

  it('a task for an email that isn’t open puts it there', async () => {
    const got = await tool('review_tasks', { path: file('a.html'), clients: ['gmail'], add: [{ title: 'Wrong word', element: 'Small print' }] });
    expect(got.added).toHaveLength(1);
    expect((await page(got.added[0].review)).problems.map((p: any) => p.title)).toEqual(['Wrong word']);
    expect((await tool('review_tasks', { add: [{ title: 'Where?' }] })).error).toMatch(/which email/);
  });

  it('the same emails again are joined once something was decided', async () => {
    const { id } = await begin();
    await act(id, 'decide', { id: 'P1', decision: 'fix', scope: 'all', from: { t: 0, c: 0 } });
    const again = await begin({ findings: [{ title: 'Wrong word', element: 'Small print' }] });
    expect(again.id).toBe(id);
    expect(again.made.joined).toBeTruthy();
    const rv = await page(id);
    expect([rv.round, rv.problems.length, rv.problems[0].state]).toEqual([1, 2, 'queued']);
    // Edited meanwhile: a new version of it.
    write('a.html', 12);
    expect((await begin()).id).toBe(id);
    expect((await page(id)).round).toBe(2);
  });

  it('an agent without an id is given what nobody has picked up', async () => {
    const { id } = await begin();
    await act(id, 'decide', { id: 'P1', decision: 'fix', scope: 'all', from: { t: 0, c: 0 } });
    await act(id, 'send');
    // Its own agent was here a moment ago.
    expect((await tool('review_read', {})).to_do).toBeUndefined();
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 100_000);
    try {
      expect((await tool('review_read', { wait: 5 })).to_do).toMatchObject([{ review: id, tasks: ['Text is very small'] }]);
    } finally {
      now.mockRestore();
    }
  });

  it('the timeline has all of it in order, things found together as one', () => {
    const p = (id: string, more: object) => ({ id, title: id, who: 'mahmail', rule: '', severity: 'high', names: [], details: [], at: [], thread: [], state: 'new', decision: null, scope: 'all', sync: false, unread: false, round: 1, updated: 0, created: 1000, ...more });
    const rv: any = {
      id: 'a', title: 'A', agent: 'Claude Code', rounds: [{ at: 1000 }, { at: 900_000, summary: 'Two fixed' }],
      problems: [
        p('P1', { thread: [{ who: 'you', text: 'Please fix this.', at: 500_000, round: 1 }, { who: 'agent', text: 'Done.', at: 950_000, round: 2, answer: true }] }),
        p('P2', { created: 3000 }),
        p('P3', { who: 'agent', by: 'Codex · Copy', created: 400_000, state: 'settled', how: 'back', settled: 600_000, thread: [{ who: 'agent', text: 'Same as P1', at: 600_000, round: 1 }] }),
        p('P4', { change: true, small: 1, created: 950_000 }),
      ],
      talk: [{ id: 'M1', who: 'you', text: 'Hello', at: 700_000, round: 1, tags: [], pictures: [] }],
    };
    const all = entriesOf(rv, DEFAULTS).sort((a, b) => a.at - b.at);
    expect(all.map((e) => [e.kind, e.by, e.lines.map((l) => l.p.id + (l.text ? `: ${l.text}` : '')).join()])).toEqual([
      ['found', '', 'P1,P2'], ['found', 'Codex · Copy', 'P3'], ['sent', '', 'P1'], ['back', 'Codex · Copy', 'P3: Same as P1'], ['talk', '', ''], ['answer', 'Claude Code', 'P1'],
    ]);
    expect(all.at(-1)).toMatchObject({ round: 2, summary: 'Two fixed' });
    const other: any = { ...rv, id: 'b', problems: [p('P1', { created: 2000 })], talk: [], rounds: [] };
    expect(timeline(rv, [other], DEFAULTS).slice(0, 2).map((e) => e.of.id)).toEqual(['a', 'b']);
    expect(clock(0)).toMatch(/\d/);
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
    expect((await call('GET', `/api/review/${id}/shot/1/0/0/gmail/light.1.png`)).status).toBe(422);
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
    expect([...keys, 'inboxWidth', 'inspectWidth'].sort()).toEqual(Object.keys(DEFAULTS).sort());
    for (const p of PRESETS) expect(clean({ ...DEFAULTS, ...p.set })).toEqual({ ...DEFAULTS, ...p.set });
    expect(clean({ inbox: 'top', xray: 'yes', inboxWidth: 9999 } as any)).toEqual(DEFAULTS);
  });

  it('the X-ray says size, line height, font and colours, as switched on', () => {
    const run = { text: '', size: 16, line: 24, weight: 700, italic: false, family: 'Arial', color: '#222222' };
    const sheet: any = { box: { l: 0, t: 0, r: 200, b: 24 }, runs: [run], fill: { color: '#FFFFFF' }, corners: [8, 8, 8, 8], border: '', borderColor: '' };
    const on = { xrayFonts: true, xrayColours: true, xraySizes: true, xrayCorners: true };
    const said = (kind: string, more = {}) => linesFor(kind, sheet, { ...on, ...more }).map((l) => l.map((p) => p.text).join(' '));
    expect(said('button')).toEqual(['Button 16 px line 24 Arial bold', '#222222 on #FFFFFF', '200 × 24', 'corners 8']);
    expect(said('text', { xrayColours: false, xraySizes: false })).toEqual(['16 px line 24 Arial bold']);
    const item = (n: number, top: number) => ({ n, kind: 'text', box: [0, top, 200, 24], sheet });
    const scene: any = { items: [item(1, 0), item(2, 30)] };
    expect(labelsOf(scene, 1, on)).toMatchObject([{ top: 0, items: [{ n: 1 }, { n: 2 }] }]);
  });

  it('a very long email: labels stay by their things, styles are counted, and every spot is marked', () => {
    const sheet = (size: number): any => ({ box: { l: 0, t: 0, r: 200, b: 20 }, runs: [{ text: '', size, line: 20, weight: 400, italic: false, family: 'Arial', color: '#222222' }], fill: { color: '#FFFFFF' }, corners: [0, 0, 0, 0], border: '', borderColor: '' });
    const items: any[] = Array.from({ length: 600 }, (_, i) => ({ n: i + 1, kind: 'text', name: `Line ${i}`, line: i, box: [0, i * 30, 200, 20], sheet: sheet(i === 400 ? 13 : 14 + (i % 3)) }));
    const scene: any = { items, gaps: [] };
    const labels = labelsOf(scene, 0.5, { xrayFonts: true, xrayColours: true, xraySizes: false, xrayCorners: true });
    expect(Math.max(...labels.map((l) => Math.abs(l.top - l.items[0].box[1] * 0.5)))).toBeLessThan(80);
    expect(labels.reduce((n, l) => n + l.items.length, 0)).toBe(600);
    expect(stylesOf(scene).map((s) => s.items.length)).toEqual([200, 200, 199, 1]);
    const at = { t: 0, c: 0, client: 'phone' };
    const p: any = { id: 'P1', kind: 'text', names: items.slice(0, 30).map((i) => i.name), title: 'Small', details: [''], state: 'new', at: items.slice(0, 90).map((i) => [0, 0, 'phone', i.n, i.line, 0]) };
    expect(marksFor(p, at, scene, false, 'is')).toHaveLength(90);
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
