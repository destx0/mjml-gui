import { describe, expect, it } from 'vitest';
import { compileQuery, findAll, replaceAll } from '../../src/htmlTools/folderSearch';

const q = (text: string, o: Partial<{ caseSensitive: boolean; wholeWord: boolean; regex: boolean }> = {}) =>
  compileQuery({ text, caseSensitive: false, wholeWord: false, regex: false, ...o });

describe('folder search', () => {
  const TEXT = '<td class="hero">Hello</td>\n<p>hello $name, hello-world</p>\n#if($x)HELLO#end';

  it('finds plain text with lines and context, case-insensitively by default', () => {
    const hits = findAll(TEXT, q('hello') as RegExp);
    expect(hits.map((h) => h.line)).toEqual([1, 2, 2, 3]);
    expect(hits[1]).toMatchObject({ match: 'hello', before: '<p>', after: ' $name, hello-world</p>' });
  });

  it('honours case and whole words', () => {
    expect(findAll(TEXT, q('Hello', { caseSensitive: true }) as RegExp)).toHaveLength(1);
    // hello-world is one word in CSS/HTML terms
    expect(findAll(TEXT, q('hello', { wholeWord: true }) as RegExp).map((h) => h.line)).toEqual([1, 2, 3]);
    expect(findAll('$name and $names', q('$name', { wholeWord: true }) as RegExp)).toHaveLength(1);
  });

  it('reports a bad or empty-matching regex', () => {
    expect(q('(', { regex: true })).toHaveProperty('error');
    expect(q('a*', { regex: true })).toHaveProperty('error');
    expect(q('')).toBeNull();
  });

  it('replaces literally, or with regex groups', () => {
    expect(replaceAll('a $1 a', q('a') as RegExp, '$1', false)).toEqual({ text: '$1 $1 $1', count: 2 });
    expect(replaceAll('w=600 w=320', q('w=(\\d+)', { regex: true }) as RegExp, 'width="$1"', true)).toEqual({ text: 'width="600" width="320"', count: 2 });
  });
});
