/** Velocity a tool could break: conditions over several lines, comments, code in tags, text in quotes… */
import { EXAMPLE_EMAIL } from '../src/htmlTools/example';

const page = (body: string, head = '') =>
  `<html>\n  <head>\n    <style>\n      .a { color: red; }\n      .b { color: blue; }\n      .gone { color: green; }\n    </style>${head}\n  </head>\n  <body>\n    ${body}\n  </body>\n</html>\n`;

const BODIES: Record<string, string> = {
  'a condition over several lines': '#if(\n      $a &&\n      $b == "x  y" ||\n      !$c\n    )\n    <p class="a">Yes</p>\n    #elseif( $c\n      && $n > 1 )\n    <p class="b">Two</p>\n    #else\n    <p>No</p>\n    #end',
  'statements one per line': '#set($x = 1)\n    #set($y = $x + 2)\n    #set( $list = [\n      "one",\n      "two"\n    ] )\n    #set($map = {\n      "k": "v  w",\n      "m": 2\n    })\n    <p>$x $y $list.size() $map.k</p>',
  'line comments': '## a note\n    #set($x = 1) ## why\n    <p>Hi</p> ## said "hello" - it\'s\n    <p>$x</p>\n    ##\n    <p>End</p>',
  'a block comment': '#*\n      Several   lines\n        <p class="gone">old</p>\n    *#\n    <p class="a">Hi</p>',
  'a loop in a table': '<table>\n      #foreach($i in $items)\n      #if($i.on)\n      <tr class="a"><td>$i.name</td></tr>\n      #else\n      <tr class="b"><td>$!i.name</td></tr>\n      #end\n      #end\n    </table>',
  'code in a tag': '<p class="#if($a)a#{else}b#end" style="color:#if($a > 1)red#{else}blue#end">Hi</p>\n    <a href="https://x.test/?a=$!{a}&b=#if($b)$b#end">Go</a>\n    <td #if($c)\n      width="10"\n      #end>x</td>',
  'code in text': '<h1>Hi #if($b)$b#else you#end and all of the others</h1>\n    <p>#if($a)One#end #if($b)two#end\n    #if($c)\n    three\n    #end four</p>',
  'operators that look like tags': '#if($n < 3 && $n > 0)\n    <p>Few</p>\n    #end\n    #if($n<9)<p>x</p>#end',
  'code in an Outlook comment': '<!--[if mso]>\n    #if($a)\n    <table><tr><td>\n    #end\n    <![endif]-->\n    <p>x</p>\n    <!--[if mso]>\n    #if($a)\n    </td></tr></table>\n    #end\n    <![endif]-->',
  'code in a comment': '<!-- #set($z = "a -  b") -->\n    <!--\n      #if($a)\n      #set($z = "c")\n      #end\n    -->\n    <p>$z</p>',
  'a macro': '#macro( row $label $value )\n    <p>$label: $value</p>\n    #end\n    #row("A  a", 1)\n    #row( "B",\n      2 )',
  'as it is': '#[[\n      $not  #code\n        <b>x</b>\n    ]]#\n    <p>x</p>',
  'text in quotes over lines': '#set($t = "first\n      second")\n    <p>$t</p>',
  'references only': '<p>$b,\n      $!{b}</p>\n    <p>$b.replace("x",\n      "z")</p>',
  'tabs and Windows lines': '#if($a)\r\n\t\t<p>One</p>\r\n\t#else\r\n\t\t<p>Two</p>\r\n\t#end\r\n\t#set($q = 1)\r\n\t<p>$q</p>',
};
export const MAILS: Record<string, string> = Object.fromEntries(Object.entries(BODIES).map(([k, v]) => [k, page(v)]));
MAILS['code in <style>'] = page('<p class="a">Hi</p>', '\n    <style>\n      #if($n  > 1 && $b != "a  > b")\n      .a { color: $b; }\n      #else\n      .a { color: red; }\n      #end\n    </style>');
MAILS['code before <html>'] = `#set($x = 1)\n#set($y = 2)\n${page('<p>$x$y</p>')}`;
MAILS['the example'] = EXAMPLE_EMAIL;

export const DATA = [
  { a: 2, b: 'x  y', c: true, n: 2, items: [{ on: true, name: 'I' }, { on: false, name: 'J' }] },
  { b: '', c: false, n: 5, items: [] },
  { c: true, n: 0, items: [{ on: false }] },
];
