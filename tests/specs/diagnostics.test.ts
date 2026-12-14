import { cssShadow, keepCssMessage, mapErrors } from '../../src/codeEditor/diagnostics';

const at = (src: string, d: { start: number; end: number }) => src.slice(d.start, d.end);

describe('mapErrors', () => {
  const src = '<body>\n  <p>a</p>\n  <btn href="#">Go</btn>\n</body>\n';

  test('a compiler message underlines its line, past the indentation', () => {
    const [d] = mapErrors(src, [{ line: 3, message: 'bad button', level: 'warning', code: 'mah/x' } as any]);
    expect(at(src, d)).toBe('<btn href="#">Go</btn>');
    expect(d).toMatchObject({ severity: 'warning', message: 'bad button', source: '.mah', code: 'mah/x' });
  });

  test('errors by default; duplicates and empty messages dropped', () => {
    const out = mapErrors(src, [{ line: 2, message: 'x' }, { line: 2, message: 'x' }, { line: 2, message: '' }] as any);
    expect(out).toHaveLength(1);
    expect(out[0].severity).toBe('error');
  });
});

describe('cssShadow', () => {
  test('keeps offsets and lines; only CSS survives', () => {
    const src = '<head><style>.a { colr: red; }</style></head>\n<body><p><span style="font-wieght: 700">x</span></p></body>';
    const css = cssShadow(src);
    expect(css).toHaveLength(src.length);
    expect(css.split('\n')).toHaveLength(src.split('\n').length);
    const i = src.indexOf('.a { colr');
    expect(css.slice(i, i + 17)).toBe('.a { colr: red; }');
    const j = src.indexOf('font-wieght');
    expect(css.slice(j - 2, j + 17)).toBe('x{font-wieght: 700}');
    expect(css.replace(/\s/g, '')).toBe('.a{colr:red;}x{font-wieght:700}');
  });

  test('template code becomes same-length identifiers', () => {
    const src = '<style>.a { color: ${brand}; }</style>';
    expect(cssShadow(src)).toContain('color: xxxxxxxx;');
  });
});

test('email-specific CSS properties are not flagged', () => {
  expect(keepCssMessage("Unknown property: 'mso-line-height-rule'")).toBe(false);
  expect(keepCssMessage("Unknown property: 'colr'")).toBe(true);
});
