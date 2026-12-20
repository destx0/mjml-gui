import { describe, expect, it } from 'vitest';
import { gapsBetween, pxText } from '../../src/htmlTools/measureTools';

const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

describe('measure tools distances', () => {
  it('measures each side of a box inside another', () => {
    const g = gapsBetween(box(20, 10, 80, 40), box(0, 0, 100, 60));
    expect(g.map((x) => x.px)).toEqual([20, 20, 10, 20]);
  });

  it('measures the gap between boxes side by side and one above the other', () => {
    expect(gapsBetween(box(0, 0, 50, 20), box(62, 5, 100, 25)).map((x) => x.px)).toEqual([12]);
    const v = gapsBetween(box(0, 40, 100, 60), box(0, 0, 100, 24));
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ y1: 24, y2: 40, px: 16 });
  });

  it('measures both ways for boxes apart diagonally, and nothing for the same box', () => {
    expect(gapsBetween(box(0, 0, 10, 10), box(30, 50, 40, 60)).map((x) => x.px)).toEqual([20, 40]);
    expect(gapsBetween(box(0, 0, 10, 10), box(0, 0, 10, 10))).toEqual([]);
  });

  it('writes distances to a tenth of a pixel', () => {
    expect(pxText(12)).toBe('12');
    expect(pxText(12.04)).toBe('12');
    expect(pxText(12.46)).toBe('12.5');
  });
});
