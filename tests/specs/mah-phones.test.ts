/** `gap` on a box, `full-at` and `dark-src` on an image, `mobile-cols` on a grid, `stack-reverse` on a row. */
import { describe, expect, test } from 'vitest';
import { compileMahSource } from '../../src/mah/compile';

const build = (body: string, { css = '', attrs = '' } = {}) =>
  compileMahSource(`<head><title>x</title><style>${css}</style></head><body stack-at="480px" ${attrs}>${body}</body>`, { path: 'emails/a.mah', host: { readFile: () => undefined } });
const flat = (html: string) => html.slice(html.indexOf('<body')).replace(/\n\s*/g, '');
/** Top and bottom margin of each text, by its words. */
const margins = (html: string) =>
  Object.fromEntries(Array.from(flat(html).matchAll(/<(?:p|h2|div)[^>]*style="([^"]*)"[^>]*>([\w ]+)</g)).map((m) => {
    const [t, , b = t] = (/(?:^|;)margin:([^;]+)/.exec(m[1])?.[1] || '').split(' ');
    return [m[2].trim(), `${/margin-top:([^;]+)/.exec(m[1])?.[1] ?? t} ${/margin-bottom:([^;]+)/.exec(m[1])?.[1] ?? b}`];
  }));

describe('box gap', () => {
  const css = 'p { margin: 0 0 20px; } h2 { margin: 10px 0 30px; }';
  test('the only space between blocks, none at the edges', () => {
    const { html, diagnostics } = build('<box gap="12px"><h2>a</h2><p style="margin:0">b</p>some words<p>c</p></box>', { css });
    expect(margins(html)).toEqual({ a: '0 0', b: '12px 0', 'some words': '12px 0', c: '12px 0' });
    expect(html).not.toContain('gap=');
    expect(diagnostics).toEqual([]);
  });

  test('blocks that are tables get it as padding around them, pictures on a block of their own', () => {
    const html = flat(build('<box gap="12px"><p>a</p><btn href="https://x" style="padding:5px 9px">Go</btn><box style="margin:0 auto 5px" width="200"><p>in</p></box><hr><ul><li>x</li></ul><img src="a.png" width="10" alt=""><img src="b.png" width="10" alt="" align="center"></box>', { css }).html);
    expect(html.match(/<td style="padding-top:12px">/g)).toHaveLength(5);
    expect(html.match(/padding-bottom/g)).toBeNull();
    expect(html).toContain('<div style="margin-top:12px;margin-bottom:0"><img src="a.png"');
    expect(html).toMatch(/padding-top:12px"><table[^>]*><tr><td align="center"><img src="b.png"/);
    expect(html).toContain('align="center"><tr><td><p style="margin:0 0 20px">in</p>');
  });

  test('a larger margin of a block’s own stands', () => {
    expect(margins(build('<box gap="12px"><p>a</p><p style="margin-top:40px">b</p><p style="margin:3px">c</p></box>', { css }).html)).toMatchObject({ b: '40px 0', c: '12px 0' });
  });

  test('what isn’t always there takes its space with it', () => {
    const lead = margins(build('<box gap="12px">\n#if($a)\n<p>a</p>\n#end\n<p hide-on="mobile">b</p><p>c</p>\n#if($d)\n<p>d</p>\n#end\n<p>e</p></box>', { css }).html);
    expect(lead).toEqual({ a: '0 12px', b: '0 12px', c: '0 0', d: '12px 0', e: '12px 0' });
    const either = margins(build('<box gap="12px">\n#if($a)\n<p>a</p>\n#else\n<p>b</p>\n<p>c</p>\n#end\n</box>', { css }).html);
    expect(either).toEqual({ a: '0 0', b: '0 0', c: '12px 0' });
  });

  test('nothing that is always there: the email notes whether something was above', () => {
    const { html } = build('<box gap="12px">\n#if($a)\n<p>a</p>\n#end\n#foreach($x in $y)\n<p>b</p>\n<p>c</p>\n#end\n</box><box gap="8px">\n#foreach($x in $y)\n<p>d</p>\n#end\n</box>', { css });
    const room = (n: number, gap: number) => `#if($mahGap${n})<div style="height:${gap}px;font-size:${gap}px;line-height:${gap}px;mso-line-height-rule:exactly">&nbsp;</div>#end`;
    expect(flat(html)).toContain('#set($mahGap1 = false)#if($a)<p style="margin:0">a</p>#set($mahGap1 = true)#end');
    expect(flat(html)).toContain(`${room(1, 12)}<p style="margin:0">b</p>#set($mahGap1 = true)<p style="margin:12px 0 0">c</p>`);
    expect(flat(html)).toContain(`${room(2, 8)}<p style="margin:0">d</p>`);
  });

  test('a picture hidden on phones hides its space', () => {
    expect(flat(build('<box gap="12px"><p>a</p><img src="a.png" width="9" alt="" hide-on="mobile"></box>').html)).toMatch(/<div class="mah-hm480" style="margin-top:12px;margin-bottom:0"><img/);
  });

  test('a gap that isn’t px is said', () => {
    expect(build('<box gap="2em"><p>a</p></box>').diagnostics.map((d) => d.code)).toEqual(['mah/box-gap']);
  });
});

describe('image full-at', () => {
  test('a width, or where the columns around it stack', () => {
    const { html } = build('<img src="a.png" width="200" alt="" full-at="400px"><row stack-at="520px"><col><img src="b.png" width="200" alt="" full-at></col></row><img src="c.png" width="200" alt="" full-at>');
    for (const [at, src] of [[400, 'a'], [520, 'b'], [480, 'c']]) {
      expect(html).toMatch(new RegExp(`\\.mah-fi${at} \\{ width: 100% !important; max-width: 100% !important; height: auto !important;`));
      expect(flat(html)).toMatch(new RegExp(`<img src="${src}.png"[^>]*class="mah-fi${at}"`));
    }
    expect(html).not.toContain('full-at');
  });
});

describe('image dark-src', () => {
  test('two pictures, one seen at a time, and one for Outlook', () => {
    const { html } = build('<box><img id="l" src="a.png" dark-src="b.png" width="90" alt="Logo" class="logo"></box>');
    expect(html).toMatch(/@media \(prefers-color-scheme: dark\) \{\s*\.mah-light \{ display: none !important; \}\s*\.mah-dark \{ display: block !important;/);
    for (const mark of ['ogsc', 'ogsb']) expect(html).toContain(`[data-${mark}] .mah-light { display: none !important; }`);
    const out = flat(html);
    expect(out).toMatch(/<img id="l" src="a.png"[^>]*class="logo mah-light"/);
    expect(out).toMatch(/<!--\[if !mso\]><!--><div class="mah-dark" style="display:none;[^"]*"><img src="b.png"[^>]*alt="Logo"[^>]*><\/div><!--<!\[endif\]-->/);
    expect(out.match(/id="l"/g)).toHaveLength(1);
    expect(html).not.toContain('dark-src');
  });

  test('in a link it stays on the line; hidden on a device, both are', () => {
    expect(flat(build('<p><a href="https://x"><img src="a.png" dark-src="b.png" width="9" alt=""></a></p>').html)).toMatch(/<span class="mah-darki" style="display:none/);
    expect(flat(build('<img src="a.png" dark-src="b.png" width="9" alt="" hide-on="mobile">').html)).toMatch(/<div class="mah-hm480"><img src="a.png".*b\.png/);
    const desktop = flat(build('<img src="a.png" dark-src="b.png" width="9" alt="" hide-on="desktop">').html);
    expect(desktop.match(/<!--\[if !mso\]>/g)).toHaveLength(1);
  });
});

describe('grid mobile-cols', () => {
  const cells = (n: number) => Array.from({ length: n }, (_, i) => `<p>${i}</p>`).join('');
  test('cells of all rows float on, a new line every so many', () => {
    const { html, diagnostics } = build(`<grid cols="3" mobile-cols="2" gap="16px" row-gap="20px">${cells(5)}</grid>`);
    expect(diagnostics).toEqual([]);
    expect(html).toMatch(/\.mah-gc2-480 \{ display: block !important; float: left !important; width: 50% !important; max-width: 50% !important; padding: 0 !important; \}/);
    const tds = Array.from(flat(html).matchAll(/<td[^>]*class="(mah-gc2-480[^"]*|mah-hm480)"/g)).map((m) => m[1]);
    expect(tds).toEqual(['mah-gc2-480 mah-gl480', 'mah-gc2-480', 'mah-gc2-480 mah-gl480', 'mah-gc2-480', 'mah-gc2-480 mah-gl480', 'mah-hm480']);
    // Half the gap each: cells of one width.
    expect(html).toMatch(/padding-left: 8px !important; padding-right: 0 !important; padding-top: 20px !important;/);
    expect(html).not.toContain('mah-s480');
  });

  test('right to left they float the other way; 1 stacks as before; nonsense is said', () => {
    expect(build(`<grid cols="4" mobile-cols="2">${cells(4)}</grid>`, { attrs: 'lang="ar"' }).html).toContain('float: right !important');
    expect(build(`<grid cols="4" mobile-cols="1">${cells(4)}</grid>`).html).toBe(build(`<grid cols="4">${cells(4)}</grid>`).html);
    expect(build(`<grid cols="4" mobile-cols="two">${cells(4)}</grid>`).diagnostics.map((d) => d.code)).toEqual(['mah/mobile-cols']);
    expect(build(`<grid cols="4" mobile-cols="2" fluid>${cells(4)}</grid>`).diagnostics.map((d) => d.code)).toEqual(['mah/fluid']);
  });
});

describe('row stack-reverse', () => {
  const col = (t: string) => `<col><p>${t}</p></col>`;
  const order = (html: string) => Array.from(flat(html).matchAll(/<p[^>]*>(\w+)<\/p>|(#(?:if|else|end)\b)/g)).map((m) => m[1] || m[2]).join(' ');
  test('the last column first in the email, drawn from the other side', () => {
    const { html } = build(`<row gap="16px" stack-reverse>${col('a')}${col('b')}</row>`);
    expect(order(html)).toBe('b a');
    expect(flat(html)).toMatch(/<table[^>]*dir="rtl"><tr><td[^>]*dir="ltr"/);
    expect(html).toContain('padding-right:16px');
    expect(html).not.toContain('stack-reverse');
  });

  test('conditions go along whole; a loop keeps its order and is said', () => {
    expect(order(build(`<row stack-reverse>${col('a')}\n#if($x)\n${col('b')}${col('c')}\n#else\n${col('d')}\n#end\n${col('e')}</row>`).html)).toBe('e #if c b #else d #end a');
    const loop = build(`<row stack-reverse>\n#foreach($x in $y)\n${col('a')}\n#end\n${col('b')}</row>`);
    expect(order(loop.html)).toMatch(/^a #end b$/);
    expect(loop.diagnostics.map((d) => d.code)).toEqual(['mah/stack-reverse']);
  });

  test('only where there is something to turn round', () => {
    for (const other of ['no-stack', 'stack-on="desktop"']) {
      const r = build(`<row stack-reverse ${other}>${col('a')}${col('b')}</row>`);
      expect(order(r.html)).toBe('a b');
      expect(r.diagnostics.map((d) => d.code)).toEqual(['mah/stack-reverse']);
    }
  });

  test('fluid: columns that wrap start where the text does', () => {
    const { html } = build(`<row fluid stack-reverse gap="16px">${col('a')}${col('b')}</row>`);
    expect(html).toContain('<td style="font-size:0;text-align:left">');
    expect(build(`<row fluid>${col('a')}${col('b')}</row>`).html).not.toContain('text-align:left');
  });

  test('a right-to-left email: the gap is on the right, and turned round its text stays right to left', () => {
    const plain = build(`<row gap="16px">${col('a')}${col('b')}</row>`, { attrs: 'dir="rtl"' }).html;
    expect(plain).toContain('padding-right:16px');
    expect(flat(plain)).not.toMatch(/<td[^>]*dir=/);
    expect(flat(build(`<row gap="16px" stack-reverse>${col('a')}${col('b')}</row>`, { attrs: 'dir="rtl"' }).html)).toMatch(/<table[^>]*dir="ltr"><tr><td[^>]*dir="rtl"/);
  });
});
