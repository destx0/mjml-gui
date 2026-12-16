/**
 * @vitest-environment node
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Farm, farmConfig } = require('../../tools/wine-outlook-farm.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { WineDriver, patchDpi, parseKv, trimBottom } = require('../../tools/wine-outlook/driver.js');

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** A driver with no Wine: slots start after `startMs`, renders take `renderMs`. */
function fakeDriver(o: { startMs?: number; renderMs?: number; failStart?: boolean; rss?: number } = {}) {
  const d = {
    started: [] as number[],
    stopped: [] as number[],
    rendered: [] as Array<{ slot: number; id: string; dpi: number }>,
    live: new Set<number>(),
    peak: 0,
    hang: new Set<string>(),
    breakOnce: new Set<string>(),
    failJob: new Set<string>(),
    rss: o.rss || 0,
    check: () => ({ ready: true, reason: '', engines: { word: true, outlook: true } }),
    async start(slot: any) {
      d.started.push(slot.n);
      await tick(o.startMs ?? 5);
      if (o.failStart) throw new Error('no Office');
      d.live.add(slot.n);
      d.peak = Math.max(d.peak, d.live.size);
    },
    async render(slot: any, job: any) {
      if (d.hang.has(job.id)) return new Promise(() => undefined);
      await tick(o.renderMs ?? 5);
      if (d.breakOnce.has(job.id)) {
        d.breakOnce.delete(job.id);
        throw Object.assign(new Error('helper died'), { slotBroken: true });
      }
      if (d.failJob.has(job.id)) throw new Error('bad email');
      d.rendered.push({ slot: slot.n, id: job.id, dpi: slot.dpi });
      return { png: Buffer.from(`png:${job.id}`), headers: { 'X-Outlook-Scale': String(slot.dpi / 96) } };
    },
    async stop(slot: any) {
      d.stopped.push(slot.n);
      d.live.delete(slot.n);
    },
    rssMb: () => d.rss,
  };
  return d;
}

const job = (id: string, extra: object = {}) => ({ id, mode: 'outlook', width: 820, dpi: 96, payload: Buffer.from('eml'), ...extra });

describe('Wine Outlook farm', () => {
  test('four slots by default, from the environment too', () => {
    expect(farmConfig({}).maxWorkers).toBe(4);
    expect(farmConfig({ WINE_MAX_WORKERS: '2', WINE_IDLE_TTL_MS: '60000' })).toMatchObject({ maxWorkers: 2, idleTtlMs: 60000 });
    expect(farmConfig({ WINE_MAX_WORKERS: 'lots' }).maxWorkers).toBe(4);
    expect(new Farm({ driver: fakeDriver() }).max).toBe(4);
  });

  test('a burst of 50: scales 0 → 4 slots, never more, and renders them all', async () => {
    const d = fakeDriver();
    const farm = new Farm({ driver: d, memAvailable: () => 1e9 });
    expect(farm.status().activeSlots).toBe(0);
    const out = await Promise.all(Array.from({ length: 50 }, (_, i) => farm.render(job(`j${i}`))));
    expect(out).toHaveLength(50);
    expect(out[7].png.toString()).toBe('png:j7');
    expect(d.peak).toBe(4);
    expect(d.started.length).toBe(4);
    expect(new Set(d.rendered.map((r) => r.slot))).toEqual(new Set([1, 2, 3, 4]));
    expect(farm.status()).toMatchObject({ activeSlots: 4, busySlots: 0, queueDepth: 0 });
    await farm.shutdown();
  });

  test('one email: one slot', async () => {
    const d = fakeDriver();
    const farm = new Farm({ driver: d, memAvailable: () => 1e9 });
    const r = await farm.render(job('one'));
    expect(r.slot).toBe(1);
    expect(d.started).toEqual([1]);
    await farm.shutdown();
  });

  test('idle slots stop after the TTL: back to zero', async () => {
    let now = 1000;
    const d = fakeDriver();
    const farm = new Farm({ driver: d, now: () => now, idleTtlMs: 60e3, memAvailable: () => 1e9 });
    await Promise.all([farm.render(job('a')), farm.render(job('b'))]);
    expect(farm.status().activeSlots).toBe(2);
    now += 30e3;
    expect(farm.reap()).toBe(0);
    now += 31e3;
    expect(farm.reap()).toBe(2);
    await tick(10);
    expect(farm.status().activeSlots).toBe(0);
    expect(d.live.size).toBe(0);
    await farm.shutdown();
  });

  test('a hung job: the slot is killed and the job runs once more on a fresh slot', async () => {
    const d = fakeDriver();
    const farm = new Farm({ driver: d, jobTimeoutMs: 60, maxWorkers: 1, memAvailable: () => 1e9 });
    d.hang.add('stuck');
    const first = farm.render(job('stuck'));
    await tick(30);
    d.hang.delete('stuck'); // the retry works
    const r = await first;
    expect(r.png.toString()).toBe('png:stuck');
    expect(d.stopped).toEqual([1]);
    expect(d.started).toEqual([1, 1]);
    expect(farm.status().stats.recycled).toBe(1);
    await farm.shutdown();
  });

  test('hung twice: the job fails with a timeout', async () => {
    const d = fakeDriver();
    const farm = new Farm({ driver: d, jobTimeoutMs: 40, maxWorkers: 2, memAvailable: () => 1e9 });
    d.hang.add('stuck');
    await expect(farm.render(job('stuck'))).rejects.toMatchObject({ status: 504 });
    await farm.shutdown();
  });

  test('a broken slot is replaced and the job retried; a bad email just fails', async () => {
    const d = fakeDriver();
    const farm = new Farm({ driver: d, maxWorkers: 1, memAvailable: () => 1e9 });
    d.breakOnce.add('x');
    expect((await farm.render(job('x'))).png.toString()).toBe('png:x');
    expect(d.stopped).toEqual([1]);
    d.failJob.add('bad');
    await expect(farm.render(job('bad'))).rejects.toThrow('bad email');
    // The slot survives one bad email.
    expect(farm.status().activeSlots).toBe(1);
    await farm.shutdown();
  });

  test('slots are recycled after N renders', async () => {
    const d = fakeDriver();
    const farm = new Farm({ driver: d, maxWorkers: 1, recycleAfter: 3, memAvailable: () => 1e9 });
    for (let i = 0; i < 7; i++) await farm.render(job(`r${i}`));
    expect(d.started.length).toBe(3);
    expect(farm.status().stats.recycled).toBe(2);
    await farm.shutdown();
  });

  test('memory ceiling: no new slots past WINE_MAX_RSS_MB (or low free memory)', async () => {
    const d = fakeDriver({ rss: 5000, renderMs: 20 });
    const farm = new Farm({ driver: d, maxRssMb: 4500, memAvailable: () => 1e9 });
    await Promise.all(Array.from({ length: 8 }, (_, i) => farm.render(job(`m${i}`))));
    expect(d.started.length).toBe(1);
    await farm.shutdown();

    const d2 = fakeDriver({ renderMs: 20 });
    const low = new Farm({ driver: d2, memAvailable: () => 300 });
    await Promise.all(Array.from({ length: 8 }, (_, i) => low.render(job(`n${i}`))));
    expect(d2.started.length).toBe(1);
    await low.shutdown();
  });

  test('Outlook jobs get a slot of their DPI; Word jobs take any slot', async () => {
    const d = fakeDriver();
    const farm = new Farm({ driver: d, maxWorkers: 2, memAvailable: () => 1e9 });
    await farm.render(job('a96'));
    const hi = await farm.render(job('a120', { dpi: 120 }));
    expect(d.rendered.find((r) => r.id === 'a120')!.dpi).toBe(120);
    expect(hi.headers['X-Outlook-Scale']).toBe('1.25');
    await farm.render(job('w', { mode: 'word', dpi: 120 }));
    expect(d.started.length).toBe(2);
    // Full: a third DPI-120 job restarts the idle 96 slot rather than waiting forever.
    await Promise.all([farm.render(job('b120', { dpi: 120 })), farm.render(job('c120', { dpi: 120 }))]);
    expect(d.rendered.filter((r) => r.dpi === 120).length).toBeGreaterThanOrEqual(3);
    await farm.shutdown();
  });

  test('Office never starts: waiting emails fail instead of hanging', async () => {
    const farm = new Farm({ driver: fakeDriver({ failStart: true }), memAvailable: () => 1e9 });
    await expect(farm.render(job('x'))).rejects.toMatchObject({ status: 503, message: expect.stringContaining('no Office') });
    expect(farm.status().lastError).toContain('no Office');
    await farm.shutdown();
  });

  test('shutdown stops every slot and refuses new work', async () => {
    const d = fakeDriver();
    const farm = new Farm({ driver: d, memAvailable: () => 1e9 });
    await Promise.all([farm.render(job('a')), farm.render(job('b'))]);
    await farm.shutdown();
    expect(d.live.size).toBe(0);
    await expect(farm.render(job('c'))).rejects.toMatchObject({ status: 503 });
  });
});

describe('Wine driver', () => {
  test('LogPixels patched into user.reg (120 DPI slots)', () => {
    const reg = 'WINE REGISTRY Version 2\n\n[Control Panel\\\\Desktop] 1700000000\n#time=1\n"FontSmoothing"="2"\n\n[Software\\\\Wine] 1\n';
    const out = patchDpi(reg, 120);
    expect(out).toContain('"FontSmoothing"="2"\n"LogPixels"=dword:00000078\n\n[Software');
    expect(patchDpi(out, 96)).toContain('"LogPixels"=dword:00000060');
    expect(patchDpi(out, 96).match(/LogPixels/g)).toHaveLength(1);
    expect(patchDpi('WINE REGISTRY Version 2\n', 120)).toMatch(/\[Control Panel\\\\Desktop\] \d+\n"LogPixels"=dword:00000078\n$/);
  });

  test('helper answers are key=value lines', () => {
    expect(parseKv('ok=1\r\nkind=rect\r\nx=0\r\nerror=a=b\r\n')).toEqual({ ok: '1', kind: 'rect', x: '0', error: 'a=b' });
  });

  test('not ready until Office is set up; says what is missing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-wine-'));
    try {
      const d = new WineDriver({ golden: path.join(dir, 'golden'), workDir: path.join(dir, 'work'), env: { PATH: '' } });
      expect(d.check()).toMatchObject({ ready: false, golden: false, reason: expect.stringContaining('Xvfb') });
      const bin = path.join(dir, 'bin');
      fs.mkdirSync(bin);
      for (const t of ['wine', 'wineserver', 'Xvfb', 'import', 'magick', 'pdftoppm']) fs.writeFileSync(path.join(bin, t), '#!/bin/sh\n', { mode: 0o755 });
      const d2 = new WineDriver({ golden: path.join(dir, 'golden'), workDir: path.join(dir, 'work'), env: { PATH: bin } });
      expect(d2.check()).toMatchObject({ ready: false, reason: expect.stringContaining('setup-golden.sh') });
      fs.mkdirSync(path.join(dir, 'golden', 'drive_c', 'mahmail'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'golden', 'drive_c', 'mahmail', 'golden.ok'), 'office=16\nengines=word,outlook\n');
      const d3 = new WineDriver({ golden: path.join(dir, 'golden'), workDir: path.join(dir, 'work'), env: { PATH: bin } });
      expect(d3.check()).toEqual({ ready: true, reason: '', golden: true, office: '16', engines: { word: true, outlook: true } });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  const hasMagick = (() => {
    try {
      execFileSync('magick', ['-version'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  })();
  (hasMagick ? test : test.skip)('captures are cut below the content; a flat (black) capture is null', async () => {
    const draw = (args: string[]) => execFileSync('magick', ['-size', '200x900', 'xc:white', ...args, 'png:-']);
    const out = await trimBottom(draw(['-fill', 'red', '-draw', 'rectangle 10,10 100,120']));
    const size = execFileSync('magick', ['png:-', '-format', '%w %h', 'info:'], { input: out }).toString();
    expect(size).toBe('200 137');
    expect(await trimBottom(execFileSync('magick', ['-size', '200x300', 'xc:black', 'png:-']))).toBeNull();
  });
});
