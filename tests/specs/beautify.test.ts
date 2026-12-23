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
});
