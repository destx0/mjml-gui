import { describe, expect, it } from 'vitest';
import { cssIndex } from '../../src/codeEditor/cssClasses';
import { applies, breakpointsOf } from '../../src/htmlTools/widthRuler';

describe('width ruler breakpoints', () => {
  it('reads max/min widths from the @media rules, each once', () => {
    const html = `<style>
      @media only screen and (max-width: 600px) { .a { color: red; } }
      @media screen and (max-width:600px) { .b { color: red; } }
      @media (min-width: 30em) { .c { color: red; } }
      @media (max-device-width: 480px) and (orientation: portrait) { .d { color: red; } }
    </style>`;
    const bps = breakpointsOf(cssIndex(html));
    expect(bps).toEqual([
      { kind: 'max', px: 480 },
      { kind: 'min', px: 480 },
      { kind: 'max', px: 600 },
    ]);
    expect(applies(bps[2], 600)).toBe(true);
    expect(applies(bps[2], 601)).toBe(false);
    expect(applies(bps[1], 479)).toBe(false);
  });
});
