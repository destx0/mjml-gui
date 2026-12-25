/** Format on Velocity in .mah source: what a block holds is one step in, and nothing else changes. */
import { formatMah, parseMah, printMah } from '../../src/mah';

const body = (inner: string) => `<body>\n${inner}\n</body>\n`;
const flat = (src: string) => body(src.replace(/^ +/gm, ''));

test.each([
  ['empty and nested #if', '  #if($a)\n  #end\n  #if($a)\n    #if($b)\n    #end\n  #end\n  <img src="" alt="">'],
  ['#elseif and #else', '  #if($a)\n    <p>1</p>\n  #elseif($b)\n    <p>2</p>\n  #else\n    <p>3</p>\n  #end'],
  ['#{if} style', '  #{if}($a)\n    <p>1</p>\n  #{else}\n    <p>2</p>\n  #{end}'],
  ['#foreach with #set and a note', '  #foreach($i in $items)\n    ## each one\n    #set($n = $i.name)\n    <p>$n</p>\n  #end'],
  ['#macro and #define', '  #macro(line $a)\n    <p>$a</p>\n  #end\n  #define($b)\n    <p>1</p>\n  #end'],
  ['macro calls and values on their own', '  #if($a)\n    #line("x")\n    $header\n    $!{user.name}\n    <p>1</p>\n  #end'],
  ['#@card with a body', '  #@card("x")\n    <p>1</p>\n  #end'],
  ['inside a paragraph', '  <p>\n    Hello\n    #if($a)\n      you\n    #else\n      all\n    #end\n  </p>'],
  ['an #end without its #if', '  <p>1</p>\n  #end\n  <p>2</p>'],
  ['an #if without its #end', '  #if($a)\n  <p>1</p>'],
])('%s', (_name, out) => {
  expect(formatMah(flat(out))).toBe(body(out));
  expect(formatMah(body(out))).toBe(body(out));
});

test('a statement over several lines moves as one', () => {
  const out = body('  #if($a)\n    #set($m = {\n      "b": 1\n    })\n  #end');
  expect(formatMah(body('#if($a)\n#set($m = {\n  "b": 1\n})\n#end'))).toBe(out);
  expect(formatMah(out)).toBe(out);
});

test('what Velocity prints as it is, <pre> and prose stay as written', () => {
  for (const part of ['#[[\n <p>#if</p>\n]]#', '<pre>\n a\n#if($a)\n  b\n#end\n</pre>', '<p>One\n   two</p>']) expect(formatMah(body(`#if($a)\n${part}\n#end`))).toContain(part);
});

test('compiled HTML stays flat', () => {
  expect(printMah(parseMah(body('#if($a)\n<p>1</p>\n#end')).doc)).toBe(body('  #if($a)\n  <p>1</p>\n  #end'));
});
