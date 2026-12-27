/**
 * Jewel: every shape is a cut stone. Its upper left is lit, the rest lies in
 * shade, with one hard ridge between them, and what is drawn on it is a glint
 * of white. Corners are tight and lines end square.
 */
import { type IconHue, toneOf } from './colors';
import type { UiIconName } from './duotone';
import { box, disc, moving } from './draw';
import { type Ink, type Pen, type Ridge, GEAR, LENS, MIDDLE, drawScenes } from './scenes';

const n = (v: number) => Math.round(v * 100) / 100;
const lit = (c: Ink) => (c === 'text' ? 'currentColor' : toneOf('jewel', c));
const deep = (c: IconHue) => toneOf('jewel', `${c}-deep`);
const GLINT = toneOf('jewel', 'glint');

/** A stone: all of it in shade, then its lit side, clipped at the ridge (no ids: icons are copied around a page). */
function stone(c: IconHue, d: string, [x1, y1, x2, y2]: Ridge = [0, 24, 24, 0]): string {
  const side = [[x1, y1], [-9, y1], [-9, -9], [x2, -9], [x2, y2]].map(([x, y]) => `${n(x)}px ${n(y)}px`).join(', ');
  return `<path fill="${deep(c)}" d="${d}"/><path fill="${lit(c)}" style="clip-path: polygon(${side}) view-box" d="${d}"/>`;
}
/** A stone with a hole in it. */
const pierced = (c: IconHue, d: string, hole: string, ridge?: Ridge) => stone(c, d + hole, ridge).replace(/<path/g, '<path fill-rule="evenodd"');
const stroke = (colour: string, d: string, w: number) => `<path fill="none" stroke="${colour}" stroke-width="${n(w)}" stroke-linejoin="miter" stroke-linecap="butt" d="${d}"/>`;
const flat = (c: IconHue, ...d: string[]) => `<path fill="${lit(c)}" d="${d.join('')}"/>`;
/** Boxes are drawn to their outline's outer edge. */
const OUT = 0.7;

const pen: Pen = {
  box: (c, x, y, w, h, r = 0) => stone(c, box(x - OUT, y - OUT, w + 2 * OUT, h + 2 * OUT, Math.min(r * 0.85, w / 2, h / 2)), [x - OUT, y + h + OUT, x + w + OUT, y - OUT]),
  disc: (c, x, y, r) => stone(c, disc(x, y, r + OUT), [x - r - OUT, y + r + OUT, x + r + OUT, y - r - OUT]),
  shape: stone,
  frame: (c, x, y, w, h, r) => stroke(deep(c), box(x, y, w, h, r * 0.75), 2),
  line: (c, d, w = 1) => stroke(lit(c), d, 2.4 * w),
  rail: (c, d, w = 1) => stroke(deep(c), d, 2.3 * w),
  quiet: (c, d, w = 1) => stroke(lit(c), d, 2.1 * w),
  mark: (_c, d, w = 1) => stroke(GLINT, d, 1.8 * w),
  dab: (_c, ...d) => `<path fill="${GLINT}" d="${d.join('')}"/>`,
  flat,
};

export const JEWEL: Record<UiIconName, string> = {
  ...drawScenes(pen),
  // Set in a hole: they keep their shape when all is one ink.
  settings: pierced('slate', GEAR, disc(12, 12, 5)) + pen.disc('blue', 12, 12, 2.3),
  eye: pierced('teal', LENS, disc(12, 12, 4.7), [0, 12, 24, 12]) + pen.disc('indigo', 12, 12, 2.2),
  // A pocket behind, and the front that catches the light.
  folder:
    `<path fill="${deep('orange')}" d="M2.3 6.4A2.3 2.3 0 0 1 4.6 4.1h4.2a2.3 2.3 0 0 1 1.6.7l1.4 1.4h7.6a2.3 2.3 0 0 1 2.3 2.3V14H2.3z"/>` +
    stone('amber', box(2.3, 9, 19.4, 10.9, 2), [2.3, 19.9, 21.7, 9]),
  mail: stone('blue', box(2.1, 4.1, 19.8, 15.8, 2.4), [0, 26, 24, 7]) + `<path fill="${deep('blue')}" d="M2.4 5.3A2.4 2.4 0 0 1 4.5 4.1h15a2.4 2.4 0 0 1 2.1 1.2L12 13.6z"/>` + stroke(GLINT, 'M3 5.9 12 13.3 21 5.9', 1.5),
  layers:
    stone('teal', 'M2.6 16.2 5.2 14.8 12 18.4 18.8 14.8 21.4 16.2 12 21.4z', MIDDLE) +
    stone('blue', 'M2.6 12 5.2 10.6 12 14.2 18.8 10.6 21.4 12 12 17.2z', MIDDLE) +
    moving(stone('purple', 'M12 2.6 21.4 7.8 12 13 2.6 7.8z', MIDDLE)),
};
