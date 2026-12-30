/** #parse and #include, the date / escape / display tools, and ## in double quotes. */
import { findInclude, includesIn } from '../../src/templating/includes';
import { velocity } from '../../src/templating/velocity';
import { velocityWarnings } from '../../src/codeEditor/vmBlocks';
import { createStudioIncludes } from '../../src/htmlTools/studio/includes';
import type { Doc } from '../../src/htmlTools/studio/types';

const render = (src: string, data: Record<string, unknown> = {}, files: Record<string, string> = {}) => velocity.render(src, data, (p) => files[p]);

describe('#parse and #include', () => {
  test('a parsed file runs in the same context, and what it sets is there afterwards', () => {
    expect(render('#set($a = 1)#parse("f.vm")[$b]', { name: 'Ann' }, { 'f.vm': 'Hi $name $a#set($b = 2)' })).toBe('Hi Ann 1[2]');
  });
  test('an included file is text; several at once', () => {
    expect(render("#include('a.txt', 'b.txt')", { name: 'Ann' }, { 'a.txt': '$name', 'b.txt': '!' })).toBe('$name!');
  });
  test('the name may come from a value, also in a loop', () => {
    expect(render('#foreach($p in $parts)#parse($p)#end', { parts: ['a', 'b'], x: 1 }, { a: 'A$x$foreach.count', b: 'B$foreach.count' })).toBe('A11B2');
  });
  test('a file that isn’t there shows as code, it doesn’t vanish', () => {
    expect(render('a #parse("gone.vm") b')).toBe('a #parse("gone.vm") b');
    expect(velocity.render('#include("x.txt")', {})).toBe('#include("x.txt")');
    expect(render('#parse($nope)')).toBe('#parse(?)');
  });
  test('files that bring in each other stop', () => {
    expect(render('#parse("a")', {}, { a: 'x#parse("a")' })).toBe(`${'x'.repeat(10)}#parse("a")`);
  });
  test('a tool only the parsed file calls works', () => {
    expect(render('#parse("f")', { s: 'a<b' }, { f: '$esc.html($s)' })).toBe('a&lt;b');
  });
  test('macros of a parsed file can be used', () => {
    expect(render('#parse("m")#hello("Ann")', {}, { m: '#macro(hello $n)Hi $n#end' })).toBe('Hi Ann');
  });
  test('which file is meant', () => {
    const paths = ['parts/footer.vm', 'mail/a.vm', 'mail/head.vm', 'x/dup.vm', 'y/dup.vm'];
    expect(findInclude('parts/footer.vm', 'mail/a.vm', paths)).toBe('parts/footer.vm');
    expect(findInclude('head.vm', 'mail/a.vm', paths)).toBe('mail/head.vm');
    expect(findInclude('../parts/footer.vm', 'mail/a.vm', paths)).toBe('parts/footer.vm');
    expect(findInclude('/templates/parts/footer.vm', 'mail/a.vm', paths)).toBe('parts/footer.vm');
    expect(findInclude('footer.vm', '', paths)).toBe('parts/footer.vm');
    expect(findInclude('dup.vm', '', paths)).toBeUndefined();
  });
  test('found in the source, not in comments', () => {
    expect(includesIn('## #parse("a")\n#parse("b") #{parse}($c)').map((i) => i.path)).toEqual(['b', null]);
  });
});

describe('Studio finds them in its files', () => {
  const doc = (path: string, text: string | null): Doc => ({ id: path, name: path.split('/').pop()!, path, dir: '', kind: 'folder', text, disk: text, mtime: 0 });
  test('reads what isn’t open yet, then draws again', async () => {
    const docs = [doc('a.vm', '#parse("b.vm")'), doc('b.vm', null)];
    const changed = vi.fn();
    const inc = createStudioIncludes({ getDocs: () => docs, isClosed: () => false, changed, ensureRead: async (l) => l.forEach((d) => (d.text = 'B')) });
    const before = inc.signature(docs[0], docs[0].text!);
    expect(inc.filesFor(docs[0])('b.vm')).toBeUndefined();
    await Promise.resolve();
    await Promise.resolve();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(inc.filesFor(docs[0])('b.vm')).toBe('B');
    expect(inc.signature(docs[0], docs[0].text!)).not.toBe(before);
  });
  test('a missing one is marked where it is written', () => {
    const inc = createStudioIncludes({ getDocs: () => [], isClosed: () => false, changed: () => undefined, ensureRead: async () => undefined });
    expect(inc.problems(null, 'x #parse("no.vm") #parse($y)')).toMatchObject([{ start: 2, end: 17, severity: 'warning', code: 'velocity/include' }]);
  });
});

describe('$date, $esc, $display, $number', () => {
  test.each([
    ["$date.format('d MMMM yyyy', $d)", '30 December 2026'],
    ["$date.format('EEE dd/MM/yy', '01/02/2027')", 'Mon 01/02/27'],
    ["$date.format('long_date', $d)", '30 December 2026'],
    ["$date.format('yyyy', 'soon')", 'soon'],
    ['$date.getYear($d)', '2026'],
    ['$esc.html($s)', 'a &amp; &pound;1 &lt;b&gt;'],
    ["$esc.url('a b&c')", 'a+b%26c'],
    ['${esc.d}name', '$name'],
    ['$display.list($l)', 'a, b and c'],
    ["$display.truncate('abcdefgh', 5)", 'ab...'],
    ["$display.alt($nope, 'none')", 'none'],
    ["$display.plural(2, 'policy')", 'policies'],
    ["$number.format('£#,##0.00', 1234.5)", '£1,234.50'],
    ["$number.format('#,##0.00', -0.125)", '-0.12'],
    ['$number.integer(1234.4)', '1,234'],
    ["$number.format('000', 7)", '007'],
  ])('%s', (src, out) => {
    expect(render(src, { d: '2026-12-30', s: 'a & £1 <b>', l: ['a', 'b', 'c'] })).toBe(out);
  });
  test('a value called date stays a value, and is asked for', () => {
    expect(render('$date', { date: 'today' })).toBe('today');
    expect(render('$date and $date.format("x", 1)', { date: 'today' })).toMatch(/^today/);
    expect(velocity.variables('$date')).toEqual(['date']);
    expect(velocity.variables('$date.format("y", $b)')).not.toContain('date');
  });
});

describe('## in double quotes', () => {
  test('is marked, with single quotes as the fix', () => {
    const src = '<p>$number.format("#,##0.00", $x)</p>';
    const [w] = velocityWarnings(src);
    expect(w).toMatchObject({ severity: 'warning', code: 'velocity/comment-in-string', fix: { text: "'#,##0.00'" } });
    expect(src.slice(w.start, w.end)).toBe('"#,##0.00"');
  });
  test('no fix that would change what it says; nothing for single quotes, colours or attributes', () => {
    expect(velocityWarnings('#set($a = "$b ##")')[0].fix).toBeUndefined();
    expect(velocityWarnings(`$number.format('#,##0.00', $x) #set($c = "#ff0000") <a href="##">x</a>`)).toEqual([]);
  });
});
