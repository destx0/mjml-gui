import { describe, expect, test } from 'vitest';
import { compileMahSource } from '../../src/mah/compile';

const build = (body: string, css = '', attrs = '', head = '') =>
  compileMahSource(`<head><title>x</title>${head}<style>${css}</style></head><body ${attrs}>${body}</body>`, { path: 'emails/a.mah', host: { readFile: () => undefined } });
/** The columns' widths, as inboxes other than Word get them. */
const widths = (html: string) => Array.from(html.matchAll(/<div[^>]*width:100%;max-width:(\d+(?:\.\d+)?)px[;"]/g)).map((m) => Number(m[1]));
const word = (html: string) => Array.from(html.matchAll(/<!--\[if mso\]><td width="(\d+)"/g)).map((m) => Number(m[1]));
const col = (t: string, attrs = '') => `<col${attrs}><p>${t}</p></col>`;

describe('fluid rows', () => {
  test.each([
    [3, 20], [3, 0], [4, 17], [6, 7], [7, 3],
  ])('%i columns in a box with %ipx at its sides fill it and never pass it', (n, side) => {
    const { html } = build(`<box style="padding:0 ${side}px"><row fluid gap="16px">${Array.from({ length: n }, (_, i) => col(`c${i}`)).join('')}</row></box>`);
    const all = widths(html);
    expect(all).toHaveLength(n);
    expect(all.every(Number.isInteger)).toBe(true);
    expect(all.reduce((a, b) => a + b, 0)).toBe(600 - 2 * side);
    expect(word(html)).toEqual(all);
    expect(html).not.toContain('padding-left:16px');
    // Yahoo drops box-sizing: what has the width has no padding.
    expect(html).not.toMatch(/max-width:\d+px;[^"]*padding/);
  });

  test('right to left: each column keeps its own direction, in Word too, and the gap is on the other side', () => {
    const { html } = build(`<row fluid dir="rtl" gap="16px">${col('a')}${col('b')}</row>`);
    expect(html).toMatch(/<!--\[if mso\]><table [^>]*dir="rtl"><tr>/);
    expect(html.match(/<div[^>]*dir="ltr"[^>]*max-width/g)).toHaveLength(2);
    expect(html.match(/<!--\[if mso\]><td [^>]*dir="ltr"/g)).toHaveLength(2);
    // (Beside the second column: where they wrap, both start at the left.)
    expect(html).toContain('<div class="mah-fr600-0" style="padding-right:16px">');
    expect(html).toContain('<div class="mah-fb600-0" style="padding-bottom:16px">');
    expect(html).not.toContain('padding-left:16px');
  });

  test('a column hidden on desktop takes no room there; one hidden on phones leaves no gap', () => {
    const desktop = build(`<row fluid gap="16px">${col('a')}${col('secret', ' hide-on="desktop"')}${col('b')}</row>`).html;
    expect(widths(desktop).filter((_w, i) => i !== 1)).toEqual([308, 292]);
    expect(word(desktop)).toEqual([308, 292]);
    expect(desktop).toMatch(/<div class="[^"]*mah-hd600[^"]*"[^>]*display:none/);
    // Shown on a phone, it is as wide as the others there; beside them where they don't stack.
    expect(build(`<row>${col('a')}${col('secret', ' hide-on="desktop"')}</row>`).html).toContain('.mah-hd600 { display: block !important;');
    expect(build(`<row no-stack>${col('a')}${col('secret', ' hide-on="desktop"')}</row>`).html).toContain('.mah-hdc600 { display: table-cell !important;');
    const phone = build(`<row fluid gap="16px">${col('a')}${col('b', ' hide-on="mobile"')}</row>`).html;
    expect(phone).toContain('padding-right:16px');
    expect(phone).not.toContain('padding-bottom:16px');
  });

  test('a column’s own padding stays, and the gap is beside it', () => {
    const own = build('<row fluid gap="16px"><col style="padding:4px 6px 8px 2px"><p>a</p></col><col><p>b</p></col></row>').html;
    expect(own).toContain('padding:4px 6px 8px 2px;padding-right:22px;padding-bottom:24px');
    expect(own).toMatch(/\.mah-fr600-6px \{ padding-right: 6px !important; \}/);
    expect(own).toMatch(/\.mah-fb600-8px \{ padding-bottom: 8px !important; \}/);
    const second = build('<row fluid gap="16px"><col><p>a</p></col><col style="padding:5px"><p>b</p></col></row>').html;
    expect(second).toContain('padding-right:16px');
    expect(second).toContain('padding:5px');
  });

  test('a column with a colour: the gap is around it, for Word a cell of its own', () => {
    const { html } = build('<row fluid gap="16px"><col style="background:#eee;padding:8px"><p>a</p></col><col><p>b</p></col></row>');
    expect(html).toContain('<div class="mah-fr600-0 mah-fb600-0" style="padding-right:16px;padding-bottom:16px"><div bgcolor="#eeeeee" style="background:#eee;padding:8px">');
    expect(html).toContain('<!--[if mso]></td><td width="16" style="width:16px;font-size:0;line-height:0">&nbsp;</td><![endif]-->');
  });

  test('a line break between the columns has no width, and the text keeps its size', () => {
    const { html } = build(`<box style="font-size:14px"><row fluid>${col('a')}<col style="font-size:1.5em"><p>b</p></col></row></box>`);
    expect(html).toContain('<td style="font-size:0"><!--[if mso]>');
    expect(html).toContain('max-width:300px;font-size:14px');
    expect(html).toContain('max-width:300px;font-size:21px');
    // Resized for phones somewhere above: nothing may stand between that and the text.
    const resized = build(`<box class="b"><row fluid>${col('a')}</row></box>`, '@media (max-width: 480px) { .b { font-size: 18px; } }').html;
    expect(resized).not.toMatch(/font-size:0|font-size:16px/);
  });
});

describe('buttons', () => {
  const look = 'style="background:#123456;color:#fff;padding:10px 20px;border-radius:6px"';
  test('a width in %: of its place, in Outlook’s drawn shape too', () => {
    const { html, diagnostics } = build(`<box style="padding:0 20px"><btn href="https://x" width="100%" ${look}>Hi $name</btn><row>${`<col width="50%"><btn href="https://x" width="50%" ${look}>Go</btn></col>`.repeat(2)}</row></box>`);
    expect(Array.from(html.matchAll(/v-text-anchor:middle;width:([^;]+);/g)).map((m) => m[1])).toEqual(['560px', '140px', '140px']);
    expect(html).toMatch(/width="100%"[^>]*class="mah-btn"/);
    expect(html).not.toContain('mah-share');
    expect(diagnostics).toEqual([]);
  });

  test('a label from data: outlook-width rounds it in Outlook and changes nothing elsewhere', () => {
    const plain = build(`<btn href="https://x" ${look}>Hi $name</btn>`);
    expect(plain.diagnostics.map((d) => d.message).join()).toContain('outlook-width');
    const { html, diagnostics } = build(`<btn href="https://x" outlook-width="220" ${look}>Hi $name</btn>`);
    expect(diagnostics).toEqual([]);
    expect(html).toContain('v-text-anchor:middle;width:220px;');
    expect(html).not.toMatch(/outlook-width|word-width/);
    expect(html).toContain('<a href="https://x" style="display:inline-block');
  });
});

describe('dark mode tags', () => {
  const metas = (html: string) => Array.from(html.matchAll(/<meta name="((?:supported-)?color-schemes?)" content="([^"]*)"/g)).map((m) => `${m[1]}=${m[2]}`);
  const both = (v: string) => [`color-scheme=${v}`, `supported-color-schemes=${v}`];
  test('said when the email has dark colours of its own', () => {
    const { html } = build('<p class="a">x</p>', '@media (prefers-color-scheme: dark) { .a { color: #fff; } }');
    expect(metas(html)).toEqual(both('light dark'));
    expect(html).toContain(':root { color-scheme: light dark; supported-color-schemes: light dark; }');
  });
  test('not said without them', () => {
    expect(metas(build('<p>x</p>').html)).toEqual([]);
    expect(metas(build('<p class="a">x</p>', '@media (prefers-color-scheme: dark) { .a { display: none; } }').html)).toEqual([]);
  });
  test('a picture for the dark brings dark colours along, each turned over; what is data stays', () => {
    const { html } = build('<box style="background:#fff;border:1px solid #eee"><img src="a.png" dark-src="b.png" alt="x"><p class="a" style="color:#222">x</p><p style="color:$c">y</p></box>');
    expect(metas(html)).toEqual(both('light dark'));
    expect(html).toMatch(/\.mah-k0 \{ background-color: #333333 !important; border-color: #3d3d3d !important; \}/);
    expect(html).toMatch(/<p class="[^"]*\bmah-k1" style="color:#222">/);
    expect(html).toContain('<p style="color:$c">y</p>');
    // Its own dark colours: nothing of ours.
    const own = build('<img src="a.png" dark-src="b.png" alt="x"><p class="a">x</p>', '.a { color: #222; } @media (prefers-color-scheme: dark) { .a { color: #fff; } }').html;
    expect(own).not.toContain('mah-k0');
    expect(build('<img src="a.png" dark-src="b.png" alt="x"><p style="color:#222">x</p>', '', '', '<meta name="color-scheme" content="light only">').html).not.toContain('mah-k0');
  });
  test('what the author wrote stands', () => {
    const css = '@media (prefers-color-scheme: dark) { .a { color: #fff; } }';
    expect(metas(build('<p class="a">x</p>', css, '', '<meta name="color-scheme" content="light only">').html)).toEqual(['color-scheme=light only']);
    expect(metas(build('<p class="a">x</p>', `:root { color-scheme: light only; } ${css}`).html)).toEqual(both('light only'));
    expect(build('<p class="a">x</p>', `:root { color-scheme: light only; } ${css}`).html).toContain('color-scheme: light only;');
  });
});
