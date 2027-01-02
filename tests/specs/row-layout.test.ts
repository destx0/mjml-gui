/** Rows whose columns are stacked on some devices and side by side on others (`stack-on`). */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/core/contracts';
import { compileMahSource } from '../../src/mah';
import { loadMahSource } from '../../src/mah/editor';
import { placeBeside } from '../../src/mah/editor/drag/place';
import { getResponsive } from '../../src/responsive';
import { setStackedOn, stackedOn } from '../../src/mah/editor/rowLayout';
import type { Tier } from '../../src/mah/editor/visibility';

const compile = (body: string) => compileMahSource(`<head><title>T</title></head><body width="600">${body}</body>`, { path: 'emails/T.mah', files: {} } as any);

describe('stack-on, compiled', () => {
  test('stacked on desktop: blocks, a table row each in Outlook, side by side from tablets down', () => {
    const { html, diagnostics } = compile('<row gap="16px" stack-on="desktop"><col width="60%">a</col><col width="40%">b</col></row>');
    expect(diagnostics).toEqual([]);
    expect(html.replace(/\s+/g, ' ').replace(/ >/g, '>')).toMatch(/<td valign="top" class="mah-b991 mah-w991-60p" style="vertical-align:top;display:block">a<\/td>\s*<!--\[if mso\]><\/tr><tr><!\[endif\]-->\s*<td/);
    expect(html).toMatch(/max-width: 991px\) \{[^@]*\.mah-b991 \{ display: table-cell !important; max-width: none !important; \}/);
    expect(html).toContain('.mah-w991-60p { width: 60% !important; }');
    expect(html).toMatch(/\.mah-v991-b16 \{ display: table-cell !important; width: 16px !important;/);
    expect(html).not.toContain('mah-s600');
  });
  test('side by side on tablets only: phones stack again', () => {
    const { html } = compile('<row gap="16px" stack-on="desktop mobile"><col>a</col><col style="padding: 8px 4px">b</col></row>');
    expect(html).toMatch(/\.mah-v600-u16 \{ display: block !important; width: 100% !important; min-width: 0 !important; height: 16px !important; \}/);
    // Without a width each, they share it beside each other too; the gap is not in its padding.
    expect(html).toContain('.mah-w991-50p { width: 50% !important; }');
    expect(html).toContain('display:block;padding:8px 4px">b</td>');
    expect(html.indexOf('max-width: 991px')).toBeLessThan(html.indexOf('max-width: 600px'));
  });
  test('stacked on tablets only, on phones from desktop on, and everywhere', () => {
    const tablet = compile('<row stack-on="tablet"><col width="50%">a</col><col>b</col></row>').html;
    expect(tablet).toMatch(/<td width="50%" valign="top" class="mah-s991 mah-b600 mah-w600-50p"/);
    const all = compile('<row stack-on="desktop tablet mobile"><col>a</col><col>b</col></row>').html;
    expect(all).not.toMatch(/mah-[sb]\d/);
    expect(all).toContain('</tr><tr>');
  });
  test('a condition around a column takes its Outlook row along', () => {
    const { html } = compile('<row stack-on="desktop"><col>a</col>\n#if($x)\n<col>b</col>\n#end\n</row>');
    expect(html).toMatch(/#if\(\$x\)\s*<!--\[if mso\]><\/tr><tr><!\[endif\]-->\s*<td/);
  });
  test('rows without it compile as before', () => {
    const { html } = compile('<row gap="24px"><col width="60%">a</col><col>b</col></row>');
    expect(html).toContain('<td width="60%" valign="top" class="mah-s600" style="vertical-align:top;width:60%">');
    expect(html).toContain('<td valign="top" class="mah-s600 mah-g24" style="vertical-align:top;padding-left:24px">');
  });
});

describe('stack-on, in the editor', () => {
  let editor: Editor;
  let row: Component;
  beforeEach(() => new Promise<void>((done) => {
    localStorage.clear();
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => {
      loadMahSource(editor, { path: 'emails/T.mah', src: '<body><box><row gap="16px"><col>a</col><col>b</col></row></box></body>', files: {} });
      row = editor.getWrapper()!.components().at(0).components().at(0);
      done();
    });
  }));
  afterEach(() => editor.destroy());
  const source = () => String(editor.Commands.run(cmdGetSource));

  describe('put beside each other', () => {
    const drop = (tier: Tier, side: 'left' | 'right') => {
      loadMahSource(editor, { path: 'emails/T.mah', src: '<body><box><h1>title</h1><img src="cid:a" alt="" width="212"></box></body>', files: {} });
      getResponsive(editor).setTier(tier);
      const [title, picture] = editor.getWrapper()!.components().at(0).components().models as Component[];
      placeBeside({ editor, items: [picture], widthOf: () => 600 }, title, side);
      return source().replace(/\s+/g, ' ');
    };
    test('on a tablet: from there down, desktop as it was', () => {
      expect(drop('tablet', 'right')).toMatch(/<row [^>]*stack-on="desktop"[^>]*>.*title.*cid:a/);
    });
    test('to the left on a phone: the order on desktop stays', () => {
      expect(drop('mobile', 'left')).toMatch(/<row [^>]*stack-on="desktop tablet"[^>]*dir="rtl"[^>]*>.*title.*cid:a/);
    });
    test('on desktop: as before', () => {
      const out = drop('desktop', 'left');
      expect(out).toMatch(/cid:a.*title/);
      expect(out).not.toContain('stack-on');
    });
  });

  test.each<[Tier[], string]>([
    [[], '<row gap="16px" no-stack>'],
    [['mobile'], '<row gap="16px">'],
    [['tablet', 'mobile'], '<row gap="16px" stack-on="tablet mobile">'],
    [['desktop'], '<row gap="16px" stack-on="desktop">'],
    [['desktop', 'mobile'], '<row gap="16px" stack-on="desktop mobile">'],
  ])('stacked on %j', (on, tag) => {
    setStackedOn(editor, row, on);
    expect(source()).toContain(tag);
    expect(stackedOn(editor, row)).toEqual(on);
  });
});

describe('the width of a row among its columns', () => {
  const cells = (html: string) => Array.from(html.matchAll(/<td\s+width="(\d+)"/g), (m) => Number(m[1]));
  const words = Array.from({ length: 3 }, (_, i) => `<col>${'word '.repeat(i * 9 + 1)}</col>`).join('');
  test.each([
    ['equal, whatever is in them', `<row>${words}</row>`, [200, 200, 200]],
    ['the gap comes off all of them', `<row gap="30px">${words}</row>`, [180, 210, 210]],
    ['what a px column leaves', '<row gap="20px"><col width="100px">a</col><col>b</col><col>c</col></row>', [100, 250, 250]],
    ['after a share', '<row><col width="50%">a</col><col>b</col><col>c</col></row>', [300, 150, 150]],
    ['one of two branches', '<row><col>a</col>\n#if($x)\n<col>b</col>\n#else\n<col>c</col>\n#end\n</row>', [300, 300, 300]],
  ])('%s', (_name, row, widths) => {
    expect(cells(compile(row).html)).toEqual(widths);
  });
  test('left alone: a loop of columns, and widths that are right already', () => {
    expect(compile('<row gap="10px">\n#foreach($x in $y)\n<col>$x</col>\n#end\n</row>').html).not.toMatch(/<td\s+width=/);
    expect(compile('<row><col width="30%">a</col><col width="70%">b</col></row>').html).toContain('<td width="30%"');
    expect(compile('<row width="auto"><col>a</col><col>b</col></row>').html).not.toMatch(/<td\s+width=/);
  });
  test('a colour ends at the column: the gap is a cell before it, gone where nothing is before it', () => {
    const { html } = compile('<row gap="16px"><col hide-on="mobile">a</col><col style="background:#eee">b</col></row>');
    expect(html).toContain('<td width="16" class="mah-v600-n" style="width:16px;min-width:16px;font-size:0;line-height:0">&nbsp;</td>');
    expect(html).toContain('.mah-v600-n { display: none !important; }');
    expect(compile('<row gap="16px"><col hide-on="mobile">a</col><col>b</col></row>').html).toContain('.mah-s600.mah-g0 { padding-left: 0 !important; padding-top: 0 !important; }');
  });
});
