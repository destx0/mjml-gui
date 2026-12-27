import { buildEml } from '../../src/eml';
import { bytesToBinary, decodeWords, parseAddressList, parseEml, previewHtml } from '../../src/emlParse';

const utf8 = (s: string) => bytesToBinary(new TextEncoder().encode(s));

const SAMPLE = [
  'From: "Shop, Inc." <hello@shop.example.com>',
  'To: Customers <customers@list.example.com>, b@example.com',
  'Cc: marketing@shop.example.com',
  'Reply-To: support@shop.example.com',
  'Subject: =?UTF-8?B?U3ByaW5nIHNhbGUg4oCU?=',
  ' =?UTF-8?Q?_30=25_off?=',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="mix"',
  '',
  'preamble',
  '--mix',
  'Content-Type: multipart/related; boundary=rel',
  '',
  '--rel',
  'Content-Type: multipart/alternative; boundary="alt"',
  '',
  '--alt',
  'Content-Type: text/plain; charset=utf-8',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  'Caf=C3=A9 =',
  'time',
  '--alt',
  'Content-Type: text/html; charset="iso-8859-1"',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  '<p>Caf=E9</p><img src=3D"cid:logo@x">',
  '--alt--',
  '--rel',
  'Content-Type: image/png; name="logo.png"',
  'Content-Transfer-Encoding: base64',
  'Content-ID: <logo@x>',
  '',
  'iVBORw0K',
  'GgoAAAA=',
  '--rel--',
  '--mix',
  'Content-Type: application/pdf',
  'Content-Disposition: attachment; filename*=utf-8\'\'r%C3%A9sum%C3%A9.pdf',
  'Content-Transfer-Encoding: base64',
  '',
  'JVBERi0=',
  '--mix--',
  '',
].join('\r\n');

describe('eml parser', () => {
  test('headers, nested multiparts, charsets and parts', () => {
    const eml = parseEml(utf8(SAMPLE));
    expect(eml.subject).toBe('Spring sale — 30% off');
    expect(eml.from).toEqual({ name: 'Shop, Inc.', address: 'hello@shop.example.com' });
    expect(eml.to.map((a) => a.address)).toEqual(['customers@list.example.com', 'b@example.com']);
    expect(eml.cc.map((a) => a.address)).toEqual(['marketing@shop.example.com']);
    expect(eml.replyTo.map((a) => a.address)).toEqual(['support@shop.example.com']);
    expect(eml.text).toBe('Café time');
    expect(eml.html).toBe('<p>Café</p><img src="cid:logo@x">');
    expect(eml.inline).toEqual([{ cid: 'logo@x', filename: 'logo.png', contentType: 'image/png', data: 'iVBORw0KGgoAAAA=' }]);
    expect(eml.attachments).toEqual([{ filename: 'résumé.pdf', contentType: 'application/pdf', data: 'JVBERi0=' }]);
    expect(previewHtml(eml.html, eml.inline)).toContain('src="data:image/png;base64,iVBORw0KGgoAAAA="');
  });

  test('reads what the editor exports', () => {
    const raw = buildEml('<p>Hi — there</p><img src="cid:a.png">', { from: 'Me <me@x.com>', to: 'you@y.com', subject: 'Héllo' }, new Date(0), [
      { cid: 'a.png', filename: 'a.png', contentType: 'image/png', data: 'AAAA' },
    ]);
    const eml = parseEml(raw);
    expect(eml.subject).toBe('Héllo');
    expect(eml.html).toBe('<p>Hi — there</p><img src="cid:a.png">');
    expect(eml.to).toEqual([{ name: '', address: 'you@y.com' }]);
    expect(eml.inline.map((p) => p.cid)).toEqual(['a.png']);
  });

  test('single-part, LF line endings, 8-bit headers', () => {
    const eml = parseEml(utf8('Subject: Grüße\nTo: a@b.c\nContent-Type: text/plain\n\nhello\n'));
    expect(eml.subject).toBe('Grüße');
    expect(eml.text).toBe('hello\n');
    expect(eml.html).toBe('');
  });

  test('address lists and encoded words', () => {
    expect(parseAddressList('"Doe, J" <j@d.com>; k@e.com, undisclosed-recipients:;')).toEqual([
      { name: 'Doe, J', address: 'j@d.com' },
      { name: '', address: 'k@e.com' },
    ]);
    expect(decodeWords('=?iso-8859-1?q?caf=E9?= =?utf-8?b?w6k=?=')).toBe('caféé');
  });

  test('a stray % in a cid: is part of its name', () => {
    const part = { cid: 'logo%zz', filename: 'l.png', contentType: 'image/png', data: 'AAAA' };
    expect(previewHtml('<img src="cid:logo%zz"><img src="cid:50%off">', [part])).toBe('<img src="data:image/png;base64,AAAA"><img src="cid:50%off">');
    expect(previewHtml('<img src="cid:a%20b">', [{ ...part, cid: 'a b' }])).toBe('<img src="data:image/png;base64,AAAA">');
  });
});
