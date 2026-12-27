/**
 * Warm: a two-plate print. A plate of earth pigment, a little out of register
 * to the lower right, and over it the drawing in ink: cream on dark, umber on
 * light. Small marks (chevrons, dots) are ink or pigment alone.
 */
import { type IconHue, toneOf } from './colors';
import type { UiIconName } from './duotone';
import { box, disc } from './draw';
import { type Ink, type Pen, FOLDER, drawScenes } from './scenes';

const WEIGHT = 1.5;
/** How far the pigment's plate has slipped. */
const SLIP = 1.3;
const INK = toneOf('warm', 'ink');
const pigment = (c: IconHue) => toneOf('warm', c);
/** The pigment mixed stronger, for what has no ink around it. */
const strong = (c: Ink) => (c === 'text' ? 'currentColor' : toneOf('warm', `${c}-brush`));
const w2 = (w: number) => Math.round(w * 100) / 100;

const inked = (d: string, w = 1, ink = INK) => `<path fill="none" stroke="${ink}" stroke-width="${w2(WEIGHT * w)}" d="${d}"/>`;
const plate = (c: IconHue, d: string) => `<path transform="translate(${SLIP} ${SLIP})" fill="${pigment(c)}" d="${d}"/>`;
const flat = (c: IconHue, ...d: string[]) => `<path fill="${strong(c)}" d="${d.join('')}"/>`;
const brush = (c: Ink, d: string, w: number) => `<path fill="none" stroke="${strong(c)}" stroke-width="${w2(w)}" d="${d}"/>`;
const thing = (c: IconHue, d: string) => plate(c, d) + inked(d);
/** Less than this across, and the ink would leave no room for the colour: then it is pigment alone. */
const SMALL = 5.2;
const grown = (c: IconHue, d: string) => `<path fill="${strong(c)}" stroke="${strong(c)}" stroke-width="1.2" d="${d}"/>`;

const pen: Pen = {
  box: (c, x, y, w, h, r = 0) => (Math.min(w, h) < SMALL ? grown : thing)(c, box(x, y, w, h, Math.min(r * 0.8, w / 2, h / 2))),
  disc: (c, x, y, r) => (2 * r < 6 ? grown : thing)(c, disc(x, y, r)),
  shape: thing,
  frame: (_c, x, y, w, h, r) => inked(box(x, y, w, h, r * 0.8)),
  // Lines are drawn with the brush: one stroke of pigment, no ink.
  line: (c, d, w = 1) => brush(c, d, 2.3 * w),
  rail: (c, d, w = 1) => (c === 'slate' ? inked(d, w) : brush(c, d, 2.3 * w)),
  quiet: (c, d, w = 1) => brush(c, d, 2 * w),
  mark: (_c, d, w = 1) => inked(d, w),
  dab: (_c, ...d) => `<path fill="${INK}" d="${d.join('')}"/>`,
  flat,
};

/** The same without ink on its shapes, for the few made of small ones. */
const small = drawScenes({ ...pen, shape: grown });

export const WARM: Record<UiIconName, string> = {
  ...drawScenes(pen),
  component: small.component,
  flipH: small.flipH,
  flipV: small.flipV,
  folder: thing('amber', FOLDER) + inked('M3.4 10.3h17.2'),
};
