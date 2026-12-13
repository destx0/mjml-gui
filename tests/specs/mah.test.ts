import { existsSync, readdirSync, readFileSync } from 'fs';
import {
  MahElement,
  MahNode,
  clearStylesheetCache,
  compileMahSource,
  compileStylesheet,
  componentCandidates,
  componentProps,
  expandIncludes,
  formatMah,
  inlineCss,
  parseCss,
  parseMah,
  printCss,
  resolvePath,
  specificity,
  stylesheetCached,
} from '../../src/mah';
import type { MahDiagnostic } from '../../src/mah';
import * as sass from 'sass';
import { registerSass } from '../../src/mah';

registerSass(sass);

const memHost = (files: Record<string, string>) => ({ readFile: (p: string) => files[p] });

/** Structure without whitespace-only text (what formatting may change). */
function shape(nodes: MahNode[]): any[] {
  return nodes
    .filter((n) => !(n.type === 'text' && !n.value.trim()))
    .map((n) => (n.type === 'element' ? { n: n.name, a: n.attrs, c: shape(n.children) } : { t: n.type, v: n.type === 'text' ? n.value.trim() : n.value }));
}

describe('parseMah', () => {
  test('elements, attributes, void and self-closing tags', () => {
    const { doc, diagnostics } = parseMah('<row gap="24px" no-stack><col width=60><img src="a.png" alt=""></col></row><content />');
    expect(diagnostics).toEqual([]);
    const row = doc.children[0] as MahElement;
    expect(row.attrs).toEqual([
      { name: 'gap', value: '24px' },
      { name: 'no-stack', value: null },
    ]);
    const col = row.children[0] as MahElement;
    expect(col.name).toBe('col');
    expect(col.attrs[0]).toEqual({ name: 'width', value: '60' });
    expect((col.children[0] as MahElement).name).toBe('img');
    expect((doc.children[1] as MahElement).selfClosing).toBe(true);
  });

  test('Velocity directives at line start become nodes; mid-line they stay text', () => {
    const { doc } = parseMah('#if($a > 1 && $b.equals("x)"))\n<p>Hi #if($c)yes#end</p>\n  #elseif($d)\n#else\n#end\n## note\n');
    const kinds = doc.children.filter((n) => n.type !== 'text').map((n) => (n.type === 'element' ? n.name : n.value));
    expect(kinds).toEqual(['#if($a > 1 && $b.equals("x)"))', 'p', '#elseif($d)', '#else', '#end', '## note']);
    const p = doc.children.find((n) => n.type === 'element') as MahElement;
    expect(p.children).toEqual([{ type: 'text', value: 'Hi #if($c)yes#end' }]);
  });

  test('raw text elements and comments are kept verbatim', () => {
    const src = '<style>.a > b { color: red }</style><!--[if mso]><table><tr><td><![endif]--><raw><x-y a=1></raw>';
    const { doc } = parseMah(src);
    expect((doc.children[0] as MahElement).children).toEqual([{ type: 'text', value: '.a > b { color: red }' }]);
    expect(doc.children[1]).toEqual({ type: 'comment', value: '<!--[if mso]><table><tr><td><![endif]-->' });
    expect((doc.children[2] as MahElement).children).toEqual([{ type: 'text', value: '<x-y a=1>' }]);
  });

  test('errors carry line and column, and parsing recovers', () => {
    const { doc, diagnostics } = parseMah('<box>\n  <p>one\n</box>\n</col>');
    expect(diagnostics.map((d) => [d.code, d.line, d.column])).toEqual([
      ['mah/unclosed', 2, 3],
      ['mah/stray-close', 4, 1],
    ]);
    expect((doc.children[0] as MahElement).name).toBe('box');
  });
});

describe('formatMah', () => {
  const examples = ['emails', 'components']
    .flatMap((dir) => readdirSync(`examples/nest-retirement/${dir}`).map((f) => `examples/nest-retirement/${dir}/${f}`))
    .filter((f) => f.endsWith('.mah'));

  test.each(examples)('%s is canonical and round-trips', (file) => {
    const src = readFileSync(file, 'utf8');
    expect(formatMah(src)).toBe(src);
    expect(shape(parseMah(formatMah(src)).doc.children)).toEqual(shape(parseMah(src).doc.children));
  });

  test('re-indents blocks, keeps inline content and one blank line', () => {
    const src = '<box class="a">\n<p>Hello   <b>there</b></p>\n\n\n\n<row><col>\n#if($x)\n<p>i</p>\n#end\n</col></row></box>';
    const out = formatMah(src);
    expect(out).toBe(
      '<box class="a">\n  <p>Hello   <b>there</b></p>\n\n  <row>\n    <col>\n      #if($x)\n      <p>i</p>\n      #end\n    </col>\n  </row>\n</box>\n',
    );
    expect(formatMah(out)).toBe(out);
  });

  test('a column holding only inline content stays on one line', () => {
    expect(formatMah('<row><col width="60px"><img src="i"></col></row>')).toBe('<row>\n  <col width="60px"><img src="i"></col>\n</row>\n');
  });

  test('long tags put one attribute per line', () => {
    const out = formatMah('<include src="../components/DetailRow.mah" icon="cid:potValue" label="How much is in your pot:" value="£${fundVal}" />');
    expect(out).toBe('<include\n  src="../components/DetailRow.mah"\n  icon="cid:potValue"\n  label="How much is in your pot:"\n  value="£${fundVal}" />\n');
    expect(formatMah(out)).toBe(out);
  });
});

describe('includes', () => {
  const run = (files: Record<string, string>, entry = 'emails/e.mah') => {
    const diagnostics: MahDiagnostic[] = [];
    const nodes = expandIncludes(parseMah(files[entry]).doc.children, { host: memHost(files), file: entry, diagnostics });
    return { html: formatMah(formatMahNodes(nodes)), diagnostics };
  };
  const formatMahNodes = (nodes: MahNode[]) => require('../../src/mah').printMah(nodes);

  test('props, defaults, named and default content, fallback', () => {
    const { html, diagnostics } = run({
      'components/Card.mah': '<box class="card {{variant | tint}}" data-x="{{gap | 8px}}">\n  <content name="header"><h2>Default title</h2></content>\n  <content />\n  <content name="actions" />\n</box>',
      'emails/e.mah': '<include src="../components/Card.mah" variant="blue">\n  <p>Body ${name}</p>\n  <btn into="actions" href="#">Go</btn>\n</include>',
    });
    expect(diagnostics).toEqual([]);
    expect(html).toBe('<box class="card blue" data-x="8px">\n  <h2>Default title</h2>\n  <p>Body ${name}</p>\n  <btn href="#">Go</btn>\n</box>\n');
  });

  test('missing props, missing files and cycles are reported', () => {
    const r = run({
      'c/A.mah': '<p>{{title}}</p><include src="B.mah" />',
      'c/B.mah': '<include src="A.mah" />',
      'emails/e.mah': '<include src="../c/A.mah" /><include src="../c/Nope.mah" />',
    });
    expect(r.diagnostics.map((d) => d.code).sort()).toEqual(['mah/include-cycle', 'mah/include-missing', 'mah/missing-prop']);
  });

  test('components are used by their proper name and found in the nearest components/ folder', () => {
    const { html, diagnostics } = run({
      'components/Card.mah': '<box class="card {{variant | tint}}">\n  <Badge label="{{variant | tint}}" />\n  <content />\n</box>',
      'components/Badge.mah': '<p class="badge">{{label}}</p>',
      'emails/e.mah': '<Card variant="blue">\n  <p>Body</p>\n</Card>\n<Badge label="solo" />',
    });
    expect(diagnostics).toEqual([]);
    expect(html).toBe('<box class="card blue">\n  <p class="badge">blue</p>\n  <p>Body</p>\n</box>\n<p class="badge">solo</p>\n');
  });

  test('a missing named component says where it looked', () => {
    const r = run({ 'emails/e.mah': '<Nope />' });
    expect(r.diagnostics).toEqual([
      expect.objectContaining({ code: 'mah/include-missing', message: 'Component not found: <Nope> (looked for emails/components/Nope.mah, components/Nope.mah).' }),
    ]);
  });

  test('component tags keep their case; other tags (legacy <TD>) are HTML', () => {
    const doc = parseMah('<Benefit icon="a"></Benefit><TD>x</TD><Div>y</Div>').doc.children as MahElement[];
    expect(doc.map((n) => n.name)).toEqual(['Benefit', 'td', 'Div']);
    expect(formatMah('<Benefit icon="a" text="b" />')).toBe('<Benefit icon="a" text="b" />\n');
    expect(componentCandidates('/p/emails/e.mah', 'X')).toEqual(['/p/emails/components/X.mah', '/p/components/X.mah', '/components/X.mah']);
  });

  test('componentProps lists what a component reads', () => {
    expect(componentProps('<row gap="{{gap | 8px}}"><img src="{{icon}}"><p>{{label}} {{gap}}</p></row>')).toEqual([{ name: 'gap', default: '8px' }, { name: 'icon' }, { name: 'label' }]);
  });

  test('resolvePath', () => {
    expect(resolvePath('emails/Retirement.mah', '../components/A.mah')).toBe('components/A.mah');
    expect(resolvePath('a/b/c.mah', './d.mah')).toBe('a/b/d.mah');
    expect(resolvePath('c.mah', '/x/y.scss')).toBe('/x/y.scss');
  });
});

describe('css', () => {
  test('parse and print, media rules nested', () => {
    const items = parseCss('/* c */ .a, p > b { color: red; margin: 0 !important } @media (max-width: 600px) { .a { color: blue } } @font-face { font-family: X; src: url("a;b.woff2") }');
    expect(printCss(items)).toBe('.a, p > b { color: red; margin: 0 !important; }\n@media (max-width: 600px) {\n  .a { color: blue; }\n}\n@font-face { font-family: X; src: url("a;b.woff2"); }');
  });

  test('specificity', () => {
    expect(specificity('#a .b td')).toEqual([1, 1, 1]);
    expect(specificity('td.mah-col + td.mah-col')).toEqual([0, 2, 2]);
    expect(specificity('li:last-child')).toEqual([0, 1, 1]);
  });

  test('inlining follows the cascade and keeps what cannot be inlined', () => {
    const { doc } = parseMah('<div class="x" style="color:green"><p class="y">a</p><p>b</p></div>');
    const kept = inlineCss(doc.children, parseCss('p { color: red; margin: 0 } .y { color: blue } div p { padding: 1px } .x { color: black; font-size: 2px } a:hover { color: red } #MessageViewBody a { color: inherit }'));
    const [div] = doc.children as MahElement[];
    const [p1, p2] = div.children as MahElement[];
    expect(div.attrs.find((a) => a.name === 'style')!.value).toBe('font-size:2px;color:green');
    expect(p1.attrs.find((a) => a.name === 'style')!.value).toBe('margin:0;padding:1px;color:blue');
    expect(p2.attrs.find((a) => a.name === 'style')!.value).toBe('color:red;margin:0;padding:1px');
    expect(printCss(kept)).toBe('a:hover { color: red; }\n#MessageViewBody a { color: inherit; }');
  });
});

describe('compileMahSource', () => {
  const files: Record<string, string> = {
    'styles/s.css':
      '.btn { background-color: #295a76; color: #fff; padding: 10px 0; line-height: 24px; border-radius: 8px; margin: 0 0 24px; } .card { background: #f4f6f7; border-radius: 8px; margin: 0 0 16px; } @media (max-width: 600px) { .card { padding: 8px } }',
  };
  const compile = (body: string, head = '<link rel="stylesheet" href="../styles/s.css">') =>
    compileMahSource(`<head><title>T</title>${head}</head><body width="640" stack-at="600px">${body}</body>`, { path: 'emails/e.mah', host: memHost(files) });

  test('rows: one table, gap padding, shared stacking rules', () => {
    const { html, diagnostics } = compile('<row gap="24px"><col width="60%"><p>a</p></col><col>b</col></row>');
    expect(diagnostics).toEqual([]);
    expect(html).toContain('<td width="60%" valign="top" class="mah-s600" style="vertical-align:top;width:60%">');
    expect(html).toContain('<td valign="top" class="mah-s600 mah-g24" style="vertical-align:top;padding-left:24px">b</td>');
    expect(html).toContain('.mah-s600 { display: block !important; width: 100% !important; max-width: 100% !important; box-sizing: border-box !important; }');
    expect(html).toContain('.mah-s600.mah-g24 { padding-left: 0 !important; padding-top: 24px !important; }');
  });

  test('rtl rows swap with dir and pad the other side', () => {
    const { html } = compile('<row dir="rtl" gap="10px" no-stack><col>a</col><col>b</col></row>');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('<td valign="top" dir="ltr" style="vertical-align:top;padding-right:10px">b</td>');
    expect(html).not.toContain('mah-s600');
  });

  test('boxes: author styles on the cell, margin on the table, bgcolor, media !important', () => {
    const { html } = compile('<box class="card"><p>x</p></box>');
    expect(html).toContain('style="margin:0 0 16px;border-collapse:separate"');
    expect(html).toContain('<td class="card" bgcolor="#f4f6f7" style="background:#f4f6f7;border-radius:8px">');
    expect(html).toContain('.card { padding: 8px !important; }');
  });

  test('buttons: fill on the cell, VML only with a px width', () => {
    const sized = compile('<btn class="btn" href="https://x" width="200" align="center">Go</btn>').html;
    expect(sized).toContain('<v:roundrect');
    expect(sized).toContain('style="height:44px;v-text-anchor:middle;width:200px;" arcsize="18%" fillcolor="#295a76" stroke="f"');
    expect(sized).toContain('style="margin-top:0;margin-bottom:24px"');
    expect(sized).toContain('bgcolor="#295a76"');
    const fluid = compile('<btn class="btn" href="https://x">Go</btn>').html;
    expect(fluid).not.toContain('<v:roundrect');
    expect(fluid).toContain('mso-padding-alt:10px 0 10px 0');
  });

  test('Velocity lines stay on their own lines; author comments are dropped', () => {
    const { html } = compile('<!-- note -->\n#if($a)\n<p>a</p>\n#else\n<p>b</p>\n#end\n<!--[if mso]><p>o</p><![endif]-->');
    expect(html).not.toContain('note');
    expect(html).toMatch(/\n\s+#if\(\$a\)\n\s+<p>a<\/p>\n\s+#else\n\s+<p>b<\/p>\n\s+#end\n/);
    expect(html).toContain('<!--[if mso]><p>o</p><![endif]-->');
  });

  test('wide sections get their own column; preheader and leading directives', () => {
    const { html, stats } = compileMahSource('## top\n#set($x = 1)\n<head><meta name="preheader" content="Pre"></head><section max-width="1200px">w</section><p>n</p>', {
      path: 'e.mah',
      host: memHost({}),
    });
    expect(html.startsWith('## top\n#set($x = 1)\n<!doctype html>\n')).toBe(true);
    expect(html).toContain('<div style="max-width:1200px;margin:0 auto">');
    expect(html).toContain('<div style="max-width:600px;margin:0 auto">');
    expect(html).toContain('>Pre &#847;');
    expect(stats.outlookBlocks).toBe(5);
  });

  test('warnings for misplaced tags', () => {
    const { diagnostics } = compile('<col>x</col><row><p>y</p></row><x-thing></x-thing><btn>z</btn>');
    expect(diagnostics.map((d) => d.code)).toEqual(['mah/col-outside-row', 'mah/row-child', 'mah/unknown-tag', 'mah/btn-href']);
  });

  test('missing stylesheet is an error', () => {
    const { diagnostics } = compile('<p>x</p>', '<link rel="stylesheet" href="nope.scss">');
    expect(diagnostics.map((d) => d.code)).toEqual(['mah/style-missing']);
  });

  test('Outlook: a box keeps its margin and its background on different elements', () => {
    // Outlook paints a background into the margin of the same element.
    const { html } = compile('<box class="card"><p>x</p></box>');
    const table = /<table[^>]*style="margin:0 0 16px;border-collapse:separate"[^>]*>/.exec(html)?.[0] || '';
    expect(table).not.toMatch(/background|bgcolor/);
    expect(html).toMatch(/<td class="card" bgcolor="#f4f6f7" style="[^"]*background[^"]*"/);
    expect(html).not.toMatch(/<td class="card"[^>]*margin/);
  });

  test('@media margins on a box class follow the margin to its table', () => {
    const host = memHost({ 'styles/m.css': '.card { background: #eee; margin: 0 0 24px; } @media (max-width: 600px) { .card { margin-bottom: 8px; padding: 4px; } }' });
    const { html } = compileMahSource('<head><link rel="stylesheet" href="../styles/m.css"></head><box class="card">a</box><box class="card">b</box><p class="card">c</p>', {
      path: 'emails/e.mah',
      host,
    });
    expect(html.match(/<table[^>]*class="mah-m0"/g)).toHaveLength(2);
    expect(html).toMatch(/\.card \{ margin-bottom: 8px !important; padding: 4px !important; \}\s*\.mah-m0 \{ margin-bottom: 8px !important; \}/);
  });

  test('mso-line-height-rule only where Outlook would grow the line', () => {
    const host = memHost({
      'styles/l.css': '.tight { font-size: 32px; line-height: 36px; } .loose { font-size: 16px; line-height: 24px; } .ratio { line-height: 1.1; } .gap { height: 1px; line-height: 1px; font-size: 1px; }',
    });
    const { html } = compileMahSource('<head><link rel="stylesheet" href="../styles/l.css"></head><p class="tight">a</p><p class="loose">b</p><p class="ratio">c</p><div class="gap">&nbsp;</div>', {
      path: 'emails/e.mah',
      host,
    });
    expect(html).toContain('<p class="tight" style="font-size:32px;mso-line-height-rule:exactly;line-height:36px">');
    expect(html).toContain('<p class="loose" style="font-size:16px;line-height:24px">');
    expect(html).toContain('<p class="ratio" style="mso-line-height-rule:exactly;line-height:1.1">');
    expect(html).toContain('mso-line-height-rule:exactly;line-height:1px');
  });

  test('head: conditional comments, remote fonts, media sheets, metas and scripts', () => {
    const host = memHost({ 'styles/p.css': '.p { color: red; }' });
    const src = [
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=600">',
      '<!--[if mso]><xml><o:OfficeDocumentSettings><o:AllowPNG/></o:OfficeDocumentSettings></xml><![endif]-->',
      '<!-- a note -->',
      '<link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Mulish">',
      '<link rel="stylesheet" href="../styles/p.css" media="print">',
      '<style media="screen">.s { color: blue; }</style>',
      '<script>alert(1)</script>',
      '</head>',
      '<p class="p s">x</p><script>track()</script>',
    ].join('\n');
    const { html, diagnostics } = compileMahSource(src, { path: 'emails/e.mah', host });
    expect(diagnostics.map((d) => d.code).sort()).toEqual(['mah/remote-stylesheet', 'mah/script', 'mah/script']);
    expect(diagnostics.every((d) => d.level === 'warning')).toBe(true);
    // The author's metas replace the defaults; no duplicates.
    expect(html.match(/<meta charset/g)).toHaveLength(1);
    expect(html.match(/name="viewport"/g)).toHaveLength(1);
    expect(html).toContain('content="width=600"');
    // Their OfficeDocumentSettings replaces the compiler's; plain comments go.
    expect(html.match(/OfficeDocumentSettings>/g)).toHaveLength(2);
    expect(html).toContain('<o:AllowPNG/>');
    expect(html).not.toContain('a note');
    // Remote sheets pass through as links; media sheets stay in their query.
    expect(html).toContain('<link rel="stylesheet" href="https://fonts.googleapis.com/css?family=Mulish">');
    expect(html).toMatch(/@media print \{\s*\.p \{ color: red !important; \}\s*\}/);
    expect(html).toContain('<p class="p s" style="color:blue">');
    expect(html).not.toContain('<script');
  });
});

test('example project exists', () => {
  expect(existsSync('examples/nest-retirement/emails/Retirement.mah')).toBe(true);
});

describe('stylesheet cache', () => {
  test('compiles once, serves without Sass while every file it read is unchanged', () => {
    clearStylesheetCache();
    const files: Record<string, string> = { 'styles/a.scss': "@use 'tokens' as *;\n.x { color: $c; }", 'styles/tokens.scss': '$c: #123456;' };
    const host = { readFile: (p: string) => files[p] };
    expect(stylesheetCached('styles/a.scss', host)).toBe(false);
    const d: MahDiagnostic[] = [];
    expect(compileStylesheet('styles/a.scss', host, d)).toContain('#123456');
    expect(stylesheetCached('styles/a.scss', host)).toBe(true);
    registerSass(null as any);
    try {
      expect(compileStylesheet('styles/a.scss', host, d)).toContain('#123456');
      // An imported file changed: Sass is needed again.
      files['styles/tokens.scss'] = '$c: #654321;';
      expect(stylesheetCached('styles/a.scss', host)).toBe(false);
      // The import resolving to another file counts too.
      delete files['styles/tokens.scss'];
      files['styles/_tokens.scss'] = '$c: #123456;';
      expect(stylesheetCached('styles/a.scss', host)).toBe(false);
      delete files['styles/_tokens.scss'];
      files['styles/tokens.scss'] = '$c: #123456;';
      expect(stylesheetCached('styles/a.scss', host)).toBe(true);
      const none: MahDiagnostic[] = [];
      files['styles/a.scss'] += '\n.y { color: blue; }';
      expect(compileStylesheet('styles/a.scss', host, none)).toBe('');
      expect(none.map((x) => x.code)).toEqual(['mah/sass-unavailable']);
    } finally {
      registerSass(sass);
    }
  });
});
