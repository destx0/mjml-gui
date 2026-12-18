import {
  OutlookOfflineError,
  WineUnavailableError,
  engineControl,
  fetchOutlookStatus,
  fetchWineStatus,
  isAbort,
  htmlPayload,
  missingCids,
  outlookEngine,
  realStatusLine,
  requestRealOutlook,
  resetOutlookStatus,
  resetWineStatus,
  setOutlookEngine,
  showRender,
  wineSummary,
} from '../../src/clientPreview/realOutlook';

const g = globalThis as any;
const realFetch = g.fetch;

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  resetOutlookStatus();
  g.URL.createObjectURL = vi.fn(() => `blob:test/${Math.random()}`);
  g.URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  g.fetch = realFetch;
});

describe('real Outlook renders: client', () => {
  test('engine preference is kept per browser', () => {
    expect(outlookEngine()).toBe('model');
    setOutlookEngine('word');
    expect(outlookEngine()).toBe('word');
    setOutlookEngine('nope' as any);
    expect(outlookEngine()).toBe('model');
  });

  test('status comes from the worker on this PC, cached for 15 s; refresh asks again', async () => {
    g.fetch = vi.fn(async () => jsonResponse(200, { ok: true, app: 'mahmail-worker', engines: { word: true, outlook: false } }));
    const a = await fetchOutlookStatus(false, 1000);
    await fetchOutlookStatus(false, 5000);
    expect(g.fetch).toHaveBeenCalledTimes(1);
    expect(g.fetch.mock.calls[0][0]).toBe('http://127.0.0.1:24818/status');
    expect(a).toEqual({ online: true, engines: { word: true, outlook: false } });
    await fetchOutlookStatus(true, 6000);
    expect(g.fetch).toHaveBeenCalledTimes(2);
    await fetchOutlookStatus(false, 30000);
    expect(g.fetch).toHaveBeenCalledTimes(3);
  });

  test('no worker (refused, or something else on the port): offline, not an error', async () => {
    g.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await fetchOutlookStatus(true)).toMatchObject({ online: false });
    g.fetch = vi.fn(async () => jsonResponse(200, { hello: 'other app' }));
    expect(await fetchOutlookStatus(true)).toMatchObject({ online: false });
  });

  test('a render comes back as a blob URL with what the server said', async () => {
    let sent: any = null;
    let url = '';
    g.fetch = vi.fn(async (u: string, init: any) => {
      url = u;
      sent = JSON.parse(init.body);
      return new Response(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), {
        status: 200,
        headers: { 'Content-Type': 'image/png', 'X-Outlook-Mode': 'word', 'X-Outlook-Ms': '1234', 'X-Outlook-Cache': 'hit', 'X-Outlook-Scale': '1.25', 'X-Outlook-Missing': '1' },
      });
    });
    const r = await requestRealOutlook({ html: '<p>x</p>', inline: [] }, { mode: 'word', width: 820, fresh: true });
    expect(url).toBe('http://127.0.0.1:24818/render');
    expect(sent).toMatchObject({ html: '<p>x</p>', mode: 'word', width: 820, dpi: 96, dark: false, fresh: true });
    expect(r).toMatchObject({ mode: 'word', ms: 1234, cached: true, scale: 1.25, missing: 1, fallback: '' });
    expect(r.url).toMatch(/^blob:/);
    expect(realStatusLine(r)).toMatchObject({ level: 'warn', text: 'Real Word · cached · 1 image missing' });
  });

  test('a worker that isn’t running is its own error, and the status is asked again', async () => {
    g.fetch = vi.fn(async () => jsonResponse(200, { ok: true, app: 'mahmail-worker', engines: { word: true, outlook: true } }));
    expect((await fetchOutlookStatus()).online).toBe(true);
    g.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const err = await requestRealOutlook({ html: '<p>x</p>', inline: [] }, { mode: 'outlook', width: 820 }).catch((e) => e);
    expect(err).toBeInstanceOf(OutlookOfflineError);
    expect((await fetchOutlookStatus()).online).toBe(false);

    g.fetch = vi.fn(async () => jsonResponse(500, { error: 'word render failed: Word crashed' }));
    await expect(requestRealOutlook({ html: 'x', inline: [] }, { mode: 'word', width: 600 })).rejects.toThrow('Word crashed');
  });

  test('a cancelled request stays a cancellation', async () => {
    g.fetch = vi.fn(async () => {
      throw Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' });
    });
    const err = await requestRealOutlook({ html: 'x', inline: [] }, { mode: 'word', width: 600 }, {} as AbortSignal).catch((e) => e);
    expect(isAbort(err)).toBe(true);
  });

  test('cid images with no file get a placeholder of their size', () => {
    const html = '<img src="cid:logo" width="120" height="40"><img width="300" src="cid:Hero"><td background="cid:bg"><div style="background:url(cid:pat)"></div><img src="cid:kept"><img src="cid:logo">';
    expect(missingCids(html, new Set(['kept']))).toEqual([
      { cid: 'logo', width: 120, height: 40 },
      { cid: 'Hero', width: 300, height: 200 },
      { cid: 'bg', width: 600, height: 300 },
      { cid: 'pat', width: 600, height: 300 },
    ]);
  });

  test('Word gets every image the canvas shows: this app\'s images as parts, remote ones left to the worker', async () => {
    const asked: string[] = [];
    g.fetch = vi.fn(async (u: string) => {
      asked.push(String(u));
      if (String(u).includes('/placeholders/')) return new Response(new Uint8Array([137, 80, 78, 71, 1]), { status: 200, headers: { 'Content-Type': 'image/png' } });
      if (String(u).startsWith('blob:')) return new Response(new Blob([new Uint8Array([255, 216, 255, 0])], { type: 'image/jpeg' }), { status: 200 });
      return new Response('nope', { status: 404 });
    });
    const html =
      '<img src="/placeholders/600x300-3b82f6.png" width="600"><img src=blob:test/hero width="300" height="100">' +
      '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="1"><img src="https://cdn.example.com/logo.png">' +
      '<td background="cid:bg"></td><img src="cid:logo" width="120" height="40"><img src="assets/none.png">';
    const out = await htmlPayload(html);
    // Fetched by this tab and sent along.
    expect(out.html).not.toContain('/placeholders/600x300');
    expect(out.html).not.toContain('blob:test/hero');
    expect(out.html).not.toContain('data:image/gif');
    expect(out.html.match(/src="cid:mah-img-\d+@mahmail"/g)).toHaveLength(3);
    // The worker downloads remote images; a missing file stays as written.
    expect(out.html).toContain('https://cdn.example.com/logo.png');
    expect(out.html).toContain('assets/none.png');
    expect(asked).not.toContain('https://cdn.example.com/logo.png');
    const types = Object.fromEntries(out.inline.map((p) => [p.cid, p.contentType]));
    expect(Object.values(types).filter((t) => t === 'image/jpeg')).toHaveLength(1);
    expect(Object.values(types)).toContain('image/gif');
    // cid: images with no file get a placeholder of their size (no canvas here: the app's own PNG).
    expect(types.logo).toBe('image/png');
    expect(types.bg).toBe('image/png');
    expect(asked).toContain('/placeholders/120x40.png');
    expect(asked).toContain('/placeholders/600x300.png');
  });

  test('a render replaces the old layer; a stale one is dropped', async () => {
    const sheet = document.createElement('div');
    sheet.innerHTML = '<div class="mjcp-layer old"></div>';
    const r = { url: 'blob:x', mode: 'word' as const, backend: 'worker' as const, slot: 0, ms: 1, cached: false, fallback: '', dark: '', scale: 1, missing: 0 };
    const stale = await showRender(sheet, r, 820, () => true);
    expect(stale).toBeNull();
    expect(sheet.querySelectorAll('.mjcp-layer')).toHaveLength(1);
    const shown = await showRender(sheet, r, 820, () => false);
    expect(shown!.img.getAttribute('src')).toBe('blob:x');
    expect(shown!.img.style.width).toBe('820px');
    expect(sheet.querySelector('.old')).toBeNull();
    expect(shown!.layer.classList.contains('is-pending')).toBe(false);
  });

  test('engine control: the dot and refresh only for a real render', () => {
    const picked: string[] = [];
    const c = engineControl({ onPick: (e) => picked.push(e), onRefresh: () => picked.push('refresh') });
    c.update('model', null);
    expect(c.el.hidden).toBe(false);
    expect((c.el.querySelector('.mjcp-dot') as HTMLElement).hidden).toBe(true);
    expect((c.el.querySelector('[data-act="refresh"]') as HTMLElement).hidden).toBe(true);
    c.update('word', { online: true, engines: { word: true, outlook: false } });
    expect(c.el.querySelector('[data-engine="word"]')!.getAttribute('aria-checked')).toBe('true');
    expect(c.el.querySelector('.mjcp-dot')!.classList.contains('is-on')).toBe(true);
    expect((c.el.querySelector('[data-act="refresh"]') as HTMLElement).hidden).toBe(false);
    c.update('outlook', { online: true, engines: { word: true, outlook: false } });
    expect(c.el.querySelector('.mjcp-dot')!.classList.contains('is-on')).toBe(false);
    expect(c.el.querySelector('.mjcp-dot')!.getAttribute('title')).toMatch(/Outlook isn’t installed/);
    c.update('word', null);
    expect(c.el.querySelector('.mjcp-dot')!.getAttribute('title')).toMatch(/isn’t running/);
    (c.el.querySelector('[data-engine="model"]') as HTMLElement).click();
    (c.el.querySelector('[data-act="refresh"]') as HTMLElement).click();
    expect(picked).toEqual(['model', 'refresh']);
  });
});

describe('real Outlook renders: Outlook under Wine on the server', () => {
  beforeEach(() => resetWineStatus());

  test('status from /api/outlook-render/status, summed up for the rail', async () => {
    g.fetch = vi.fn(async () =>
      jsonResponse(200, { app: 'mahmail-wine', online: true, reason: '', engines: { word: true, outlook: true }, activeSlots: 2, busySlots: 1, maxSlots: 4, queueDepth: 3 }),
    );
    const st = await fetchWineStatus(true);
    expect(g.fetch.mock.calls[0][0]).toBe('/api/outlook-render/status');
    expect(st).toMatchObject({ reachable: true, ready: true, activeSlots: 2, maxSlots: 4 });
    const sum = wineSummary(st);
    expect(sum).toMatchObject({ state: 'on', text: 'Ready · 2 of 4 running' });
    expect(sum.title).toContain('1 drawing now. 3 waiting.');
    expect(wineSummary({ ...st, activeSlots: 0 }).text).toBe('Ready · Idle');
    expect(wineSummary({ ...st, ready: false, reason: 'Office isn’t set up under Wine yet' })).toMatchObject({ state: 'off', text: 'Setup needed' });
    expect(wineSummary(null).text).toBe('Not checked');
    g.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(wineSummary(await fetchWineStatus(true))).toMatchObject({ state: 'off', text: 'No answer' });
  });

  test('renders go to the app server, same request as the worker', async () => {
    const headers = { 'X-Outlook-Mode': 'outlook', 'X-Outlook-Ms': '1800', 'X-Outlook-Slot': '3', 'X-Outlook-Worker': 'wine' };
    g.fetch = vi.fn(async () => new Response(new Blob(['png']), { status: 200, headers }));
    const r = await requestRealOutlook({ html: '<p>x</p>', inline: [] }, { mode: 'outlook', width: 820, backend: 'wine' });
    expect(g.fetch.mock.calls[0][0]).toBe('/api/outlook-render');
    expect(JSON.parse(g.fetch.mock.calls[0][1].body)).toMatchObject({ html: '<p>x</p>', mode: 'outlook', width: 820, dpi: 96 });
    expect(r).toMatchObject({ backend: 'wine', slot: 3, mode: 'outlook', ms: 1800 });
    expect(realStatusLine(r)).toMatchObject({ level: 'ok', text: 'Real Outlook (Wine) · 1.8 s' });
    expect(realStatusLine(r).title).toContain('under Wine on the mahMail server (slot 3)');
  });

  test('not set up (503) or no server: WineUnavailableError with the server’s reason', async () => {
    g.fetch = vi.fn(async () => jsonResponse(503, { error: 'Office isn’t set up under Wine yet', setup: true }));
    const err = await requestRealOutlook({ html: 'x', inline: [] }, { mode: 'outlook', width: 820, backend: 'wine' }).catch((e) => e);
    expect(err).toBeInstanceOf(WineUnavailableError);
    expect(err.message).toBe('Office isn’t set up under Wine yet');
    g.fetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const err2 = await requestRealOutlook({ html: 'x', inline: [] }, { mode: 'outlook', width: 820, backend: 'wine' }).catch((e) => e);
    expect(err2).toBeInstanceOf(WineUnavailableError);
    expect(err2).not.toBeInstanceOf(OutlookOfflineError);
    // A failed render (Outlook choked on the email) is an ordinary error.
    g.fetch = vi.fn(async () => jsonResponse(504, { error: 'Outlook took too long to draw this email.' }));
    const err3 = await requestRealOutlook({ html: 'x', inline: [] }, { mode: 'outlook', width: 820, backend: 'wine' }).catch((e) => e);
    expect(err3).not.toBeInstanceOf(WineUnavailableError);
    expect(err3.message).toMatch(/too long/);
  });
});
