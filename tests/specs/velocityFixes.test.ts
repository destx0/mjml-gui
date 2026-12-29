/** Velocity written slightly wrong, put right: only what can mean one thing. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyVelocityFixes, velocityFixDiagnostics, velocityFixes, withoutFixable } from '../../src/codeEditor/velocityFixes';
import { velocityProblems } from '../../src/codeEditor/vmBlocks';
import { checkHtml } from '../../src/codeEditor/htmlChecks';
import { EXAMPLE_EMAIL } from '../../src/htmlTools/example';
import { runTools } from '../../src/htmlTools/tools';
import { DEFAULT_TOOLS } from '../../src/htmlTools/toolsInfo';
import * as MAILS from '../velocityMails';

const fixed = (s: string) => {
  const once = applyVelocityFixes(s, velocityFixes(s));
  expect(velocityFixes(once)).toEqual([]);
  return once;
};

/** Wrong, right, and what Java prints with DATA. */
const CASES: [wrong: string, right: string, prints: string][] = [
  ['#if($a &amp;&amp; $n &gt; 1)y#end', '#if($a && $n > 1)y#end', 'y'],
  ['#if($n &lt;= 2 || $b)y#end', '#if($n <= 2 || $b)y#end', 'y'],
  ['#if($a == &quot;x&quot;)y#end', '#if($a == "x")y#end', 'y'],
  ['#if($a&nbsp;== "x")y#end', '#if($a == "x")y#end', 'y'],
  ['#if($a == "x &amp; y" &amp;&amp; $a)y#{else}n#end', '#if($a == "x &amp; y" && $a)y#{else}n#end', 'n'],
  ['#if($a = "x")y#end', '#if($a == "x")y#end', 'y'],
  ['#if($a === "x" & $n > 1)y#end', '#if($a == "x" && $n > 1)y#end', 'y'],
  ['#if($a == “x”)y#end', '#if($a == "x")y#end', 'y'],
  ['#if($a == ‘x’)y#end', "#if($a == 'x')y#end", 'y'],
  ['#if($a AND NOT $z)y#end', '#if($a and not $z)y#end', 'y'],
  ['#if($z)x#else if($a)y#end', '#if($z)x#elseif($a)y#end', 'y'],
  ['#if($z)x#elseIf($a)y#end', '#if($z)x#elseif($a)y#end', 'y'],
  ['#if($z)x#elsif ($a = "x")y#else n#end', '#if($z)x#elseif($a == "x")y#else n#end', 'y'],
  ['#IF($a)y#ELSE n#END', '#if($a)y#else n#end', 'y'],
  ['#if($a)y#endif z', '#if($a)y#end z', 'y z'],
  ['#set(q = "x")$q', '#set($q = "x")$q', 'x'],
  ['#set($q == “x”)$q', '#set($q = "x")$q', 'x'],
  ['#foreach(i in $l)$i#end', '#foreach($i in $l)$i#end', '12'],
  ['#foreach($i of l)$i#end', '#foreach($i in $l)$i#end', '12'],
  ['Hi ${ a } $!{ z }.', 'Hi ${a} $!{z}.', 'Hi x .'],
  ['#\n  if($a)y#\nend', '#if($a)y#end', 'y'],
  ['# if($a)\n# end\nz', '#if($a)\n#end\nz', 'z'],
  ['<!--[if mso]>#if($a = "x")y#end<![endif]-->', '<!--[if mso]>#if($a == "x")y#end<![endif]-->', '<!--[if mso]>y<![endif]-->'],
];
const DATA = { a: 'x', b: '', n: 2, l: [1, 2] };

describe('slightly broken Velocity', () => {
  test.each(CASES)('%s', (wrong, right) => {
    expect(fixed(wrong)).toBe(right);
    expect(velocityProblems(right)).toEqual([]);
    expect(velocityFixDiagnostics(wrong).length).toBeGreaterThan(0);
  });

  test('a condition over several lines keeps its lines', () => {
    expect(fixed('#if($a == "x"\n   &amp;&amp; $b\n   || $n &gt; 1)\ny\n#end')).toBe('#if($a == "x"\n   && $b\n   || $n > 1)\ny\n#end');
  });

  test('guesses are left alone', () => {
    for (const s of [
      '#if($a) x',
      '#if($a) x #end #end',
      '#if(a == "x")y#end',
      '#if($a == "x" y#end',
      '#if($a == "x)y#end',
      '#if $a y#end',
      '#if($a))y#end',
      '#if($a = 1 = )y#end',
      '#if(a = “x”)y#end',
    ])
      expect([s, fixed(s)]).toEqual([s, s]);
  });

  test('text, links, styles and switched-off code are left alone', () => {
    for (const s of [
      '<style>#End { color: red } #IF, #Else { x: y }</style>',
      '<a href="#End">x</a> #if($a)<a href="#End">y</a>#end',
      '#if($a)#End of the month#end',
      'Order # end of line',
      '#if($a)Seat # end of row#end',
      'Choose # if (you like) or #IF (you must)',
      '#if($a)x#else if you like#end',
      '## #if($a = 1)\n#* #IF($a) *##[[ #END ${ a } ]]#<!-- #if($a = 1) -->',
      '\\#IF($a) \\${ a }',
      '<script>`${ a }`</script>',
      'costs $ {a} {{ b }}',
      '#macro(IF $x)x#end #IF($a)',
      '#if($a == "x &amp; “y” AND")z#end',
      '#if($map.AND || $a.OR)z#end',
    ])
      expect([s, fixed(s)]).toEqual([s, s]);
  });

  test('right templates have nothing to fix', () => {
    const mails = Object.values(MAILS).flatMap((v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap((x) => (typeof x === 'string' ? [x] : Array.isArray(x) ? x.filter((y) => typeof y === 'string') : [])) : [])) as string[];
    expect(mails.length).toBeGreaterThan(10);
    const dir = join(process.cwd(), 'private/templates');
    const own = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.vm')).map((f) => readFileSync(join(dir, f), 'utf8')) : [];
    for (const s of [EXAMPLE_EMAIL, ...mails, ...own]) {
      expect(velocityFixes(s)).toEqual([]);
      expect(velocityFixDiagnostics(s)).toEqual([]);
    }
  });

  test('a ${ that never closes is marked, not in the list', () => {
    const src = 'Hi ${a, bye';
    expect(velocityFixes(src)).toEqual([]);
    expect(velocityFixDiagnostics(src).map((d) => d.fix?.text)).toEqual(['${a}']);
    expect(velocityFixDiagnostics("${a|'none'} ${a.b('x')} ${a[0]}")).toEqual([]);
  });

  test('each is marked once, by the one that knows the fix', () => {
    const src = '#if($a = “x”)y#end #if($a) z';
    expect(withoutFixable(src, checkHtml(src)).map((d) => d.code)).toEqual(['velocity/unclosed']);
  });

  const TOOL = join(process.cwd(), 'tools/java-velocity');
  const hasJava = existsSync(join(TOOL, 'lib'));
  (hasJava ? test : test.skip)('Java prints what was meant', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mah-fixes-'));
    try {
      writeFileSync(join(dir, 'email.vm'), CASES.map(([wrong]) => fixed(wrong)).join('\n@@@\n'));
      writeFileSync(join(dir, 'data.json'), JSON.stringify({ one: DATA }));
      execFileSync('java', ['-cp', join(TOOL, 'lib/*'), join(TOOL, 'Render.java'), join(dir, 'email.vm'), join(dir, 'data.json'), dir], { stdio: 'pipe' });
      const out = readFileSync(join(dir, '0.html'), 'utf8').split('@@@').map((s) => s.trim());
      expect(out).toEqual(CASES.map((c) => c[2]));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);
});

test('Studio’s tool puts them right in the output, only when it is on', () => {
  const src = '<p>#IF($a &amp;&amp; $n = 1)Hi ${ a }#END</p>\n<p>#if($b)never closed</p>';
  const off = { ...DEFAULT_TOOLS, chars: false, widows: false, unused: false, minify: false };
  expect(runTools(src, off).html).toBe(src);
  expect(runTools(src, { ...off, velocity: true }).html).toBe('<p>#if($a && $n == 1)Hi ${a}#end</p>\n<p>#if($b)never closed</p>');
});
