/** QA round 3: what goes out (compiled HTML, exports, .eml). */
import { buildEml, encodeAddresses, encodeSubject } from '../../src/eml';
import { decodeWords, parseEml } from '../../src/emlParse';
import { cidRefs, cidSent, emailWithImages, resolveCidRefs, toCidImages } from '../../src/exportImages';
import { resolveAssets, setLibraryContext } from '../../src/library/context';
import { compileMahSource, registerSass } from '../../src/mah';
import { STARTER_BASIC, starterEmail } from '../../src/mah/editor/starter';
import { titleOf } from '../../src/htmlTools/toolsInfo';
import * as sass from 'sass';

registerSass(sass);

const build = (body: string, files: Record<string, string> = {}) =>
  compileMahSource(`<body width="600">${body}</body>`, { path: 'emails/T.mah', host: { readFile: (p) => files[p] } }).html;

/** What Outlook's parser keeps: a false condition skips to the first `<![endif]-->`, whichever it is. */
function outlookSees(html: string): string {
  return html
    .replace(/<!--\[if !mso\]><!-->[\s\S]*?<!\[endif\]-->/g, '')
    .replace(/<!--\[if [^\]]*\]>([\s\S]*?)<!\[endif\]-->/g, '$1');
}
/** Tags opened and closed in pairs, in order. */
function unbalanced(html: string): string[] {
  const stack: string[] = [];
  const bad: string[] = [];
  const body = html.slice(html.indexOf('<body')).replace(/<!--[\s\S]*?-->/g, '');
  for (const m of body.matchAll(/<(\/?)(table|tr|td|div|p|a|v:\w+|w:\w+|center)\b[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (!m[1]) stack.push(m[2]);
    else if (stack.pop() !== m[2]) bad.push(m[0]);
  }
  return [...bad, ...stack];
}

const BTN = '<btn href="https://x" width="200" style="background:#000;color:#fff;border-radius:8px;padding:10px;line-height:20px">Go</btn>';
const INSIDE: Record<string, string> = {
  'a rounded button': BTN,
  'a menu': '<menu><a href="https://a">A</a><a href="https://b">B</a></menu>',
  'a background picture': '<box style="background:#333 url(assets/bg.png);padding:20px"><p>Over</p></box>',
  'another hidden block': '<box hide-on="desktop"><p hide-on="desktop">Deep</p></box>',
  'a fluid row': '<row fluid gap="20px"><col width="200px"><p>a</p></col><col><p>b</p></col></row>',
  'raw conditionals': '<raw><!--[if mso]><b>x</b><![endif]--><!--[if !mso]><!--><i>y</i><!--<![endif]--></raw>',
};
INSIDE['all of them'] = Object.values(INSIDE).join('');

describe('hide-on="desktop" stays whole in Outlook', () => {
  const holders: Record<string, (inner: string) => string> = {
    box: (inner) => `<box hide-on="desktop">${inner}<p>Secret</p></box>`,
    row: (inner) => `<row hide-on="desktop"><col>${inner}</col><col><p>Secret</p></col></row>`,
    'box with its own background': (inner) => `<box hide-on="desktop" style="background:#111 url(assets/a.png);padding:8px;margin:0 0 24px">${inner}<p>Secret</p></box>`,
  };
  for (const [holder, wrap] of Object.entries(holders))
    test.each(Object.entries(INSIDE))(`${holder} with %s`, (_name, inner) => {
      const html = build(`<p>Before</p>${wrap(inner)}<p>After</p>`);
      const body = html.slice(html.indexOf('<body'));
      const hidden = /<!--\[if !mso\]><!-->([\s\S]*?)<!--<!\[endif\]-->/.exec(body)![1];
      expect(hidden).toContain('Secret');
      expect(hidden).not.toMatch(/\[endif\]|\[if /);
      expect(body.match(/<!--\[if !mso\]><!-->/g)).toHaveLength(1);
      expect(body.match(/<!--<!\[endif\]-->/g)).toHaveLength(1);
      const seen = outlookSees(html);
      expect(seen).not.toMatch(/Secret|roundrect|v:rect|endif/);
      expect(seen).toMatch(/<p[^>]*>Before<\/p>[\s\S]*<p[^>]*>After<\/p>/);
      expect(unbalanced(seen)).toEqual([]);
      // Everyone else still has all of it.
      expect(unbalanced(html)).toEqual([]);
    });

  test('a hidden button in a hidden row, and what is around stays Outlook’s', () => {
    const html = build(`${BTN}<box hide-on="desktop">${BTN}</box>${BTN}`);
    expect(html.match(/<v:roundrect/g)).toHaveLength(2);
    expect(unbalanced(outlookSees(html))).toEqual([]);
  });

  test('hidden by hand works the same; an Outlook-only opening is no hiding', () => {
    const byHand = build(`<!--[if !mso]><!-->${BTN}<!--<![endif]--><p>After</p>`);
    expect(byHand).not.toContain('v:roundrect');
    expect(unbalanced(outlookSees(byHand))).toEqual([]);
    expect(build(`<p>a</p>${BTN}<p>b</p>`)).toContain('v:roundrect');
    // Never closed: nothing is taken for hidden.
    expect(build(`<!--[if !mso]><!-->${BTN}`)).toContain('v:roundrect');
  });
});

test('a wider box is as wide in Outlook', () => {
  const ghosts = (body: string) => Array.from(build(body).matchAll(/<!--\[if mso\]><table role="presentation" align="center" width="([^"]+)"/g), (m) => m[1]);
  expect(ghosts('<p>a</p><box max-width="800"><p>b</p></box><box max-width="480"><p>c</p></box>')).toEqual(['600', '800', '480']);
  expect(ghosts('<box full-bleed><p>b</p></box>')).toEqual(['100%', '600']);
});

test('a blank project’s lists, tables, menus and loose text have the email’s type', () => {
  const src = starterEmail('T').replace('</body>', '  <ul><li>One</li></ul>\n  <table><tr><td>Cell</td></tr></table>\n  Loose\n</body>');
  const { html } = compileMahSource(src, { path: 'emails/T.mah', host: { readFile: (p) => (p === 'styles/basic.scss' ? STARTER_BASIC : undefined) } });
  const root = /<div\s+role="article"[^>]*\sstyle="([^"]*)"/.exec(html)![1];
  for (const decl of ['font-family:Arial, Helvetica, sans-serif', 'font-size:16px', 'line-height:24px', 'color:#1f2933']) expect(root).toContain(decl);
});

describe('pictures with a space in the name', () => {
  const FILES = ['assets/big hero.png', 'assets/logo.png'];
  const realFetch = global.fetch;
  beforeEach(() => {
    setLibraryContext({ assetUrl: (p) => (FILES.includes(p) ? `blob:${p}` : undefined) });
    (global as any).fetch = async () => ({ blob: async () => new Blob(['x'], { type: 'image/png' }) });
  });
  afterEach(() => {
    setLibraryContext({});
    (global as any).fetch = realFetch;
  });

  test('a background is the same part as the picture, however it is written', async () => {
    const html = build(`<box style="background-image:url('assets/big hero.png')"><img src="assets/big hero.png" alt=""></box>`);
    expect(html).toContain('url(assets/big%20hero.png)');
    const sent = await emailWithImages(html, undefined, 'clean');
    expect(sent.missing).toEqual([]);
    expect(sent.parts.map((p) => [p.cid, p.filename])).toEqual([['big-hero', 'big hero.png']]);
    expect(sent.html).toContain('url(cid:big-hero)');
    expect(sent.html).toContain('src="cid:big-hero"');
    expect(sent.html).not.toMatch(/assets\/|%20/);
  });

  test('cid:big hero finds its file and goes out with a name a Content-ID can have', async () => {
    const html = '<img src="cid:big hero"><td style="background:url(cid:big%20hero)"><img src="cid:logo"><img src="cid:$pic">';
    expect(cidRefs(html)).toEqual(['big hero', 'logo', '$pic']);
    expect(resolveCidRefs(html)).toEqual({ found: [{ cid: 'big hero', path: FILES[0] }, { cid: 'logo', path: FILES[1] }], missing: ['$pic'] });
    const sent = await emailWithImages(html, undefined, 'clean');
    expect(sent.html).toBe('<img src="cid:big-hero"><td style="background:url(cid:big-hero)"><img src="cid:logo"><img src="cid:$pic">');
    expect(sent.parts.map((p) => p.cid)).toEqual(['big-hero', 'logo']);
    expect([cidSent('cid:logo.png@mahmail'), cidSent('cid:a=20b.png@mahmail'), cidSent('cid:größe')]).toEqual(['logo.png@mahmail', 'a=20b.png@mahmail', 'gr-e']);
  });

  test('a lone % is no error', () => {
    const { html, images } = toCidImages('<img src="assets/50% off.png"><td style="background:url(assets/50%zz.png)">', 'clean');
    expect(images).toEqual(['assets/50% off.png', 'assets/50%zz.png']);
    expect(html).toBe('<img src="cid:50-off"><td style="background:url(cid:50-zz)">');
    expect(toCidImages('<img src="cid:big hero">', 'keep').html).toBe('<img src="cid:big hero">');
  });

  test('previews find it too', () => {
    expect(resolveAssets(`<td style="background:url(assets/big%20hero.png)"><p style="background:url('assets/big hero.png')">`)).toBe(
      `<td style="background:url(blob:assets/big hero.png)"><p style="background:url('blob:assets/big hero.png')">`,
    );
  });
});

describe('.eml headers', () => {
  const header = (eml: string, name: string) => new RegExp(`^${name}: ((?:.*)(?:\\r\\n[ \\t].*)*)`, 'm').exec(eml)![1];
  const words = (value: string) => value.match(/=\?[^?]+\?B\?[^?]*\?=/g) || [];

  test('long subjects fold: no word over 75, no line over 76, no letter cut', () => {
    const subject = `${'Grüße aus Köln 🎉 '.repeat(20)}Ende`;
    const eml = buildEml('<p>x</p>', { subject });
    const value = header(eml, 'Subject');
    expect(words(value).length).toBeGreaterThan(3);
    words(value).forEach((w) => {
      expect(w.length).toBeLessThanOrEqual(75);
      expect(decodeWords(w)).not.toContain('\ufffd');
    });
    `Subject: ${value}`.split('\r\n').forEach((line) => expect(line.length).toBeLessThanOrEqual(76));
    expect(parseEml(eml).subject).toBe(subject);
    expect(encodeSubject('Plain')).toBe('Plain');
    expect(decodeWords(encodeSubject('=?UTF-8?B?eA==?='))).toBe('=?UTF-8?B?eA==?=');
  });

  test('names are encoded, addresses aren’t', () => {
    const eml = buildEml('<p>x</p>', { from: '"Müller, Jürgen" <j@x.com>', to: 'Zoë <z@x.com>, plain@x.com, "Doe, Jo" <d@x.com>' });
    const head = eml.slice(0, eml.indexOf('\r\n\r\n'));
    // eslint-disable-next-line no-control-regex
    expect(head).toMatch(/^[\x00-\x7f]*$/);
    const back = parseEml(eml);
    expect(back.from).toEqual({ name: 'Müller, Jürgen', address: 'j@x.com' });
    expect(back.to).toEqual([{ name: 'Zoë', address: 'z@x.com' }, { name: '', address: 'plain@x.com' }, { name: 'Doe, Jo', address: 'd@x.com' }]);
    expect(encodeAddresses('Me <me@x.com>, b@x.com')).toBe('Me <me@x.com>, b@x.com');
    expect(parseEml(buildEml('x', { from: 'Müller, Hans <h@x.com>' })).from?.address).toBe('h@x.com');
    words(header(buildEml('x', { from: `${'Ü'.repeat(120)} <u@x.com>` }), 'From')).forEach((w) => expect(w.length).toBeLessThanOrEqual(75));
  });

  test('file names with accents', () => {
    const filename = `${'Übergrößenträger '.repeat(5)}.png`;
    const eml = buildEml('<img src="cid:a">', {}, new Date(0), [{ cid: 'a', filename, contentType: 'image/png', data: 'AAAA' }]);
    // eslint-disable-next-line no-control-regex
    expect(eml).toMatch(/^[\x00-\x7f]*$/);
    words(eml).forEach((w) => expect(w.length).toBeLessThanOrEqual(75));
    expect(eml).toContain("filename*=UTF-8''%C3%9Cbergr");
    const [part] = parseEml(eml).inline;
    expect(part.cid).toBe('a');
    expect(part.filename).toContain('Übergrößenträger');
  });
});

test('Studio’s subject reads as text', () => {
  expect(titleOf('<title>Tom &amp; Jerry&#39;s</title>', 'a.html')).toBe('Tom & Jerry\'s');
});
