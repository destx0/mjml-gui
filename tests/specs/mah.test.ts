import { existsSync, readdirSync, readFileSync } from 'fs';
import {
  MahElement,
  MahNode,
  compileMahSource,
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
} from '../../src/mah';
import type { MahDiagnostic } from '../../src/mah';
import { printMah } from '../../src/mah';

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
      '<box class="a">\n  <p>Hello   <b>there</b></p>\n\n  <row>\n    <col>\n      #if($x)\n        <p>i</p>\n      #end\n    </col>\n  </row>\n</box>\n',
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
  const formatMahNodes = (nodes: MahNode[]) => printMah(nodes);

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
    expect(resolvePath('c.mah', '/x/y.css')).toBe('/x/y.css');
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
    expect(html).toMatch(/<td\s+width="315"\s+valign="top"\s+dir="ltr"\s+style="vertical-align:top;width:49.21%">a<\/td>\s*<td width="10" style="width:10px;min-width:10px;font-size:0;line-height:0">&nbsp;<\/td>\s*<td\s+width="315"/);
    expect(html).not.toContain('mah-s600');
  });

  test('boxes: author styles on the cell, margin as padding around it, bgcolor, media !important', () => {
    const { html } = compile('<box class="card"><p>x</p></box>');
    expect(html).toContain('<td style="padding-bottom:16px">');
    expect(html).toContain('style="border-collapse:separate"');
    expect(html).not.toMatch(/<table[^>]*margin/);
    expect(html).toContain('<td class="card" bgcolor="#f4f6f7" style="background:#f4f6f7;border-radius:8px">');
    expect(html).toContain('.card { padding: 8px !important; }');
  });

  test('buttons: fill on the cell, VML as wide as the button or its label', () => {
    const sized = compile('<btn class="btn" href="https://x" width="200" align="center">Go</btn>').html;
    expect(sized).toContain('<v:roundrect');
    expect(sized).toContain('style="height:44px;v-text-anchor:middle;width:200px;" arcsize="18%" fillcolor="#295a76" stroke="f"');
    // Spacing on a cell around it, aligned as the button is (the VML too).
    expect(sized).toContain('<td align="center" style="padding-bottom:24px">');
    expect(sized).not.toMatch(/<table[^>]*margin/);
    expect(sized).toContain('word-break:normal');
    expect(sized).toContain('bgcolor="#295a76"');
    const fluid = compile('<btn class="btn" href="https://x">Go</btn>').html;
    // "Go" at 16px bold is about 24px, with a little to spare.
    expect(fluid).toMatch(/<v:roundrect[^>]*width:(2[4-9]|3\d)px/);
    expect(fluid).toContain('mso-padding-alt:10px 0 10px 0');
    // A label from data: its width can't be known, and the compiler says so.
    const data = compile('<btn class="btn" href="https://x">Hi $name</btn>');
    expect(data.html).not.toContain('<v:roundrect');
    expect(data.diagnostics.map((d) => [d.code, d.line])).toContainEqual(['mah/btn-square', 1]);
    // Outlined: no fill, its border as the stroke. Aligned in Outlook too.
    const outline = compile('<btn href="https://x" align="center" style="border:2px solid #295a76;border-radius:6px;padding:10px 20px">Go</btn>').html;
    expect(outline).toMatch(/<td align="center"><v:roundrect[^>]*filled="f" strokecolor="#295a76" strokeweight="2px"/);
  });

  test('Velocity lines stay on their own lines; author comments are dropped', () => {
    const { html } = compile('<!-- note -->\n#if($a)\n<p>a</p>\n#else\n<p>b</p>\n#end\n<!--[if mso]><p>o</p><![endif]-->');
    expect(html).not.toContain('note');
    expect(html).toMatch(/\n\s+#if\(\$a\)\n\s+<p>a<\/p>\n\s+#else\n\s+<p>b<\/p>\n\s+#end\n/);
    expect(html).toContain('<!--[if mso]><p>o</p><![endif]-->');
  });

  test('wide sections get their own column; preheader and leading directives', () => {
    const { html, stats } = compileMahSource('## top\n#set($x = 1)\n<head><meta name="preheader" content="Pre"></head><box max-width="1200px">w</box><p>n</p>', {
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
    const { diagnostics } = compile('<p>x</p>', '<link rel="stylesheet" href="nope.css">');
    expect(diagnostics.map((d) => d.code)).toEqual(['mah/style-missing']);
  });

  test('Outlook: a box keeps its spacing and its background on different elements', () => {
    // Outlook paints a background into the margin of the same element; it drops a table's margins.
    const { html } = compile('<box class="card"><p>x</p></box>');
    const spacer = /<td style="padding-bottom:16px">/.exec(html)?.[0] || '';
    expect(spacer).not.toMatch(/background|bgcolor/);
    expect(html).toMatch(/<td class="card" bgcolor="#f4f6f7" style="[^"]*background[^"]*"/);
    expect(html).not.toMatch(/<td class="card"[^>]*margin/);
  });

  test('@media margins on a box class follow the margin to the cell around it, as padding', () => {
    const host = memHost({ 'styles/m.css': '.card { background: #eee; margin: 0 0 24px; } @media (max-width: 600px) { .card { margin-bottom: 8px; padding: 4px; } }' });
    const { html } = compileMahSource('<head><link rel="stylesheet" href="../styles/m.css"></head><box class="card">a</box><box class="card">b</box><p class="card">c</p>', {
      path: 'emails/e.mah',
      host,
    });
    expect(html.match(/<td class="mah-m0" style="padding-bottom:24px">/g)).toHaveLength(2);
    expect(html).toMatch(/\.card \{ margin-bottom: 8px !important; padding: 4px !important; \}\s*\.mah-m0 \{ padding-bottom: 8px !important; \}/);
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

describe('classic Outlook', () => {
  const build = (body: string, css = '', bodyAttrs = '') =>
    compileMahSource(`<head><title>T</title><style>${css}</style></head><body width="600"${bodyAttrs}>${body}</body>`, { path: 'emails/e.mah', host: memHost({}) });

  test('text that inherits across a table gets its styles again, in an Outlook-only class', () => {
    const { html } = build('<box><row><col><p>a</p></col></row></box><h1>h</h1>', '.email { font-family: Georgia; color: #333; font-size: 16px; line-height: 1.5; } @media (max-width: 600px) { .email { font-size: 14px; } }', ' class="email"');
    expect(html).toContain('<!--[if mso]><style>\n.mah-o0 { font-family: Georgia; font-size: 16px; color: #333; line-height: 24px; mso-line-height-rule: exactly; }');
    expect(html).toContain('<p class="mah-o0">a</p>');
    // A heading keeps its own size and weight (a browser's), so neither is copied onto it.
    expect(html).toMatch(/\.mah-o1 \{ font-family: Georgia; color: #333; \}/);
    expect(html).toContain('<h1 class="mah-o1">h</h1>');
    // Other clients keep inheriting, so the @media rule still applies there.
    expect(html).not.toMatch(/<p[^>]*style="[^"]*font-size/);
  });

  test('unitless line heights get mso-line-height-alt in px', () => {
    const { html } = build('<p class="t">x</p>', '.t { font-size: 20px; line-height: 1.4; }');
    expect(html).toContain('mso-line-height-alt:28px');
  });

  test('lists are tables: marker cells as wide as the indent, item spacing as padding, numbering', () => {
    const { html } = build('<ul class="l"><li>a</li><li class="x">b</li></ul><ol type="i" start="2"><li>c</li><li>d</li></ol>', '.l { padding: 0 0 0 30px; margin: 0 0 12px; } .l li { margin-bottom: 8px; } @media (max-width: 600px) { .l li { margin-bottom: 2px; } }');
    expect(html).not.toMatch(/<(ul|ol|li)\b/);
    expect(html).toMatch(/<table width="100%" cellpadding="0" cellspacing="0" border="0" role="list" class="l mah-ul" style="[^"]*">|role="list" class="l mah-ul"/);
    expect(html).toMatch(/<td style="padding-bottom:12px">/);
    expect(html).toMatch(/width="30"[^>]*style="width:30px;padding-right:8px;text-align:right;box-sizing:border-box;padding-bottom:8px"[^>]*>&bull;<\/td>/);
    expect(html).toContain('class="x mah-li"');
    expect(html).toContain('>ii.</td>');
    expect(html).toContain('>iii.</td>');
    // Rules left in <style> follow the items, margins as padding.
    expect(html).toContain('.l .mah-li { padding-bottom: 2px !important; }');
  });

  test('a list with a Velocity loop keeps its rows around the loop; a numbered one stays a list', () => {
    const loop = build('<ul>\n#foreach($i in $items)\n<li>$i</li>\n#end\n</ul>');
    expect(loop.html).toMatch(/#foreach\(\$i in \$items\)\s*<tr role="listitem">/);
    const numbered = build('<ol>\n#foreach($i in $items)\n<li>$i</li>\n#end\n</ol>');
    expect(numbered.html).toContain('<ol>');
    expect(numbered.diagnostics.map((d) => d.code)).toEqual(['mah/list-velocity']);
    expect(numbered.diagnostics[0].message).toContain('write the whole list separately in each #if / #else branch');
  });

  test('dividers are tables with a top border on an empty cell', () => {
    const { html } = build('<hr><hr style="width:50%;border-top:2px dashed #f00;margin:24px auto">');
    expect(html).not.toContain('<hr');
    expect(html).toContain('<td style="border-top:1px solid #cccccc;font-size:0;line-height:0;mso-line-height-rule:exactly">&nbsp;</td>');
    // 24px over it, 8 of them already under the one before.
    expect(html).toContain('<td style="padding-top:16px;padding-bottom:24px">');
    expect(html).toMatch(/width="50%"[^>]*align="center"[^>]*class="mah-hr"/);
  });

  test('background images get VML for Word, its padding inside the rectangle', () => {
    const { html } = build('<box style="background:#123456 url(\'https://x.y/a b.png\') center / cover no-repeat;padding:24px">t</box>');
    expect(html).toContain('background="https://x.y/a b.png"');
    expect(html).toContain('url(https://x.y/a%20b.png)');
    expect(html).toContain('mso-padding-alt:0');
    expect(html).toContain('<v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:600px;">');
    expect(html).toContain('<v:fill type="frame" src="https://x.y/a b.png" color="#123456" aspect="atleast" origin="0.5,0.5" position="0.5,0.5" />');
    expect(html).toContain('<td style="padding:24px"><![endif]-->');
    expect(html).toContain('</td></tr></table></v:textbox></v:rect><![endif]-->');
  });

  test('bgcolor is hex only', () => {
    const { html } = build('<box style="background-color:rgb(255, 0, 0)">a</box><box style="background-color:navy">b</box><box style="background-color:rgba(0,0,0,.5)">c</box>');
    expect(html).toContain('bgcolor="#ff0000"');
    expect(html).toContain('bgcolor="#000080"');
    expect(html.match(/bgcolor=/g)).toHaveLength(2);
  });

  test('images go where the text around them is aligned, unless they have their own align', () => {
    const img = (src: string) => build(src).html.match(/<img[^>]*>/)![0];
    for (const tag of ['box']) {
      expect(img(`<${tag} style="text-align:center"><img src="a.png" alt=""></${tag}>`)).toContain('margin-left:auto;margin-right:auto');
      expect(img(`<${tag} style="text-align:right"><img src="a.png" alt=""></${tag}>`)).toMatch(/margin-left:auto(?!;margin-right:auto)/);
      expect(img(`<${tag} style="text-align:center"><img src="a.png" alt="" align="left"></${tag}>`)).not.toContain('margin');
      expect(img(`<${tag}><img src="a.png" alt=""></${tag}>`)).not.toContain('margin');
    }
  });

  test('images: fluid, and scaled to fit a column narrower than them', () => {
    const { html, diagnostics } = build('<row gap="20px"><col width="50%"><img src="a.png" width="600" height="300" alt=""></col><col>b</col></row>');
    // Half of the 600px, as it says, whichever column it is; the other one gives the gap.
    expect(html).toContain('<img src="a.png" width="300" height="150" alt="" border="0" style="display:block;border:0;max-width:100%;height:auto">');
    expect(diagnostics.map((d) => d.code)).toEqual(['mah/img-too-wide']);
    const second = build('<row gap="20px"><col>a</col><col width="50%"><img src="b.png" width="600" height="300" alt=""></col></row>');
    expect(second.html).toContain('<img src="b.png" width="300" height="150"');
  });

  test('a px cell with padding: the width attribute is its whole width (Word counts padding in it)', () => {
    const { html, diagnostics } = build('<row><col width="60px" style="padding-left:16px"><img src="i.png" width="60" alt=""></col><col>t</col></row>');
    expect(html).toMatch(/<td\s+width="76"/);
    expect(diagnostics).toEqual([]);
  });

  test('buttons: the border is on the cell', () => {
    const { html } = build('<btn href="https://x" style="background:#fff;border:2px solid #295a76;padding:12px 24px;color:#295a76">Go</btn>');
    expect(html).toMatch(/<td\s+align="center"\s+style="background:#fff;border:2px solid #295a76;mso-padding-alt:12px 24px 12px 24px"\s+bgcolor="#ffffff">/);
    expect(html).toMatch(/<a href="https:\/\/x" style="[^"]*padding:12px 24px;color:#295a76;word-break:normal">/);
    expect(html).not.toMatch(/<a [^>]*border:/);
    expect(html).toContain('border-collapse:separate');
  });

  test('hide-on: phones by a class; desktop inline, away from Outlook, shown on phones', () => {
    const { html } = build('<p hide-on="mobile">m</p><p hide-on="desktop">d</p><btn href="x" width="200" hide-on="desktop" style="background:#000;border-radius:4px;padding:10px;line-height:20px">B</btn><p hide-on="phone">x</p>');
    expect(html).toContain('<p class="mah-hm600">m</p>');
    expect(html).toContain('<!--[if !mso]><!-->\n        <p class="mah-hd600" style="display:none;mso-hide:all;max-height:0;overflow:hidden">d</p>\n        <!--<![endif]-->');
    expect(html).toContain('.mah-hm600 { display: none !important; }');
    expect(html).toContain('.mah-hd600 { display: block !important; max-height: none !important; overflow: visible !important; }');
    expect(html).toContain('.mah-hdt600 { display: table !important;');
    // Hidden on desktop: no VML button for Outlook.
    expect(html).not.toContain('v:roundrect');
    expect(build('<p hide-on="phone">x</p>').diagnostics.map((d) => d.code)).toEqual(['mah/hide-on']);
  });

  test('fluid rows: inline-block columns with Outlook-only cells of the same widths', () => {
    const { html } = build('<row fluid gap="20px"><col width="200px"><p>a</p></col><col><p>b</p></col></row>');
    // The gap is beside and under the column before it: one that wraps starts at the same edge.
    expect(html).toContain('<!--[if mso]><td width="220" valign="top" style="width:220px;font-size:16px;padding-right:20px"><![endif]--><div class="mah-s600 mah-fw600-36_66p" style="display:inline-block;vertical-align:top;width:100%;max-width:220px;font-size:16px"><div class="mah-fr600-0 mah-fb600-0" style="padding-right:20px;padding-bottom:20px">');
    expect(html).toContain('<!--[if mso]><td width="380" valign="top" style="width:380px;font-size:16px"><![endif]--><div class="mah-s600 mah-fw600-63_33p" style="display:inline-block;vertical-align:top;width:100%;max-width:380px;font-size:16px">');
    expect(html).toMatch(/@media \(max-width: 600px\) \{\s*\.mah-fr600-0 \{ padding-right: 0 !important; \}/);
    expect(html).toMatch(/@media screen and \(min-width: 601px\) \{\s*\.mah-fb600-0 \{ padding-bottom: 0 !important; \}/);
    // Nothing between the columns: a space would wrap the last one.
    expect(html).toMatch(/<\/div><!--\[if mso\]><\/td><!\[endif\]--><!--\[if mso\]><td/);
  });

  test('full-bleed sections: the band spans the window, the content keeps the email width', () => {
    const { html } = build('<box full-bleed style="background:#eee"><p>x</p></box><p>after</p>');
    expect(html).toContain('<!--[if mso]><table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->\n      <div>');
    expect(html).toMatch(/<td style="background:#eee" bgcolor="#eeeeee">\s*<!--\[if mso\]><table role="presentation" align="center" width="600"[^>]*><tr><td><!\[endif\]-->\s*<div style="max-width:600px;margin:0 auto">/);
    expect(html.match(/max-width:600px;margin:0 auto/g)).toHaveLength(2);
  });

  test('grid: rows of equal cells, row gap as padding, the last row padded with cells hidden on phones', () => {
    const { html } = build('<grid cols="3" gap="16px" class="g"><p>1</p><p>2</p><p>3</p><p>4</p></grid>', '.g p { color: red; }');
    expect(html).toContain('class="g mah-grid"');
    // 600 less two gaps, and the gap in the cells after the first.
    expect(Array.from(html.matchAll(/<td\s+width="(\d+)"/g), (m) => m[1])).toEqual(['189', '205', '205', '189', '205', '205']);
    expect(html).toContain('<td style="padding-top:16px">');
    expect(html.match(/mah-hm600/g)!.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('<p style="color:red">1</p>');
  });

  test('menu: inline-block links, Outlook cells, separators hidden on phones', () => {
    const { html } = build('<menu separator="|" class="m"><a href="/a">A</a><a href="/b">B</a></menu>', '.m a { color: #0068a5; }');
    expect(html).toContain('<a href="/a" style="color:#0068a5;display:inline-block;padding:5px 15px">A</a>');
    expect(html).toContain('<!--[if mso]><td style="padding:5px 15px"><![endif]-->');
    expect(html).toContain('<span class="mah-menu-sep mah-hm600" aria-hidden="true" style="display:inline-block;padding:5px 0 5px">|</span>');
    const vertical = build('<menu layout="vertical"><a href="/a">A</a><a href="/b">B</a></menu>').html;
    expect(vertical.match(/<td align="center" style="padding:5px 15px">/g)).toHaveLength(2);
  });

  test('social: linked icons in one row of cells, sized', () => {
    const { html } = build('<social size="24" gap="10px"><a href="https://f" icon="cid:fb" title="Facebook"></a><a href="https://y"><img src="cid:yt" alt="YouTube"></a></social>');
    expect(html).toContain('align="center" class="mah-social"');
    expect(html).toContain('<img src="cid:fb" width="24" height="24" alt="Facebook"');
    expect(html).toContain('<img src="cid:yt" alt="YouTube" width="24" height="24"');
    expect(html).toContain('<td valign="middle" style="padding-left:10px">');
  });

  test('video: a linked poster (YouTube’s own thumbnail), else a link', () => {
    const yt = build('<video src="https://youtu.be/dQw4w9WgXcQ" title="Watch"></video>');
    expect(yt.html).toContain('<div class="mah-video"><a href="https://youtu.be/dQw4w9WgXcQ" title="Watch"><img src="https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg" width="600" alt="Watch"');
    const vimeo = build('<video src="https://vimeo.com/1" title="Clip"></video>');
    expect(vimeo.html).toContain('<a href="https://vimeo.com/1" title="Clip">Clip</a>');
    expect(vimeo.diagnostics.map((d) => d.code)).toEqual(['mah/video-poster']);
  });

  test('svg: warned', () => {
    expect(build('<svg></svg><img src="a.svg" alt="">').diagnostics.map((d) => d.code)).toEqual(['mah/svg', 'mah/img-svg']);
  });

  test('document: AllowPNG, X-UA-Compatible, long words break, quiet preheader', () => {
    const { html } = compileMahSource('<head><meta name="preheader" content="P"></head><p>x</p>', { path: 'e.mah', host: memHost({}) });
    expect(html).toContain('<o:AllowPNG/>');
    expect(html).toContain('<!--[if !mso]><!--><meta http-equiv="X-UA-Compatible" content="IE=edge"><!--<![endif]-->');
    expect(html).toContain('style="overflow-wrap:break-word;word-break:break-word"');
    expect(html).toMatch(/<div\s+aria-hidden="true"\s+style="display:none;[^"]*mso-hide:all">P &#847;/);
  });
});

test('example project exists', () => {
  expect(existsSync('examples/nest-retirement/emails/Retirement.mah')).toBe(true);
});

describe('stylesheets', () => {
  const html = (files: Record<string, string>, body = '<p class="x">Hi</p>', head = '<link rel="stylesheet" href="../styles/a.css">') => {
    const src = `<head>${head}</head>\n<body>${body}</body>`;
    return compileMahSource(src, { path: 'emails/a.mah', host: { readFile: (p: string) => files[p] } });
  };

  test('imports and custom properties are written out', () => {
    const out = html(
      { 'styles/a.css': '@import "tokens.css";\n.x { color: var(--ink); margin: var(--gap, 4px) 0; border: 1px solid var(--line, var(--ink)); --own: 9px; padding: var(--own); }\n@media (max-width: var(--bp)) { .x { color: var(--brand); } }', 'styles/tokens.css': ':root { --brand: #123456; --ink: var(--brand); --bp: 480px; }' },
      '<p class="x">Hi</p><p style="color: var(--brand)">You</p>',
    );
    expect(out.html).not.toMatch(/var\(|--(ink|brand|own)/);
    for (const part of ['color:#123456', 'margin:4px 0', 'border:1px solid #123456', 'padding:9px', '@media (max-width: 480px)']) expect(out.html).toContain(part);
    expect(out.diagnostics.map((d) => d.code)).toEqual(['mah/css-var-scope']);
  });
  test('one sheet’s names count in the next, the last :root wins, and an @import can ask for a width', () => {
    const files = { 'styles/a.css': ':root { --c: red; }', 'styles/b.css': '@import url("c.css") (max-width: 500px);\n.x { color: var(--c); }\n:root { --c: #00ff00; }', 'styles/c.css': '.x { font-size: 20px; }' };
    const out = html(files, undefined, '<link rel="stylesheet" href="../styles/a.css"><link rel="stylesheet" href="../styles/b.scss">').html;
    expect(out).toContain('color:#00ff00');
    expect(out).toMatch(/@media \(max-width: 500px\) \{\s*\.x \{ font-size: 20px !important/);
  });
  test('what can’t be read is told where it is', () => {
    const said = html({ 'styles/a.css': '.y { color: blue; }\n@import "gone.css";\n@import "a.css";\n@import "old.scss";\n.x { color: var(--nobody); }', 'styles/old.scss': '$a: 1px;' }).diagnostics;
    expect(said.map((d) => [d.level, d.code, d.file, d.line])).toEqual([
      ['error', 'mah/style-missing', 'styles/a.css', 2],
      ['error', 'mah/style-loop', 'styles/a.css', 3],
      ['error', 'mah/sass', 'styles/a.css', 4],
      ['warning', 'mah/css-var', 'emails/a.mah', undefined],
    ]);
  });
  test('names that go round stop', () => expect(html({ 'styles/a.css': ':root { --a: var(--b); --b: var(--a); }\n.x { color: var(--a); }' }).html).toContain('Hi'));
});
