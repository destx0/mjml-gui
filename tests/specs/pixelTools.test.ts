import { describe, expect, it } from 'vitest';
import { hexOf } from '../../src/htmlTools/pixelTools';

describe('pixel tools colours', () => {
  it('turns computed colours into hex, transparent into null', () => {
    expect(hexOf('rgb(212, 245, 212)')).toBe('#D4F5D4');
    expect(hexOf('rgba(0, 0, 0, 0.5)')).toBe('#000000');
    expect(hexOf('rgba(0, 0, 0, 0)')).toBeNull();
    expect(hexOf('rgb(10 20 30 / 0%)')).toBeNull();
    expect(hexOf('transparent')).toBeNull();
  });
});
