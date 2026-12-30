import { describe, expect, test } from 'vitest';
import data from '../../src/compat/caniemail-data.json';
import { checkEmail, projectLint } from '../../src/compat/check';
import { analyzeSource } from '../../src/compat/analyze';
import { setCompatData } from '../../src/compat/data';
import { htmlQuality, mahQuality } from '../../src/compat/sourceQuality';
import { compileMahSource } from '../../src/mah/compile';
import { componentLists, componentProps } from '../../src/mah/include';
import { textWidth } from '../../src/mah/textWidth';

const files: Record<string, string> = {
  'components/List.mah': '<box style="padding:8px"><h3>{{title}}</h3><each><p style="color:{{color|#333333}}"><b>{{name}}</b> {{note|–}}</p><content /></each></box>',
  'components/Pale.mah': '<p style="color:#cccccc">pale {{what|text}}</p>',
};
const host = (extra: Record<string, string> = {}) => ({ readFile: (p: string) => ({ ...files, ...extra })[p] });
const compile = (src: string, positions = false) => compileMahSource(src, { path: 'emails/a.mah', host: host(), positions });
const quality = (src: string) => mahQuality(src, compile(src, true).html).map((d) => `${d.severity} ${d.code} ${src.slice(d.start, d.end)}`);

describe('quality checks on their line', () => {
  test('.mah: contrast, sizes, headings, buttons, links point at the element', () => {
    const src =
      '<h1>One</h1>\n<box style="background-color:#ffffff"><p style="color:#cccccc">Low</p></box>\n<p style="font-size:12px">Small</p>\n<h3>Skips</h3>\n<btn href="https://a.com" style="background-color:#003366;color:#ffffff;padding:4px 10px">Buy it</btn>\n<p><a href="https://b.com">click here</a> <a href="https://b.com">www.a.com</a></p>';
    expect(quality(src)).toEqual([
      'warning contrast <p',
      'info small-text <p',
      'info headings <h3',
      'info touch-target <btn',
      'info vague-link <a',
      'warning link-mismatch <a',
    ]);
  });

  test('what a component draws points at its use; the output never keeps the offsets', () => {
    const src = '<p>Hi</p>\n<box><Pale what="x" /></box>';
    expect(quality(src)).toEqual(['warning contrast <Pale']);
    expect(compile(src).html).not.toContain('data-mah');
    expect(compile('<btn href="https://a.com" style="border-radius:4px;background-color:#003366;padding:9px 9px"><b>Go</b></btn>', true).html).not.toMatch(/<!--\[if mso(?:(?!endif)[\s\S])*data-mah-at/);
  });

  test('colours from data are not guessed', () => {
    expect(quality('<box style="background-color:$brand"><p style="color:#fff">x</p></box>\n<box style="background-color:#000"><p style="color:$ink">x</p></box>')).toEqual([]);
  });

  test('plain HTML: its own <style> counts', () => {
    const src = '<html><head><style>.w { color: #fff } .d { background-color: #000 } .s { font-size: 11px }</style></head><body><table><tr><td class="d"><p class="w">ok</p></td><td><p class="w">bad</p><p class="s">tiny</p></td></tr></table></body></html>';
    expect(htmlQuality(src).map((d) => [d.code, src.slice(d.start, d.start + 12)])).toEqual([
      ['lang', '<html><head>'],
      ['dir', '<html><head>'],
      ['layout-role', '<table><tr><'],
      ['contrast', '<p class="w"'],
      ['small-text', '<p class="s"'],
    ]);
    expect(htmlQuality(src, (r) => r === 'contrast').map((d) => d.code)).toEqual(['lang', 'dir', 'layout-role', 'small-text']);
  });
});

describe('mah check', () => {
  test('everything the app reports, with the project’s rules and ignore comments', () => {
    setCompatData(data as never);
    const project = { 'project.json': JSON.stringify({ lint: { off: ['small-text'], custom: [{ pattern: 'lorem', message: 'Placeholder' }] } }) };
    const lint = projectLint(host(project));
    const src = '<p style="color:#cccccc">lorem</p>\n<!-- mah-ignore-next-line contrast -->\n<p style="color:#cccccc;font-size:11px">b</p>\n<a href="http://a.com">Shop</a>\n<p style="display:flex">c</p>';
    const rules = checkEmail('emails/a.mah', src, host(project), lint).findings.map((f) => `${f.level}:${f.rule}:${f.line ?? '-'}`);
    expect(rules).toEqual(expect.arrayContaining(['warning:contrast:1', 'warning:link-http:4', 'warning:css-display-flex:5', 'warning:custom:placeholder:-']));
    expect(rules.join()).not.toMatch(/contrast:3|small-text/);
    setCompatData(null);
  });

  test('what the compiler draws for Outlook is not reported', () => {
    setCompatData(data as never);
    const slugs = (s: string) => analyzeSource(s, { mah: true }).map((h) => h.slug);
    expect(slugs('<btn href="https://a.com" style="border-radius:8px">Go</btn>')).not.toContain('css-border-radius');
    expect(slugs('<box style="background-image:url(cid:a);background-size:cover">x</box>').filter((s) => /background/.test(s))).toEqual([]);
    expect(slugs('<box style="border-radius:8px">x</box>')).toContain('css-border-radius');
    setCompatData(null);
  });
});

describe('component lists', () => {
  test('<each> repeats per <item>; its props are the items’', () => {
    expect(componentProps(files['components/List.mah']).map((p) => p.name)).toEqual(['title']);
    expect(componentLists(files['components/List.mah'])[0]).toMatchObject({ name: '', props: [{ name: 'color', kind: 'color' }, { name: 'name' }, { name: 'note' }] });
    const { html, diagnostics } = compile('<List title="T"><item name="A" /><item name="B" note="n" color="#ff0000"><p>more</p></item><item /></List>');
    expect(html).toMatch(/<b>A<\/b> –[\s\S]*<b>B<\/b> n[\s\S]*more/);
    expect(html).toContain('color:#ff0000');
    expect(diagnostics.map((d) => [d.code, d.message.includes('name'), d.line])).toEqual([['mah/missing-prop', true, 1]]);
    expect(compile('<Pale><item a="1" /></Pale>').diagnostics.map((d) => d.code)).toEqual(['mah/unused-item']);
  });
});

describe('email-wide text settings', () => {
  const email = (attrs: string, body: string) => compile(`<body ${attrs}>${body}</body>`).html;
  test('phone-text: body text grows on phones; fine print and buttons don’t', () => {
    const html = email('phone-text="16" style="font-size:14px;line-height:21px"', '<p>a</p><p style="font-size:11px">fine</p><btn href="https://a.com" style="font-size:14px">Go</btn>');
    expect(html).toContain('.mah-pt24 { font-size: 16px !important; line-height: 24px !important; }');
    expect(html.match(/class="[^"]*mah-pt/g)).toHaveLength(1);
    expect(email('', '<p style="font-size:14px">a</p>')).not.toContain('mah-pt');
  });
  test('link underline and hover: text links only', () => {
    const html = email('link-underline="hover" link-hover="#cc0000"', '<p><a href="https://a.com">Shop</a></p><btn href="https://a.com">Go</btn>');
    expect(html).toContain('.mah-link:hover { color: #cc0000 !important; text-decoration: underline !important; }');
    expect(html.match(/class="[^"]*mah-link/g)).toHaveLength(1);
    expect(html).toMatch(/<a href="https:\/\/a.com" style="text-decoration:none" class="mah-link">/);
  });
  test('a section’s height and content position, in Outlook’s shape too', () => {
    const html = compile('<box height="320" valign="bottom" style="background-image:url(cid:a);padding:20px">x</box>').html;
    expect(html).toMatch(/<td[^>]*height="320"[^>]*valign="bottom"[^>]*height:320px;box-sizing:border-box/s);
    expect(html).toMatch(/<v:rect[^>]*height:320px;[\s\S]*<td height="320" valign="bottom" style="padding:20px">/);
  });
});

test('text width is close to Arial’s', () => {
  // Arial 16px: "Pay now" is 60.5px in a browser.
  expect(textWidth('Pay now', { size: 16 })).toBeGreaterThan(55);
  expect(textWidth('Pay now', { size: 16 })).toBeLessThan(64);
  expect(textWidth('Pay now', { size: 16, bold: true })).toBeGreaterThan(textWidth('Pay now', { size: 16 }));
});
