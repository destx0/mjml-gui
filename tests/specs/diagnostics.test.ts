import { checkTagBalance, cssShadow, keepCssMessage, mapMjmlErrors } from '../../src/codeEditor/diagnostics';
import parser from '../../src/components/parser';

const at = (src: string, d: { start: number; end: number }) => src.slice(d.start, d.end);

describe('checkTagBalance', () => {
  test('valid MJML has no problems', () => {
    const src = '<mjml><mj-body><mj-section><mj-column><mj-text>Hi <b>x</b><br></mj-text><mj-image src="a.png"/></mj-column></mj-section></mj-body></mjml>';
    expect(checkTagBalance(src)).toEqual([]);
  });

  test('unclosed element is reported at its open tag', () => {
    const src = '<mjml>\n<mj-body>\n<mj-section>\n<mj-column>\n</mj-section>\n</mj-body>\n</mjml>';
    const diags = checkTagBalance(src);
    expect(diags).toHaveLength(1);
    expect(diags[0].severity).toBe('error');
    expect(at(src, diags[0])).toBe('mj-column');
    expect(diags[0].message).toMatch(/never closed/);
  });

  test('stray closing tag', () => {
    const src = '<mjml><mj-body></mj-column></mj-body></mjml>';
    const [d] = checkTagBalance(src);
    expect(at(src, d)).toBe('</mj-column>');
    expect(d.message).toMatch(/Unexpected/);
  });

  test('ending tags without close, malformed tags and open comments', () => {
    expect(checkTagBalance('<mjml><mj-body><mj-text>hi</mj-body></mjml>')[0].message).toMatch(/<mj-text> is never closed/);
    expect(checkTagBalance('<mjml><mj-body><mj-section padding="1</mj-body></mjml>').some((d) => /not closed with ">"/.test(d.message))).toBe(true);
    expect(checkTagBalance('<mjml><!-- open <mj-body></mj-body></mjml>')[0].message).toMatch(/Comment/);
  });

  test('HTML inside mj-text and tags inside comments are ignored', () => {
    expect(checkTagBalance('<mjml><mj-body><!-- <mj-section> --><mj-raw><div><p>x</mj-raw></mj-body></mjml>')).toEqual([]);
  });
});

describe('mapMjmlErrors', () => {
  const src = [
    '<mjml>',
    '  <mj-body>',
    '    <mj-section foo="bar">',
    '      <mj-column>',
    '        <mj-text padding="abc" color="${brand}">Hi</mj-text>',
    '        <mj-nope></mj-nope>',
    '        <mj-component ref="Card"><mj-image src="x"/></mj-component>',
    '      </mj-column>',
    '    </mj-section>',
    '  </mj-body>',
    '</mjml>',
  ].join('\n');
  let diags: ReturnType<typeof mapMjmlErrors> = [];

  beforeAll(async () => {
    const { errors } = await parser(src, { validationLevel: 'soft' } as any);
    diags = mapMjmlErrors(src, errors, { isCustomTag: (t) => t === 'mj-component' });
  });

  test('illegal attribute → warning on the attribute name', () => {
    const d = diags.find((x) => /foo is illegal/.test(x.message))!;
    expect(d.severity).toBe('warning');
    expect(at(src, d)).toBe('foo');
  });

  test('invalid value → warning on the value; template values are skipped', () => {
    const d = diags.find((x) => /padding has invalid value/.test(x.message))!;
    expect(at(src, d)).toBe('abc');
    expect(diags.some((x) => /color has invalid value/.test(x.message))).toBe(false);
  });

  test('unknown element → error on the tag name; custom tags and their content are skipped', () => {
    const d = diags.find((x) => /mj-nope/.test(x.message))!;
    expect(d.severity).toBe('error');
    expect(at(src, d)).toBe('mj-nope');
    expect(diags.some((x) => /mj-component/.test(x.message))).toBe(false);
  });
});

describe('cssShadow', () => {
  test('keeps offsets and lines; only CSS survives', () => {
    const src = '<mjml>\n<mj-head><mj-style>.a { colr: red; }</mj-style></mj-head>\n<mj-body><mj-text><span style="font-wieght: 700">x</span></mj-text></mj-body></mjml>';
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
    const src = '<mj-style>.a { color: ${brand}; }</mj-style>';
    expect(cssShadow(src)).toContain('color: xxxxxxxx;');
  });
});

test('email-specific CSS properties are not flagged', () => {
  expect(keepCssMessage("Unknown property: 'mso-line-height-rule'")).toBe(false);
  expect(keepCssMessage("Unknown property: 'colr'")).toBe(true);
});
