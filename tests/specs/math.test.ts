import { describe, expect, test } from 'vitest';
import { sum, sumText } from '../../src/core/math';
import { calculate } from '../../src/palette/calculator';

const is = (text: string, from?: { num: number; unit: string }) => {
  const v = sum(text, from);
  return v && sumText(v);
};

describe('sums', () => {
  test.each([
    ['24*2', '48'], ['600/3 - 16', '184'], ['(12 + 4) × 2px', '32px'], ['2 x 8', '16'], ['8x3', '24'], ['10 ÷ 4', '2.5'], ['0.1+0.2', '0.3'],
    ['1+2*3', '7'], ['-4 + 10', '6'], ['12px+4', '16px'], ['1in + 4px', '1.041667in'], ['600px/200px', '3'], ['50% of 600', '300'], ['600px * 50%', '300px'],
    ['600 - 10%', '540'], ['18pt in px', '24px'], ['24 to em', '1.5em'], ['24px in pt', '18pt'], ['1,5*2', '3'], ['5*2=', '10'],
    ['1,000*2', '2000'], ['1,234,567 + 1', '1234568'], ['12,500.5*2', '25001'], ['1,000px / 4', '250px'], ['0,125*8', '1'], ['10,25*2', '20.5'], ['1,0000*2', '2'], ['50% + 25%', '75%'],
  ])('%s is %s', (text, out) => expect(is(text)).toBe(out));

  test.each(['', '12', '12px', '-5', 'auto', '1/0', '2*', '*2', '(2+3', '12 24', 'a+b', '4px*4px', '10px + 5%5', '$a+2', '12x', '2em / 0', '1,000', '1,000,00*2'])('%s is not', (text) => expect(is(text)).toBeNull());

  test('goes on from a value', () => {
    expect(is('*2', { num: 12, unit: 'px' })).toBe('24px');
    expect(is('+8', { num: 12, unit: 'px' })).toBe('20px');
    expect(is('/2', { num: 50, unit: '%' })).toBe('25%');
  });

  test('in the palette', () => {
    expect(calculate('24*2')).toMatchObject({ certain: true, item: { title: '= 48' } });
    expect(calculate('2026-12-26')).toMatchObject({ certain: false });
    expect(calculate('2026-12-26=')).toMatchObject({ certain: true });
    expect(calculate('welcome-2')).toBeNull();
    expect(calculate('600')).toBeNull();
    expect(calculate('=1,000*2')).toMatchObject({ item: { title: '= 2000' } });
    expect(calculate('=1,5*2')).toMatchObject({ item: { title: '= 3' } });
  });
});
