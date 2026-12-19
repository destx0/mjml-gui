import { scanSource, reindex, SourceIndex } from '../../src/htmlTools/devtools/sourceTag';
import {
  PatchResult,
  SourceEdit,
  applyEdit,
  diffDecls,
  findSourceRule,
  parseDecls,
  patchAttribute,
  patchInlineStyle,
  patchOuterHTML,
  patchRemoveNode,
  patchStyleRule,
  patchTextContent,
} from '../../src/htmlTools/devtools/sourcePatch';

/** The source after a patch (and that the patch changed only what it should). */
const after = (src: string, r: PatchResult) => (r.edit ? applyEdit(src, r.edit) : src);

describe('Inspector write-back: inline styles', () => {
  const src = '<table><tr><td class="cta" style="color: $brandColor; padding: 12px">Go</td><td>b</td></tr></table>';
  const index = scanSource(src);
  const td = index.tags[2].id;

  test('changes one value, keeping a sibling Velocity reference byte for byte', () => {
    const r = patchInlineStyle(src, index, td, { before: 'color: #c00; padding: 12px', after: 'color: #c00; padding: 20px' });
    expect(after(src, r)).toBe(src.replace('padding: 12px', 'padding: 20px'));
    expect(r.edit).toEqual({ start: src.indexOf('12px'), end: src.indexOf('12px') + 2, text: '20' });
  });

  test('adds a property after the others, in the same style', () => {
    const r = patchInlineStyle(src, index, td, { before: 'color: #c00; padding: 12px', after: 'color: #c00; padding: 12px; background-color: #fff' });
    expect(after(src, r)).toContain('style="color: $brandColor; padding: 12px; background-color: #fff"');
  });

  test('turning a property off comments it out; on again restores it', () => {
    const off = after(src, patchInlineStyle(src, index, td, { before: 'color: red; padding: 12px', after: 'color: red; /* padding: 12px; */' }));
    expect(off).toContain('style="color: $brandColor; /* padding: 12px; */"');
    const index2 = scanSource(off);
    const on = after(off, patchInlineStyle(off, index2, td, { before: 'color: red; /* padding: 12px; */', after: 'color: red; padding: 12px;' }));
    expect(on).toContain('style="color: $brandColor; padding: 12px;"');
  });

  test('removes a property; removing the last one removes the attribute', () => {
    const one = '<td style="padding: 4px">x</td>';
    const i1 = scanSource(one);
    expect(after(one, patchInlineStyle(one, i1, 's0', { before: 'padding: 4px', after: '' }))).toBe('<td>x</td>');
    const two = '<td style="margin:0; padding:4px;">x</td>';
    expect(after(two, patchInlineStyle(two, scanSource(two), 's0', { before: 'margin:0; padding:4px;', after: 'padding:4px;' }))).toBe('<td style="padding:4px;">x</td>');
    expect(after(two, patchInlineStyle(two, scanSource(two), 's0', { before: 'margin:0; padding:4px;', after: 'margin:0;' }))).toBe('<td style="margin:0;">x</td>');
  });

  test('never touches a property whose value is Velocity', () => {
    const r = patchInlineStyle(src, index, td, { before: 'color: #c00; padding: 12px', after: 'color: #00c; padding: 12px' });
    expect(r.edit).toBeNull();
    expect(r.skipped).toMatch(/color uses Velocity/);
  });

  test('keeps !important, and can set it', () => {
    const s = '<p style="color: red !important; margin: 0">x</p>';
    const i = scanSource(s);
    expect(after(s, patchInlineStyle(s, i, 's0', { before: 'color: red !important; margin: 0', after: 'color: blue !important; margin: 0' }))).toBe('<p style="color: blue !important; margin: 0">x</p>');
    expect(after(s, patchInlineStyle(s, i, 's0', { before: 'color: red !important; margin: 0', after: 'color: red !important; margin: 0 !important' }))).toBe('<p style="color: red !important; margin: 0 !important">x</p>');
  });

  test('diff-based: CSS the client or the Inline CSS tool added is never copied into the code', () => {
    // The preview's style carries mso-* and an inlined color the source doesn't have.
    const before = 'padding: 12px; mso-line-height-rule: exactly; color: #ffffff; font-family: Arial, sans-serif';
    const changes = diffDecls(before, before.replace('padding: 12px', 'padding: 16px'));
    expect(changes).toEqual([{ op: 'set', name: 'padding', value: '16px', important: false }]);
    const s = '<td style="padding: 12px">x</td>';
    expect(after(s, patchInlineStyle(s, scanSource(s), 's0', changes))).toBe('<td style="padding: 16px">x</td>');
  });

  test('adds a style attribute where there is none, before > and />', () => {
    const s = '<td align="left">x</td><img src="a.png" />';
    const i = scanSource(s);
    let out = after(s, patchInlineStyle(s, i, 's0', { before: '', after: 'padding: 8px' }));
    expect(out).toBe('<td align="left" style="padding: 8px;">x</td><img src="a.png" />');
    out = after(s, patchInlineStyle(s, i, 's1', { before: '', after: 'display: block' }));
    expect(out).toBe('<td align="left">x</td><img src="a.png" style="display: block;" />');
  });

  test('a value with double quotes is escaped in a double-quoted attribute', () => {
    const s = '<p style="margin: 0">x</p>';
    const out = after(s, patchInlineStyle(s, scanSource(s), 's0', { before: 'margin: 0', after: 'margin: 0; font-family: "Hurme Geometric", Arial' }));
    expect(out).toBe('<p style="margin: 0; font-family: &quot;Hurme Geometric&quot;, Arial">x</p>');
  });

  test('parses declarations with url(), strings and comments', () => {
    const d = parseDecls('background: url("a;b.png") no-repeat; /* color: red; */ font-family: "a;b"');
    expect(d.map((x) => [x.name, x.value, x.disabled])).toEqual([
      ['background', 'url("a;b.png") no-repeat', false],
      ['color', 'red', true],
      ['font-family', '"a;b"', false],
    ]);
  });
});

describe('Inspector write-back: attributes', () => {
  const src = '<table width="600" bgcolor=\'#ffffff\'><tr><td align=left class="a $cls b" data-el-path="x">t</td></tr></table>';
  const index = scanSource(src);

  test('edits a value in place, keeping its quotes', () => {
    expect(after(src, patchAttribute(src, index, 's0', 'width', '640', '600'))).toContain('<table width="640" bgcolor=\'#ffffff\'>');
    expect(after(src, patchAttribute(src, index, 's0', 'bgcolor', '#f0f0f0', '#ffffff'))).toContain("bgcolor='#f0f0f0'");
  });

  test('quotes an unquoted value when it needs them', () => {
    expect(after(src, patchAttribute(src, index, 's2', 'align', 'center', 'left'))).toContain('<td align=center ');
    expect(after(src, patchAttribute(src, index, 's2', 'align', 'top left', 'left'))).toContain('<td align="top left" ');
  });

  test('adds and removes attributes cleanly', () => {
    expect(after(src, patchAttribute(src, index, 's1', 'valign', 'top'))).toContain('<tr valign="top">');
    expect(after(src, patchAttribute(src, index, 's0', 'bgcolor', null))).toContain('<table width="600"><tr>');
  });

  test('escapes the quote the attribute uses', () => {
    expect(after(src, patchAttribute(src, index, 's0', 'width', 'say "hi"', '600'))).toContain('width="say &quot;hi&quot;"');
    expect(after(src, patchAttribute(src, index, 's0', 'bgcolor', "it's", '#ffffff'))).toContain("bgcolor='it&#39;s'");
  });

  test('never patches data-el-path', () => {
    expect(patchAttribute(src, index, 's2', 'data-el-path', 's9', 'x').edit).toBeNull();
  });

  test('class: adds and removes classes, leaving Velocity alone', () => {
    let out = after(src, patchAttribute(src, index, 's2', 'class', 'a red b cta', 'a red b'));
    expect(out).toContain('class="a $cls b cta"');
    out = after(src, patchAttribute(src, index, 's2', 'class', 'red b', 'a red b'));
    expect(out).toContain('class="$cls b"');
  });

  test('keeps entities of the unchanged part, and skips values the preview changed', () => {
    const s = '<a href="https://x.io/?a=1&amp;b=2">x</a><img src="cid:logo">';
    const i = scanSource(s);
    expect(after(s, patchAttribute(s, i, 's0', 'href', 'https://x.io/?a=1&b=3', 'https://x.io/?a=1&b=2'))).toBe('<a href="https://x.io/?a=1&amp;b=3">x</a><img src="cid:logo">');
    const r = patchAttribute(s, i, 's1', 'src', 'blob:abc2', 'blob:abc');
    expect(r.edit).toBeNull();
    expect(r.skipped).toMatch(/isn’t what the code says/);
  });

  test('skips an attribute written with Velocity', () => {
    const s = '<a href="$url">x</a>';
    expect(patchAttribute(s, scanSource(s), 's0', 'href', 'https://a.b', 'https://real.example').skipped).toMatch(/Velocity/);
  });
});

describe('Inspector write-back: <style> rules', () => {
  const src = [
    '<html><head><style>',
    '  .cta {',
    '    color: #fff;',
    '    padding: 12px;',
    '  }',
    '  td.x{margin:0}',
    '  @media only screen and (max-width:600px) {',
    '    .cta { padding: 8px !important; }',
    '  }',
    '</style></head><body><p class="cta">x</p></body></html>',
  ].join('\n');
  const index = scanSource(src);

  test('changes a declaration in a multi-line rule', () => {
    const r = patchStyleRule(src, index, { selector: '.cta', media: [], occurrence: 0 }, { before: 'color: #fff; padding: 12px;', after: 'color: #fff; padding: 16px;' });
    expect(after(src, r)).toContain('    padding: 16px;\n');
  });

  test('adds a declaration on its own line with the same indent', () => {
    const r = patchStyleRule(src, index, { selector: '.cta', media: [], occurrence: 0 }, { before: 'color: #fff; padding: 12px;', after: 'color: #fff; padding: 12px; border-radius: 4px;' });
    expect(after(src, r)).toContain('    padding: 12px;\n    border-radius: 4px;\n  }');
  });

  test('removes a declaration with its line, and comments one out', () => {
    expect(after(src, patchStyleRule(src, index, { selector: '.cta', media: [], occurrence: 0 }, { before: 'color: #fff; padding: 12px;', after: 'padding: 12px;' }))).toContain('  .cta {\n    padding: 12px;\n  }');
    expect(after(src, patchStyleRule(src, index, { selector: '.cta', media: [], occurrence: 0 }, [{ op: 'disable', name: 'color' }]))).toContain('    /* color: #fff; */\n');
  });

  test('a one-line rule stays on one line, written the way it writes them', () => {
    const r = patchStyleRule(src, index, { selector: 'TD.x', media: [], occurrence: 0 }, { before: 'margin: 0px', after: 'margin: 0px; padding: 2px' });
    expect(after(src, r)).toContain('td.x{margin:0; padding:2px;}');
  });

  test('finds the rule inside @media by its media text, however it is spaced', () => {
    const target = { selector: '.cta', media: ['@media only screen and (max-width: 600px)'], occurrence: 0 };
    expect(findSourceRule(index, target)).not.toBeNull();
    const r = patchStyleRule(src, index, target, { before: 'padding: 8px !important;', after: 'padding: 10px !important;' });
    expect(after(src, r)).toContain('    .cta { padding: 10px !important; }');
    // The rule outside @media is untouched.
    expect(after(src, r)).toContain('    padding: 12px;\n');
  });

  test('a rule the code does not have is skipped with a reason', () => {
    const r = patchStyleRule(src, index, { selector: '.m_123cta', media: [], occurrence: 0 }, { before: 'a: 1', after: 'a: 2' });
    expect(r.edit).toBeNull();
    expect(r.skipped).toMatch(/isn’t in the code/);
  });

  test('Velocity references inside a rule body are not blocks', () => {
    const s = '<style>.a { color: ${brand}; margin: 0 }\n.b { padding: 1px }</style>';
    const i = scanSource(s);
    const r = patchStyleRule(s, i, { selector: '.b', media: [], occurrence: 0 }, { before: 'padding: 1px', after: 'padding: 2px' });
    expect(after(s, r)).toBe(s.replace('1px', '2px'));
    const r2 = patchStyleRule(s, i, { selector: '.a', media: [], occurrence: 0 }, { before: 'color: red; margin: 0', after: 'color: red; margin: 4px' });
    expect(after(s, r2)).toBe(s.replace('margin: 0', 'margin: 4px'));
  });
});

describe('Inspector write-back: text and elements', () => {
  test('plain text: only the changed characters, entities kept', () => {
    const s = '<td>\n  Save 20% &amp; more\n</td>';
    const i = scanSource(s);
    expect(after(s, patchTextContent(s, i, 's0', 'Save 30% & more', 'Save 20% & more'))).toBe('<td>\n  Save 30% &amp; more\n</td>');
  });

  test('text the tools changed one-for-one (curly quotes, nbsp) still maps', () => {
    const s = "<h1>Don't miss it</h1>";
    const out = after(s, patchTextContent(s, scanSource(s), 's0', 'Don’t miss this', 'Don’t miss\u00a0it'));
    expect(out).toBe("<h1>Don't miss this</h1>");
  });

  test('skips an element holding Velocity or child tags', () => {
    const s = '<p>Hi $name</p><div>a <b>b</b></div>';
    const i = scanSource(s);
    expect(patchTextContent(s, i, 's0', 'Hello Ann', 'Hi Ann').skipped).toMatch(/Velocity\/HTML markup/);
    expect(patchTextContent(s, i, 's1', 'x', 'a ').skipped).toMatch(/Velocity\/HTML markup/);
  });

  test('removes an element with its own line', () => {
    const s = '<tr>\n  <td>a</td>\n  <td>b</td>\n</tr>';
    expect(after(s, patchRemoveNode(s, scanSource(s), 's1'))).toBe('<tr>\n  <td>b</td>\n</tr>');
    const inline = '<p>a<br>b</p>';
    expect(after(inline, patchRemoveNode(inline, scanSource(inline), 's1'))).toBe('<p>ab</p>');
  });

  test('Edit as HTML only when the code is exactly what the preview had', () => {
    const s = '<div><p class="a">x</p></div>';
    const i = scanSource(s);
    expect(after(s, patchOuterHTML(s, i, 's1', '<p class="a" data-el-path="s1">x</p>', '<p class="a">y</p>'))).toBe('<div><p class="a">y</p></div>');
    expect(patchOuterHTML(s, i, 's1', '<p class="a">x </p>', '<p>y</p>').skipped).toMatch(/isn’t the code’s/);
  });
});

describe('Inspector write-back: several edits in a row', () => {
  test('offsets stay exact across five sequential edits (reindexed each time)', () => {
    let src = '<table width="600">\n  <tr>\n    <td style="padding: 4px" align="left">One</td>\n    <td bgcolor="#fff">Two</td>\n  </tr>\n</table>';
    let index: SourceIndex = scanSource(src);
    const apply = (r: PatchResult) => {
      expect(r.edit).not.toBeNull();
      const edit = r.edit as SourceEdit;
      const next = applyEdit(src, edit);
      index = reindex(index, next, edit);
      src = next;
    };
    apply(patchInlineStyle(src, index, 's2', { before: 'padding: 4px', after: 'padding: 4px; color: red' }));
    apply(patchAttribute(src, index, 's0', 'width', '640', '600'));
    apply(patchAttribute(src, index, 's3', 'bgcolor', '#000', '#fff'));
    apply(patchTextContent(src, index, 's3', 'Second', 'Two'));
    apply(patchAttribute(src, index, 's2', 'align', null));
    expect(src).toBe('<table width="640">\n  <tr>\n    <td style="padding: 4px; color: red">One</td>\n    <td bgcolor="#000">Second</td>\n  </tr>\n</table>');
    expect(index.byId.s3.attrs.bgcolor.rawValue).toBe('#000');
  });
});
