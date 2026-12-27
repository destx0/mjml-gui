/**
 * Pastel: a fine outline in a soft colour over a see-through wash of the same.
 * Nothing is solid but the smallest dots, so a full toolbar stays calm.
 */
import { type IconHue, toneOf } from './colors';
import type { UiIconName } from './duotone';
import { box, disc } from './draw';
import { type Ink, type Pen, FOLDER, LENS, drawScenes } from './scenes';

const WEIGHT = 1.6;
const line = (c: Ink) => (c === 'text' ? 'currentColor' : toneOf('pastel', c));
const stroke = (c: Ink, d: string, w = 1, a = 1) => `<path fill="none" stroke="${line(c)}" stroke-width="${Math.round(WEIGHT * w * 100) / 100}"${a < 1 ? ` stroke-opacity="${a}"` : ''} d="${d}"/>`;
const wash = (c: IconHue, d: string, a = 0.42) => `<path fill="${toneOf('pastel', `${c}-wash`)}" fill-opacity="${a}" d="${d}"/>`;
const thing = (c: IconHue, d: string) => `<path fill="${toneOf('pastel', `${c}-wash`)}" fill-opacity=".42" stroke="${line(c)}" stroke-width="${WEIGHT}" d="${d}"/>`;

const pen: Pen = {
  box: (c, x, y, w, h, r = 0) => thing(c, box(x, y, w, h, Math.min(r * 1.15, w / 2, h / 2))),
  disc: (c, x, y, r) => thing(c, disc(x, y, r)),
  shape: (c, d) => thing(c, d),
  frame: (c, x, y, w, h, r) => wash(c, box(x, y, w, h, r), 0.16) + stroke(c, box(x, y, w, h, r)),
  line: (c, d, w) => stroke(c, d, 1.1 * (w ?? 1)),
  rail: (c, d, w) => stroke(c, d, w),
  quiet: (c, d, w) => stroke(c, d, 1.1 * (w ?? 1)),
  mark: (c, d, w) => stroke(c, d, 0.94 * (w ?? 1)),
  dab: (c, ...d) => `<path fill="${line(c)}" d="${d.join('')}"/>`,
  flat: (c, ...d) => `<path fill="${line(c)}" d="${d.join('')}"/>`,
};

export const PASTEL: Record<UiIconName, string> = {
  ...drawScenes(pen),
  // Two washes over one another where a thing has a front and a back.
  folder: thing('amber', FOLDER) + wash('orange', 'M3 10.6h18V17a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17z', 0.4) + stroke('amber', 'M3.4 10.6h17.2'),
  eye: thing('teal', LENS) + `<path fill="${toneOf('pastel', 'indigo-wash')}" fill-opacity=".7" stroke="${line('indigo')}" stroke-width="${WEIGHT}" d="${disc(12, 12, 2.9)}"/>`,
};
