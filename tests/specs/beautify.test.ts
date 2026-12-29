import { describe, expect, it } from 'vitest';
import { beautifyHtml } from '../../src/codeEditor/beautify';

const fmt = (s: string) => {
  const r = beautifyHtml(s);
  if (!r.ok) throw new Error(r.error);
  return r.text;
};
const squeeze = (s: string) => s.replace(/[ \t\n\r\f]+/g, '');

const EMAIL =
  '<!doctype html><html><head><meta charset="utf-8"><title>Hi $name</title>' +
  '<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->' +
  '<style>body{margin:0}@media (max-width:600px){.col{width:100%!important}a:hover{color:#f00}}.x{background:url(data:image/png;base64,AA==)}</style></head>' +
  '<body>#set($greet = "Hello <b>")##set greeting\n' +
  '<table role="presentation" width="100%"><tr><td align="center"><!--[if mso]><table width="600"><tr><td><![endif]-->' +
  '<div class="col" style="display:inline-block;width:50%">#if($user.vip)<p style="color:#c00">VIP $user.name</p>#elseif($x > 2)<p>Mid</p>#else<table><tr><td>Plain <a href="$link.get("url")">link</a></td></tr></table>#end</div>' +
  '<!--[if mso]></td><td><![endif]--><div class="col" style="display:inline-block;width:50%"><img src="a.png" alt=""></div><!--[if mso]></td></tr></table><![endif]--></td></tr>' +
  '#foreach($i in $items)<tr><td>$i.name #if($i.sale)<b>Sale</b>#end</td></tr>#end</table>' +
  '<!--[if !mso]><!--><div>Not Outlook</div><!--<![endif]--></body></html>';

describe('beautifyHtml (Velocity-safe Format)', () => {
  it('lays out minified email HTML and changes nothing but whitespace', () => {
    const out = fmt(EMAIL);
    expect(squeeze(out)).toBe(squeeze(EMAIL));
    expect(out).toContain('\n  <head>\n    <meta charset="utf-8">\n    <title>Hi $name</title>\n');
    // Velocity blocks indent like tags; their branches line up.
    expect(out).toContain('            #if($user.vip)\n              <p style="color:#c00">VIP $user.name</p>\n            #elseif($x > 2)\n');
    expect(out).toContain('      #foreach($i in $items)\n        <tr>\n          <td>$i.name #if($i.sale)<b>Sale</b>#end</td>\n        </tr>\n      #end\n');
    // A call inside an attribute keeps its quotes.
    expect(out).toContain('<a href="$link.get("url")">link</a>');
  });

  it('is idempotent', () => {
    const once = fmt(EMAIL);
    const r = beautifyHtml(once);
    expect(r.ok && r.changed).toBe(false);
  });

  it('keeps Outlook conditional comments: whole ones indent, ghost-table halves stay on one line', () => {
    const out = fmt(EMAIL);
    expect(out).toContain('    <!--[if mso]>\n      <xml>\n        <o:OfficeDocumentSettings>');
    expect(out).toContain('<!--[if mso]><table width="600"><tr><td><![endif]-->');
    expect(out).toContain('<!--[if mso]></td></tr></table><![endif]-->');
    expect(out).toContain('    <!--[if !mso]><!-->\n      <div>Not Outlook</div>\n    <!--<![endif]-->');
  });

  it('adds no whitespace next to an inline-block column', () => {
    const out = fmt(EMAIL);
    expect(out).toContain('</div><!--[if mso]></td><td><![endif]--><div class="col" style="display:inline-block;width:50%"><img src="a.png" alt=""></div><!--[if mso]></td></tr></table><![endif]-->');
    expect(out).toContain('<!--[if mso]><table width="600"><tr><td><![endif]--><div class="col"');
  });

  it('starts a new line after a ## comment', () => {
    const out = fmt('<div>#set($a = 1)## note\n<p>x</p></div>');
    expect(out).toBe('<div>\n  #set($a = 1)\n  ## note\n  <p>x</p>\n</div>');
    const inline = fmt('<div><p>a</p>Text ## note\nmore</div>');
    expect(inline.split('\n')).toContain('  Text ## note');
  });

  it('keeps cells with only inline content on one line', () => {
    expect(fmt('<table><tr><td style="x">Hi <a href="#">there</a><img src="i.png"></td></tr></table>')).toBe(
      '<table>\n  <tr>\n    <td style="x">Hi <a href="#">there</a><img src="i.png"></td>\n  </tr>\n</table>',
    );
  });

  it('keeps <pre>, <script> and a no-break space as they are', () => {
    const pre = '<div><pre>  a\n    b</pre><script>if(a<b){x()}</script><p> </p></div>';
    expect(fmt(pre)).toBe('<div>\n  <pre>  a\n    b</pre>\n  <script>if(a<b){x()}</script>\n  <p> </p>\n</div>');
  });

  it('keeps <style> with Velocity in it as it is', () => {
    const s = '<style>.a{color:#if($dark)#fff#else#000#end}</style>';
    expect(fmt(s)).toBe(s);
  });

  it('copes with tags opened in each #if branch', () => {
    const out = fmt('<table><tr>#if($a)<td class="a">#else<td class="b">#end<p>x</p></td></tr></table>');
    expect(out).toBe(
      '<table>\n  <tr>\n    #if($a)\n      <td class="a">\n    #else\n      <td class="b">\n    #end\n      <p>x</p>\n    </td>\n  </tr>\n</table>',
    );
  });

  it('keeps CRLF line ends and a final newline', () => {
    const out = fmt('<div><p>a</p></div>\r\n');
    expect(out).toBe('<div>\r\n  <p>a</p>\r\n</div>\r\n');
  });

  it('leaves a # that is not a directive, and $ refs with calls, alone', () => {
    const out = fmt('<div><p>#1 deal $util.fmt("<x>", 2)</p><p>#endless</p></div>');
    expect(out).toBe('<div>\n  <p>#1 deal $util.fmt("<x>", 2)</p>\n  <p>#endless</p>\n</div>');
  });

  describe('templates another formatter has been through', () => {
    const twice = (s: string) => {
      const once = fmt(s);
      expect(fmt(once)).toBe(once);
      expect(squeeze(once)).toBe(squeeze(s));
      return once;
    };

    it('gives each statement its own line', () => {
      expect(twice('<div>\n#if($a == "x") #set($c =\n     "#111") #elseif($b) #set($c = "#222")\n #else #set($c = "#333") #end #if($d)\n<p>x</p> #end\n</div>')).toBe(
        '<div>\n  #if($a == "x")\n    #set($c = "#111")\n  #elseif($b)\n    #set($c = "#222")\n  #else\n    #set($c = "#333")\n  #end\n  #if($d)\n    <p>x</p>\n  #end\n</div>',
      );
    });

    it('puts each part of a condition over several lines on a line, texts in quotes as they are', () => {
      expect(twice('<div>\n#if(($a.equals("x  y") ||\n          $b) && $c &&\n   !$d)\n<p>x</p>\n#end\n</div>')).toBe(
        '<div>\n  #if(($a.equals("x  y") || $b) &&\n      $c &&\n      !$d)\n    <p>x</p>\n  #end\n</div>',
      );
    });

    it('lines up attributes and long styles, and joins what fits', () => {
      expect(twice('<div\n      class="a"\n   id="b"\n>\n<p>x</p></div\n>')).toBe('<div class="a" id="b">\n  <p>x</p>\n</div>');
      const long = twice(`<div\n id="b" style="\n   color: red;\n background: url('a;b.png');\n   font-family: Arial, sans-serif; line-height: 24px; mso-line-height-rule: exactly; text-decoration: none; padding: 0 0 0 0;\n "><p>x</p></div>`);
      expect(long).toContain(`<div\n  id="b"\n  style="\n    color: red;\n    background: url('a;b.png');\n`);
      expect(long).toContain('    padding: 0 0 0 0;\n  "\n>\n  <p>x</p>\n</div>');
      expect(twice('<div\n  #if($a)\n    id="x"\n  #end\n><p>x</p></div>')).toContain('#if($a)');
    });

    it('breaks long text only where it has spaces, and never beside code that touches a word', () => {
      const words = 'word '.repeat(40);
      const out = twice(`<div><span>${words}end</span>#if($a)s#end, ${words}<br><br> #if($vip) <span>${words}</span> #end</div>`);
      expect(out).toContain('end</span>#if($a)s#end,');
      expect(out).toMatch(/\n +<br><br>\n +#if\(\$vip\)\n/);
      out.split('\n').forEach((l) => expect(l.length).toBeLessThanOrEqual(140));
    });
  });
});
