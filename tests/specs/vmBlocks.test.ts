import { readFileSync, readdirSync } from 'node:fs';
import { blockLabel, blockOf, scanVm, velocityProblems } from '../../src/codeEditor/vmBlocks';
import { expressionProblem } from '../../src/codeEditor/vmExpression';
import { MAH_DEMO_FILES } from '../../src/mah/editor/demoFiles';
import { WELCOME_FILES } from '../../src/mah/editor/welcomeFiles';

describe('VM comment blocks', () => {
  const SRC = `<mjml>
  <!--[vm #set($name = "there")]-->
  <mj-body>
    <!--[vm #if($lead.Tier == "Gold")]-->
    <mj-section></mj-section>
    <!--[vm #elseif($lead.Tier == "Silver")]-->
    <mj-section></mj-section>
    <!--[vm #else]-->
    <!--[vm #foreach($item in $items)]-->
    <mj-section></mj-section>
    <!--[vm #end]-->
    <!--[vm #end]-->
    <!--[vm ## a note]-->
    <!--[vm #if($a)#set($b = "#end")#end]-->
    <!-- plain comment -->
  </mj-body>
</mjml>`;

  test('reads directives and pairs blocks', () => {
    const scan = scanVm(SRC);
    expect(scan.directives.map((d) => `${d.keyword}:${d.role}`)).toEqual([
      'set:line', 'if:open', 'elseif:mid', 'else:mid', 'foreach:open', 'end:close', 'end:close', '##:line', 'if:line',
    ]);
    expect(scan.blocks).toEqual([
      { open: 1, mids: [2, 3], close: 6 },
      { open: 4, mids: [], close: 5 },
    ]);
    expect(scan.stray).toEqual([]);
    expect(blockOf(scan, 3)).toBe(scan.blocks[0]);
    expect(blockOf(scan, 0)).toBeNull();
    expect(SRC.slice(scan.directives[1].start, scan.directives[1].end)).toBe('<!--[vm #if($lead.Tier == "Gold")]-->');
  });

  test('unclosed and stray directives', () => {
    const scan = scanVm('<!--[vm #end]--><!--[vm #foreach($i in $x)]--><!--[vm #else]--><!--[vm #if($y)]-->');
    expect(scan.stray).toEqual([0]); // #end with nothing open (a #foreach may have an #else)
    expect(scan.blocks.map((b) => b.close)).toEqual([null, null]);
  });

  test('labels stay short', () => {
    expect(blockLabel('#if($a == 1)')).toBe('#if($a == 1)');
    expect(blockLabel(`#if(${'x'.repeat(60)})`, 20)).toHaveLength(20);
  });
});

const said = (src: string) => velocityProblems(src).map((d) => `${d.code!.replace('velocity/', '')}:${src.slice(d.start, d.end)}`);

describe('plain Velocity', () => {
  test('forms blocks, inside attributes and text too, also with comments', () => {
    const src = `<body>
  #if($a)
  <p class="x #if($b)y#{else}z#end">Hi #if(!$c) you#end</p>
  <!--[vm #elseif($d == ")")]-->
  #foreach($i in $list.get("#end"))
  <p>$i</p>
  #end
  #end
</body>`;
    const { directives, blocks, stray } = scanVm(src);
    const code = (i: number | null) => (i === null ? null : directives[i].code);
    expect(blocks.map((b) => [code(b.open), b.mids.map(code), code(b.close)])).toEqual([
      ['#if($a)', ['#elseif($d == ")")'], '#end'],
      ['#if($b)', ['#{else}'], '#end'],
      ['#if(!$c)', [], '#end'],
      ['#foreach($i in $list.get("#end"))', [], '#end'],
    ]);
    expect(stray).toEqual([]);
    expect(velocityProblems(src)).toEqual([]);
  });

  test('says what is not closed, in the form it is written', () => {
    expect(velocityProblems('#if($a)\n<p>x</p>')[0].message).toBe('#if is never closed: add #end where it should stop');
    expect(velocityProblems('<!--[vm #if($a)]-->\n<p>x</p>')[0].message).toContain('add <!--[vm #end]--> where');
    expect(said('<p>x</p>\n#end')).toEqual(['stray:#end']);
    expect(said('#else\n<p>x</p>')).toEqual(['stray:#else']);
    expect(said('#if($a)a#else b#elseif($c)d#end')).toEqual(['stray:#elseif($c)']);
    expect(velocityProblems('#if($a)a#else b#else c#end')[0].message).toContain('after the #else');
  });

  test('says which condition is empty or malformed, and where', () => {
    expect(said('#if()a#end')).toEqual(['empty:#if()']);
    expect(said('#if($a)a#elseif( )b#end')).toEqual(['empty:#elseif( )']);
    expect(said('<!--[vm #if()]-->a<!--[vm #end]-->')).toEqual(['empty:<!--[vm #if()]-->']);
    expect(said('#foreach($i in )a#end')).toEqual(['malformed:in']);
    expect(said('#if($a = = 1)a#end')).toEqual(['malformed:= =']);
    expect(velocityProblems('#if($a = = 1)a#end')[0].fix).toEqual({ title: 'Change to ==', text: '==' });
    expect(said('<!--[vm #if($a = = 1)]-->a<!--[vm #end]-->')).toEqual(['malformed:= =']);
    expect(said('#if $a\n<p>x</p>\n#end')).toEqual(['empty:#if']);
    // Half written: only that, and the #end still belongs to it.
    expect(said('#if($a == 1\n<p>(x)</p>\n#end')).toEqual(['malformed:#if($a == 1']);
    expect(said('<p>#if($a == "x)b</p>\n<p class="c">#end</p>')).toEqual(['malformed:#if($a == "x)b']);
  });

  test('leaves alone what is not Velocity, or is switched off', () => {
    for (const src of [
      '<a href="#end">x</a><a href=\'#else\'>y</a>',
      '<style>#end { color: #fff } #else, p { color: #abcdef }</style>',
      '<!-- #if($a) not used #end #end -->',
      '#[[ #if( ]]#',
      '\\#if($a)',
      '## #if($a)\n<p>x</p>',
      '#* #end *#',
      '<p>#if you like, #1 and #hashtag (see it)</p>',
      '<p>#ending #iffy $5 # $</p>',
      '#set($a = {"b": [1, 2]})#macro(row $x)<p>$x</p>#end#row($a)',
      '#@wrap($a)<p>x</p>#end',
      '<!--[if mso]>#if($a)<table>#end<![endif]-->',
      '#if({{shown}})<p>x</p>#end',
      '#if($a)#if($b)x#end#end',
    ])
      expect([src, said(src)]).toEqual([src, []]);
  });

  test('conditions Velocity reads', () => {
    for (const c of [
      '$a', '!$a', '!$!a.b', '! $a', '$a.b.get("x y").c[0].d', '${a}', '$!{a.b}', '$a && $b || !($c == "d")', '$a.size() > 0', '$a == \'x\'', '$a eq "b" and not $c or $d ne 3',
      '-1 < $a', '$a % 2 == 0', '$a - 1 > $b-c', '$velocityCount == 1.5', '"a$b" == $c', 'true', '$a != null', '$foreach.hasNext', '$a.equals("(")', '$a["key"]', '($a)', '$a.b($c.d(1), "e") >= .5', '{{prop}} == 1', '$a &amp;&amp; $b', '$a==1&&$b', '\n  $a\n  && $b\n',
    ])
      expect([c, expressionProblem(c, 'if')]).toEqual([c, null]);
    for (const c of ['$i in $items', '$i in [1..$n]', '${i} in $a.b()', '$i in ["a", "b"]', '$i in {"a": 1}']) expect([c, expressionProblem(c, 'foreach')]).toEqual([c, null]);
    for (const c of ['$a = 1', '$a.b = "x"', '$a = $b.c("=") + 1', '$a = {}', '$a = []', '$a = !$b', '$a = "$b $c"']) expect([c, expressionProblem(c, 'set')]).toEqual([c, null]);
  });

  test('conditions it cannot', () => {
    const at = (c: string, k: 'if' | 'foreach' | 'set' = 'if') => {
      const p = expressionProblem(c, k)!;
      return [c.slice(p.start, p.end), p.fix];
    };
    expect(at('$a = 1')).toEqual(['=', '==']);
    expect(at('$a === 1')).toEqual(['===', '==']);
    expect(at('$a ! = 1')).toEqual(['! =', '!=']);
    expect(at('$a & $b')).toEqual(['&', '&&']);
    expect(at('$a => 1')).toEqual(['=>', '>=']);
    expect(at('$a == Gold')).toEqual(['Gold', '"Gold"']);
    expect(at('$a ==')).toEqual(['==', undefined]);
    expect(at('&& $a')).toEqual(['&&', undefined]);
    expect(at('$a $b')).toEqual(['$b', undefined]);
    expect(at('($a')).toEqual(['(', undefined]);
    expect(at('$a)')).toEqual([')', undefined]);
    expect(at('$ == 1')).toEqual(['$', undefined]);
    expect(at('$a ; $b')).toEqual([';', undefined]);
    expect(at('i in $items', 'foreach')).toEqual(['i', undefined]);
    expect(at('$i : $items', 'foreach')).toEqual([':', 'in']);
    expect(at('$a == 1', 'set')).toEqual(['==', '=']);
  });

  test('the shipped emails and the examples have no problems', () => {
    const files: Record<string, string> = { ...WELCOME_FILES, ...MAH_DEMO_FILES };
    for (const dir of ['examples/nest-retirement', 'examples/little-wren'])
      for (const sub of ['emails', 'components']) for (const f of readdirSync(`${dir}/${sub}`)) if (f.endsWith('.mah')) files[`${dir}/${sub}/${f}`] = readFileSync(`${dir}/${sub}/${f}`, 'utf8');
    for (const [path, src] of Object.entries(files)) if (/\.mah$/.test(path)) expect([path, velocityProblems(src)]).toEqual([path, []]);
  });

  test('stays fast on a big file', () => {
    const src = '#if($a.b == "c")\n<row><col><p style="color: #fff">Hi $name</p></col></row>\n#else\n<p>x</p>\n#end\n'.repeat(1500);
    const from = performance.now();
    expect(velocityProblems(src)).toEqual([]);
    expect(performance.now() - from).toBeLessThan(250);
  });
});
