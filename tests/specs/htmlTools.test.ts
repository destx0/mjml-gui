import { readFileSync, readdirSync } from 'fs';
import * as sass from 'sass';
import { DEFAULT_TOOLS, deltaText, fixCharacters, inlineStyles, runTools, titleOf } from '../../src/htmlTools/tools';
import { compileMah, registerSass } from '../../src/mah';
import { templateRanges } from '../../src/production';
import { velocity } from '../../src/templating/velocity';
import { DEMO_DATA } from '../../src/mah/editor/demoData';

registerSass(sass);

const EMAIL = `<!doctype html>
<html lang="en">
  <head>
    <title>Spring sale</title>
    <style>
      p { color: #333; margin: 0 0 16px; }
      .cta { background: #0b3b5c; color: #fff !important; }
      .unused { color: red; }
      a:hover { text-decoration: underline; }
      @media (max-width: 600px) { .cta { display: block !important; } }
    </style>
    <!--[if mso]><style>td { font-family: Arial; }</style><![endif]-->
  </head>
  <body>
    <p class="intro" style="font-size:14px">Hello #if($vip)VIP#end</p>
    <a class="cta" href="https://x.test">Shop</a>
  </body>
</html>
`;

describe('HTML tools', () => {
  test('inline CSS: rules into style="", the rest stays in <style>', () => {
    const out = inlineStyles(EMAIL);
    expect(out).toContain('<p class="intro" style="color:#333;margin:0 0 16px;font-size:14px">Hello #if($vip)VIP#end</p>');
    expect(out).toMatch(/<a class="cta" href="https:\/\/x.test" style="background:#0b3b5c;color:#fff">Shop<\/a>/);
    expect(out).toContain('a:hover');
    expect(out).toContain('@media (max-width: 600px)');
    expect(out).not.toMatch(/^\s*p \{/m);
    expect(out).toContain('<!--[if mso]><style>td { font-family: Arial; }</style><![endif]-->');
    expect(out.toLowerCase()).toContain('<!doctype html>');
  });

  test('runTools: in order, with sizes per step', () => {
    const run = runTools(EMAIL, { chars: true, widows: true, inline: true, unused: true, minify: true });
    expect(run.steps.map((s) => s.id)).toEqual(['chars', 'widows', 'inline', 'unused', 'minify']);
    expect(run.html).not.toContain('.unused');
    expect(run.html).not.toMatch(/\n\s+</);
    expect(run.html).toContain('#if($vip)VIP#end');
    expect(run.bytes).toBeLessThan(EMAIL.length);
    run.steps.forEach((s, i) => i && expect(s.before).toBe(run.steps[i - 1].after));
  });

  test('defaults: fix characters, no lone heading word, unused CSS, minify (no inlining)', () => {
    const run = runTools(EMAIL, DEFAULT_TOOLS);
    expect(run.steps.map((s) => s.id)).toEqual(['chars', 'widows', 'unused', 'minify']);
    expect(run.html).toContain('<p style="font-size:14px">'); // .intro has no rule: dropped
    expect(run.html).toContain('color: #333');
  });

  test('fix characters: detergent typography, email-safe entities, deliberate entities and code kept', () => {
    const src = `<html><head><title>Café “sale”</title><style>p::before{content:"→"}</style></head><body>
<table><tr><td>&nbsp;</td><td>Pre &zwnj;&nbsp;&#847; x</td></tr></table>
<p class="x" title="naïve">It's 10-20 people... &nbsp &copy; café — “hi” 😀\u0007 <b>bold</b> next</p>
<p>#if($a > 1)Hi "$name" \${x}#end &lt;tag&gt; {{lead.First Name}}</p>
<!--[if mso]><p>“mso”</p><![endif]--><!-- “comment” -->
</body></html>`;
    const out = fixCharacters(src);
    expect(out).toContain('<title>Caf&eacute; &ldquo;sale&rdquo;</title>');
    expect(out).toContain('<style>p::before{content:"→"}</style>');
    expect(out).toContain('<td>&nbsp;</td><td>Pre &zwnj;&nbsp;&#847; x</td>');
    expect(out).toContain('title="na&#xEF;ve"');
    expect(out).toContain('It&rsquo;s 10&ndash;20 people&hellip; &nbsp; &copy; caf&eacute; &mdash; &ldquo;hi&rdquo; &#x1F600; <b>bold</b> next');
    expect(out).toContain('#if($a > 1)Hi &ldquo;$name&rdquo; ${x}#end &lt;tag&gt; {{lead.First Name}}');
    expect(out).toContain('<!--[if mso]><p>&#x201C;mso&#x201D;</p><![endif]--><!-- “comment” -->');
    expect(out).not.toContain('\u0007');
  });

  test('fix characters leaves every bit of Velocity in the demo .vm as written', () => {
    const ROOT = 'examples/nest-retirement';
    const files: Record<string, string> = {};
    ['emails', 'components', 'styles'].forEach((dir) => readdirSync(`${ROOT}/${dir}`).forEach((f) => (files[`${dir}/${f}`] = readFileSync(`${ROOT}/${dir}/${f}`, 'utf8'))));
    const vm = compileMah('emails/Retirement.mah', { readFile: (p) => files[p] }).html;
    const code = (html: string) => templateRanges(html).map(([a, b]) => html.slice(a, b));
    const run = runTools(vm, DEFAULT_TOOLS);
    expect(code(fixCharacters(vm))).toEqual(code(vm));
    const scenarios = JSON.parse(DEMO_DATA).$scenarios;
    Object.keys(scenarios).forEach((name) => expect(() => velocity.render(run.html, scenarios[name])).not.toThrow());
  });

  test('settings keep only changed tools; v1 settings start from the defaults', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { loadSettings, saveSettings } = require('../../src/htmlTools/store');
    localStorage.setItem('mahmail.htmlTools', JSON.stringify({ tools: { chars: true, widows: false, inline: true, unused: true, minify: true }, view: 'all' }));
    const old = loadSettings('outlook');
    expect(old.tools.widows).toBe(true);
    expect(old.tools.inline).toBe(false);
    expect(old.view).toBe('all');
    saveSettings({ ...old, tools: { ...old.tools, minify: false } });
    expect(JSON.parse(localStorage.getItem('mahmail.htmlTools')!)).toMatchObject({ v: 2, tools: { minify: false } });
    expect(loadSettings('outlook').tools).toEqual({ ...DEFAULT_TOOLS, minify: false });
    localStorage.clear();
  });

  test('labels', () => {
    expect(deltaText({ id: 'minify', before: 76000, after: 57800 })).toBe('−18 KB');
    expect(deltaText({ id: 'inline', before: 50000, after: 56800 })).toBe('+6.8 KB');
    expect(deltaText({ id: 'widows', before: 50000, after: 50024 })).toBe('+24 B');
    expect(deltaText({ id: 'chars', before: 500, after: 500 })).toBe('0 B');
    expect(titleOf(EMAIL, 'x.html')).toBe('Spring sale');
    expect(titleOf('<p>hi</p>', 'welcome-01.html')).toBe('welcome-01');
  });
});

jest.mock('../../src/clientPreview/models', () => ({ loadModels: jest.fn(() => Promise.resolve({})) }));
jest.mock('../../src/clientPreview/draw', () => ({
  drawEmail: jest.fn(async (_m: unknown, layer: HTMLElement) => {
    const frame = layer.ownerDocument.createElement('iframe');
    layer.appendChild(frame);
    return { frame, findings: { ready: 'ok', approximate: false, diagnostics: [], removed: [], missing: [], error: null } };
  }),
}));

describe('HTML tools page', () => {
  /* eslint-disable @typescript-eslint/no-var-requires */
  const { openHtmlTools } = require('../../src/htmlTools/page');
  const { resetMemoryFiles } = require('../../src/htmlTools/store');
  const { resetWineStatus } = require('../../src/clientPreview/realOutlook');
  /* eslint-enable @typescript-eslint/no-var-requires */
  const editor = {} as any;
  const file = (name: string, html: string, type = 'text/html') => ({ name, type, text: () => Promise.resolve(html) }) as unknown as File;
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
  const $$ = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel));
  let fetchMock: jest.Mock;
  let page: any;

  beforeEach(() => {
    localStorage.clear();
    resetMemoryFiles();
    fetchMock = jest.fn(async (_url: string, init?: any) =>
      init?.method === 'POST'
        ? { ok: true, json: async () => ({ ok: true, to: JSON.parse(init.body).to }) }
        : { ok: true, json: async () => ({ enabled: true, from: 'me@x.test' }) },
    );
    (global as any).fetch = fetchMock;
  });
  afterEach(() => {
    page?.close();
    page = null;
    (global as any).fetch = undefined;
  });

  test('empty until a file is added; actions disabled; close takes the page away', async () => {
    page = openHtmlTools(editor);
    await flush();
    expect($('.mht-empty')).toBeTruthy();
    expect($('.mht-files .mjws-brandbar .mjws-wordmark')?.getAttribute('aria-label')).toBe('mahMail');
    expect($('.mht-files .mjws-appmenu')).toBeTruthy();
    expect(($('.mht-output') as HTMLElement).hidden).toBe(true);
    expect(($('.mht-btn[aria-label="Copy"]') as HTMLButtonElement).disabled).toBe(true);
    expect(page.output()).toBe('');
    page.close();
    expect($('.mht')).toBeNull();
  });

  test('Remove all: hidden with no files, asks once in place, then empties the list and the store', async () => {
    page = openHtmlTools(editor);
    await flush();
    const clear = $('.mht-files .mht-clear') as HTMLButtonElement;
    expect(clear.hidden).toBe(true);
    await page.addFiles([file('a.html', '<p>a</p>'), file('b.html', '<p>b</p>')]);
    await flush();
    expect(clear.hidden).toBe(false);
    clear.click();
    expect(clear.textContent).toBe('Remove all?');
    expect($$('.mht-file')).toHaveLength(2);
    clear.click();
    await flush();
    expect($$('.mht-file')).toHaveLength(0);
    expect($('.mht-empty')).toBeTruthy();
    expect(page.output()).toBe('');
    page.close();
    // Gone from the store too: a fresh page starts empty.
    page = openHtmlTools(editor);
    await flush();
    expect($$('.mht-file')).toHaveLength(0);
  });

  test('add files: dropped order kept, first selected, non-HTML refused, tools applied to the output', async () => {
    page = openHtmlTools(editor);
    await flush();
    await page.addFiles([file('notes.txt', 'hi', 'text/plain')]);
    expect($('.mht-msg').textContent).toMatch(/Only/);
    await page.addFiles([file('a.html', EMAIL), file('b.htm', '<p>b</p>')]);
    await flush();
    const rows = $$('.mht-file');
    expect(rows.map((r) => r.title)).toEqual(['a.html', 'b.htm']);
    expect(rows.find((r) => r.title === 'a.html')!.getAttribute('aria-current')).toBe('true');
    // Defaults: unused CSS removed + minified, not inlined.
    const out = page.output();
    expect(out).not.toContain('.unused');
    expect(out).toContain('#if($vip)VIP#end');
    expect(out.length).toBeLessThan(EMAIL.length);
    const inline = $$('.mht-tool').find((b) => b.dataset.tool === 'inline')!;
    expect(inline.getAttribute('aria-checked')).toBe('false');
    inline.click();
    expect(inline.getAttribute('aria-checked')).toBe('true');
    expect(page.output()).toMatch(/style="color:#333;margin:0 0 16px;font-size:14px"/);
    expect(JSON.parse(localStorage.getItem('mahmail.htmlTools')!).tools).toEqual({ inline: true });
  });

  test('several files: a drop anywhere adds them all, same name replaces, the rail switches between them', async () => {
    page = openHtmlTools(editor);
    await flush();
    await page.addFiles([file('a.html', '<p>a</p>'), file('b.html', '<p>b</p>')]);
    await flush();
    // A drop on the window (e.g. over the preview) adds every file.
    const drop = new Event('drop', { bubbles: true, cancelable: true }) as any;
    drop.dataTransfer = { types: ['Files'], files: [file('c.html', '<p>c</p>'), file('a.html', '<p>a2</p>')] };
    window.dispatchEvent(drop);
    await flush();
    await flush();
    expect(drop.defaultPrevented).toBe(true);
    const names = () => $$('.mht-file').map((r) => r.title);
    expect(names()).toEqual(['c.html', 'a.html', 'b.html']);
    expect(page.output()).toContain('c');
    // Click a row to switch; the replaced a.html has the new content.
    $$('.mht-file')[1].click();
    expect(page.output()).toContain('a2');
    expect($('.mht-one .mht-doc').textContent).toBe('a.html');
    // Arrow down opens the next file.
    $$('.mht-file')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(page.output()).toContain('<p>b</p>');
    expect($$('.mht-file')[2].getAttribute('aria-current')).toBe('true');
  });

  test('one client by default, Show all switches to ticked cards', async () => {
    page = openHtmlTools(editor);
    await page.addFiles([file('a.html', EMAIL)]);
    await flush();
    const seg = (v: string) => $$('.mht-seg [data-view]').find((b) => b.dataset.view === v)!;
    expect(seg('one').getAttribute('aria-checked')).toBe('true');
    expect($('.mht-one')).toBeTruthy();
    expect($$('.mht-client')[0].getAttribute('role')).toBe('menuitemradio');
    seg('all').click();
    expect($('.mht-one')).toBeNull();
    expect($('.mht-all-head .mht-doc').textContent).toBe('a.html');
    expect($('.mht-all-head .mht-doc').title).toContain('Spring sale');
    const count = $$('.mht-card').length;
    // Every emulated client is ticked; the real Classic Outlook renders aren't (they ask the worker or the server).
    expect(count).toBe($$('.mht-client[aria-checked="true"]').length);
    expect(count).toBe($$('.mht-client').length - 3);
    expect($$('.mht-client')[0].getAttribute('role')).toBe('menuitemcheckbox');
    // Untick one client: one card fewer.
    $$('.mht-client')[0].click();
    expect($$('.mht-card').length).toBe(count - 1);
    // A card opens that client alone.
    const name = $$('.mht-card-name')[0].textContent;
    $$('.mht-card')[0].click();
    expect($('.mht-caption-name').textContent).toBe(name);
    await flush();
    await flush();
    expect($('.mht-one .mht-sum').dataset.level).toBe('ok');
    expect($('.mht-one .mht-sum').textContent).toBe('No changes');
  });

  test('cid: images preview as sized placeholders; the output keeps cid:', async () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { drawEmail } = require('../../src/clientPreview/draw');
    drawEmail.mockClear();
    page = openHtmlTools(editor);
    await page.addFiles([file('c.html', '<html><body><img src="cid:logo" width="120" height="40" alt=""></body></html>')]);
    await flush();
    await flush();
    const drawn: string = drawEmail.mock.calls[drawEmail.mock.calls.length - 1][2];
    expect(drawn).not.toContain('cid:logo"');
    expect(drawn).toMatch(/src="data:image\/svg\+xml/);
    expect(decodeURIComponent(drawn)).toContain("width='120' height='40'");
    expect(page.output()).toContain('src="cid:logo"');
  });

  test('To + Send posts the output with a text part', async () => {
    page = openHtmlTools(editor);
    await page.addFiles([file('a.html', EMAIL)]);
    await flush();
    const trigger = $('.mht-trigger') as HTMLButtonElement;
    expect(($('.mht-pop') as HTMLElement).hidden).toBe(true);
    trigger.click();
    expect(($('.mht-pop') as HTMLElement).hidden).toBe(false);
    const input = $('.mht-to input') as HTMLInputElement;
    expect(input).toBeTruthy();
    input.value = 'x@y.test';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ',' }));
    expect($$('.mht-chip').map((c) => c.textContent)).toEqual(['x@y.test']);
    const send = $('.mht-go') as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    send.click();
    await flush();
    await flush();
    const post = fetchMock.mock.calls.find((c) => c[1]?.method === 'POST')!;
    const body = JSON.parse(post[1].body);
    expect(body.to).toEqual(['x@y.test']);
    expect(body.subject).toBe('Spring sale');
    expect(body.html).toBe(page.output());
    expect(body.text).toContain('Shop');
    expect($('.mht-msg').textContent).toMatch(/Sent to x@y.test/);
    expect(($('.mht-pop') as HTMLElement).hidden).toBe(true);
  });

  describe('Classic Outlook: emulated, and real renders from the Windows worker', () => {
    const WORKER = 'http://127.0.0.1:24818';
    const name = (n: string) => $$('.mht-client').find((b) => b.querySelector('.mht-client-name')!.textContent === n)!;
    const workerCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]).startsWith(WORKER));
    const settle = async () => {
      for (let i = 0; i < 6; i++) await flush();
    };
    let online = true;

    beforeEach(() => {
      online = true;
      (URL as any).createObjectURL = jest.fn(() => 'blob:test/render');
      (URL as any).revokeObjectURL = jest.fn();
      const send = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (url: string, init?: any) => {
        if (!String(url).startsWith(WORKER)) return send(url, init);
        if (!online) throw new TypeError('Failed to fetch');
        if (String(url).endsWith('/status'))
          return { ok: true, json: async () => ({ ok: true, app: 'mahmail-worker', version: '1.0', engines: { word: true, outlook: true }, slots: { word: 4, outlook: 1 } }) };
        const headers: Record<string, string> = { 'X-Outlook-Mode': 'word', 'X-Outlook-Ms': '1200' };
        return { ok: true, blob: async () => new Blob(['png']), headers: { get: (h: string) => headers[h] || null } };
      });
    });

    test('three entries; the worker is asked only for a real render', async () => {
      page = openHtmlTools(editor);
      await page.addFiles([file('a.html', EMAIL)]);
      await settle();
      expect(name('Classic (emulated)')).toBeTruthy();
      expect(name('Classic (Windows · Word)').title).toContain('Word');
      expect(name('Classic (Windows · Outlook)')).toBeTruthy();
      expect($('.mht-worker-text').textContent).toBe('Not checked');
      expect($('.mht-worker a[download]').getAttribute('href')).toBe('/outlook-worker/mahmail-outlook-worker.bat');
      expect(workerCalls()).toHaveLength(0);

      name('Classic (Windows · Word)').click();
      await settle();
      const post = workerCalls().find((c) => c[1]?.method === 'POST')!;
      expect(post[0]).toBe(`${WORKER}/render`);
      expect(JSON.parse(post[1].body)).toMatchObject({ mode: 'word', width: 820 });
      expect(JSON.parse(post[1].body).html).toContain('Spring sale');
      expect($('.mht-one img.mjcp-img').getAttribute('src')).toBe('blob:test/render');
      expect($('.mht-one .mht-sum').textContent).toBe('Real Word · 1.2 s');
      // A render proves the worker is up: the rail says so.
      expect($('.mht-worker-text').textContent).toBe('Running · Word + Outlook');
      expect($('.mht-worker').title).toContain('4 Word instances');
      expect(($('.mht-worker a[download]') as HTMLElement).hidden).toBe(true);
    });

    test('worker not running: the rail says so, the preview offers the emulator, Check asks again', async () => {
      online = false;
      page = openHtmlTools(editor);
      await page.addFiles([file('a.html', EMAIL)]);
      await settle();
      name('Classic (Windows · Outlook)').click();
      await settle();
      expect($('.mht-one .mjcp-notice').textContent).toContain('isn’t running');
      expect($('.mht-worker-text').textContent).toBe('Not running');
      expect($('.mht-worker .mjcp-dot').classList.contains('is-off')).toBe(true);
      const asked = workerCalls().length;
      online = true;
      ($('.mht-worker [data-act="check"]') as HTMLButtonElement).click();
      await settle();
      expect(workerCalls().length).toBeGreaterThan(asked);
      expect($('.mht-worker-text').textContent).toBe('Running · Word + Outlook');
      // Back online: the real render is drawn again.
      expect($('.mht-one img.mjcp-img')).toBeTruthy();
      // "Use emulated" goes back to the model.
      online = false;
      name('Classic (Windows · Word)').click();
      await settle();
      ($('.mht-one .mjcp-notice button') as HTMLButtonElement).click();
      await settle();
      expect($('.mht-caption-name').textContent).toBe('Classic Outlook (emulated)');
    });

    describe('Outlook under Wine on the server', () => {
      let wine: 'ready' | 'setup' = 'ready';
      const wineCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]).startsWith('/api/outlook-render'));
      beforeEach(() => {
        wine = 'ready';
        resetWineStatus();
        const prev = fetchMock.getMockImplementation()!;
        fetchMock.mockImplementation(async (url: string, init?: any) => {
          if (!String(url).startsWith('/api/outlook-render')) return prev(url, init);
          if (String(url).endsWith('/status'))
            return {
              ok: true,
              json: async () =>
                wine === 'ready'
                  ? { app: 'mahmail-wine', online: true, engines: { word: true, outlook: true }, activeSlots: 1, busySlots: 0, maxSlots: 4, queueDepth: 0 }
                  : { app: 'mahmail-wine', online: false, reason: 'Office isn’t set up under Wine yet', engines: { word: false, outlook: false }, activeSlots: 0, maxSlots: 4 },
            };
          if (wine === 'setup') return { ok: false, status: 503, json: async () => ({ error: 'Office isn’t set up under Wine yet', setup: true }) };
          const headers: Record<string, string> = { 'X-Outlook-Mode': 'outlook', 'X-Outlook-Ms': '2100', 'X-Outlook-Slot': '1' };
          return { ok: true, blob: async () => new Blob(['png']), headers: { get: (h: string) => headers[h] || null } };
        });
      });

      test('its own entry; the server is asked only for its render; the rail shows the farm', async () => {
        page = openHtmlTools(editor);
        await page.addFiles([file('a.html', EMAIL)]);
        await settle();
        expect(name('Classic (Linux · Wine)').title).toContain('under Wine');
        expect($('.mht-wine .mht-worker-text').textContent).toBe('Not checked');
        expect(wineCalls()).toHaveLength(0);
        expect(workerCalls()).toHaveLength(0);

        name('Classic (Linux · Wine)').click();
        await settle();
        const post = wineCalls().find((c) => c[1]?.method === 'POST')!;
        expect(post[0]).toBe('/api/outlook-render');
        expect(JSON.parse(post[1].body)).toMatchObject({ mode: 'outlook', width: 820 });
        expect($('.mht-one img.mjcp-img').getAttribute('src')).toBe('blob:test/render');
        expect($('.mht-one .mht-sum').textContent).toBe('Real Outlook (Wine) · 2.1 s');
        expect($('.mht-wine .mht-worker-text').textContent).toBe('Ready · 1 of 4 running');
        // The Windows worker isn't involved.
        expect(workerCalls()).toHaveLength(0);
      });

      test('not set up: the rail says so and the preview offers the emulator (no worker download)', async () => {
        wine = 'setup';
        page = openHtmlTools(editor);
        await page.addFiles([file('a.html', EMAIL)]);
        await settle();
        name('Classic (Linux · Wine)').click();
        await settle();
        expect($('.mht-one .mjcp-notice').textContent).toContain('set up under Wine');
        expect($('.mht-one .mjcp-notice a[download]')).toBeNull();
        expect($('.mht-wine .mht-worker-text').textContent).toBe('Setup needed');
        expect($('.mht-wine .mjcp-dot').classList.contains('is-off')).toBe(true);
        wine = 'ready';
        ($('.mht-wine [data-act="check"]') as HTMLButtonElement).click();
        await settle();
        expect($('.mht-wine .mht-worker-text').textContent).toBe('Ready · 1 of 4 running');
        // Ready now: drawn again.
        expect($('.mht-one img.mjcp-img')).toBeTruthy();
      });
    });
  });
});
