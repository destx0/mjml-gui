import { readFileSync } from 'fs';
import { relatedFiles, sassImports } from '../../src/workspace/related';

const ROOT = 'examples/nest-retirement/';
const read = (p: string) => readFileSync(ROOT + p, 'utf8');

describe('related files of an open .mah', () => {
  test('the Nest email: linked system.scss, tokens.scss nested under it, components by use', () => {
    const files: Record<string, string> = {
      'emails/Retirement.mah': read('emails/Retirement.mah'),
      'styles/system.scss': read('styles/system.scss'),
      'styles/tokens.scss': read('styles/tokens.scss'),
      'components/IconStat.mah': read('components/IconStat.mah'),
      'components/Footer.mah': read('components/Footer.mah'),
      'components/IconCard.mah': read('components/IconCard.mah'),
      'components/FeatureCard.mah': read('components/FeatureCard.mah'),
      'components/LegendItem.mah': read('components/LegendItem.mah'),
    };
    const rel = relatedFiles('emails/Retirement.mah', files['emails/Retirement.mah'], files);
    expect(rel.stylesheets).toEqual([
      { path: 'styles/system.scss', via: null, depth: 0 },
      { path: 'styles/tokens.scss', via: 'styles/system.scss', depth: 1 },
    ]);
    const names = rel.components.map((c) => c.name);
    expect(names).toContain('IconStat');
    expect(names).toContain('Footer');
    expect(rel.components.find((c) => c.name === 'IconStat')!.count).toBeGreaterThan(1);
    expect(rel.components.every((c) => c.path.startsWith('components/'))).toBe(true);
  });

  test('partials, missing files, comments and cycles', () => {
    const files = {
      'emails/a.mah': '<head><link rel="stylesheet" href="../styles/main"><!-- <link rel="stylesheet" href="../styles/old.scss"> --></head><Card /><Missing/>',
      'styles/main.scss': "@use 'sass:math';\n// @use 'ghost';\n@use 'parts/colors' as *;\n@import 'main';",
      'styles/parts/_colors.scss': '$a: red;',
      'styles/old.scss': '',
      'components/Card.mah': '<p>card</p>',
    };
    const rel = relatedFiles('emails/a.mah', files['emails/a.mah'], files);
    expect(rel.stylesheets.map((s) => s.path)).toEqual(['styles/main.scss', 'styles/parts/_colors.scss']);
    expect(rel.components).toEqual([{ name: 'Card', path: 'components/Card.mah', count: 1 }]);
  });

  test('sassImports reads multi-target @import and skips modules and URLs', () => {
    expect(sassImports("@import 'a', \"b\";\n@use 'sass:color';\n@import url(x.css);\n@forward 'c';")).toEqual(['a', 'b', 'c']);
  });
});
