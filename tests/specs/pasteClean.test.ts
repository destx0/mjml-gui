import { cleanPaste, simplifyPastedHtml } from '../../src/pasteClean';

describe('cleanPaste', () => {
  test('Google Docs: formatting from styles, Docs wrapper and styles gone', () => {
    const html =
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr" style="line-height:1.38"><span style="font-size:11pt;font-weight:700">Bold</span><span> and </span><a href="https://x.com/?a=1&amp;b=2" style="text-decoration:none"><span style="color:#1155cc">a link</span></a></p><p><span style="font-style:italic">Second</span> "para" ... here</p></b>';
    const out = cleanPaste({ html, text: 'ignored' });
    expect(out).toBe('<b>Bold</b> and <a href="https://x.com/?a=1&amp;b=2">a link</a><br><br><i>Second</i> &ldquo;para&rdquo; &hellip; here');
  });

  test('Word: mso markup gone, apostrophes curly', () => {
    const out = cleanPaste({ html: '<p class=MsoNormal><b><span style="mso-bidi-font-weight:normal">Word bold</span></b><o:p></o:p></p><p class=MsoNormal>It\'s 1990-2000</p>' });
    expect(out).toBe('<b>Word bold</b><br><br>It&rsquo;s 1990&ndash;2000');
  });

  test('plain text: line breaks, escaping, template code untouched', () => {
    const out = cleanPaste({ text: 'Hi $!{name}, it\'s "here"\n#if($a == "b")A <tag>#end\n{{lead.First Name:default=you}}' });
    expect(out).toBe('Hi $!{name}, it&rsquo;s &ldquo;here&rdquo;<br>#if($a == "b")A &lt;tag&gt;#end<br>{{lead.First Name:default=you}}');
  });

  test('lists become bullet lines', () => {
    expect(simplifyPastedHtml('<ul><li>One</li><li>Two</li></ul>')).toBe('• One\n• Two');
  });

  test('javascript: links lose the link', () => {
    expect(cleanPaste({ html: '<p><a href="javascript:alert(1)">x</a></p>' })).toBe('x');
  });

  test('cells of a table stay apart, a row on each line', () => {
    const table = '<table><tr><th>Plan</th><th>Price</th></tr><tr><td><b>Gold</b></td><td></td><td>$10</td></tr></table>';
    expect(simplifyPastedHtml(table)).toBe('Plan Price\n<b>Gold</b> $10');
    // Word and Docs have a paragraph in each cell; Excel and a part of a table come without the table.
    expect(simplifyPastedHtml('<table><tr><td><p>A</p></td><td><p>B</p></td></tr><tr><td><p>C</p></td><td><p>D</p></td></tr></table>')).toBe('A B\nC D');
    expect(simplifyPastedHtml('<td>A</td><td>B</td>')).toBe('A B');
    expect(simplifyPastedHtml('<tr><td>A</td><td>B</td></tr><tr><td>C</td></tr>')).toBe('A B\nC');
    expect(cleanPaste({ html: '<table><tr><td>A</td><td>B</td></tr></table>' })).toBe('A B');
    expect(cleanPaste({ text: 'A\tB' })).toMatch(/^A\s+B$/);
  });

  test('only links an email can have come in, however the scheme is written', () => {
    const link = (href: string) => {
      const a = document.createElement('a');
      a.setAttribute('href', href);
      a.textContent = 'x';
      return simplifyPastedHtml(a.outerHTML);
    };
    for (const bad of ['java\tscript:alert(1)', 'java\nscript:alert(1)', '\u0001javascript:alert(1)', ' JavaScript:alert(1)', 'vbscript:msgbox(1)', 'data:text/html,<script>1</script>', 'file:///C:/x', 'blob:x', '']) expect(link(bad), JSON.stringify(bad)).toBe('x');
    for (const good of ['http://a.com', 'https://a.com/?q=1', 'mailto:me@example.com', 'tel:+4420', '#top', '$url', '${link}', '$!{link}/a']) expect(link(good), good).toBe(`<a href="${good}">x</a>`);
  });
});
