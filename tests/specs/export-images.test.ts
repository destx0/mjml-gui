import { buildEml } from '../../src/eml';
import { cidFor, toCidImages } from '../../src/exportImages';

describe('project images in exports', () => {
  test('assets/ paths become cid: references, once per image', () => {
    const { html, images } = toCidImages(
      '<img src="assets/logo.png"><td background="./assets/bg one.jpg" style="background:url(assets/bg one.jpg)"><img src="assets/logo.png"><img src="https://x.com/a.png">',
      'rfc',
    );
    expect(html).toContain('src="cid:logo.png@mahmail"');
    expect(html).toContain('background="cid:bg=20one.jpg@mahmail"');
    expect(html).toContain('url(cid:bg=20one.jpg@mahmail)');
    expect(html).toContain('src="https://x.com/a.png"');
    expect(images).toEqual(['assets/logo.png', 'assets/bg one.jpg']);
    expect(cidFor('assets/icons/a b.png')).toBe('icons=2Fa=20b.png@mahmail');
    expect(cidFor('assets/a/b.png')).not.toBe(cidFor('assets/a-b.png'));
    expect(toCidImages('<a href="assets/guide.pdf">').html).toBe('<a href="assets/guide.pdf">');
  });

  test('EML with inline images is multipart/related with Content-IDs', () => {
    const eml = buildEml('<img src="cid:logo.png">', { subject: 'Hi' }, new Date('2026-12-07T00:00:00Z'), [
      { cid: 'logo.png', filename: 'logo.png', contentType: 'image/png', data: 'iVBORw0KGgo=' },
    ]);
    expect(eml).toMatch(/Content-Type: multipart\/related; boundary="([^"]+)"; type="text\/html"/);
    expect(eml).toContain('Content-ID: <logo.png>');
    expect(eml).toContain('Content-Disposition: inline; filename="logo.png"');
    const boundary = /boundary="([^"]+)"/.exec(eml)![1];
    expect(eml.trim().endsWith(`--${boundary}--`)).toBe(true);
  });

  test('EML without images stays a single HTML part', () => {
    expect(buildEml('<p>x</p>')).toContain('Content-Type: text/html; charset=UTF-8\r\n');
  });
});
