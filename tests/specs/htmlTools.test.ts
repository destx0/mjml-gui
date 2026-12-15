import { DEFAULT_TOOLS, deltaText, inlineStyles, runTools, titleOf } from '../../src/htmlTools/tools';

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
    const run = runTools(EMAIL, { inline: true, unused: true, minify: true });
    expect(run.steps.map((s) => s.id)).toEqual(['inline', 'unused', 'minify']);
    expect(run.html).not.toContain('.unused');
    expect(run.html).not.toMatch(/\n\s+</);
    expect(run.html).toContain('#if($vip)VIP#end');
    expect(run.bytes).toBeLessThan(EMAIL.length);
    run.steps.forEach((s, i) => i && expect(s.before).toBe(run.steps[i - 1].after));
  });

  test('defaults: unused CSS and minify, no inlining', () => {
    const run = runTools(EMAIL, DEFAULT_TOOLS);
    expect(run.steps.map((s) => s.id)).toEqual(['unused', 'minify']);
    expect(run.html).toContain('<p style="font-size:14px">'); // .intro has no rule: dropped
    expect(run.html).toContain('color: #333');
  });

  test('labels', () => {
    expect(deltaText({ id: 'minify', before: 76000, after: 57800 })).toBe('−18 KB');
    expect(deltaText({ id: 'inline', before: 50000, after: 56800 })).toBe('+6.8 KB');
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
    expect(($$('.mht-foot .mht-btn').find((b) => b.textContent === 'Copy') as HTMLButtonElement).disabled).toBe(true);
    expect(page.output()).toBe('');
    page.close();
    expect($('.mht')).toBeNull();
  });

  test('add files: newest selected, non-HTML refused, tools applied to the output', async () => {
    page = openHtmlTools(editor);
    await flush();
    await page.addFiles([file('notes.txt', 'hi', 'text/plain')]);
    expect($('.mht-msg').textContent).toMatch(/Only/);
    await page.addFiles([file('a.html', EMAIL), file('b.htm', '<p>b</p>')]);
    await flush();
    const rows = $$('.mht-file');
    expect(rows.map((r) => r.title)).toEqual(['b.htm', 'a.html']);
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
    expect(JSON.parse(localStorage.getItem('mahmail.htmlTools')!).tools.inline).toBe(true);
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
    const count = $$('.mht-card').length;
    expect(count).toBe($$('.mht-client').length);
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
    const input = $('.mht-to input') as HTMLInputElement;
    expect(input).toBeTruthy();
    input.value = 'x@y.test';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ',' }));
    expect($$('.mht-chip').map((c) => c.textContent)).toEqual(['x@y.test']);
    const send = $$('.mht-btn').find((b) => b.textContent === 'Send') as HTMLButtonElement;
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
  });
});
