/** Link and image checks on the source (the code editors' inline problems). */
import { readFileSync, readdirSync } from 'fs';
import { linkDiagnostics } from '../../src/compat/linkChecks';
import { qualityIssues } from '../../src/compat/quality';
import { MAH_DEMO_FILES } from '../../src/mah/editor/demoFiles';
import { starterEmail } from '../../src/mah/editor/starter';

const found = (src: string) => linkDiagnostics(src).map((d) => [d.code, src.slice(d.start, d.end)]);
const fixed = (src: string) =>
  linkDiagnostics(src)
    .reverse()
    .reduce((s, d) => (d.fix ? s.slice(0, d.start) + d.fix.text + s.slice(d.end) : s), src);
const link = (href: string) => found(`<a href="${href}">Go</a>`)[0]?.[0];

describe('links', () => {
  test('each problem on the address itself', () => {
    const src = '<p>\n<a class="x" href="http://example.com/a">A</a> <a href=\'http://b.com\'>B</a></p>';
    expect(found(src)).toEqual([
      ['link-http', 'http://example.com/a'],
      ['link-http', 'http://b.com'],
    ]);
    expect(fixed(src)).toContain('href="https://example.com/a"');
  });

  test.each([
    ['', 'link-empty'],
    ['#', 'link-empty'],
    ['https://', 'link-empty'],
    ['javascript:void(0)', 'link-script'],
    ['https://example.com/a b', 'link-space'],
    ['https:/example.com', 'link-syntax'],
    ['https:example.com', 'link-syntax'],
    ['https://e.com', undefined],
    ['https://demo', 'link-syntax'],
    ['www.demo.com', 'link-local'],
    ['about.html', 'link-local'],
    ['http://localhost:3000', 'link-local'],
    ['https://staging.demo.com/a', 'link-local'],
    ['https://bit.ly/2', 'link-shortener'],
    ['mailto:me', 'link-mailto'],
    ['tel:call', 'link-mailto'],
    ['mailto:me@demo.com?subject=Hi there', undefined],
    ['mailto:100%@demo.com', undefined],
    ['tel:+441234567890', undefined],
    ['#prices', undefined],
    ['https://demo.com/?a=1&amp;b=2#c', undefined],
    // Template code: only what is certain.
    ['$url', undefined],
    ['${base}/a', undefined],
    ['https://$!{host}/a', undefined],
    ['https://demo.com/?q=$esc.url($a)', undefined],
    ['{{my.link}}', undefined],
    ['%%view online%%', undefined],
  ])('%s → %s', (href, rule) => {
    expect(link(href)).toBe(rule);
  });

  test('buttons, Outlook shapes and conditional comments count; comments and anchors don’t', () => {
    expect(found('<btn>Go</btn><btn href="#">Go</btn>')).toEqual([
      ['link-empty', '<btn'],
      ['link-empty', '#'],
    ]);
    expect(found('<!--[if mso]><v:roundrect href="http://a.com"></v:roundrect><![endif]-->')).toHaveLength(1);
    expect(found('<!-- <a href="http://a.com">x</a> --><a name="top"></a><style>a{color:red}</style>')).toEqual([]);
    expect(found('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:x"><p>http://a.com</p>')).toEqual([]);
  });
});

describe('images', () => {
  test('no alt, with the decorative fix; alt="" and tracking pixels pass', () => {
    const src = '<img src="https://a.com/a.png" width="100"><img src="b.png" alt=""><img src="c.png" alt><img src="p.gif" width="1" height="1">';
    expect(found(src)).toEqual([['alt-missing', '<img']]);
    expect(fixed(src)).toMatch(/^<img alt="" src="https/);
    expect(linkDiagnostics(fixed(src))).toEqual([]);
  });

  test('http images: src, background and CSS', () => {
    const src = `<img alt="" src="http://a.com/a.png"><td background="http://a.com/b.png" style="color:red;background:url('http://a.com/c.png')"></td>`;
    expect(found(src)).toEqual([
      ['image-http', 'http://a.com/a.png'],
      ['image-http', 'http://a.com/b.png'],
      ['image-http', 'http://a.com/c.png'],
    ]);
    expect(fixed(src)).not.toContain('http:');
  });

  test('the Export checks list them too', () => {
    const html = '<html><body><img alt="" src="http://a.com/a.png"><a href="https:/demo.com">Prices</a></body></html>';
    expect(qualityIssues(html).map((i) => i.rule)).toEqual(expect.arrayContaining(['image-http', 'link-syntax']));
  });
});

test('a rule turned off in the project is skipped', () => {
  expect(linkDiagnostics('<img src="http://a.com/a.png">', (r) => r === 'alt-missing').map((d) => d.code)).toEqual(['image-http']);
});

const ROOT = 'examples/nest-retirement';
const example = ['emails', 'components'].flatMap((dir) => readdirSync(`${ROOT}/${dir}`).map((f): [string, string] => [`${dir}/${f} (example)`, readFileSync(`${ROOT}/${dir}/${f}`, 'utf8')]));
test.each([...Object.entries(MAH_DEMO_FILES), ...example, ['emails/Welcome.mah', starterEmail('Welcome')] as [string, string]].filter(([p]) => p.includes('.mah')))('default %s: no problems', (_p, src) => {
  expect(found(src)).toEqual([]);
});
