import * as modelsPkg from '@hyper-elements/email-client-models';
import { renderCase } from '../../src/testData/dataSet';
import { runTools } from '../../src/htmlTools/tools';
import { DEFAULT_CHARS } from '../../src/htmlTools/toolsInfo';
import { EL_PATH_ATTR, movedOffset, reindex, scanSource, stripElPaths, tagSourceForPreview } from '../../src/htmlTools/devtools/sourceTag';

const ids = (html: string) => (html.match(/data-el-path="(s\d+)"/g) || []).map((m) => m.slice(14, -1));
const tagOf = (html: string, id: string) => new RegExp(`<[^<>]*data-el-path="${id}"[^<>]*>`).exec(html)?.[0] ?? '';

describe('Inspector source tagging', () => {
  test('tags every element of the body with a sequential id, before > and />', () => {
    const src = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>T</title></head><body><table width="600"><tr><td class="a">Hi<br><img src="x.png" /></td></tr></table></body></html>';
    const { taggedHtml, index } = tagSourceForPreview(src);
    expect(index.tags.map((t) => t.tagName)).toEqual(['html', 'body', 'table', 'tr', 'td', 'br', 'img']);
    expect(ids(taggedHtml)).toEqual(['s0', 's1', 's2', 's3', 's4', 's5', 's6']);
    expect(taggedHtml).toContain('<table width="600" data-el-path="s2">');
    expect(taggedHtml).toContain('<br data-el-path="s5">');
    expect(taggedHtml).toContain('<img src="x.png" data-el-path="s6" />');
    // Nothing in the head.
    expect(taggedHtml).toContain('<meta charset="utf-8">');
    expect(stripElPaths(taggedHtml)).toBe(src);
  });

  test('records offsets, line/column, closing tags and attribute spans', () => {
    const src = '<div>\n  <td  bgcolor=\'#fff\' width=600 nowrap style="padding: 4px">x</td>\n</div>';
    const index = scanSource(src);
    const td = index.tags[1];
    expect(td.tagName).toBe('td');
    expect(src.slice(td.openStart, td.openEnd)).toBe('<td  bgcolor=\'#fff\' width=600 nowrap style="padding: 4px">');
    expect(src.slice(td.closeStart!, td.closeEnd!)).toBe('</td>');
    expect([td.line, td.col]).toEqual([2, 3]);
    expect(td.attrs.bgcolor).toMatchObject({ quote: "'", rawValue: '#fff' });
    expect(td.attrs.width).toMatchObject({ quote: '', rawValue: '600' });
    expect(td.attrs.nowrap.bare).toBe(true);
    expect(src.slice(td.attrs.style.valueStart, td.attrs.style.valueEnd)).toBe('padding: 4px');
    expect(src.slice(index.tags[0].closeStart!, index.tags[0].closeEnd!)).toBe('</div>');
  });

  test('nested tables close the right elements; unclosed <p> does not break matching', () => {
    const src = '<table><tr><td><table><tr><td>in</td></tr></table><p>open</td></tr></table>';
    const index = scanSource(src);
    const [outer, , outerTd, inner] = index.tags;
    expect(src.slice(outer.closeStart!, outer.closeEnd!)).toBe('</table>');
    expect(outer.closeEnd).toBe(src.length);
    expect(src.slice(inner.openStart, inner.closeEnd!)).toBe('<table><tr><td>in</td></tr></table>');
    expect(src.slice(outerTd.closeStart!)).toBe('</td></tr></table>');
  });

  test('Outlook conditional comments: markup inside is tagged, plain comments are skipped', () => {
    const src =
      '<body><!--[if mso]><table role="presentation"><tr><td width="600"><![endif]--><div class="w"><!-- <p>note</p> --></div><!--[if mso]></td></tr></table><![endif]--><!--[if !mso]><!--><span>web</span><!--<![endif]--></body>';
    const { taggedHtml, index } = tagSourceForPreview(src);
    expect(index.tags.map((t) => t.tagName)).toEqual(['body', 'table', 'tr', 'td', 'div', 'span']);
    expect(taggedHtml).toContain('<!--[if mso]><table role="presentation" data-el-path="s1">');
    expect(taggedHtml).toContain('<!-- <p>note</p> -->');
    expect(taggedHtml).toContain('<span data-el-path="s5">web</span><!--<![endif]-->');
    const td = index.byId.s3;
    expect(src.slice(td.closeStart!, td.closeEnd!)).toBe('</td>');
  });

  test('Velocity: comments, literals, directive arguments and references are not markup', () => {
    const src = [
      '## <b>a comment</b>',
      '#* <i>block',
      ' comment</i> *#',
      '#[[ <u>literal</u> ]]#',
      '#set($html = "<em>not a tag</em>")',
      '#if($a > 1 && $b.get("x>y"))',
      '<td style="color: $brandColor; padding: 12px" title="$t.get("a")">{{lead.First}}</td>',
      '#end',
      '#foreach($row in $rows)<tr class="$row.cls"><td>$row.name</td></tr>#end',
    ].join('\n');
    const { taggedHtml, index } = tagSourceForPreview(src);
    expect(index.tags.map((t) => t.tagName)).toEqual(['td', 'tr', 'td']);
    expect(taggedHtml).toContain('<td style="color: $brandColor; padding: 12px" title="$t.get("a")" data-el-path="s0">');
    expect(taggedHtml).toContain('#set($html = "<em>not a tag</em>")');
    expect(taggedHtml).toContain('<tr class="$row.cls" data-el-path="s1">');
    expect(index.byId.s0.attrs.style.rawValue).toBe('color: $brandColor; padding: 12px');
  });

  test('a > inside a Velocity condition in a tag does not end the tag', () => {
    const src = '<td #if($n > 2)class="wide"#end width="10">x</td>';
    const { taggedHtml, index } = tagSourceForPreview(src);
    expect(src.slice(index.tags[0].openStart, index.tags[0].openEnd)).toBe('<td #if($n > 2)class="wide"#end width="10">');
    expect(taggedHtml).toBe('<td #if($n > 2)class="wide"#end width="10" data-el-path="s0">x</td>');
  });

  test('<style> and <script> bodies are skipped; <style> blocks are recorded', () => {
    const src = '<html><head><style>.a > .b { color: red } td{ x:1 }</style></head><body><script>if (a<b) {}</script><p>t</p></body></html>';
    const index = scanSource(src);
    expect(index.tags.map((t) => t.tagName)).toEqual(['html', 'body', 'p']);
    expect(index.styles).toHaveLength(1);
    expect(src.slice(index.styles[0].start, index.styles[0].end)).toBe('.a > .b { color: red } td{ x:1 }');
  });

  test('tags survive the Velocity render, every #foreach row keeping its template id', () => {
    const src = '<table>#foreach($r in $rows)<tr><td class="c">$r</td></tr>#end</table>';
    const { taggedHtml } = tagSourceForPreview(src);
    const out = renderCase(taggedHtml, { label: 'c', values: { rows: ['a', 'b', 'c'] } } as any, '');
    expect(ids(out)).toEqual(['s0', 's1', 's2', 's1', 's2', 's1', 's2']);
  });

  test('tags survive every tool (fix characters, widows, inline CSS, unused CSS, minify)', () => {
    const src =
      '<!DOCTYPE html><html><head><style>.cta { color: #fff } .unused { color: red }</style></head><body><table width="600"><tr><td class="cta" style="padding: 4px">Don\'t wait -- it\'s 1-5 days...</td></tr></table><h1>A heading with a widow</h1></body></html>';
    const { taggedHtml, index } = tagSourceForPreview(src);
    const out = runTools(taggedHtml, { mso: true, brackets: true, velocity: true, links: true, chars: true, widows: true, inline: true, unused: true, names: true, markers: true, minify: true }, DEFAULT_CHARS).html;
    expect(ids(out).sort()).toEqual(index.tags.map((t) => t.id).sort());
    expect(tagOf(out, 's4')).toMatch(/^<td /);
  });

  test('data-el-path survives the client models (Classic Outlook, Apple Mail)', async () => {
    const g = globalThis as any;
    if (!g.EmailClientModels) (0, eval)((modelsPkg as any).SCRIPT);
    const browser = g.EmailClientModels;
    await browser.ready();
    const { taggedHtml, index } = tagSourceForPreview('<!DOCTYPE html><html><head><style>.x{color:red}</style></head><body><table class="x"><tr><td style="padding:4px" bgcolor="#fff">Hi <a href="https://a.b">x</a></td></tr></table></body></html>');
    for (const model of ['outlook', 'apple-mail']) {
      const processed = browser.process(model, taggedHtml, { mark: (t: string) => t, dark: false, fonts: {}, computer: 'windows' });
      for (const t of index.tags.filter((r) => r.tagName !== 'html' && r.tagName !== 'body')) expect(processed.html).toContain(`${EL_PATH_ATTR}="${t.id}"`);
    }
  });

  test('stripElPaths removes every form of the attribute', () => {
    expect(stripElPaths('<td data-el-path="s1" a="b"><p\n data-el-path=\'s2\'>x</p><br data-el-path=s3></td>')).toBe('<td a="b"><p>x</p><br></td>');
    expect(stripElPaths('<p>no tags</p>')).toBe('<p>no tags</p>');
  });

  test('reindex keeps the old ids after an edit and drops removed elements', () => {
    const src = '<div><p>a</p><span>b</span><i>c</i></div>';
    const index = scanSource(src);
    // Remove <span>b</span>.
    const span = index.byId.s2;
    const edit = { start: span.openStart, end: span.closeEnd!, text: '' };
    const next = src.slice(0, edit.start) + src.slice(edit.end);
    const re = reindex(index, next, edit);
    expect(re.byId.s2).toBeUndefined();
    expect(next.slice(re.byId.s3.openStart, re.byId.s3.closeEnd)).toBe('<i>c</i>');
    expect(re.byId.s1.tagName).toBe('p');
    // An attribute added to <p>: same ids, shifted offsets.
    const p = re.byId.s1;
    const edit2 = { start: p.openStart + 2, end: p.openStart + 2, text: ' class="x"' };
    const next2 = next.slice(0, edit2.start) + edit2.text + next.slice(edit2.end);
    const re2 = reindex(re, next2, edit2);
    expect(re2.byId.s1.attrs.class.rawValue).toBe('x');
    expect(next2.slice(re2.byId.s3.openStart, re2.byId.s3.closeEnd)).toBe('<i>c</i>');
    expect(re2.next).toBe(4);
  });
});

test('a place in the code is found again after an edit elsewhere', () => {
  const before = '<body>\n<p>One</p>\n<p>Two</p>\n</body>';
  const after = before.replace('One', 'One and more');
  expect(movedOffset(before, after, before.indexOf('<p>One'))).toBe(after.indexOf('<p>One'));
  expect(movedOffset(before, after, before.indexOf('<p>Two'))).toBe(after.indexOf('<p>Two'));
  expect(movedOffset(before, before.replace('<p>Two</p>', '<b>2</b>'), before.indexOf('Two'))).toBe(null);
});
