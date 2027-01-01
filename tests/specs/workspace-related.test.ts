import { readFileSync } from 'fs';
import { relatedFiles } from '../../src/workspace/related';

const ROOT = 'examples/nest-retirement/';
const read = (p: string) => readFileSync(ROOT + p, 'utf8');

describe('related files of an open .mah', () => {
  test('the Nest email: linked system.css, tokens.css nested under it, components by use', () => {
    const files: Record<string, string> = {
      'emails/Retirement.mah': read('emails/Retirement.mah'),
      'styles/system.css': read('styles/system.css'),
      'styles/tokens.css': read('styles/tokens.css'),
      'components/IconStat.mah': read('components/IconStat.mah'),
      'components/Footer.mah': read('components/Footer.mah'),
      'components/IconCard.mah': read('components/IconCard.mah'),
      'components/FeatureCard.mah': read('components/FeatureCard.mah'),
      'components/LegendItem.mah': read('components/LegendItem.mah'),
    };
    const rel = relatedFiles('emails/Retirement.mah', files['emails/Retirement.mah'], files);
    expect(rel.stylesheets).toEqual([
      { path: 'styles/system.css', via: null, depth: 0 },
      { path: 'styles/tokens.css', via: 'styles/system.css', depth: 1 },
    ]);
    const names = rel.components.map((c) => c.name);
    expect(names).toContain('IconStat');
    expect(names).toContain('Footer');
    expect(rel.components.find((c) => c.name === 'IconStat')!.count).toBeGreaterThan(1);
    expect(rel.components.every((c) => c.path.startsWith('components/'))).toBe(true);
  });

  test('a link that still says .scss, missing files, comments and cycles', () => {
    const files = {
      'emails/a.mah': '<head><link rel="stylesheet" href="../styles/main.scss"><!-- <link rel="stylesheet" href="../styles/old.css"> --></head><Card /><Missing/>',
      'styles/main.css': "/* @import 'ghost.css'; */\n@import url(parts/colors.css);\n@import 'main.css';\n@import url('https://x.y/web.css');",
      'styles/parts/colors.css': ':root { --a: red; }',
      'styles/old.css': '',
      'components/Card.mah': '<p>card</p>',
    };
    const rel = relatedFiles('emails/a.mah', files['emails/a.mah'], files);
    expect(rel.stylesheets.map((s) => s.path)).toEqual(['styles/main.css', 'styles/parts/colors.css']);
    expect(rel.components).toEqual([{ name: 'Card', path: 'components/Card.mah', count: 1 }]);
  });
});
