/** Outlook's conditional comments broken by other programs, put right. */
import { beautifyHtml } from '../../src/codeEditor/beautify';
import { outlookCommentDiagnostics, repairOutlookComments } from '../../src/codeEditor/outlookComments';
import { EXAMPLE_EMAIL } from '../../src/htmlTools/example';
import { runTools } from '../../src/htmlTools/tools';
import type { ToolState } from '../../src/htmlTools/toolsInfo';

const fixed = (s: string) => {
  const once = repairOutlookComments(s).text;
  expect(repairOutlookComments(once)).toEqual({ text: once, count: 0 });
  return once;
};
const IDS = ['chars', 'widows', 'inline', 'unused', 'names', 'markers', 'minify', 'velocity', 'mso', 'brackets'] as const;
const toolsOf = (bits: number) => Object.fromEntries(IDS.map((id, i) => [id, !!((bits >> i) & 1)])) as ToolState;

const ROW =
  '<!--[if mso]><table role="presentation" width="600"><tr><td width="300" valign="top"><v:roundrect xmlns:v="urn:x" href="https://a.test/x?a=1&amp;b=2" style="height:44px;v-text-anchor:middle;width:200px" arcsize="50%"><center><![endif]--><!--[if !mso]><!--><a class="b" href="#">Go now</a><!--<![endif]--><!--[if mso]></center></v:roundrect></td></tr></table><![endif]-->\n';

describe('broken Outlook comments', () => {
  test('an end split over two lines', () => {
    expect(fixed('<!--[if mso]><center><!\n[endif]--></center>')).toBe('<!--[if mso]><center><![endif]--></center>');
    expect(fixed('<!--[if mso]><b><!\r\n    [endif]-->')).toBe('<!--[if mso]><b><![endif]-->');
    expect(fixed('<!--[if !mso]><!--><b>x</b><!--<!\n[endif]-->')).toBe('<!--[if !mso]><!--><b>x</b><!--<![endif]-->');
  });

  test('an end said twice', () => {
    expect(fixed('<!--[if !mso]><!-->x<!--<![endif]-->[endif]--><!--[if mso]></table><![endif]-->')).toBe('<!--[if !mso]><!-->x<!--<![endif]--><!--[if mso]></table><![endif]-->');
    expect(fixed('<!--[if mso]>x<![endif]-->\n[endif]--> [endif]--><p>y</p>')).toBe('<!--[if mso]>x<![endif]-->\n <p>y</p>');
  });

  test('a condition split over two lines', () => {
    expect(fixed('<!--[if !mso\n]><!-->x<!--<![endif]-->')).toBe('<!--[if !mso]><!-->x<!--<![endif]-->');
    expect(fixed('<!--[if (gte mso 9)|\n  (IE)]>x<![endif]-->')).toBe('<!--[if (gte mso 9)| (IE)]>x<![endif]-->');
    expect(fixed('<!--[if !mso]><!\n-->x<!--<![endif]-->')).toBe('<!--[if !mso]><!-->x<!--<![endif]-->');
  });

  test('an end that lost its start', () => {
    expect(fixed('<!--[if mso]>x[endif]-->')).toBe('<!--[if mso]>x<![endif]-->');
    expect(fixed('<!--[if !mso]><!-->x<!--[endif]-->')).toBe('<!--[if !mso]><!-->x<!--<![endif]-->');
  });

  test('whole ones, other comments and #if branches are left as they are', () => {
    for (const s of [
      ROW,
      EXAMPLE_EMAIL,
      '<!--[if !mso]>-->x<!--<![endif]-->',
      '<!--[if !mso]> <!---->x<!-- <![endif]-->',
      '<![if !mso]>x<![endif]>',
      '<!-- ends with [endif]--><p>x</p>',
      '#if($a)<!--[if mso]><table width="1">#else<!--[if mso]><table width="2">#end<tr><![endif]-->',
      '<!--[if mso]>#if($a)<b><![endif]-->#else<i><![endif]-->#end',
    ]) {
      expect(repairOutlookComments(s)).toEqual({ text: s, count: 0 });
      expect(outlookCommentDiagnostics(s)).toEqual([]);
    }
  });

  test('the code view names each one, and what can’t be repaired', () => {
    const src = '<!--[if mso]>a<!\n[endif]-->[endif]--><!--[if mso]><table>';
    const found = outlookCommentDiagnostics(src);
    expect(found.map((d) => [src.slice(d.start, d.end), d.fix?.text])).toEqual([
      ['<!\n[endif]-->', '<![endif]-->'],
      ['[endif]-->', ''],
      ['<!--[if mso]>', undefined],
    ]);
    expect(outlookCommentDiagnostics('<p>x</p><![endif]-->')).toHaveLength(1);
    expect(outlookCommentDiagnostics(src, () => true)).toEqual([]);
  });

  test('Studio’s tool repairs them, and no set of tools breaks one', () => {
    const tokens = (s: string) => s.match(/<!--\[if[^\]]*\]>(<!-->)?|(<!--)?<!\[endif\]-->|\[endif\]/g);
    const whole = `<html><head><style>.b{color:red}.c{color:blue}</style></head><body>\n${ROW.repeat(6)}<p>Hi</p></body></html>`;
    const broken = whole.replace(/<center><!\[/g, '<center><!\n[').replace(/<!--<!\[endif\]-->/g, '$&[endif]-->').replace(/!mso\]/g, '!mso\n]');
    const mso = 1 << IDS.indexOf('mso');
    expect(runTools(broken, toolsOf(mso)).html).toBe(whole);
    expect(runTools(broken, toolsOf(0)).html).toBe(broken);
    for (const velocity of ['', '#if($a)x#end'])
      for (let bits = 0; bits < 256; bits++) {
        const out = runTools(broken.replace('Hi', `Hi${velocity}`), { ...toolsOf(bits | mso), brackets: true, links: true }).html;
        expect([bits, tokens(out)]).toEqual([bits, tokens(whole)]);
      }
    const pretty = beautifyHtml(whole);
    expect(pretty.ok && tokens(pretty.text)).toEqual(tokens(whole));
  });
});
