/** Pictures among blocks in .mah source: a line of their own, and the space between two pictures stays as it is. */
import { formatMah } from '../../src/mah';

const body = (inner: string) => `<section>\n${inner}\n</section>\n`;

test.each([
  ['a picture among paragraphs', '<p>One</p> <img src="a.png"><p>Two</p>', '  <p>One</p>\n  <img src="a.png">\n  <p>Two</p>'],
  ['two with space between', '<p>One</p>\n<img src="a.png"> <img src="b.png">', '  <p>One</p>\n  <img src="a.png">\n  <img src="b.png">'],
  ['two with none', '<p>One</p>\n<img src="a.png"><img src="b.png">', '  <p>One</p>\n  <img src="a.png"><img src="b.png">'],
  ['three, a linked one', '<p>One</p>\n<img src="a.png"><a href="#"><img src="b.png"></a>\n<img src="c.png">', '  <p>One</p>\n  <img src="a.png"><a href="#"><img src="b.png"></a>\n  <img src="c.png">'],
])('%s', (_name, src, out) => {
  expect(formatMah(body(src))).toBe(body(out));
  expect(formatMah(formatMah(body(src)))).toBe(body(out));
});

test('text next to a picture is written as it was', () => {
  const src = '<section>Words <img src="a.png"> <p>One</p></section>\n';
  expect(formatMah(src)).toBe(src);
});
