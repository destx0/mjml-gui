/** Pictures with nothing to load show as on the canvas in every preview: `<img src="">` has no height. */
import { standInImages } from '../../src/library/context';

const src = (html: string) => /\ssrc="([^"]*)"/.exec(html)?.[1] ?? '';

describe('standInImages', () => {
  test('no address, a missing file, a variable: a stand-in of the picture’s size', () => {
    for (const tag of ['<img src="" alt="">', '<img alt="">', '<img src="assets/none.png">', '<img src="$hero">', '<img src="https://x.test/${name}.png">', "<img src='#if($a)x#end'>"]) {
      const out = standInImages(tag);
      expect(src(out)).toMatch(/^data:image\/svg/);
      expect(decodeURIComponent(src(out))).toContain("width='120' height='80'");
    }
    expect(decodeURIComponent(src(standInImages('<img src="" width="300" height="50" alt="a > b">')))).toContain("width='300' height='50'");
  });
  test('what can be loaded stays, and so does everything else', () => {
    const html = '<p src="">a</p><img src="https://x.test/a.png?p=$5#top"><img src="data:image/png;base64,AA"><img src="blob:http://x/1"><td background="">';
    expect(standInImages(html)).toBe(html);
  });
});
