/**
 * @vitest-environment node
 * What the X-ray measures, in a real browser: the emails here have known distances, colours and corners.
 * Without a browser on the computer it is skipped.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { rolldown } from 'rolldown';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { browsers, openHidden } = require('../../tools/xray-browser.js');

// @ts-ignore no types: a script of its own
import { makeEmail } from '../../tools/xray-bench/emails.mjs';
// @ts-ignore
import { score } from '../../tools/xray-bench/score.mjs';

const card = (over = '') => `<!doctype html><html><head><style>
.t{font-size:16px} @media(max-width:480px){.sp{height:12px!important}}
</style></head><body style="margin:0;font-family:Arial">
<table width="100%" cellpadding="0" cellspacing="0" bgcolor="#eef1f5"><tr><td style="padding:20px">
<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate"><tr><td style="background:#fff;border-radius:12px;padding:24px">
<p class="t" style="margin:0 0 10px;line-height:24px;color:#333">Review your <b style="color:#c00">plan</b></p>
<table width="100%" cellpadding="0" cellspacing="0"><tr><td class="sp" height="20" style="height:20px;font-size:0;line-height:0">&nbsp;</td></tr></table>
<div><div style="padding-top:6px"><a href="https://x.test" style="display:inline-block;background:#0a6;color:#fff;border-radius:8px;font:bold 16px/20px Arial;padding:12px 24px">Review plan</a></div></div>
${over}</td></tr></table></td></tr></table></body></html>`;

describe.skipIf(!browsers().some((b: string) => fs.existsSync(b)))('the X-ray', () => {
  let browser: any;
  let page: any;
  let server: http.Server;
  beforeAll(async () => {
    const entry = path.resolve('xray/main.ts');
    const bundle = await rolldown({ input: entry, plugins: [{ name: 'url', resolveId: (id) => (id.endsWith('?url') ? '\0url' : null), load: (id) => (id === '\0url' ? 'export default ""' : null) }], external: ['sass'] });
    const { output } = await bundle.generate({ format: 'esm', codeSplitting: false });
    await bundle.close();
    server = http.createServer((req, res) => {
      const js = req.url === '/main.js';
      res.writeHead(200, { 'Content-Type': js ? 'text/javascript' : 'text/html' });
      res.end(js ? output[0].code : '<!doctype html><style>.xray-host{position:absolute;left:0;top:0;visibility:hidden}</style><div id="picture"></div><script type="module" src="/main.js"></script>');
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    browser = await openHidden(`http://127.0.0.1:${(server.address() as any).port}/`);
    page = await browser.page();
  }, 40000);
  afterAll(async () => {
    await browser?.close();
    server?.close();
  });
  let n = 0;
  const ask = async (tool: string, source: string, args: any = {}, more: any = {}) => {
    const r = await page.run(`xray(${JSON.stringify({ tool, id: `t${++n}`, input: { kind: 'html', name: 'a.html', source }, args: { clients: ['width:600'], ...args }, ...more })})`);
    if (r.error) throw new Error(r.bug || r.error);
    return r;
  };

  test('a gap through wrappers, and what it is made of, per width', async () => {
    const { data, text } = await ask('gap', card(), { from: 'Review your', to: 'button', clients: ['width:600', 'width:375'] });
    expect(data.map((d: any) => d.gap)).toEqual([36, 28]);
    expect(data[0].parts.map((p: any) => [p.kind, p.px])).toEqual([['margin', 10], ['spacer', 20], ['padding', 6]]);
    expect(text).toContain('margin-bottom of <p> line 6');
  });

  test('from each thing to the two sides of the whole email, whatever it sits in', async () => {
    const { data, text } = await ask('xray', card(), { clients: ['width:600', 'width:375'] });
    for (const v of data) {
      const at = (kind: string) => v.items.find((i: any) => i.kind === kind);
      expect(at('box')).toMatchObject({ 'edge-left': 20, 'edge-right': 20 });
      expect(at('text')).toMatchObject({ 'edge-left': 44, 'edge-right': 44 });
      expect(at('button')['edge-left']).toBe(44);
    }
    expect(text).toContain("The email's edges are the screen's: 0 to 600");
    expect(text).toContain("edges left 44 · right 44");
    const made = await ask('inspect', card(), { item: 'Review your' });
    expect(made.text).toMatch(/to the email's edges: left 44 = 20 padding-left of <td>[^+|]* \+ 24 padding-left of <td>[^+|]* \| right 44 = 24 .* \+ 20 /);
    const pass = await ask('check', card(), { rules: [{ item: 'text', property: 'edge-left', equals: 44 }] });
    expect(pass.data.pass).toBe(true);
  });

  test('drawn once in a row, and never through the other column of a table', async () => {
    const cell = (w: string) => `<td style="padding:0"><p style="margin:0">${w}</p></td>`;
    const two = `<body style="margin:0;font-family:Arial"><div style="padding:0 30px"><p style="margin:0">One</p><p style="margin:0">Two</p><table width="100%" cellpadding="0" cellspacing="0"><tr>${cell('Left')}${cell('Right')}</tr></table></div></body>`;
    const { data } = await ask('scene', two);
    const shown = data.edges.map((e: any) => [data.items.find((i: any) => i.n === e.n).name, ...e.sides.filter((s: any) => !s.quiet).map((s: any) => `${s.side} ${s.px}`)]);
    expect(shown).toEqual([['One', 'left 30', 'right 30'], ['Two'], ['Left'], ['Right']]);
    // All of them are there to be pointed at.
    expect(data.edges.every((e: any) => e.sides.length === 2)).toBe(true);
  });

  test('a short heading under a button in the middle is not skipped', async () => {
    const body = (button: string) => `<body style="margin:0;font-family:Arial"><div style="padding:30px">${button}<h2 style="margin:24px 0 8px;font-size:20px;line-height:26px">Steps</h2><p style="margin:0">${'Read all of this. '.repeat(12)}</p></div></body>`;
    const link = `<a href="https://x.test" style="display:inline-block;background:#0a6;color:#fff;padding:12px 24px">Go</a>`;
    for (const button of [`<div style="text-align:center">${link}</div>`, `<table align="center" cellpadding="0" cellspacing="0" style="margin:0 auto"><tr><td bgcolor="#00aa66" style="padding:12px 24px"><a href="https://x.test" style="color:#fff">Go</a></td></tr></table>`]) {
      const { data } = await ask('xray', body(button));
      expect(data[0].items.map((i: any) => [i.kind, i['gap-below']])).toEqual([['button', 24], ['text', 8], ['text', null]]);
      expect((await ask('gap', body(button), { from: 'button', to: 'Steps' })).data[0]).toMatchObject({ gap: 24, axis: 'y' });
    }
  });

  test('what stands lower in the column beside it is not below it', async () => {
    const two = (a: string, b: string) => [
      `<table width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top">${a}</td><td valign="top">${b}</td></tr></table>`,
      `<div style="font-size:0"><div style="display:inline-block;width:260px;vertical-align:top;font-size:16px">${a}</div><div style="display:inline-block;width:260px;vertical-align:top;font-size:16px">${b}</div></div>`,
      `<table align="left" width="260" cellpadding="0" cellspacing="0"><tr><td>${a}</td></tr></table><table align="left" width="260" cellpadding="0" cellspacing="0"><tr><td>${b}</td></tr></table>`,
    ];
    for (const cols of two('<p style="margin:0">One</p>', '<p style="margin:0">Two</p><p style="margin:20px 0 0">Three</p>')) {
      const { data } = await ask('xray', `<body style="margin:0;font-family:Arial">${cols}</body>`);
      expect(data[0].items.map((i: any) => [i.name, i['gap-below']])).toEqual([['One', null], ['Two', 20], ['Three', null]]);
    }
  });

  test('an email in the middle of a wider screen: from its own sides', async () => {
    const mid = `<body style="margin:0;font-family:Arial"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table width="600" cellpadding="0" cellspacing="0"><tr><td style="padding:0 32px"><p style="margin:0">Hello there</p></td></tr><tr><td style="padding:0 24px"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Logo" width="100" height="40" style="display:block"></td></tr></table></td></tr></table></body>`;
    const { data, text } = await ask('xray', mid, { clients: ['width:820'] });
    expect(text).toContain("The email's edges: 110 to 710 (600 wide, in a screen of 820)");
    expect(data[0].items.map((i: any) => [i['edge-left'], i['edge-right']])).toEqual([[32, 32], [24, 476]]);
    // A fluid one has no narrower column: its sides are the screen's.
    const fluid = await ask('xray', card(), { clients: ['width:820'] });
    expect(fluid.data[0].items.find((i: any) => i.kind === 'text')).toMatchObject({ 'edge-left': 44, 'edge-right': 44 });
  });

  test('on a wide screen: the email 1440 wide', async () => {
    const wide = `<style>@media(min-width:1200px){.w{padding-left:90px!important}}</style><div class="w" style="padding-left:10px"><p style="margin:0">Hello there</p></div>`;
    const { data } = await ask('map', wide, { clients: ['width:1440', 'width:820'] });
    expect(data.map((d: any) => d.width)).toEqual([1440, 820]);
    await expect(ask('map', wide, { clients: ['gmail.huge'] })).rejects.toThrow('"widescreen"');
  });

  test('an empty line made by <br>, and a height someone set', async () => {
    const p = (t: string) => `<div style="font:16px/20px Arial">${t}</div>`;
    const br = await ask('gap', `${p('First words')}<br>${p('Second words')}`, { from: 'First', to: 'Second' });
    expect(br.data[0].parts).toEqual([{ kind: 'spacer', px: br.data[0].gap, what: 'line break <br> line 1' }]);
    const tall = await ask('gap', `<div style="height:80px">${p('First words')}</div>${p('Second words')}`, { from: 'First', to: 'Second' });
    expect(tall.data[0]).toMatchObject({ gap: 60, parts: [{ kind: 'space', what: 'free height in <div> line 1 (height 80px)' }] });
  });

  test('colours, fonts and corners of each thing', async () => {
    const { data } = await ask('xray', card());
    const [box, words, button] = data[0].items;
    expect(box).toMatchObject({ kind: 'box', background: '#FFFFFF', corners: '12', width: 560, left: 20 });
    expect(words).toMatchObject({ kind: 'text', 'font-size': 16, 'line-height': 24, color: '#333333', background: '#FFFFFF', 'gap-below': 36 });
    expect(button).toMatchObject({ kind: 'button', name: 'Review plan', background: '#00AA66', color: '#FFFFFF', corners: '8', 'font-weight': 700, height: 44, padding: '12 24', href: 'https://x.test' });
  });

  test('corners that are set but don’t show', async () => {
    const square = '<table width="100%" cellpadding="0" cellspacing="0" style="border-radius:12px;ROUND"><tr><td style="background:#123456;color:#fff;padding:16px">Hello card</td></tr></table>';
    const of = async (html: string) => (await ask('xray', html, { items: ['box'] })).data[0].items[0];
    expect((await of(square)).corners).toBe('0');
    expect((await ask('map', square)).text).toContain('corners set to 12 don\'t show');
    expect((await of(square.replace('ROUND', 'overflow:hidden'))).corners).toBe('12');
    expect((await of('<div style="background:#eee;border-radius:12px"><div style="background:#123;color:#fff">Top to edge</div><p style="margin:0;padding:20px">Below</p></div>')).corners).toBe('0 0 12 12');
    const bordered = (own: string, cell = '') => `<table cellspacing="0" style="border-collapse:${own}"><tr><td style="border:2px solid #f00;border-radius:8px;padding:12px;${cell}">Hi there you</td></tr></table>`;
    expect((await of(bordered('collapse'))).corners).toBe('0');
    expect((await of(bordered('separate', 'border-collapse:collapse'))).corners).toBe('8');
  });

  test('a cell around a link is the button, a coloured word is not', async () => {
    const { data } = await ask('find', '<table><tr><td bgcolor="#0044cc" style="border-radius:6px;padding:10px 20px"><a href="#a" style="color:#fff">Buy now</a></td></tr></table><p>Read <a href="#b" style="background:#ff0">this page</a> first</p>');
    expect(data[0].items.map((i: any) => [i.kind, i.name])).toEqual([['button', 'Buy now'], ['text', 'Read this page first']]);
    expect(data[0].items[0]).toMatchObject({ background: '#0044CC', corners: '6', href: '#a' });
  });

  test('hidden preview text and 1px pictures are not things', async () => {
    const { data } = await ask('find', '<div style="display:none">Secret</div><div style="max-height:0;overflow:hidden">Preview &#847;&zwnj;</div><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="1" height="1"><p>Seen</p>');
    expect(data[0].items.map((i: any) => i.name)).toEqual(['Seen']);
  });

  test('the odd one out', async () => {
    const buttons = [8, 8, 0, 8].map((r, i) => `<p style="margin:0 0 ${i === 1 ? 22 : 16}px"><a href="#" style="display:inline-block;padding:10px 20px;background:#06c;color:#fff;border-radius:${r}px">Go ${i}</a></p>`).join('');
    const { data } = await ask('find', buttons, { odd: true });
    expect(data[0].odd.join('\n')).toMatch(/Go 2.*corners 0, the other buttons have 8/);
    expect(data[0].odd.join('\n')).toMatch(/Go 1.*gap-below 22/);
  });

  test('rules pass and fail with the numbers', async () => {
    const rules = [
      { item: 'button', property: 'border-radius', equals: '8px' },
      { item: 'button', property: 'fill', equals: '#0a6' },
      { gap: ['Review your', 'button "Review plan"'], min: 30, max: 40 },
      { item: 'text', property: 'font-size', min: 18 },
    ];
    const { data, text } = await ask('check', card(), { rules, clients: ['width:600', 'width:375'] });
    expect(data.results.map((r: any) => r.pass)).toEqual([true, true, false, false]);
    expect(text).toContain('width:375: 28 = ');
    expect(text).toContain('everywhere: #2 has 16');
  });

  test('before and after an edit: what changed, nothing else', async () => {
    const before = { before: 'old', beforeInput: { kind: 'html', name: 'a.html', source: card() } };
    const { data } = await ask('compare', card().replace('margin:0 0 10px', 'margin:0 0 18px').replace('#0a6', '#c00'), {}, before);
    expect(data[0]).toMatchObject({ gone: [], new: [] });
    const all = Object.assign({}, ...data[0].changes);
    expect(all).toMatchObject({ 'gap-below': '36 → 44', background: '#00AA66 → #CC0000' });
    const same = await ask('compare', card(), {}, { before: 'old2', beforeInput: before.beforeInput });
    expect(same.text).toContain('No change in what is seen');
  });

  test('inspect names the rule that sets a value; Velocity gets its data', async () => {
    const vm = { input: { kind: 'vm', name: 'a.vm', source: '#set($x = 1)\n<style>.big{font-size:20px}</style>\n#foreach($p in $people)\n<p class="big">Hi $p.name</p>\n#end', data: { name: 'd.json', text: '{"people":[{"name":"Ana"},{"name":"Bo"}]}' } } };
    const { text } = await ask('inspect', '', { item: 'Hi Bo', properties: ['font-size'] }, vm);
    expect(text).toContain('font-size: 20');
    expect(text).toContain('.big line 2: font-size: 20px');
    await expect(ask('inspect', '', { item: 'text' }, vm)).rejects.toThrow(/2 things/);
  });

  test('a box and what is in it: the distance to each side', async () => {
    const { text } = await ask('gap', card(), { from: 1, to: 2 });
    expect(text).toContain('top 24');
  });

  test('pictures of several pages at once', async () => {
    const pages = await Promise.all([1, 2, 3].map(() => browser.page()));
    const shots: Buffer[] = await Promise.all(Array.from({ length: 5 }, () => pages).flat().map((p: any) => p.shot(200, 100)));
    expect(shots.every((png) => png.readUInt32BE(16) === 200)).toBe(true);
    await Promise.all(pages.map((p: any) => p.close()));
  });

  test('minify and format: Velocity as written, mistakes repaired', async () => {
    const code = '<style>.a{color:red}.b{color:blue}</style>\n<table>\n    <tr>\n        <td class="a">\n#if($x == 1)\n<a href="#">Go</a>\n#end\n        <b>Hi</b>></td>\n    </tr>\n</table>\n';
    const small = await ask('minify', code, { steps: ['brackets', 'unused', 'minify'] });
    expect(small.html).toContain('#if($x == 1)\n<a href="#">Go</a>\n#end');
    expect(small.html).not.toContain('>>');
    expect(small.html).not.toContain('.b');
    expect(small.html).not.toContain('    ');
    expect(small.after).toBeLessThan(small.before);
    expect(small.steps.map((s: any) => s.id)).toEqual(['brackets', 'unused', 'minify']);
    const laid = await ask('format', small.html);
    expect(laid.html).toMatch(/\n\s+<tr>/);
    expect(laid.html).toContain('#if($x == 1)');
  });

  const P = (inner: string, css = '') => `<style>body{margin:0;font-family:Arial}${css}</style>\n<div style="padding:20px;font-size:16px;line-height:24px;color:#333">${inner}</div>`;
  const p = (words: string, css = '') => `<p style="margin:0;${css}">${words}</p>`;
  const edit = (a: string, b: string) => ask('compare', P(b), {}, { before: `b${n}`, beforeInput: { kind: 'html', name: 'a.html', source: P(a) } });

  test('dark mode nobody knows is never passed off as dark', async () => {
    const rule = { item: 'text', property: 'color', equals: '#333333' };
    const dark = await ask('check', P(p('Words')), { dark: true, rules: [rule, { item: 'text', property: 'font-size', equals: 16 }] });
    expect(dark.data.pass).toBe(false);
    expect(dark.data.results.map((r: any) => [r.pass, r.fails.length])).toEqual([[false, 0], [true, 0]]);
    expect(dark.text).toContain('NOT KNOWN: 1 of 2');
    for (const [tool, args] of [['xray', {}], ['inspect', { item: 'Words' }], ['find', {}], ['map', {}]] as const) expect((await ask(tool, P(p('Words')), { dark: true, ...args })).text, tool).toContain('LIGHT: how it does dark mode is not known');
  });

  test('an edit one can see is never "no change"', async () => {
    const img = (src: string) => `<img src="${src}" alt="Logo" width="100" height="40" style="display:block">`;
    const link = (to: string) => p(`See <a href="${to}">this page</a> now`);
    const cases: [string, string, string, RegExp][] = [
      [img('https://x.invalid/a.png'), img('https://x.invalid/b.png'), 'src', /a\.png → .*b\.png/],
      [link('https://a.test/1'), link('https://a.test/2'), 'href', /\/1 → .*\/2/],
      [p('Words'), p('Words', 'font-style:italic'), 'font-style', /normal → italic/],
      [p('Words'), p('Words', 'text-decoration:underline'), 'text-decoration', /none → underline/],
      [p('Words'), p('Words', 'font-family:Georgia'), 'font-family', /Arial → Georgia/],
      [`<div style="background:#eee">${p('In')}</div>`, `<div style="background:#eee;box-shadow:0 2px 8px #000">${p('In')}</div>`, 'shadow', /none → /],
      [p('Big <span style="color:#00f">blue</span>'), p('Big <span style="color:#f00">blue</span>'), 'styles', /#0000FF.* → .*#FF0000/],
      [p('Alpha') + p('Beta') + p('Gamma'), p('Beta') + p('Alpha') + p('Gamma'), 'place', /first|after/],
    ];
    for (const [a, b, what, how] of cases) {
      const { data, text } = await edit(a, b);
      expect(Object.assign({}, ...data[0].changes)[what], what).toMatch(how);
      expect(text, what).not.toContain('No change');
    }
    expect((await edit(link('#a'), link('#a'))).text).toContain('No change in what is seen');
    // Something new above moves nothing.
    expect(JSON.stringify((await edit(p('Alpha') + p('Beta'), p('New') + p('Alpha') + p('Beta'))).data)).not.toContain('"place"');
  });

  test('small or pale words in the middle of a text count', async () => {
    const mixed = P(p('Hello big <span style="font-size:8px;color:#eee">tiny legal</span>'));
    const { data, text } = await ask('check', mixed, { rules: [{ item: 'text', property: 'font-size', min: 12 }, { item: 'text', property: 'contrast', min: 4.5 }] });
    expect(data.results.map((r: any) => r.pass)).toEqual([false, false]);
    expect(text).toContain('#1 "tiny legal" has 8');
    expect((await ask('find', mixed, { where: ['font-size < 12', 'contrast < 2'] })).data[0].items[0].here).toBe('tiny legal');
    // Of one stretch, not one from each.
    expect((await ask('find', mixed, { where: ['font-size < 12', 'color = #333'] })).data[0].items).toEqual([]);
    expect((await ask('map', mixed)).text).toContain('"tiny legal" shows at 8px');
  });

  test('see-through is as pale as it looks', async () => {
    const { data } = await ask('xray', P(`<div style="opacity:.5"><div style="background:#000">${p('Faint', 'color:#fff')}</div></div>${p('Pale', 'opacity:.2;color:#000')}${p('Half', 'color:rgba(0,0,0,.5)')}`));
    const of = (name: string) => data[0].items.find((i: any) => i.name === name);
    expect(of('Faint')).toMatchObject({ color: '#FFFFFF', background: '#808080' });
    expect(of('Pale')).toMatchObject({ color: '#CCCCCC', contrast: 1.6 });
    expect(of('Half').color).toBe('#808080');
  });

  test('what a box that is too small cuts off is not there, and it says so', async () => {
    const { data, text } = await ask('xray', P(`<div style="height:30px;overflow:hidden">${p('Row one')}${p('Row two')}${p('Row three')}</div>${p('After')}`));
    expect(data[0].items.map((i: any) => i.name)).toEqual(['Row one', 'After']);
    expect(data[0].items[0]['gap-below']).toBe(6);
    expect(text).toMatch(/Cut off by <div> line 2.*"Row two"/);
    const whole = await ask('xray', P(`<div style="overflow:hidden">${p('Row one')}<div style="visibility:hidden"><span style="visibility:visible">Seen</span></div></div>`));
    expect(whole.data[0].items.map((i: any) => i.name)).toEqual(['Row one', 'Seen']);
    expect(whole.text).not.toContain('Cut off');
  });

  test('the line of the rule itself', async () => {
    const source = '<html><head><style>\n/* p { color: red } */\nbody { margin:0 }\np { color:#111 !important }\n.x > b, p.x { color:#f00 }\n@media (max-width:700px) {\n  p { margin:0 0 9px }\n}\np { margin-top:3px }\n</style></head><body><p class="x" style="color:#00f">Words</p></body></html>';
    const { text } = await ask('inspect', source, { item: 'Words', properties: ['color', 'margin-bottom', 'margin-top'] });
    expect(text).toContain('p line 4: color');
    expect(text).toContain('p.x line 5: color');
    expect(text).toContain('p line 7: margin-bottom');
    expect(text).toContain('p line 9: margin-top');
    // What wins comes first.
    expect(text.indexOf('p line 4')).toBeLessThan(text.indexOf('style of <p>'));
  });

  test('a slip is an error, CSS is not', async () => {
    const source = P(p('Wide words', 'letter-spacing:2px;word-spacing:3px'));
    await expect(ask('find', source, { where: ['fontsize < 12'] })).rejects.toThrow('No property "fontsize"');
    await expect(ask('find', source, { where: ['font-size < big'] })).rejects.toThrow('needs a number');
    await expect(ask('find', source, { kind: 'link' })).rejects.toThrow('No kind');
    await expect(ask('check', source, { rules: [{ item: 'text', property: 'cornerz', equals: 1 }] })).rejects.toThrow('No property "cornerz"');
    expect((await ask('find', source, { where: ['letter-spacing > 1', 'word-spacing = 3px'] })).data[0].items).toHaveLength(1);
    expect((await ask('find', source, { where: ['alt missing'] })).data[0].items).toEqual([]);
    expect((await ask('inspect', source, { item: 'text Wide words' })).data[0].shown).toBe(true);
  });

  test('a value written another way is the same value', async () => {
    const button = P('<a href="#" style="display:inline-block;background:#0066cc;color:#fff;padding:12px 24px">Go</a>');
    const is = (property: string, equals: any) => ({ item: 'button', property, equals });
    const rules = [is('color', 'white'), is('background', 'rgb(0, 102, 204)'), is('background', '#06c'), is('padding', '12px 24px 12px 24px'), is('border', 0), { item: 'button', property: 'height', min: '40px' }];
    expect((await ask('check', button, { rules })).data.results.filter((r: any) => !r.pass)).toEqual([]);
    expect((await ask('check', button, { rules: [is('color', 'black'), is('padding', '12px 20px')] })).data.results.map((r: any) => r.pass)).toEqual([false, false]);
  });

  test('a rule for a box and what is in it', async () => {
    const box = P(`<div style="background:#eee;padding:16px 16px 30px">${p('Inside')}</div>`);
    const gap = ['box', 'Inside'];
    const { data, text } = await ask('check', box, { rules: [{ gap, side: 'top', equals: 16 }, { gap, equals: 16 }] });
    expect(data.results.map((r: any) => r.pass)).toEqual([true, false]);
    expect(text).toContain('bottom 30 = ');
  });

  test('Velocity that is broken, or has no value', async () => {
    const vm = (source: string, text: string) => ask('map', '', {}, { input: { kind: 'vm', name: 'a.vm', source, data: { name: 'd.json', text } } });
    expect((await vm('<p>a b</p>\n#if($x)<p>Open</p>', '{}')).text).toMatch(/Velocity, line 2: #if is never closed/);
    expect((await vm('<p>Hi $name $who.first</p>', '{"name":"Ann"}')).text).toMatch(/Velocity code shows in the email: \$who\.first\. The data has no value/);
    expect((await vm('<p>Hi $name</p>', '{"name":"Ann"}')).text).not.toContain('Velocity');
    await expect(vm('<p>Hi $name</p>', '[1]')).rejects.toThrow('object of values');
  });

  test('the room under a picture in a line, and no words called empty', async () => {
    const img = '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="A" width="200" height="50">';
    const { data } = await ask('gap', P(`${img}${p('Under', 'margin-top:16px')}`), { from: 'A', to: 'Under' });
    expect(data[0].parts.map((x: any) => x.what).join()).toContain('display: block takes it away');
    expect(data[0].parts.some((x: any) => x.kind === 'unknown')).toBe(false);
    const cols = P(`<table width="100%"><tr><td width="50%">${p('Cheap and good <b>now</b>')}<a href="#" style="display:inline-block;background:#06c;color:#fff;padding:10px 20px">Pick</a></td><td valign="top">${p('Plan B')}</td></tr></table>`);
    expect(JSON.stringify((await ask('gap', cols, { from: 'button', to: 'Plan B' })).data)).not.toContain('empty <b>');
  });

  test('a picture of it', async () => {
    const { picture } = await ask('xray', card(), { layers: ['real'] });
    const png: Buffer = await page.shot(picture.width, picture.height);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(picture.width).toBeLessThanOrEqual(1700);
  });

  test('an email a phone shrinks is measured in its own px, whatever hidden words it begins with', async () => {
    const small = `<body style="margin:0;font-family:Arial"><div style="display:none">Preview words nobody sees</div><div style="zoom:0.6"><div style="border:2px solid #888888;border-radius:10px;padding:20px"><p style="margin:0;font-size:16px;line-height:24px">Hello there</p></div></div></body>`;
    const { data } = await ask('xray', small);
    expect(data[0].scale).toBeCloseTo(0.6);
    const [box, words] = data[0].items;
    expect(box).toMatchObject({ corners: '10', border: '2 solid #888888', 'border-width': 2 });
    expect(words).toMatchObject({ 'font-size': 16, 'line-height': 24 });
  });

  test('a button at the right and words at the left of the next row: the gap is down, not across', async () => {
    const rows = `<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="right" style="padding-bottom:10px"><a href="https://x.test" style="display:inline-block;background:#0a6;color:#fff;font:16px/20px Arial;padding:10px 20px">Go</a></td></tr><tr><td><table cellpadding="0" cellspacing="0"><tr><td><p style="margin:0">Left</p></td></tr></table></td></tr></table>`;
    const { data } = await ask('gap', rows, { from: 'button', to: 'Left' });
    expect(data[0].axis).toBe('y');
  });

  test('of margins that meet the one that counts is named, and of an empty row the cell that makes it', async () => {
    const { data } = await ask('gap', `<p style="margin:0 0 8px">One</p>\n<p style="margin:20px 0 0">Two</p>`, { from: 'One', to: 'Two' });
    expect(data[0].parts).toEqual([{ kind: 'margin', px: 20, what: 'margin-top of <p> line 2' }]);
    const row = await ask('gap', `<table cellpadding="0" cellspacing="0"><tr><td>One</td></tr>\n<tr>\n<td height="30"></td></tr><tr><td>Two</td></tr></table>`, { from: 'One', to: 'Two' });
    expect(row.data[0].parts).toMatchObject([{ kind: 'spacer', px: 30, what: 'empty <td> line 3' }]);
  });

  test('the rule that wins is named first', async () => {
    const source = `<style>\n.a { color: #ff0000 }\ntd .a { color: #008000 }\n.a { color: #0000ff }\n</style><table><tr><td><p class="a">Words</p></td></tr></table>`;
    const { text } = await ask('inspect', source, { item: 'Words', properties: ['color'] });
    expect(text).toMatch(/color: #008000\n\s+td \.a line 3: [^\n]*\n\s+\.a line 4: [^\n]*\n\s+\.a line 2: /);
  });

  test('a card that holds only a button is not the button', async () => {
    const { data } = await ask('xray', `<div style="padding:30px"><div style="background:#FFF7E6;border:2px solid #888888;padding:20px"><a href="https://x.test" style="display:inline-block;background:#6D28D9;color:#fff;font:16px/20px Arial;padding:10px 20px">Go on</a></div></div>`);
    expect(data[0].items.map((i: any) => [i.kind, i.background])).toEqual([['box', '#FFF7E6'], ['button', '#6D28D9']]);
  });

  test('ten buttons that say the same: taking one away changes no other', async () => {
    const offer = (n: number) => `<p style="margin:0">Offer ${n}</p><a href="https://x.test/${n}" style="display:inline-block;background:#0a6;color:#fff;padding:10px 20px">Learn more</a>`;
    const all = [1, 2, 3, 4, 5, 6].map(offer);
    const before = { kind: 'html', name: 'a.html', source: all.join('') };
    const { data } = await ask('compare', all.filter((_, i) => i !== 1).join(''), {}, { before: 'ten-before', beforeInput: before });
    expect(data[0].gone).toEqual(['Offer 2', 'Learn more']);
    expect(data[0].changes.filter((c: any) => c.href || c.place)).toEqual([]);
  });

  test('a link in the middle of a text can be checked, and many warnings don’t hide a rare one', async () => {
    const link = await ask('check', `<p>See <a href="https://x.test/a">the terms</a> first</p>`, { rules: [{ item: 'text', property: 'href', equals: 'https://x.test/a' }] });
    expect(link.data.pass).toBe(true);
    const gif = '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="40" height="40" style="display:block">';
    const { text, data } = await ask('map', `${gif.repeat(40)}<p style="font-size:7px">Small print</p>`);
    expect(data[0].warnings.filter((w: string) => w.includes('no alt text')).length).toBe(40);
    expect(text).toContain('hard to read');
    expect(text).toMatch(/no alt text\. The same with 39 more: #2-#40/);
  });

  test('the map of a very long email says how to go on', async () => {
    const long = `<table>${Array.from({ length: 300 }, (_, i) => `<tr><td>${'abc'.replace(/./g, (c) => `<p>Paragraph number ${i}${c} of a very long email</p>`)}</td></tr>`).join('')}</table>`;
    const first = await ask('map', long);
    const next = /"section": "(S\d+)" goes on/.exec(first.text)![1];
    expect((await ask('map', long, { section: next })).text).toContain(`  ${next} "`);
  }, 30000);

  test('long emails with known answers: every one is right (tools/xray-bench)', async () => {
    const inputs = new Map<string, any>();
    const one = async (tool: string, { input, before, clients = ['width:820'], ...args }: any): Promise<any> => {
      const id = `bench-${inputs.size}-${input.source.length}`;
      const key = [...inputs].find(([, v]) => v === input)?.[0] ?? id;
      inputs.set(key, input);
      const r = await page.run(`xray(${JSON.stringify({ tool: tool.replace('email_', ''), id: key, input, args: { clients, ...args }, ...(before ? { before, beforeInput: inputs.get(before) } : {}) })})`);
      return { ...r, id: key };
    };
    const asks = async (tool: string, args: any) => {
      if (tool !== 'email_batch') return one(tool, args);
      const { calls, ...shared } = args;
      const results = [];
      for (const { tool: t, ...own } of calls) results.push(await one(t, { ...shared, ...own }));
      return { results };
    };
    const images = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`pic${i + 1}.gif`, `data:image/gif;base64,R0lGODlhAQABAAAAACw${'='.repeat(1)}#${i}`]));
    const put = (_name: string, e: any) => ({ input: { kind: e.data ? 'vm' : 'html', name: 'a', source: e.source, images, ...(e.data ? { data: { name: 'a.json', text: JSON.stringify(e.data) } } : {}) } });
    const report = await score({ ask: asks, put, make: makeEmail, sizes: [[5, false], [6, true]], seed: 1, quick: true, views: [['width:820', 0, 'plain'], ['width:375', 1, 'plain']] });
    expect(report.misses).toEqual([]);
    expect(report.total.asked).toBeGreaterThan(2000);
  }, 60000);
});
