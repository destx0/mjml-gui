import { readFileSync } from 'fs';
import * as sass from 'sass';
import { compileMah, registerSass } from '../../src/mah';
import { headingWidows, minifyHtml, plainText, productionHtml, removeEmptyConditionals, removeUnusedCss } from '../../src/production';
import { velocity } from '../../src/templating/velocity';
import { DEMO_DATA } from '../../src/mah/editor/demoData';

registerSass(sass);

const page = (style: string, body: string) => `<!doctype html><html><head><style>${style}</style></head><body>${body}</body></html>`;

describe('removeUnusedCss', () => {
  test('drops rules nothing uses and names no rule uses', () => {
    const res = removeUnusedCss(page('.used{color:red}.unused{color:blue}', '<p class="used extra">a</p>'));
    expect(res.html).toContain('.used{color:red}');
    expect(res.html).not.toContain('.unused');
    expect(res.html).toContain('<p class="used">');
    expect(res.removedCss).toEqual(['.unused']);
    expect(res.removedNames).toEqual(['.extra']);
  });

  test('class and id attributes with Velocity stay as written, their names count as used', () => {
    const body = `<p class="hero #if($x)big#end">a</p><p class="$cls">b</p><p class="#if($y == 'a')big#else dark-x#end">c</p><p id="\${id}">d</p>`;
    const res = removeUnusedCss(page('.big{color:red}.dark-x{color:blue}.hero{margin:0}.gone{x:y}', body));
    expect(res.html).toContain(body);
    expect(res.html).toContain('.big{color:red}');
    expect(res.html).toContain('.dark-x{color:blue}');
    expect(res.html).toContain('.hero{margin:0}');
    expect(res.html).not.toContain('.gone');
  });

  test('keeps ids links jump to, inbox hooks and Outlook conditionals', () => {
    const html = page(
      '#outlook a{padding:0}.ExternalClass{width:100%}u + .body .x{color:red}',
      '<a href="#top">up</a><div id="top">x</div><!--[if mso]><table><tr><td><![endif]--><!--[if !mso]><!--><div class="x">y</div><!--<![endif]-->',
    );
    const out = removeUnusedCss(html).html;
    expect(out).toContain('id="top"');
    expect(out).toContain('#outlook a{padding:0}');
    expect(out).toContain('.ExternalClass');
    expect(out).toContain('<!--[if mso]><table><tr><td><![endif]-->');
    expect(out).toContain('<!--[if !mso]><!--><div class="x">y</div><!--<![endif]-->');
  });

  test('a <style> with template code is left alone', () => {
    const html = page('.a{color:$brand}.b{x:y}', '<p class="a">a</p>');
    expect(removeUnusedCss(html).html).toBe(html);
  });
});

describe('minifyHtml', () => {
  test('one line without template directives', () => {
    const out = minifyHtml('<table>\n  <tr>\n    <td>\n      <a href="x">A</a> <b>B</b>\n    </td>\n  </tr>\n</table>\n');
    expect(out).not.toMatch(/\n\s/);
    expect(out).toContain('<a href="x">A</a> <b>B</b>');
  });

  test('line breaks stay with Velocity directives and comments', () => {
    const src = '## note\n<table>\n  <tr>\n#if($a)\n    <td>A</td>\n#else\n    <td>B</td>\n#end\n  </tr>\n</table>\n';
    const out = minifyHtml(src);
    expect(out).toContain('## note\n');
    expect(out).toMatch(/\n#if\(\$a\)\n/);
    expect(out).toMatch(/\n#else\n/);
    expect(out).not.toMatch(/\n[ \t]+</);
  });

  test('empty Outlook conditionals go', () => {
    expect(removeEmptyConditionals('<p>a</p><!--[if mso]><![endif]--><p>b</p>')).toBe('<p>a</p><p>b</p>');
  });
});

describe('headingWidows', () => {
  test('the last two words of a long heading stay together', () => {
    expect(headingWidows('<h1 class="x">Are you ready to start?</h1><p>Are you ready to start?</p>')).toBe(
      '<h1 class="x">Are you ready to&nbsp;start?</h1><p>Are you ready to start?</p>',
    );
  });

  test('short headings and template code are untouched', () => {
    expect(headingWidows('<h2>Hi there</h2>')).toBe('<h2>Hi there</h2>');
    const out = headingWidows('<h2>Save on your order #if($a == $b)today#end</h2>');
    expect(out).toContain('#if($a == $b)today#end');
  });
});

describe('plainText', () => {
  test('readable text with links, no hidden or Outlook-only text', () => {
    const html = `<html><head><title>T</title><style>p{}</style></head><body>
      <div style="display:none;max-height:0">Preview text &#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
      <h1>Hello&nbsp;there</h1>
      <p>Read <a href="https://example.com/a">the guide</a> now.</p>
      <ul><li>One</li><li>Two</li></ul>
      <!--[if mso]><p>Outlook only</p><![endif]-->
      <p><a href="https://example.com">https://example.com</a></p>
    </body></html>`;
    const text = plainText(html);
    expect(text).toContain('Hello there');
    expect(text).toContain('Read the guide (https://example.com/a) now.');
    expect(text).toMatch(/• One\n• Two/);
    expect(text).not.toContain('Preview text');
    expect(text).not.toContain('Outlook only');
    expect(text).not.toContain('(https://example.com)');
    expect(text).not.toMatch(/[͏‌]/);
    expect(text).not.toMatch(/\n{3,}/);
  });
});

describe('the demo email', () => {
  const ROOT = 'examples/nest-retirement';
  const files: Record<string, string> = {};
  ['emails', 'components', 'styles'].forEach((dir) =>
    require('fs')
      .readdirSync(`${ROOT}/${dir}`)
      .forEach((f: string) => (files[`${dir}/${f}`] = readFileSync(`${ROOT}/${dir}/${f}`, 'utf8'))),
  );
  const vm = compileMah('emails/Retirement.mah', { readFile: (p) => files[p] }).html;
  const norm = (html: string) => plainText(html).replace(/\s+/g, ' ');

  test('production .vm is smaller and renders the same text in every scenario', () => {
    const prod = productionHtml(vm, { mode: 'minified' });
    expect(prod.length).toBeLessThan(vm.length * 0.85);
    const scenarios = JSON.parse(DEMO_DATA).$scenarios;
    Object.keys(scenarios).forEach((name) => {
      const before = String(velocity.render(vm, scenarios[name]));
      const after = String(velocity.render(prod, scenarios[name]));
      expect([name, norm(after)]).toEqual([name, norm(before)]);
    });
  });

  test('readable mode keeps the indentation', () => {
    const prod = productionHtml(vm, { mode: 'readable' });
    expect(prod).toMatch(/\n {4,}</);
  });
});
