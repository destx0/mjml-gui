/** The tools' workers are shared by every runner: how many there are, who goes first, when they go. */
import type { ToolsRunner } from '../../src/htmlTools/runner';

class FakeWorker {
  static all: FakeWorker[] = [];
  static alive = () => FakeWorker.all.filter((w) => !w.dead);
  /** What runs now, in all of them. */
  static runs = () => FakeWorker.alive().flatMap((w) => (w.job ? [w.job.html] : []));
  onmessage: ((e: any) => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  job: { runId: number; html: string } | null = null;
  dead = false;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(job: { runId: number; html: string }) {
    expect(this.job).toBeNull();
    this.job = job;
  }
  done() {
    const { runId, html } = this.job!;
    this.job = null;
    this.onmessage?.({ data: { type: 'done', runId, result: { html: `${html}!` } } });
  }
  terminate() {
    this.dead = true;
  }
}
const finish = (html: string) => FakeWorker.alive().find((w) => w.job?.html === html)!.done();

let create: typeof import('../../src/htmlTools/runner').createToolsRunner;
const go = (r: ToolsRunner, html: string) => r.run(html, {} as any, {} as any).then((x) => (x as any)?.html ?? null);

beforeEach(async () => {
  vi.resetModules();
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('navigator', { userAgent: 'Chrome' });
  create = (await import('../../src/htmlTools/runner')).createToolsRunner;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('two workers for any number of runners, one run each', async () => {
  const runners = Array.from({ length: 5 }, () => create());
  const results = runners.map((r, i) => go(r, `m${i}`));
  expect(FakeWorker.all).toHaveLength(2);
  for (let i = 0; i < 5; i++) finish(`m${i}`);
  expect(await Promise.all(results)).toEqual(['m0!', 'm1!', 'm2!', 'm3!', 'm4!']);
  expect(FakeWorker.all).toHaveLength(2);
  runners.forEach((r) => r.dispose());
  expect(FakeWorker.alive()).toHaveLength(0);
  // And again after that.
  const late = create();
  const res = go(late, 'again');
  finish('again');
  expect(await res).toBe('again!');
});

test('a run superseded while it waits never reaches a worker', async () => {
  const [a, b, c] = [create(), create(), create()];
  void go(a, 'a');
  void go(b, 'b');
  const first = go(c, 'c1');
  const second = go(c, 'c2');
  expect(await first).toBeNull();
  finish('a');
  expect(FakeWorker.runs().sort()).toEqual(['b', 'c2']);
  finish('c2');
  expect(await second).toBe('c2!');
});

test('work in the background leaves a worker free and goes last', () => {
  const [x, y, me] = [create({ background: true }), create({ background: true }), create()];
  void go(x, 'x');
  void go(y, 'y');
  expect(FakeWorker.runs()).toEqual(['x']);
  void go(me, 'typed');
  expect(FakeWorker.runs().sort()).toEqual(['typed', 'x']);
  finish('x');
  expect(FakeWorker.runs().sort()).toEqual(['typed', 'y']);
});

test('a long run nobody waits for is killed for the next one, a short one left to finish', async () => {
  vi.useFakeTimers();
  const [a, b] = [create(), create()];
  void go(a, 'a1');
  void go(b, 'b');
  void go(a, 'a2');
  expect(FakeWorker.runs()).toEqual(['a1', 'b']);
  vi.advanceTimersByTime(950);
  expect(FakeWorker.runs().sort()).toEqual(['a2', 'b']);
  expect(FakeWorker.all).toHaveLength(3);
});
