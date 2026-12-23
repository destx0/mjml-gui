import { diffForSplit } from '../../src/codeEditor/splitDiff';

const text = (s: string, ranges: { start: number; end: number }[]) => ranges.map((r) => s.slice(r.start, r.end));

describe('Split diff', () => {
  test('spacing alone is no change (minify reflows everything)', () => {
    const input = '<table>\n  <tr>\n    <td class="a">Hello   there</td>\n  </tr>\n</table>\n';
    const output = '<table><tr><td class="a">Hello there</td></tr></table>';
    expect(diffForSplit(input, output)).toEqual({ removed: [], added: [] });
  });

  test('removed comments and CSS rules show in the input; additions in the output', () => {
    const input = '<style>\n  .a { color: red; }\n  .unused { margin: 0; }\n</style>\n<!-- note -->\n<p>Read more…</p>\n';
    const output = '<style>.a{color:red}</style><p>Read&nbsp;more&hellip;</p>';
    const d = diffForSplit(input, output)!;
    expect(text(input, d.removed)).toEqual([';', '.unused { margin: 0; }', '<!-- note -->', '…']);
    expect(text(output, d.added)).toEqual(['&nbsp;', '&hellip;']);
  });

  test('identical text, empty text', () => {
    expect(diffForSplit('<p>x</p>', '<p>x</p>')).toEqual({ removed: [], added: [] });
    expect(diffForSplit('', '')).toEqual({ removed: [], added: [] });
    expect(text('<p>x</p>', diffForSplit('<p>x</p>', '')!.removed)).toEqual(['<p>x</p>']);
  });

  test('gives up past the edit cap', () => {
    const a = Array.from({ length: 300 }, (_, i) => `a${i}`).join(' ');
    const b = Array.from({ length: 300 }, (_, i) => `b${i}`).join(' ');
    expect(diffForSplit(a, b, 50)).toBeNull();
    expect(diffForSplit(a, b)).not.toBeNull();
  });
});
