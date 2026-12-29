/** Section markers: `<!--@@SEC:NAME:START@@-->` … `<!--@@SEC:NAME:END@@-->`. */
import { dropMarkers, markerName } from '../../src/codeEditor/markers';
import { buildOutline, flatten } from '../../src/codeEditor/outline';
import { runTools } from '../../src/htmlTools/tools';
import { DEFAULT_TOOLS } from '../../src/htmlTools/toolsInfo';

const START = '<!--@@SEC:HEADER_LOGO:START@@-->';
const END = '<!--@@SEC:HEADER_LOGO:END@@-->';
const MAIL = `<html><head><style>.a { color: red } .b { color: blue }</style></head>
<body>
  <!-- a note -->
  ${START}
  <table class="a"><tr><td>Logo</td></tr></table>
  ${END}
  <p>Hello</p>
</body></html>`;

describe('section markers', () => {
  test('the output keeps them as written, with every other tool on', () => {
    for (const inline of [false, true]) {
      const out = runTools(MAIL, { ...DEFAULT_TOOLS, inline, names: true }).html;
      expect(out).toContain(START);
      expect(out).toContain(END);
      expect(out.indexOf(START)).toBeLessThan(out.indexOf('Logo'));
      expect(out.indexOf('Logo')).toBeLessThan(out.indexOf(END));
      expect(out).not.toContain('a note');
      expect(out).not.toContain('.b');
    }
  });

  test('Remove section markers takes out only them', () => {
    const out = runTools(MAIL, { ...DEFAULT_TOOLS, markers: true }).html;
    expect(out).not.toContain('@@');
    expect(out).toContain('Logo');
    expect(dropMarkers(MAIL)).toBe(MAIL.replace(`  ${START}\n`, '').replace(`  ${END}\n`, ''));
    expect(dropMarkers(`a${START}b${END}c`)).toBe('abc');
    expect(dropMarkers('<!-- #region X -->\r\n<p>x</p>\r\n<!-- #endregion -->\r\n<!-- region map -->')).toBe('<p>x</p>\r\n<!-- region map -->');
  });

  test('Layers pairs them by name', () => {
    const m = (n: string, e: string) => `<!--@@SEC:${n}:${e}@@-->\n`;
    const list = (src: string) => flatten(buildOutline(src)).filter((n) => n.kind === 'region').map((n) => [n.label, n.whole]);
    expect(list(MAIL)).toEqual([['HEADER_LOGO', true]]);
    expect(list(`${m('A', 'START')}${m('B', 'START')}<p>x</p>\n${m('B', 'END')}${m('A', 'END')}`)).toEqual([['A', true], ['B', true]]);
    // B is never closed: A still ends at its own END.
    expect(list(`${m('A', 'START')}${m('B', 'START')}<p>x</p>\n${m('A', 'END')}`)).toEqual([['A', true], ['B', false]]);
  });

  test('names as markers write them', () => {
    expect(markerName('Header logo')).toBe('HEADER_LOGO');
    expect(markerName(' Café & co. ')).toBe('CAFE_CO');
    expect(markerName('…')).toBe('SECTION');
  });
});
