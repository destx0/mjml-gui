/** @vitest-environment happy-dom */
import { compileMahSource } from '../../src/mah';
import { minifyHtml, wrapLines } from '../../src/production';

const build = (body: string, css = '') =>
  compileMahSource(`<head><title>T</title>${css ? `<style>${css}</style>` : ''}</head><body width="600" stack-at="600px">${body}</body>`, { path: 'emails/T.mah', host: { readFile: () => undefined } }).html;
const box = (margin: string, text = 'x', more = '') => `<box style="margin:${margin}"${more}>${text}</box>`;
/** Every padding of a cell around a block, in order. */
const gaps = (html: string) => Array.from(html.matchAll(/<td[^>]* style="(padding-(?:top|bottom):[^"]*)"/g)).map((m) => m[1]);

describe('gaps between neighbours', () => {
  test('two margins share the larger one, as on the canvas', () => {
    expect(gaps(build(box('0 0 24px') + box('24px 0 0')))).toEqual(['padding-bottom:24px']);
    expect(gaps(build(box('0 0 10px') + box('24px 0 0')))).toEqual(['padding-bottom:10px', 'padding-top:14px']);
    expect(gaps(build(box('16px 0') + box('16px 0')))).toEqual(['padding-top:16px;padding-bottom:16px', 'padding-bottom:16px']);
  });

  test('text over a box, a box over text', () => {
    expect(gaps(build('<p style="margin:0 0 24px">a</p>' + box('24px 0 0')))).toEqual([]);
    expect(build(box('0 0 24px') + '<p style="margin:30px 0 0">a</p>')).toContain('<p style="margin:6px 0 0">a</p>');
  });

  test('two texts keep their margins (every client merges those)', () => {
    expect(build('<p style="margin:0 0 24px">a</p><p style="margin:24px 0 0">b</p>')).toContain('<p style="margin:24px 0 0">b</p>');
  });

  test('something between them keeps both', () => {
    expect(gaps(build(`${box('0 0 24px')}loose text${box('24px 0 0')}`))).toEqual(['padding-bottom:24px', 'padding-top:24px']);
  });

  test('a plain div passes its last margin on; one with padding holds it', () => {
    expect(gaps(build(`<div>${box('0 0 24px')}</div>${box('24px 0 0')}`))).toEqual(['padding-bottom:24px']);
    expect(gaps(build(`<div style="border:1px solid red">${box('0 0 24px')}</div>${box('24px 0 0')}`))).toEqual(['padding-bottom:24px', 'padding-top:24px']);
  });

  test('Velocity: only what every branch leaves is shared', () => {
    const after = box('24px 0 0', 'after');
    expect(gaps(build(`\n#if($a)\n${box('0 0 24px')}\n#else\n${box('0 0 10px')}\n#end\n${after}`))).toEqual(['padding-bottom:24px', 'padding-bottom:10px', 'padding-top:14px']);
    // Without an #else there may be nothing above it.
    expect(gaps(build(`\n#if($a)\n${box('0 0 24px')}\n#end\n${after}`))).toEqual(['padding-bottom:24px', 'padding-top:24px']);
    expect(gaps(build(`${box('0 0 24px')}\n#if($a)\n${after}\n#end`))).toEqual(['padding-bottom:24px']);
    // An #if inside a line is text to the compiler: nothing is assumed about it.
    expect(gaps(build(`#if($a)\n${box('0 0 24px')}\n#end\n${after}`))).toEqual(['padding-bottom:24px', 'padding-top:24px']);
    expect(gaps(build(`\n#foreach($i in $l)\n${box('24px 0')}\n#end`))).toEqual(['padding-top:24px;padding-bottom:24px']);
  });

  test('phones: what is left where an @media rule changes a margin', () => {
    const html = build('<box class="a">x</box><box class="b">y</box>', '.a { margin: 0 0 24px; } .b { margin: 24px 0 0; } @media (max-width: 600px) { .a { margin-bottom: 8px; } }');
    expect(html).toMatch(/\.mah-t0 \{ padding-top: 16px !important; \}/);
    expect(html).toMatch(/<td class="mah-t0">/);
  });

  test('rows, lists and buttons: a phone margin replaces the desktop one', () => {
    const html = build('<row class="r"><col>x</col></row>', '.r { margin: 0 0 24px; } @media (max-width: 600px) { .r { margin: 0 0 8px; } }');
    // Word drops a table's margin: padding on a cell around the row.
    expect(html).toMatch(/<td class="mah-m0" style="padding-bottom:24px">/);
    expect(html).toContain('.mah-m0 { padding: 0 0 8px !important; }');
    expect(html).toContain('.mah-z.mah-z.mah-z { margin: 0 !important; }');
    expect(html).toMatch(/class="r mah-z"/);
  });

  test('a hidden block takes its spacing with it', () => {
    const html = build(box('0 0 24px', 'x', ' hide-on="mobile"'));
    expect(html).toMatch(/<table[^>]*class="mah-hm600">\s*<tr>\s*<td style="padding-bottom:24px">/);
  });
});

describe('lists and tables', () => {
  test('a list with a margin and no padding keeps its markers', () => {
    const html = build('<ul style="margin:0"><li>a</li></ul><ol style="margin:0 0 0 10px"><li>b</li></ol>');
    expect(html).toMatch(/width="40"[^>]*>&bull;<\/td>/);
    expect(html).toMatch(/width="50"[^>]*>1\.<\/td>/);
    expect(build('<ul style="margin:0;padding:0"><li>a</li></ul>')).not.toContain('&bull;');
  });

  test('a header cell keeps its align', () => {
    const html = build('<table cell-padding="4px"><tr><th align="right">Price</th><th>Item</th></tr></table>');
    expect(html).toMatch(/<th align="right" style="padding:4px">/);
    expect(html).toMatch(/<th style="padding:4px;text-align:left">/);
  });
});

describe('minified lines', () => {
  /** Line breaks between two tags. */
  const seams = (html: string) => (html.replace(/<style[\s\S]*?<\/style>/g, '').match(/>\n|\n</g) || []).length;

  test('columns side by side as inline blocks have no space between them', () => {
    const html = build('<row fluid gap="16px"><col width="50%"><p>One</p></col><col width="50%"><p>Two</p></col></row>');
    const out = minifyHtml(html);
    expect(out).toMatch(/<\/div><!--\[if mso\]><\/td><!\[endif\]--><!--\[if mso\]><td/);
    expect(seams(out.slice(out.indexOf('<div'), out.lastIndexOf('</div>')))).toBe(0);
  });

  test('long lines break inside tags, at spaces and after CSS, never between elements', () => {
    const cell = '<td width="60" style="padding:0 0 8px;background:url(data:image/png;base64,AA;BB);color:red" title="a;b c">One two</td>';
    const src = `<style>.a{color:red}.b{color:blue}</style><table><tr>${cell.repeat(30)}</tr></table>`;
    const out = wrapLines(src, 120);
    expect(Math.max(...out.split('\n').map((l) => l.length))).toBeLessThanOrEqual(121);
    expect(seams(out)).toBe(0);
    expect(out).toContain('title="a;b c"');
    expect(out).toContain('url(data:image/png;base64,AA;BB)');
    expect(out.replace(/\n/g, '').replace(/ /g, '')).toBe(src.replace(/ /g, ''));
  });

  test('template code and <pre> are never broken', () => {
    const src = `<p>${'word '.repeat(20)}\${user.name("a b c d e f")} {{my.First Name:default=a b c}} ${'word '.repeat(20)}</p><pre>${'x y '.repeat(60)}</pre>`;
    const out = wrapLines(src, 40);
    expect(out).toContain('${user.name("a b c d e f")}');
    expect(out).toContain('{{my.First Name:default=a b c}}');
    expect(out).toContain('x y '.repeat(60));
  });
});

/** Seen in Classic Outlook, 24 December 2026. */
describe('what Word draws', () => {
  test('two buttons in a row each get a line of their own', () => {
    const btn = '<btn href="https://example.com" style="background-color:#295a76;color:#fff;border-radius:8px;padding:12px 24px">A</btn>';
    expect(build(btn + btn).match(/<!--\[if mso\]><table[^>]*><tr><td><v:roundrect/g)).toHaveLength(2);
  });

  test('the class with the inherited text style comes first: Word reads only one', () => {
    expect(build('<div style="color:#b00020"><row><col><span>x</span></col></row></div>')).toMatch(/class="mah-o\d+ mah-s600"/);
  });

  test('an empty div with a fill and a height is drawn', () => {
    const html = build('<div style="width:18px;height:18px;border-radius:9px;background-color:#295a76"></div>');
    expect(html).toMatch(/<div\s[^>]*line-height:18px;mso-line-height-rule:exactly[^>]*>&nbsp;<\/div>/);
    expect(build('<div style="height:18px"></div>')).not.toMatch(/18px[^>]*>&nbsp;/);
  });
});
