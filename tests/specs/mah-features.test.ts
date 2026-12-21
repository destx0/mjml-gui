/**
 * Compiler features added 2026-12-21: <raw>, <blockquote>, data tables,
 * button hover colours, dark-mode guards, image alignment, in-email anchors
 * and the menu's link colour.
 */
import { compileMahSource } from '../../src/mah';
import { contrastRatio } from '../../src/mah/color';

const memHost = (files: Record<string, string>) => ({ readFile: (p: string) => files[p] });
const files: Record<string, string> = {
  'styles/s.css': 'blockquote { padding: 16px; background-color: #f4f4f4; margin: 0 0 16px; } .dark { background-color: #000; color: #ffffff; padding: 12px 24px; line-height: 20px; border-radius: 6px; }',
};
const compile = (body: string) =>
  compileMahSource(`<head><title>T</title><link rel="stylesheet" href="../styles/s.css"></head><body width="600">${body}</body>`, {
    path: 'emails/e.mah',
    host: memHost(files),
  });

describe('raw HTML', () => {
  test('goes out as written, without the <raw> tag', () => {
    const { html, diagnostics } = compile('<raw><!--[if mso]><x-foo a=1>Hi</x-foo><![endif]--></raw>');
    expect(diagnostics).toEqual([]);
    expect(html).toContain('<!--[if mso]><x-foo a=1>Hi</x-foo><![endif]-->');
    expect(html).not.toContain('<raw>');
  });
});

describe('blockquote', () => {
  test('becomes a box: stylesheet rules follow it, margins become spacing', () => {
    const { html } = compile('<blockquote cite="https://x"><p>Quoted</p></blockquote>');
    expect(html).not.toContain('<blockquote');
    expect(html).toContain('class="mah-quote"');
    expect(html).toContain('bgcolor="#f4f4f4"');
    expect(html).toContain('padding-bottom:16px');
    expect(html).not.toContain('cite=');
  });
});

describe('data tables', () => {
  test('padding, lines and stripes on the cells; header cells left', () => {
    const { html } = compile(
      '<table stripe="#f6f6f6" cell-padding="8px 12px" lines="1px solid #dddddd"><tr><th>Fee</th><th>Amount</th></tr><tr><td>A</td><td>1</td></tr><tr><td>B</td><td>2</td></tr><tr><td>C</td><td>3</td></tr></table>',
    );
    expect(html).not.toMatch(/stripe=|cell-padding=|lines=/);
    expect(html).toContain('cellpadding="0" cellspacing="0" border="0" width="100%"');
    expect(html).toMatch(/<th style="padding:8px 12px;border-bottom:1px solid #dddddd;text-align:left">Fee<\/th>/);
    // The second body row (B) is striped, A and C aren't.
    expect(html).toMatch(/<td style="[^"]*background-color:#f6f6f6" bgcolor="#f6f6f6">B<\/td>/);
    expect(html).not.toMatch(/background-color:#f6f6f6[^"]*">A</);
    expect(html).not.toMatch(/background-color:#f6f6f6[^"]*">C</);
  });

  test('a plain table is left alone', () => {
    const { html } = compile('<table role="presentation"><tr><td>x</td></tr></table>');
    expect(html).toContain('<table role="presentation">');
  });
});

describe('buttons', () => {
  test('hover colours: a class and a rule in <style>', () => {
    const { html } = compile('<btn href="https://x" hover-bg="#123456" hover-color="#ffffff">Go</btn>');
    const cls = /class="mah-btn (mah-bh[a-z0-9]+)"/.exec(html)?.[1];
    expect(cls).toBeTruthy();
    expect(html).toContain(`.${cls}:hover td { background-color: #123456 !important; }`);
    expect(html).toContain(`.${cls}:hover a { color: #ffffff !important; }`);
    expect(html).not.toContain('hover-bg=');
  });

  test('dark mode: black fills become #010101, light labels keep their colour', () => {
    const { html } = compile('<btn class="dark" href="https://x" width="200">Go</btn>');
    expect(html).toContain('bgcolor="#010101"');
    expect(html).toContain('fillcolor="#010101"');
    expect(html).not.toMatch(/background-color:#000(000)?\b/);
    expect(html).toContain('-webkit-text-fill-color:#ffffff');
  });

  test('a dark label on a light button gets no fill colour', () => {
    const { html } = compile('<btn href="https://x" style="background-color:#eeeeee;color:#222222">Go</btn>');
    expect(html).not.toContain('-webkit-text-fill-color');
  });
});

describe('lists that stay lists', () => {
  test('get a dark-mode marker colour', () => {
    const { html } = compile('<ol>\n#foreach($i in $items)\n<li>$i</li>\n#end\n</ol>');
    expect(html).toContain('@media (prefers-color-scheme: dark)');
    expect(html).toContain('li::marker { color: #c4c4c4 !important; }');
    expect(compile('<ul><li>a</li></ul>').html).not.toContain('li::marker');
  });
});

describe('images', () => {
  test('align: a cell aligned that way, not a float', () => {
    const { html } = compile('<img src="https://x/a.png" width="200" alt="A" align="center">');
    expect(html).toMatch(/<td align="center">\s*<img src="https:\/\/x\/a.png" width="200" alt="A"/);
    expect(html).not.toMatch(/<img[^>]*align=/);
  });
});

describe('anchors', () => {
  test('a linked id gets a named anchor (Word); unlinked ids get none', () => {
    const { html } = compile('<p><a href="#fees">Fees</a></p><section id="fees"><p>Fees</p></section><h2 id="other">Other</h2><h2 id="t2">T</h2><p><a href="#t2">x</a></p>');
    expect(html).toContain('<a name="fees"></a>');
    expect(html).toContain('<h2 id="t2"><a name="t2"></a>T</h2>');
    expect(html).not.toContain('name="other"');
  });
});

describe('menu', () => {
  test('link-color colours links without their own', () => {
    const { html } = compile('<menu link-color="#c00"><a href="https://a">A</a><a href="https://b" style="color:#00f">B</a></menu>');
    expect(html).toMatch(/<a href="https:\/\/a" style="[^"]*color:#c00/);
    expect(html).toMatch(/<a href="https:\/\/b" style="[^"]*color:#00f/);
  });
});

describe('contrast', () => {
  test('WCAG ratios', () => {
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#777', '#fff')).toBeCloseTo(4.48, 1);
    expect(contrastRatio('$x', '#fff')).toBeUndefined();
  });
});

describe('typed component props', () => {
  const src = '<p>{{title}}</p><p>{{show:boolean|true}}</p><p class="{{size:select(small, large)|small}}">{{count:number}}</p><p>{{note:textarea|Hi}}</p><img src="{{logo}}">';

  test('declared types win; others are inferred; select keeps its options', async () => {
    const { componentPropSpecs } = await import('../../src/mah/include');
    const specs = Object.fromEntries(componentPropSpecs(src).map((p) => [p.name, p]));
    expect(specs.title).toMatchObject({ kind: 'text' });
    expect(specs.show).toMatchObject({ kind: 'boolean', default: 'true' });
    expect(specs.size).toMatchObject({ kind: 'select', options: ['small', 'large'], default: 'small' });
    expect(specs.count).toMatchObject({ kind: 'number' });
    expect(specs.count.default).toBeUndefined();
    expect(specs.note).toMatchObject({ kind: 'textarea', default: 'Hi' });
    expect(specs.logo).toMatchObject({ kind: 'image' });
  });

  test('a typed placeholder compiles like an untyped one', () => {
    files['emails/components/Card.mah'] = '<p class="{{size:select(s,l)|s}}">{{label:text|Default}}</p>';
    const out = compile('<Card size="l" />');
    expect(out.html).toContain('Default');
    expect(out.html).toMatch(/class="[^"]*\bl\b/);
    expect(out.html).not.toContain('{{');
  });
});

describe('detach', () => {
  test('expands one level: props filled, content placed, nested components kept', async () => {
    const { expandComponentUse } = await import('../../src/mah/include');
    const { parseMah } = await import('../../src/mah');
    const host = memHost({
      'emails/components/Hero.mah': '<box><h1>{{title|Hello}}</h1><content /><Inner /></box>',
      'emails/components/Inner.mah': '<p>inner</p>',
    });
    const use = parseMah('<Hero title="Hi"><p>Body</p></Hero>').doc.children[0] as any;
    const nodes = expandComponentUse(use, { host, file: 'emails/e.mah', diagnostics: [] });
    const html = JSON.stringify(nodes);
    expect(html).toContain('"Hi"');
    expect(html).toContain('"Body"');
    expect(html).toContain('"name":"Inner"');
    expect(html).not.toContain('inner');
  });
});

describe('decorative images', () => {
  test('a bare alt goes out as alt=""', () => {
    expect(compile('<img src="https://x.test/a.png" width="100" alt role="presentation">').html).toMatch(/<img[^>]*\salt=""[^>]*role="presentation"/);
  });
});
