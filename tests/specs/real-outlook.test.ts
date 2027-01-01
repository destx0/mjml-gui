import {
  OutlookOfflineError,
  WineUnavailableError,
  fetchOutlookStatus,
  fetchWineStatus,
  isAbort,
  htmlPayload,
  missingCids,
  outlookEngine,
  quitWorker,
  realStatusLine,
  requestRealOutlook,
  resetOutlookStatus,
  resetWineStatus,
  setOutlookEngine,
  setWorkerUrl,
  showRender,
  wineSummary,
} from '../../src/clientPreview/realOutlook';
import { packImages } from '../../src/clientPreview/packImages';
import { setDaemon } from '../../src/core/daemon';
import Engine from '../../src/clientPreview/view/Engine.svelte';
import { mountComponent } from '../../src/ui/kit/mount';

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

  test('engine control: the worker and refresh only for a real render', () => {
    const asked: string[] = [];
    const see = (engine: string, worker: unknown) => {
      const host = document.createElement('div');
      const view = mountComponent(Engine, { engine, worker, onpick: (e: string) => asked.push(e), onrefresh: () => asked.push('refresh') }, host);
      const state = host.querySelector<HTMLElement>('[data-worker]');
      return { host, view, on: state?.dataset.worker, tip: state?.title, refresh: host.querySelector<HTMLElement>('[data-act="refresh"]') };
    };
    const model = see('model', null);
    expect([model.on, model.refresh]).toEqual([undefined, null]);
    const word = see('word', { online: true, engines: { word: true, outlook: false } });
    expect(word.on).toBe('on');
    expect(word.host.querySelector('[role="radio"][aria-checked="true"]')!.textContent).toContain('Word');
    const outlook = see('outlook', { online: true, engines: { word: true, outlook: false } });
    expect(outlook.on).toBe('off');
    expect(outlook.tip).toMatch(/Outlook isn’t installed/);
    const gone = see('word', null);
    expect(gone.tip).toMatch(/isn’t running/);
    (gone.host.querySelector('[role="radio"]') as HTMLElement).click();
    gone.refresh!.click();
    expect(asked).toEqual(['model', 'refresh']);
    for (const s of [model, word, outlook, gone]) s.view.destroy();
  });
});

describe('through the app’s own server', () => {
  const ws = 'a'.repeat(16);
  beforeEach(() => setDaemon({ version: '1', boot: 'b', session: 's', platform: 'win32', role: 'owner', actor: 'owner' }));
  afterEach(() => (setDaemon(null), setWorkerUrl('')));
  const png = () => new Response(new Blob([new Uint8Array([137, 80])], { type: 'image/png' }), { headers: { 'X-Outlook-Mode': 'word' } });

  test('nothing is asked of the worker’s own port', async () => {
    const urls: string[] = [];
    g.fetch = vi.fn(async (u: string, init: any) => {
      urls.push(u);
      if (u.includes('/status')) return jsonResponse(200, { worker: { app: 'mahmail-worker', port: 24919, engines: { word: true } }, wine: null });
      if (u.includes('/quit')) return jsonResponse(200, { ok: true });
      expect(init.headers['X-Mahmail-Session']).toBe('s');
      return png();
    });
    expect((await fetchOutlookStatus(true)).online).toBe(true);
    await requestRealOutlook({ html: 'x', inline: [] }, { mode: 'word', width: 600 });
    expect(await quitWorker()).toBe(true);
    // A port set by hand goes along; the server looks there.
    setWorkerUrl('http://127.0.0.1:25000');
    await fetchOutlookStatus(true);
    expect(urls).toEqual(['/api/render/outlook/status', '/api/render/outlook', '/api/render/outlook/quit', '/api/render/outlook/status?port=25000']);
  });

  test('a worker that isn’t there is offline, another failure says what it was', async () => {
    g.fetch = vi.fn(async () => jsonResponse(503, { code: 'EWORKER', error: 'no' }));
    await expect(requestRealOutlook({ html: 'x', inline: [] }, { mode: 'word', width: 600 })).rejects.toBeInstanceOf(OutlookOfflineError);
    g.fetch = vi.fn(async () => jsonResponse(500, { code: 'ERENDER', error: 'Word said no' }));
    await expect(requestRealOutlook({ html: 'x', inline: [] }, { mode: 'word', width: 600 })).rejects.toThrow('Word said no');
  });

  test('pictures of an opened folder are named, not sent; what is sent by mail has their bytes', async () => {
    const url = `${location.origin}/api/ws/${ws}/file?path=assets%2Flogo.png&v=1`;
    g.fetch = vi.fn(async () => png());
    const html = `<img src="${url}"><td background="${url}">`;
    const named = await htmlPayload(html);
    expect(g.fetch).not.toHaveBeenCalled();
    expect(named.inline).toEqual([{ cid: 'mah-img-1@mahmail', filename: 'logo.png', contentType: 'image/png', data: '', file: { ws, path: 'assets/logo.png' } }]);
    expect(named.html).toBe('<img src="cid:mah-img-1@mahmail"><td background="cid:mah-img-1@mahmail">');
    const whole = await packImages(html);
    expect(whole.inline.every((p) => p.data && !p.file)).toBe(true);
  });
});
