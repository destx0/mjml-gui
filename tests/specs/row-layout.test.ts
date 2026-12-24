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
    expect(html.replace(/\s+/g, ' ').replace(/ >/g, '>')).toMatch(/<td valign="top" class="mah-b991 mah-w991-60p" style="vertical-align:top;display:block;width:100%;box-sizing:border-box">a<\/td>\s*<!--\[if mso\]><\/tr><tr><!\[endif\]-->\s*<td/);
    expect(html).toMatch(/max-width: 991px\) \{[^@]*\.mah-b991 \{ display: table-cell !important; max-width: none !important; \}/);
    expect(html).toContain('.mah-w991-60p { width: 60% !important; }');
    expect(html).toMatch(/\.mah-b991\.mah-n\w+ \{ padding-left: 16px !important; padding-top: 0 !important; \}/);
    expect(html).not.toContain('mah-s600');
  });
  test('side by side on tablets only: phones stack again', () => {
    const { html } = compile('<row gap="16px" stack-on="desktop mobile"><col>a</col><col style="padding: 8px 4px">b</col></row>');
    expect(html).toContain('.mah-s600.mah-g16 { padding-left: 0 !important; padding-top: 16px !important; }');
    // Its own padding is what it has beside the other one.
    expect(html).toMatch(/\.mah-n\w+ \{ padding-left: 4px !important; padding-top: 8px !important; \}/);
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
      loadMahSource(editor, { path: 'emails/T.mah', src: '<body><section><row gap="16px"><col>a</col><col>b</col></row></section></body>', files: {} });
      row = editor.getWrapper()!.components().at(0).components().at(0);
      done();
    });
  }));
  afterEach(() => editor.destroy());
  const source = () => String(editor.Commands.run(cmdGetSource));

  describe('put beside each other', () => {
    const drop = (tier: Tier, side: 'left' | 'right') => {
      loadMahSource(editor, { path: 'emails/T.mah', src: '<body><section><h1>title</h1><img src="cid:a" alt="" width="212"></section></body>', files: {} });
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
