import { checkHtml, repairStrayBrackets, strayBrackets } from '../../src/codeEditor/htmlChecks';

const codes = (src: string) => checkHtml(src).map((e) => e.code);

describe('checks of plain HTML and Velocity', () => {
  test('a whole email has nothing to say', () => {
    expect(codes('<!doctype html><html><head><style>a>b{}</style></head><body><table><tr><td><p>Hi<br>there<img src="a.png"></td></tr></table></body></html>')).toEqual([]);
  });

  test('an #if or #foreach with no #end, and an #end or #else with nothing before', () => {
    const src = '<p>\n#if($a)\nHi\n</p>';
    const [e] = checkHtml(src);
    expect(e.code).toBe('velocity/unclosed');
    expect(e.level).toBe('error');
    expect(src.slice(e.start, e.end)).toBe('#if($a)');
    expect(codes('<p>Hi</p>#end')).toEqual(['velocity/stray']);
    expect(codes('<p>Hi</p>#else')).toEqual(['velocity/stray']);
    expect(codes('#foreach($a in $b)$a#else none#end')).toEqual([]);
  });

  test('tags left open and closed twice', () => {
    const src = '<table><tr><td><div>Hi</td></tr></table>';
    const [e] = checkHtml(src);
    expect(e.code).toBe('html/unclosed');
    expect(src.slice(e.start, e.end)).toBe('<div');
    expect(codes('<div>Hi</div></div>')).toEqual(['html/stray-close']);
  });

  test('every branch may open the same row, and Outlook’s ghost tables are left alone', () => {
    expect(codes('#if($a)<tr class="a">#else<tr class="b">#end<td>Hi</td></tr>')).toEqual([]);
    expect(codes('<!--[if mso]><table><tr><td><![endif]--><div>Hi</div><!--[if mso]></td></tr></table><![endif]-->')).toEqual([]);
    expect(codes('<!--[if !mso]><!--><div><!--<![endif]-->Hi<!--[if !mso]><!--></div><!--<![endif]-->')).toEqual([]);
  });

  test('a > said twice', () => {
    const src = '<a href="#">Log in</a\n>><!--[if mso]></center><![endif]--><b>x</b> > <i>y</i>';
    const found = strayBrackets(src);
    expect(found.map((d) => [d.start, d.end, d.fix?.text])).toEqual([[src.indexOf('>><') + 1, src.indexOf('>><') + 2, '']]);
    expect(strayBrackets('<p>#if($a > 1)x#end</p><a href="#">Next</a> >> <a title="a>>b">b</a>')).toEqual([]);
  });

  test('the extra > goes where nothing to read comes next', () => {
    const fixed = (src: string) => {
      const { text } = repairStrayBrackets(src);
      expect(repairStrayBrackets(text)).toEqual({ text, count: 0 });
      return text;
    };
    const button = (end: string) => `<!--[if mso]><v:roundrect><v:textbox><center><![endif]--><a href="#"\n  >Explore your options</a${end}<!--[if mso]></center></v:textbox></v:roundrect><![endif]-->`;
    expect(repairStrayBrackets(button('\n>>').repeat(8))).toEqual({ text: button('\n>').repeat(8), count: 8 });
    expect(fixed('<td><a>x</a>>\n</td>')).toBe('<td><a>x</a>\n</td>');
    expect(fixed('<tr>><td>x</td></tr>><tr>')).toBe('<tr><td>x</td></tr><tr>');
    expect(fixed('<img src="a.png">><div>x</div>>')).toBe('<img src="a.png"><div>x</div>');
    expect(fixed('</a>><!-- end of button --><!--<![endif]-->')).toBe('</a><!-- end of button --><!--<![endif]-->');
  });

  test('a > that may be meant is marked, never removed', () => {
    for (const src of ['<a>Home</a>> <a>News</a>', '<a>Home</a>> News', '<a href="#">></a>', '<td>></td>', '<a>>> Next</a>', '<a><b>More</b>></a>', '#foreach($a in $b)<a>$a</a>>#end']) {
      expect(repairStrayBrackets(src)).toEqual({ text: src, count: 0 });
      expect([src, strayBrackets(src).length]).toEqual([src, 1]);
    }
    for (const src of ['<p>#if($a >> 1)x#end</p>', '<a title="a>>b">b</a>', '<style>a>>b{}</style>', '<!-- a>> --><p>x</p>']) {
      expect(repairStrayBrackets(src)).toEqual({ text: src, count: 0 });
      expect(strayBrackets(src)).toEqual([]);
    }
  });
});
