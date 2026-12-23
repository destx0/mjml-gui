import { describe, expect, it } from 'vitest';
import { classAt, cssIndex, queryable, rulesOfClass, ruleSource, selectorAt } from '../../src/codeEditor/cssClasses';

const EMAIL = `<html><head>
<style type="text/css">
  /* base */
  .hero, td.hero-cell > a { color: #333; }
  @font-face { font-family: X; src: url(x.woff); }
  @media only screen and (max-width: 600px) {
    .hero { font-size: 22px !important; }
    .col-50 { width: 100% !important; }
  }
  #if($dark)
  .hero { color: #fff; }
  #end
  a[href^="tel"].hero:hover { text-decoration: none; }
</style>
</head><body>
<td class="hero-cell"><a class="hero  $extra" href="#">Hi</a></td>
<div class="col-50 hero">x</div>
</body></html>`;

describe('cssClasses', () => {
  const idx = cssIndex(EMAIL);

  it('finds the rules, with their @media, skipping @font-face and Velocity', () => {
    expect(idx.rules.map((r) => r.selector)).toEqual(['.hero, td.hero-cell > a', '.hero', '.col-50', '.hero', 'a[href^="tel"].hero:hover']);
    expect(idx.rules[1].media).toEqual(['@media only screen and (max-width: 600px)']);
    expect(idx.rules[3].media).toEqual([]);
    expect(idx.rules[0].parts.map((p) => p.text)).toEqual(['.hero', 'td.hero-cell > a']);
  });

  it('maps class names both ways', () => {
    expect(rulesOfClass(idx, 'hero')).toHaveLength(4);
    expect(rulesOfClass(idx, 'hero-cell')).toHaveLength(1);
    expect(idx.uses.map((u) => u.name)).toEqual(['hero-cell', 'hero', 'col-50', 'hero']);
    const at = EMAIL.indexOf('class="hero ') + 9;
    expect(classAt(idx, at)).toMatchObject({ name: 'hero', where: 'attr' });
    const sel = EMAIL.indexOf('td.hero-cell') + 5;
    expect(classAt(idx, sel)).toMatchObject({ name: 'hero-cell', where: 'selector' });
    expect(selectorAt(idx, sel)?.part.text).toBe('td.hero-cell > a');
  });

  it('asks the DOM without states', () => {
    expect(queryable('a[href^="tel"].hero:hover')).toEqual({ query: 'a[href^="tel"].hero', ignored: [':hover'] });
    expect(queryable('.x::before')?.query).toBe('.x');
    expect(queryable('td:first-child')?.query).toBe('td:first-child');
  });

  it('shows a rule inside its @media', () => {
    expect(ruleSource(EMAIL, idx.rules[1])).toBe('@media only screen and (max-width: 600px) {\n  .hero { font-size: 22px !important; }\n}');
  });
});
