/** Deleting a class from stylesheets, and telling unused from maybe used. */
import { maybeUsed, removeClass, withoutClasses } from '../../src/codeEditor/removeClass';

test.each([
  ['a rule of its own', '.a { color: red; }\n\n.old { color: blue; }\n\n.b { margin: 0; }\n', '.a { color: red; }\n\n.b { margin: 0; }\n'],
  ['its part of a list', '.a, .old, .b:hover { color: red; }', '.a, .b:hover { color: red; }'],
  ['on lines', '.a,\n.old {\n  color: red;\n}\n', '.a {\n  color: red;\n}\n'],
  ['deeper, with what is in it', '.old {\n  td { color: red; }\n  &:hover { color: blue; }\n}\n.a { b: c; }\n', '.a { b: c; }\n'],
  ['nested in another', '.a {\n  color: red;\n  .old { x: y; }\n}\n', '.a {\n  color: red;\n}\n'],
  ['a media query that is empty then', '@media (max-width: 480px) {\n  .old { width: 100%; }\n}\n.a { b: c; }\n', '.a { b: c; }\n'],
  ['a media query with more in it', '@media (max-width: 480px) {\n  .old { width: 100%; }\n  .a { x: y; }\n}\n', '@media (max-width: 480px) {\n  .a { x: y; }\n}\n'],
])('%s', (_, css, out) => expect(removeClass(css, 'old')).toBe(out));

test('what only looks like it stays', () => {
  const css = '/* .old { } */\n.older { a: b; }\n.old-card { a: b; }\n.a:not(.old) { a: b; }\n.m-#{$i} { a: b; }\n$x: ".old {";\n';
  expect(removeClass(css, 'old')).toBe(css);
});

test('only the files that change; an email’s own styles too', () => {
  const files = { 'styles/a.scss': '.old { a: b; }\n.b { c: d; }\n', 'styles/b.scss': '.b { c: d; }', 'emails/A.mah': '<head><style>.old { x: y; } .k { x: y; }</style></head>' };
  expect(withoutClasses(files, ['old'])).toEqual({ 'styles/a.scss': '.b { c: d; }\n', 'emails/A.mah': '<head><style> .k { x: y; }</style></head>' });
});

test('maybe used: half a name, a condition, another rule', () => {
  const maybe = maybeUsed({ 'emails/A.mah': '<p class="tone-$tone">\n#set($look = "loud big")\n<p class="x {{size}}-text">', 'styles/a.scss': '.b { @extend .base; }' });
  expect(['tone-warm', 'loud', 'big', 'small-text', 'base', 'other', 'x'].filter(maybe)).toEqual(['tone-warm', 'loud', 'big', 'small-text', 'base']);
});
