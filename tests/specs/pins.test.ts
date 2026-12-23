import { describe, expect, it } from 'vitest';
import { parsePins, reanchor, stepPin, togglePin } from '../../src/codeEditor/pins';
import { parseStudioConfig } from '../../src/htmlTools/studioFolder';

describe('pins', () => {
  it('toggles and steps round the end', () => {
    let pins = togglePin([], 5, '  <td>  x </td>');
    pins = togglePin(pins, 2, '<p>');
    expect(pins).toEqual([
      { line: 2, text: '<p>' },
      { line: 5, text: '<td> x </td>' },
    ]);
    expect(stepPin(pins, 3, 1)?.line).toBe(5);
    expect(stepPin(pins, 5, 1)?.line).toBe(2);
    expect(stepPin(pins, 2, -1)?.line).toBe(5);
    expect(togglePin(pins, 5, '')).toEqual([{ line: 2, text: '<p>' }]);
  });

  it('finds a pin again when lines moved elsewhere', () => {
    const lines = ['a', 'b', 'new', 'new', '<table>', 'c'];
    expect(reanchor([{ line: 3, text: '<table>' }], lines)).toEqual([{ line: 5, text: '<table>' }]);
    // Text gone: the line stays (clamped), its text updated.
    expect(reanchor([{ line: 9, text: 'gone' }], lines)).toEqual([{ line: 6, text: 'c' }]);
  });

  it('round-trips through studio.json', () => {
    const cfg = parseStudioConfig(JSON.stringify({ version: 1, emails: { 'a/b.html': { bookmarks: [{ line: 4, text: '<td>' }, { line: 'x' }, null] } } }));
    expect(cfg?.emails?.['a/b.html']?.bookmarks).toEqual([{ line: 4, text: '<td>' }]);
    expect(parsePins('nope')).toEqual([]);
  });
});
