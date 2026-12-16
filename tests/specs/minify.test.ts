import { parseRoute, routePath } from '../../src/workspace/router';
import { openMinify } from '../../src/htmlTools/minify';
import { resetMemoryFiles } from '../../src/htmlTools/store';
import { fixCharacters, DEFAULT_CHARS, runTools, DEFAULT_TOOLS, TOOLS } from '../../src/htmlTools/tools';
import type { CharOptionId } from '../../src/htmlTools/tools';
import { EXAMPLE_EMAIL } from '../../src/htmlTools/example';
import { lexVelocity } from '../../src/templating/velocity';
import { removeUnusedCss } from '../../src/production';

const EMAIL = `<!doctype html>
<html lang="en">
  <head>
    <title>Spring sale</title>
    <style>
      p { color: #333; margin: 0 0 16px; }
      .unused { color: red; }
    </style>
  </head>
  <body>
    <p style="font-size:14px">Hello “friend” #if($vip)VIP#end</p>
  </body>
</html>
`;

const mockMounted: any[] = [];
vi.mock('../../src/workspace/ui/diffView', () => ({
  readDiffStyle: () => 'split',
  storeDiffStyle: vi.fn(),
  mountPierreDiff: vi.fn((host: HTMLElement, input: any) => {
    const handle = { input, setDiffStyle: vi.fn(), cleanUp: vi.fn() };
    mockMounted.push(handle);
    host.textContent = 'diff';
    return handle;
  }),
  mountPierreEditor: vi.fn((host: HTMLElement, input: any) => {
    const handle = { input, focus: vi.fn(), cleanUp: vi.fn(), ready: Promise.resolve(true) };
    mockEditors.push(handle);
    host.textContent = input.contents;
    return handle;
  }),
}));
const mockEditors: any[] = [];

describe('Minify page', () => {
  const editor = {} as any;
  const file = (name: string, html: string) =>
    ({ name, type: 'text/html', text: () => Promise.resolve(html) }) as unknown as File;
  // A frame and a tick: the diff mounts after the Processing screen has painted.
  const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  const flush = async () => {
    await frame();
    await frame();
  };
  const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
  const $$ = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel));
  let page: any;

  beforeEach(() => {
    localStorage.clear();
    resetMemoryFiles();
    mockMounted.length = 0;
  });
  afterEach(() => {
    page?.close();
    page = null;
  });

  test('/minify round-trips', () => {
    expect(parseRoute('/minify')).toEqual({ view: 'minify' });
    expect(routePath({ view: 'minify' })).toBe('/minify');
  });

  test('empty until a file is added; the size header and diff show what the tools saved', async () => {
    page = openMinify(editor);
    await flush();
    expect($('.mhm .mht-empty')).toBeTruthy();
    expect($('.mhm-head').dataset.empty).toBe('');
    expect($('.mhm-top .mht-icon[aria-label="Close"]')).toBeTruthy();
    await page.addFiles([file('sale.html', EMAIL)]);
    await flush();
    await flush();
    expect($('.mhm-head').dataset.empty).toBeUndefined();
    expect($('.mhm-top .mht-doc').textContent).toBe('sale.html');
    expect($('.mhm-saved').textContent).toMatch(/^−\d+ B · \d+% smaller$/);
    // Tabs: All changes, then each tool that's on (the checker's defaults).
    expect($$('.mhm-tab').map((t) => t.dataset.scope)).toEqual(['all', 'chars', 'widows', 'unused', 'minify']);
    // Bar: what's left, then a segment for each tool that saved bytes.
    expect(
      $$('.mhm-bar i')
        .filter((i) => i.dataset.tool)
        .map((i) => i.dataset.tool),
    ).toEqual(expect.arrayContaining(['unused', 'minify']));
    // All changes: the file next to the output, side by side.
    const last = mockMounted[mockMounted.length - 1].input;
    expect(last.before).toBe(EMAIL);
    expect(last.after).toBe(page.output());
    expect(last.diffStyle).toBe('split');
    expect(last.options.overflow).toBe('wrap');
  });

  test('a tool tab compares just before that tool with just after it', async () => {
    page = openMinify(editor);
    await page.addFiles([file('sale.html', EMAIL)]);
    await flush();
    ($$('.mhm-tab').find((t) => t.dataset.scope === 'unused') as HTMLElement).click();
    await flush();
    const { before, after } = mockMounted[mockMounted.length - 1].input;
    expect(before).toContain('.unused');
    expect(after).not.toContain('.unused');
    expect(after).toContain('\n'); // not minified yet: minify comes after
    expect($('.mhm-tab[aria-selected="true"]').dataset.scope).toBe('unused');
    // Turning that tool off goes back to All changes.
    ($$('.mht-tool').find((b) => b.dataset.tool === 'unused') as HTMLElement).click();
    expect($('.mhm-tab[aria-selected="true"]').dataset.scope).toBe('all');
    // Turning a tool on shows its step, and the switch is shared with the checker.
    ($$('.mht-tool').find((b) => b.dataset.tool === 'inline') as HTMLElement).click();
    expect($('.mhm-tab[aria-selected="true"]').dataset.scope).toBe('inline');
    expect(JSON.parse(localStorage.getItem('mahmail.htmlTools')!).tools).toEqual({ unused: false, inline: true });
  });

  test('no tools on: says so instead of an empty diff', async () => {
    localStorage.setItem(
      'mahmail.htmlTools',
      JSON.stringify({ v: 2, tools: { chars: false, widows: false, unused: false, minify: false } }),
    );
    page = openMinify(editor);
    await page.addFiles([file('sale.html', EMAIL)]);
    await flush();
    expect($('.mhm-note').textContent).toMatch(/Turn on a tool/);
    expect($$('.mhm-tab').map((t) => t.dataset.scope)).toEqual(['all']);
  });

  test('text typed or pasted in becomes a new file', async () => {
    page = openMinify(editor);
    await flush();
    // The empty page is the paste box; Minify waits for some text.
    const box = $('.mhm-compose .mhm-paste') as HTMLTextAreaElement;
    const go = $('.mhm-compose .mhm-go') as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    box.value = '<p>Hi "you"</p>';
    box.dispatchEvent(new Event('input'));
    expect(go.disabled).toBe(false);
    go.click();
    await flush();
    await flush();
    expect($('.mhm-top .mht-doc').textContent).toBe('Pasted text.html');
    expect($('.mhm-compose').hidden).toBe(true);
    // New from text opens it again over the file; Esc goes back.
    $('.mhm .mht-files .mht-icon[aria-label="New from text"]').click();
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe('');
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect($('.mhm-compose').hidden).toBe(true);
    expect($$('.mht-file')).toHaveLength(1);
    // A paste outside any field: its text, named apart; Velocity-only text is a .vm.
    const ev = new Event('paste', { bubbles: true }) as any;
    ev.clipboardData = { getData: () => '#if($vip)Hi “VIP”#end' };
    document.body.dispatchEvent(ev);
    await flush();
    await flush();
    expect($('.mhm-top .mht-doc').textContent).toBe('Pasted text.vm');
    expect(page.output()).toContain('#if($vip)');
    await page.addText(EMAIL);
    await flush();
    expect($('.mhm-top .mht-doc').textContent).toBe('Spring sale.html');
    expect($$('.mht-file')).toHaveLength(3);
  });

  test('a big file shows Processing, then its diff', async () => {
    page = openMinify(editor);
    await flush();
    const big = EMAIL.replace('</body>', `${'<p style="font-size:14px">Hello “friend”</p>\n'.repeat(1500)}</body>`);
    const added = page.addText(big);
    await added;
    expect($('.mhm-busy').textContent).toContain('Processing Spring sale.html');
    await flush();
    await flush();
    expect($('.mhm-busy')).toBeNull();
    expect(page.output()).toContain('&ldquo;friend&rdquo;');
    expect($('.mhm-head').dataset.empty).toBeUndefined();
  });

  test('Remove all asks once in place, then empties the list', async () => {
    page = openMinify(editor);
    await page.addFiles([file('a.html', '<p>a</p>'), file('b.html', '<p>b</p>')]);
    await flush();
    const clear = $('.mhm .mht-clear') as HTMLButtonElement;
    expect(clear.hidden).toBe(false);
    clear.click();
    expect(clear.dataset.armed).toBe('');
    expect($$('.mht-file')).toHaveLength(2);
    clear.click();
    await flush();
    expect($$('.mht-file')).toHaveLength(0);
    expect(clear.hidden).toBe(true);
    expect($('.mht-msg').textContent).toBe('2 files removed');
    expect($('.mhm .mht-empty')).toBeTruthy();
  });

  test('Fix characters settings: open under its row, saved, shown as the Fix characters step, reset', async () => {
    page = openMinify(editor);
    await page.addFiles([file('sale.html', EMAIL)]);
    await flush();
    const panel = $('.mhm-chars');
    expect(panel.hidden).toBe(false);
    expect($$('.mhm-group').map((g) => g.firstChild!.textContent)).toEqual([
      'Typography',
      'Against errors',
      'Line breaks',
      'Encoding',
    ]);
    const reset = $('.mhm-reset');
    expect(reset.hidden).toBe(true);
    const opt = (id: string) => $(`.mhm-opt[data-opt="${id}"]`);
    // Except non-Latin is idle until encoding is on; turning encoding off idles it.
    expect(opt('exceptNonLatin').dataset.idle).toBeUndefined();
    opt('encode').click();
    await flush();
    expect(opt('encode').getAttribute('aria-checked')).toBe('false');
    expect(opt('exceptNonLatin').dataset.idle).toBe('');
    expect($('.mhm-tab[aria-selected="true"]').dataset.scope).toBe('chars');
    expect(page.output()).toContain('“friend”');
    expect(JSON.parse(localStorage.getItem('mahmail.htmlTools')!).chars).toEqual({ encode: false });
    expect(reset.hidden).toBe(false);
    reset.click();
    expect(opt('encode').getAttribute('aria-checked')).toBe('true');
    expect(page.output()).not.toContain('“');
    // The disclosure folds it away, and remembers.
    ($('.mhm-more') as HTMLElement).click();
    expect(panel.hidden).toBe(true);
    expect(localStorage.getItem('mahmail.minify.charsOpen')).toBe('0');
  });

  test('Edit input: the email edits in place, output and sizes follow, Revert puts it back', async () => {
    mockEditors.length = 0;
    page = openMinify(editor);
    await page.addFiles([file('sale.html', EMAIL)]);
    await flush();
    const input = $('.mhm-input');
    expect(input.hidden).toBe(true);
    ($('.mhm-edit') as HTMLElement).click();
    await flush();
    expect(input.hidden).toBe(false);
    expect($('.mhm-edit').getAttribute('aria-pressed')).toBe('true');
    expect(($('.mhm-top .mht-seg') as HTMLElement).hidden).toBe(true);
    const ed = mockEditors[mockEditors.length - 1];
    expect(ed.input.contents).toBe(EMAIL);
    expect(mockMounted[mockMounted.length - 1].input.diffStyle).toBe('unified');
    expect(($('.mhm-input .mhm-reset') as HTMLElement).hidden).toBe(true);
    // Type: the output follows once typing pauses.
    ed.input.onChange(EMAIL.replace('Hello', 'Goodbye...'));
    await new Promise((r) => setTimeout(r, 320));
    expect(page.output()).toContain('Goodbye&hellip;');
    expect(mockMounted[mockMounted.length - 1].input.before).toContain('Goodbye...');
    expect(($('.mhm-input .mhm-reset') as HTMLElement).hidden).toBe(false);
    // Esc in the editor is the editor's, not the page's.
    $('.mhm-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect($('.mhm')).toBeTruthy();
    ($('.mhm-input .mhm-reset') as HTMLElement).click();
    expect(page.output()).not.toContain('Goodbye');
    expect(mockEditors[mockEditors.length - 1].input.contents).toBe(EMAIL);
    expect(localStorage.getItem('mahmail.minify.edit')).toBe('1');
  });

  test('Esc closes the page', async () => {
    const onClose = vi.fn();
    page = openMinify(editor, onClose);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalled();
    expect($('.mhm')).toBeNull();
  });
});

describe('Fix characters settings', () => {
  const run = (html: string, o: Record<string, boolean> = {}) => fixCharacters(html, { ...DEFAULT_CHARS, ...o });

  test('defaults: curly quotes, dashes, ellipsis, all encoded', () => {
    expect(run('<p>"Hi" it\'s 1-5...</p>')).toBe('<p>&ldquo;Hi&rdquo; it&rsquo;s 1&ndash;5&hellip;</p>');
  });

  test('each typography switch turns its own fix off', () => {
    expect(run('<p>"Hi"</p>', { apostrophes: false })).toBe('<p>&quot;Hi&quot;</p>');
    expect(run('<p>1-5</p>', { dashes: false })).toBe('<p>1-5</p>');
    expect(run('<p>wait...</p>', { ellipsis: false })).toBe('<p>wait...</p>');
  });

  test('encoding off keeps characters as written; except non-Latin keeps other scripts only', () => {
    expect(run('<p>Café — Привет</p>', { encode: false })).toBe('<p>Café — Привет</p>');
    const out = run('<p>Café — Привет</p>', { exceptNonLatin: true });
    expect(out).toContain('Привет');
    expect(out).toContain('Caf&eacute;');
    expect(out).not.toContain('—');
  });

  test('line breaks inside text: replaced with <br> (or <br/>), or removed', () => {
    expect(run('<p>one\ntwo</p>', { replaceLineBreaks: true })).toMatch(/one<br>\s*two/);
    expect(run('<p>one\ntwo</p>', { replaceLineBreaks: true, xhtml: true })).toMatch(/one<br\/>\s*two/);
    expect(run('<p>one\ntwo</p>', { removeLineBreaks: true, replaceLineBreaks: true })).toBe('<p>one two</p>');
  });

  test('Velocity is left as written whatever the settings', () => {
    const vm = '<p>#if($a > 1)"x"...#end</p>';
    expect(run(vm, { encode: false, replaceLineBreaks: true, missingSpaces: true })).toContain('#if($a > 1)');
  });
});

describe('the example email', () => {
  const code = (s: string) =>
    lexVelocity(s)
      .filter((t: any) => t.kind !== 'text')
      .map((t: any) => s.slice(t.start, t.end).trim());
  const ALL_OFF = { chars: false, widows: false, inline: false, unused: false, minify: false };

  test('every tool has something to change in it', () => {
    for (const t of TOOLS) {
      const r = runTools(EXAMPLE_EMAIL, { ...ALL_OFF, [t.id]: true });
      expect([t.id, r.html !== EXAMPLE_EMAIL]).toEqual([t.id, true]);
    }
  });

  test('every Fix characters setting changes something too', () => {
    const base = runTools(EXAMPLE_EMAIL, { ...ALL_OFF, chars: true }).html;
    for (const id of Object.keys(DEFAULT_CHARS) as CharOptionId[]) {
      const o = { ...DEFAULT_CHARS, [id]: !DEFAULT_CHARS[id] };
      // Use XHTML only shows once <br> are written.
      if (id === 'xhtml') o.replaceLineBreaks = true;
      const out = runTools(EXAMPLE_EMAIL, { ...ALL_OFF, chars: true }, o).html;
      expect([id, out !== base]).toEqual([id, true]);
    }
  });

  test('Velocity and Marketo code comes out as written, whatever is switched on', () => {
    const want = code(EXAMPLE_EMAIL);
    expect(want.length).toBeGreaterThan(8);
    const runs: [string, any, any][] = [['defaults', DEFAULT_TOOLS, DEFAULT_CHARS]];
    TOOLS.forEach((t: any) => runs.push([t.id, { ...ALL_OFF, [t.id]: true }, DEFAULT_CHARS]));
    (Object.keys(DEFAULT_CHARS) as CharOptionId[]).forEach((id) =>
      runs.push([`chars.${id}`, { ...ALL_OFF, chars: true }, { ...DEFAULT_CHARS, [id]: !DEFAULT_CHARS[id] }]),
    );
    runs.push([
      'everything',
      { chars: true, widows: true, inline: true, unused: true, minify: true },
      Object.fromEntries(Object.keys(DEFAULT_CHARS).map((k) => [k, true])),
    ]);
    for (const [name, tools, chars] of runs)
      expect([name, code(runTools(EXAMPLE_EMAIL, tools, chars).html)]).toEqual([name, want]);
  });

  test('Remove unused CSS keeps an HTML comment holding Velocity (it still runs), drops the others', () => {
    const out = removeUnusedCss(EXAMPLE_EMAIL).html;
    expect(out).toContain('<!-- #set($utm = "utm_source=email&utm_campaign=spring-statement") -->');
    expect(out).not.toContain('Preheader: the line');
    expect(out).toContain('<!--[if mso]>');
    expect(out).not.toContain('.legacy-banner');
  });

  test('defaults: smaller, and no tool that grows a compiled email', () => {
    expect(DEFAULT_TOOLS).toEqual({ chars: true, widows: true, inline: false, unused: true, minify: true });
    const r = runTools(EXAMPLE_EMAIL, DEFAULT_TOOLS);
    expect(r.bytes).toBeLessThan(EXAMPLE_EMAIL.length * 0.85);
    expect(r.html).toContain('ready to&nbsp;read</h1>');
  });
});

test('Fix characters keeps the indentation of template lines', () => {
  const src = '<p>\n  #if($a)\n    Hi "you"...\n  #else\n    Hi\n  #end\n</p>';
  expect(fixCharacters(src)).toBe('<p>\n  #if($a)\n    Hi &ldquo;you&rdquo;&hellip;\n  #else\n    Hi\n  #end\n</p>');
});
