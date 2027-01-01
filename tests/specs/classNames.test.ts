/** Studio's Compress class names: every name short in <style> and markup alike, unless something else may use it. */
import { compressClassNames as compress } from '../../src/htmlTools/classNames';
import { EXAMPLE_EMAIL } from '../../src/htmlTools/example';
import { runTools } from '../../src/htmlTools/tools';
import { DEFAULT_CHARS } from '../../src/htmlTools/toolsInfo';

const page = (css: string, body: string) => `<style>${css}</style>${body}`;

test('the most used name gets the shortest, in CSS and markup', () => {
  expect(compress(page('.card-title,td.card:hover>.copy{color:red}@media (max-width:12.5em){.copy{color:blue}}', '<td class="card"><p class="copy">a</p><p class=\'copy card-title\'>b</p><p class=copy>c</p></td>'))).toBe(
    page('.c,td.b:hover>.a{color:red}@media (max-width:12.5em){.a{color:blue}}', '<td class="b"><p class="a">a</p><p class=\'a c\'>b</p><p class=a>c</p></td>'),
  );
});

test('only selectors and class attributes change', () => {
  const css = '/* .hero */ .hero{background:url(img.hero.png);content:".hero"} a[href$=".hero"]{color:red} @font-face{src:url("x.hero")}';
  const body = '<!--[if mso]><td class="hero"><![endif]--><p title="the class=hero" id="hero" data-class="hero" class="hero">.hero class="hero"</p>';
  const out = compress(page(css, body));
  expect(out).toBe(page(css.replace(' .hero{', ' .a{'), body.replace('td class="hero"', 'td class="a"').replace('" class="hero">', '" class="a">')));
});

test('Outlook-only styles, escapes, and running it again', () => {
  const out = compress('<!--[if mso]><style>.wide-cell{width:1px}</style><![endif]--><style>.sm\\:full{width:2px}</style><td class="wide-cell sm:full"></td>');
  expect(out).toBe('<!--[if mso]><style>.a{width:1px}</style><![endif]--><style>.b{width:2px}</style><td class="a b"></td>');
  expect(compress(out)).toBe(out);
});

test('a new name is never one the email already has', () => {
  expect(compress(page('.a{x:y}.hero{x:y}', '<p class="a b hero"></p>'))).toBe(page('.a{x:y}.c{x:y}', '<p class="a b c"></p>'));
});

describe('left as written', () => {
  test.each([
    ['no rule', '.x{a:b}', '<p class="hook x"></p>'],
    ['a rule for what the inbox adds', '.ExternalClass{a:b}.other{a:b}', '<p></p>'],
    ['names inboxes and Marketo look for', '.mktoText{a:b}.gmail-fix{a:b}.body{a:b}', '<p class="mktoText gmail-fix body"></p>'],
    ['found by a part of the name', '[class*="col-"]{a:b}.col-half{a:b}', '<p class="col-half"></p>'],
    ['set in the template', '.promo{a:b}', '#set($look = "promo")<p class="promo">x</p><p class="$look">y</p>'],
    ['put together in the template', '.card-gold{a:b}', '<p class="card-gold">x</p><p class="card-$type">y</p>'],
    ['any name from the data', '.promo{a:b}', '<p class="promo">x</p><p class="$!{lead.Look}">y</p>'],
    ['any name from a token', '.promo{a:b}', '<p class="promo">x</p><p class="{{my.Look}}">y</p>'],
    ['markup from another file', '.promo{a:b}', '<p class="promo">x</p>#parse("footer.vm")'],
    ['two spellings', '.Promo{a:b}.promo{a:b}', '<p class="Promo promo">x</p>'],
  ])('%s', (_what, css, body) => {
    expect(compress(page(css, body))).toBe(page(css, body));
  });
});

test('names in a condition are short too; the code is untouched, and no new name is one of its texts', () => {
  expect(compress(page('.promo{color:$c}.plain{a:b}', '#set($look = "x")<p class="$look promo">#if($a == "b")<i class="plain">1</i>#else<i class="promo">2</i>#end</p>'))).toBe(
    page('.a{color:$c}.c{a:b}', '#set($look = "x")<p class="$look a">#if($a == "b")<i class="c">1</i>#else<i class="a">2</i>#end</p>'),
  );
});

test('the example email: smaller, and every element keeps its rules', () => {
  const off = { mso: false, brackets: false, velocity: false, links: false, chars: false, widows: false, inline: false, unused: false, names: false, markers: false, minify: false };
  const run = runTools(EXAMPLE_EMAIL, { ...off, names: true }, DEFAULT_CHARS);
  expect(run.bytes).toBeLessThan(EXAMPLE_EMAIL.length - 60);
  const look = (html: string) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const rules = Array.from(html.match(/<style>([\s\S]*?)<\/style>/)![1].matchAll(/^\s*([.\w][^{@]*)\{([^}]*)\}/gm), (m) => [m[1].trim(), m[2]]);
    return Array.from(doc.querySelectorAll('body *')).map((e) => rules.filter(([s]) => !s.includes(':') && e.matches(s)).map(([, d]) => d));
  };
  expect(look(run.html)).toEqual(look(EXAMPLE_EMAIL));
});
