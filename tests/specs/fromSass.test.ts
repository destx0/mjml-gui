import { expect, test } from 'vitest';
import * as sass from 'sass';
import { parseCss, printCss } from '../../src/mah/css';
import { sassToCss } from '../../src/mah/fromSass';
import { compileStylesheet, writeOutVars } from '../../src/mah/styles';

/** What Sass makes of it, and what the converted CSS comes to. */
function both(files: Record<string, string>, path: string) {
  const importers = [{ canonicalize: (url: string) => new URL(`mah:styles/${url.replace(/^mah:styles\//, '')}`), load: (url: URL) => ({ contents: files[`${url.pathname}.scss`] ?? files[url.pathname.replace(/([^/]+)$/, '_$1.scss')], syntax: 'scss' as const }) }];
  const want = printCss(parseCss(sass.compileString(files[path], { importers } as never).css));
  const made = sassToCss(files);
  expect(made.problems).toEqual([]);
  const got = printCss(writeOutVars(parseCss(compileStylesheet(made.moved[path], { readFile: (p) => made.files[p] }, []))).items);
  return { want, got, made };
}

test('looks the same: variables, partials, nesting, media, notes', () => {
  const files = {
    'styles/_tokens.scss': '// Brand\n$ink: #111111 !default;\n$link: $ink;\n$bp: 600px;\n',
    'styles/main.scss': `// Main
@use 'tokens' as t;

$gap: 8px; // between things

.card {
  color: t.$ink; // the text
  margin: $gap 0 (2px);
  > p, &.wide { padding: #{$gap}; a:hover { color: t.$link; } }
  @media (max-width: t.$bp) { color: red; .x & { top: 0; } }
  background: url(https://x.y/a.png);
}
@font-face { font-family: 'X'; src: url("//x.y/f.woff"); }
`,
  };
  const { want, got, made } = both(files, 'styles/main.scss');
  expect(got.replace('(2px)', '2px').replace(/'/g, '"')).toBe(want);
  expect(made.moved).toEqual({ 'styles/_tokens.scss': 'styles/tokens.css', 'styles/main.scss': 'styles/main.css' });
  expect(made.files['styles/tokens.css']).toBe(':root {\n  /* Brand */\n  --ink: #111111;\n  --link: var(--ink);\n  --bp: 600px;\n}\n');
});

test('two files that mean something else by one name keep their own', () => {
  const files = { 'styles/tokens.scss': '$main: red;\n', 'styles/a.scss': "@use 'tokens' as *;\n.a { color: $main; }\n", 'styles/b.scss': '$main: blue;\n.b { color: $main; }\n' };
  const made = sassToCss(files).files;
  expect(made['styles/a.css']).toContain('var(--main)');
  expect(made['styles/b.css']).toContain('--b-main: blue;');
  expect(made['styles/b.css']).toContain('var(--b-main)');
});

test('what CSS has no word for is told, by line', () => {
  const { problems } = sassToCss({
    'styles/a.scss': "@use 'sass:math';\n@mixin big { top: 0; }\n.a { @include big; width: $w * 2; color: darken(red, 5%); }\n@each $i in 1, 2 { .m-#{$i} { top: 0; } }\n%base { left: 0; }\n.b { color: rgba($w, .5); }\n",
    'styles/c.scss': 'a { top: 0; }',
    'styles/c.css': '',
  });
  for (const at of ['a.scss:1:', 'a.scss:2:', 'a.scss:3: @include', 'a.scss:3: a sum', 'a.scss:3: darken()', 'a.scss:4:', 'a.scss:5:', 'a.scss:6:', 'c.scss: there is']) expect(problems.some((p) => p.includes(at)), at).toBe(true);
});
