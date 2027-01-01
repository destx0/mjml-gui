import { fixCharacters, runTools } from '../../src/htmlTools/tools';
import { DEFAULT_CHARS, DEFAULT_TOOLS, TOOLS } from '../../src/htmlTools/toolsInfo';
import type { CharOptionId } from '../../src/htmlTools/toolsInfo';
import { EXAMPLE_EMAIL } from '../../src/htmlTools/example';
import { lexVelocity } from '../../src/templating/velocity';
import { removeUnusedCss } from '../../src/production';

describe('Fix characters settings', () => {
  const run = (html: string, o: Record<string, boolean> = {}) => fixCharacters(html, { ...DEFAULT_CHARS, ...o });

  test('defaults: curly quotes, dashes, ellipsis, all encoded', () => {
    expect(run('<p>"Hi" it\'s 1-5...</p>')).toBe('<p>&ldquo;Hi&rdquo; it&rsquo;s 1&ndash;5&hellip;</p>');
  });

  test('each typography switch turns its own fix off', () => {
    expect(run('<p>"Hi"</p>', { apostrophes: false })).toBe('<p>&quot;Hi&quot;</p>');
    expect(run('<p>1-5</p>', { dashes: false })).toBe('<p>1-5</p>');
    expect(run('<p>wait...</p>', { ellipsis: false })).toBe('<p>wait...</p>');
  });

  test('encoding off keeps characters as written; except non-Latin keeps other scripts only', () => {
    expect(run('<p>Café — Привет</p>', { encode: false })).toBe('<p>Café — Привет</p>');
    const out = run('<p>Café — Привет</p>', { exceptNonLatin: true });
    expect(out).toContain('Привет');
    expect(out).toContain('Caf&eacute;');
    expect(out).not.toContain('—');
  });

  test('line breaks inside text: replaced with <br> (or <br/>), or removed', () => {
    expect(run('<p>one\ntwo</p>', { replaceLineBreaks: true })).toMatch(/one<br>\s*two/);
    expect(run('<p>one\ntwo</p>', { replaceLineBreaks: true, xhtml: true })).toMatch(/one<br\/>\s*two/);
    expect(run('<p>one\ntwo</p>', { removeLineBreaks: true, replaceLineBreaks: true })).toBe('<p>one two</p>');
  });

  test('Velocity is left as written whatever the settings', () => {
    const vm = '<p>#if($a > 1)"x"...#end</p>';
    expect(run(vm, { encode: false, replaceLineBreaks: true, missingSpaces: true })).toContain('#if($a > 1)');
  });
});

describe('the example email', () => {
  const code = (s: string) =>
    lexVelocity(s)
      .filter((t: any) => t.kind !== 'text')
      .map((t: any) => s.slice(t.start, t.end).trim());
  const ALL_OFF = { mso: false, brackets: false, velocity: false, links: false, chars: false, widows: false, inline: false, unused: false, names: false, markers: false, minify: false };

  test('every tool has something to change in it', () => {
    // The ones that repair have nothing to do in a whole email.
    for (const t of TOOLS.filter((x) => !['mso', 'brackets', 'velocity', 'links'].includes(x.id))) {
      const r = runTools(EXAMPLE_EMAIL, { ...ALL_OFF, [t.id]: true });
      expect([t.id, r.html !== EXAMPLE_EMAIL]).toEqual([t.id, true]);
    }
  });

  test('every Fix characters setting changes something too', () => {
    const base = runTools(EXAMPLE_EMAIL, { ...ALL_OFF, chars: true }).html;
    for (const id of Object.keys(DEFAULT_CHARS) as CharOptionId[]) {
      const o = { ...DEFAULT_CHARS, [id]: !DEFAULT_CHARS[id] };
      // Use XHTML only shows once <br> are written.
      if (id === 'xhtml') o.replaceLineBreaks = true;
      const out = runTools(EXAMPLE_EMAIL, { ...ALL_OFF, chars: true }, o).html;
      expect([id, out !== base]).toEqual([id, true]);
    }
  });

  test('Velocity and Marketo code comes out as written, whatever is switched on', () => {
    const want = code(EXAMPLE_EMAIL);
    expect(want.length).toBeGreaterThan(8);
    const runs: [string, any, any][] = [['defaults', DEFAULT_TOOLS, DEFAULT_CHARS]];
    TOOLS.forEach((t: any) => runs.push([t.id, { ...ALL_OFF, [t.id]: true }, DEFAULT_CHARS]));
    (Object.keys(DEFAULT_CHARS) as CharOptionId[]).forEach((id) =>
      runs.push([`chars.${id}`, { ...ALL_OFF, chars: true }, { ...DEFAULT_CHARS, [id]: !DEFAULT_CHARS[id] }]),
    );
    runs.push([
      'everything',
      { mso: true, brackets: true, velocity: true, links: true, chars: true, widows: true, inline: true, unused: true, names: true, minify: true },
      Object.fromEntries(Object.keys(DEFAULT_CHARS).map((k) => [k, true])),
    ]);
    for (const [name, tools, chars] of runs)
      expect([name, code(runTools(EXAMPLE_EMAIL, tools, chars).html)]).toEqual([name, want]);
  });

  test('Remove unused CSS keeps an HTML comment holding Velocity (it still runs), drops the others', () => {
    const out = removeUnusedCss(EXAMPLE_EMAIL).html;
    expect(out).toContain('<!-- #set($utm = "utm_source=email&utm_campaign=order-sent") -->');
    expect(out).not.toContain('Preheader: the line');
    expect(out).toContain('<!--[if mso]>');
    expect(out).not.toContain('.legacy-banner');
  });

  test('defaults: smaller, and no tool that grows a compiled email', () => {
    expect(DEFAULT_TOOLS).toEqual({ mso: true, brackets: true, velocity: false, links: true, chars: true, widows: true, inline: false, unused: true, names: false, markers: false, minify: true });
    const r = runTools(EXAMPLE_EMAIL, DEFAULT_TOOLS);
    expect(r.bytes).toBeLessThan(EXAMPLE_EMAIL.length * 0.9);
    expect(r.html).toContain('on its&nbsp;way</h1>');
  });
});

test('Fix characters keeps the indentation of template lines', () => {
  const src = '<p>\n  #if($a)\n    Hi "you"...\n  #else\n    Hi\n  #end\n</p>';
  expect(fixCharacters(src)).toBe('<p>\n  #if($a)\n    Hi &ldquo;you&rdquo;&hellip;\n  #else\n    Hi\n  #end\n</p>');
});

test('a formatter’s extra > after a button is gone from the output by default', () => {
  const src = '<!--[if mso]><center><![endif]--><a href="#"\n  >Explore</a\n>><!--[if mso]></center><![endif]-->';
  expect(runTools(src, DEFAULT_TOOLS).html).not.toMatch(/<\/a\s*>\s*(>|&gt;)/);
  expect(runTools(src, { ...DEFAULT_TOOLS, brackets: false }).html).toMatch(/<\/a\s*>\s*(>|&gt;)/);
});
