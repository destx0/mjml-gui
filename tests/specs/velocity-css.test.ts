/** Velocity in `class="…"`, `style="…"` and `<style>`: kept as written, no false problems, right in what is sent. */
import { cssIndex, queryable } from '../../src/codeEditor/cssClasses';
import { blankVelocity, cssShadow } from '../../src/codeEditor/cssShadow';
import { sourceTags } from '../../src/codeEditor/sourceTags';
import { unknownNames } from '../../src/codeEditor/unknownNames';
import { valueDiagnostics } from '../../src/codeEditor/valueChecks';
import { velocityProblems } from '../../src/codeEditor/vmBlocks';
import { compileMahSource } from '../../src/mah/compile';
import { parseCss, parseDecls, printCss, printStyle } from '../../src/mah/css';
import { classWords, firstBranches } from '../../src/mah/cssVelocity';
import { withValues } from '../../src/mah/editor/attrs';
import { formatMah } from '../../src/mah/format';
import { parseMah } from '../../src/mah/parse';
import { velocity } from '../../src/templating/velocity';

const compile = (src: string) => compileMahSource(src, { path: 'emails/T.mah', host: { readFile: () => undefined } as any }).html;
const render = (src: string, data: Record<string, unknown>) => (velocity as any).render(src, data) as string;

describe('declarations', () => {
  const again = (style: string) => printStyle(parseDecls(style));
  test.each([
    ['color:$c;padding:${pad}px $!{a.b("x;y")}', undefined],
    ['#if($a)color: red;#{else}color: $c;#end margin:0', undefined],
    ['color:red;$styles', undefined],
    ['$side-color:red', undefined],
    ['width:#if($a)10px#{else}20px#end;margin:0', undefined],
    ['#if($a) color: red #end', undefined],
    ['#if($a == "x;y") color: red; #elseif($b) #if($c) margin: 0; #end #end color:blue', undefined],
    ['#set($x = 1) color:$x', undefined],
    ['COLOR:Red', 'color:Red'],
  ])('%s', (style, out) => expect(again(style)).toBe(out ?? style));

  test('a condition that ends without ; gets one before what comes next', () => {
    expect(again('#if($a)color:red#end margin:0')).toBe('#if($a)color:red#end;margin:0');
  });
  test('a note is dropped: in one line it would take the rest along', () => {
    expect(again('color:red; #* why *# margin:0')).toBe('color:red;margin:0');
  });
});

describe('what is sent', () => {
  const src = `<head>
<style>
.hero { background: $heroBg; padding: \${pad}px; #if($dark) color: white; #else color: black; #end }
.btn-\${size} { color: red; }
#if($wide)
.a { width: 10px; }
#else
.a { width: 20px; }
#end
@media (max-width: \${bp}px) { .hero { padding: $!{pad}px; #if($x) margin: 0; #end } }
</style>
</head>
<body width="600">
  <p class="hero btn-\${size} #if($active == "yes")on#end" style="#if($a == "x;y")color: red;#end font-size: \${fs}px">Two</p>
</body>`;
  const html = compile(src);

  test('conditions and variables stay whole, in the email and in <style>', () => {
    expect(html).toContain(`class='hero btn-${'$'}{size} #if($active == "yes")on#end'`);
    expect(html).toContain('background:$heroBg;padding:${pad}px;#if($dark) color: white; #else color: black; #end');
    expect(html).toContain('#if($a == "x;y")color: red;#end font-size:${fs}px');
    // Its elements have inline styles: like a media query it has to win over them.
    expect(html).toMatch(/#if\(\$wide\)\s*\.a \{ width: 10px !important; \}\s*#else\s*\.a \{ width: 20px !important; \}\s*#end/);
    expect(html).toContain('.btn-${size} { color: red !important; }');
    expect(html).toContain('.hero { padding: $!{pad}px !important; #if($x) margin: 0 !important; #end }');
  });

  test('and give the right email for each case', () => {
    const yes = render(html, { heroBg: '#eee', pad: 8, dark: true, size: 'l', wide: true, bp: 480, x: true, active: 'yes', a: 'x;y', fs: 14 });
    expect(yes).toMatch(/class='hero btn-l on'/);
    expect(yes).toMatch(/background:#eee;padding:8px; color: white; +color: red; font-size:14px/);
    expect(yes).toContain('.a { width: 10px !important; }');
    expect(yes).not.toContain('.a { width: 20px');
    expect(yes).toContain('@media (max-width: 480px)');
    const no = render(html, { heroBg: '#eee', pad: 8, dark: false, size: 'l', wide: false, bp: 480, x: false, active: 'no', a: '', fs: 14 });
    expect(no).toMatch(/class='hero btn-l '/);
    expect(no).toMatch(/color: black; +font-size:14px/);
    expect(no).toContain('.a { width: 20px !important; }');
  });

  test('Format and the parser keep them', () => {
    const [p] = (parseMah(src).doc.children.find((n: any) => n.name === 'body') as any).children.filter((n: any) => n.type === 'element');
    expect(p.attrs.map((a: any) => a.name)).toEqual(['class', 'style']);
    expect(p.attrs[0].value).toBe('hero btn-${size} #if($active == "yes")on#end');
    const once = formatMah(src);
    expect(formatMah(once)).toBe(once);
    for (const part of ['#if($active == "yes")on#end', '#if($a == "x;y")color: red;#end', '.btn-${size} { color: red; }', '#if($dark) color: white; #else color: black; #end']) expect(once).toContain(part);
  });

  test('a setting changed in Design leaves them where they are', () => {
    const attrs = [{ name: 'style', value: '#if($a)color: red;#end padding:${p}px;$more' }];
    expect(withValues(attrs, { 'style:margin': '0' })[0].value).toBe('#if($a)color: red;#end padding:${p}px;$more;margin:0');
    expect(withValues(attrs, { 'style:padding': '4px' })[0].value).toBe('#if($a)color: red;#end padding:4px;$more');
  });

  test('a stylesheet is printed as it was read, a line for each directive', () => {
    const css = '#if($wide)\n.a { width: 1px; }\n#end\n$css\n.b-$x { color: $c; }';
    expect(printCss(parseCss(css))).toBe(css);
    // An id called `end` is no directive.
    expect(printCss(parseCss('#end { color: red; } a { b: c; }'))).toBe('#end { color: red; }\na { b: c; }');
  });

  test('the canvas shows the first branch', () => {
    expect(firstBranches('#if($a)x#{else}y#end z #fff')).toBe('x z #fff');
  });
});

describe('no false problems', () => {
  test('the CSS the linter sees has every offset, and nothing of Velocity in it', () => {
    const src = '<head><style>\n$css\n#if($w)\n.a-${s}:hover { color: $c; $styles; }\n#end\n</style></head>\n<p style="#if($a == "}")color: red;#{else}color: $c;#end colr: 1">x</p>';
    const css = cssShadow(src);
    expect(css).toHaveLength(src.length);
    expect(css.split('\n').map((l) => l.length)).toEqual(src.split('\n').map((l) => l.length));
    expect(css).not.toMatch(/[$]|#(if|else|end|\{)/);
    expect((css.match(/\{/g) ?? []).length).toBe((css.match(/\}/g) ?? []).length);
    // A real mistake is still there.
    expect(css.indexOf('colr')).toBe(src.indexOf('colr'));
  });

  test('two branches are no double property, a made-up name no unknown one', () => {
    const props = (css: string) => [...blankVelocity(css).matchAll(/(?:^|[;{\s])([\w-]+)\s*:/g)].map((m) => m[1]);
    const twice = props('#if($a) color: red; #else color: blue; #end margin: 0;').filter((p) => p === 'color');
    expect(twice.length).toBeLessThan(2);
    expect(props('margin-$side: 4px; $p: 1; #if($a)width#{else}height#end: 1px').every((p) => p.startsWith('--'))).toBe(true);
    // Only in a condition: it is read like any other.
    expect(props('#if($a) colr: red; #end')).toEqual(['colr']);
    expect(blankVelocity('width: #if($a)10px !important#{else}20px#end;').replace(/\s+/g, ' ')).toBe('width: 10px !important ;');
  });

  test('class names: whole ones only, from every branch', () => {
    const names = (v: string) => classWords(v).map((w) => w.name);
    expect(names('card btn-$size ${x} #if($a == "b c")on#{else}off big#end last')).toEqual(['card', 'on', 'off', 'big', 'last']);
    expect(names('btn#if($a)-big#end #if($a) x #if($b)y#end#end')).toEqual(['x', 'y']);
    const value = 'a #if($q)bb#end';
    classWords(value).forEach((w) => expect(value.slice(w.start, w.start + w.name.length)).toBe(w.name));
  });

  test('no hint for a class Velocity makes, one for a class that isn’t there', () => {
    const src = '<head><style>.btn-${size} { color: red } .on { color: red }</style></head><body><p class="btn-xl x-$y #if($a == "nope")on#{else}onn#end">x</p></body>';
    const hints = unknownNames(src, { names: { classes: new Set(['card']) } } as any);
    expect(hints.map((h) => src.slice(h.start, h.end))).toEqual(['onn']);
  });

  test('the classes and selectors of a file with Velocity in them', () => {
    const src = '<style>.btn-${size} .in { color: red } #if($a) .on { color: ${c} } #end .z$!{a.b} { }</style><p class="on btn-$x #if($q == "k")in#end">x</p>';
    const index = cssIndex(src);
    expect(index.rules.map((r) => r.selector)).toEqual(['.btn-${size} .in', '.on', '.z$!{a.b}']);
    expect(index.selectorClasses.map((c) => c.name)).toEqual(['in', 'on']);
    expect(index.uses.map((c) => c.name)).toEqual(['on', 'in']);
    expect(queryable('.btn-${size}')).toBeNull();
  });

  test('an attribute ends after Velocity’s own quotes', () => {
    const [p] = sourceTags('<p class="#if($a == "x")on#end" style=\'color: $m.get(\'k\')\' id="z">');
    expect(p.attrs.map((a) => [a.name, a.value])).toEqual([['class', '#if($a == "x")on#end'], ['style', "color: $m.get('k')"], ['id', 'z']]);
    // Never closed: as before.
    expect(sourceTags('<p class="#if($a" id="z">')[0].attrs.map((a) => a.name)).toEqual(['class', 'id']);
  });

  test('values', () => {
    const src = '<body><box class="$c" style="padding: ${p}px" padding="${p}px" bg="$bg"><p align="$al" style="#if($a)color: red;#end">x</p></box></body>';
    expect(valueDiagnostics(src, {} as any)).toEqual([]);
    expect(velocityProblems(src)).toEqual([]);
  });
});

test('a ? b : c is an error with a way out: Java’s Velocity stops at it', () => {
  const [p] = velocityProblems("<p class=\"a ${active ? 'on' : ''}\">x</p>");
  expect(p).toMatchObject({ severity: 'error', code: 'velocity/malformed', fix: { text: '#if($active)on#end' } });
  expect(velocityProblems("${a.b == 1 ? x : 'y'}")[0].fix?.text).toBe('#if($a.b == 1)$x#{else}y#end');
  for (const ok of ['${a}', '$!{a.b(1)[0].c}', "${a|'none'}", '${a.b("}")}', '{{a}}']) expect(velocityProblems(ok)).toEqual([]);
});
