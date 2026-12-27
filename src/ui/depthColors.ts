/**
 * One colour for each depth of `#if` and `#foreach`: the brackets beside the
 * email, the directives and brackets in the code. Picked from the theme's own
 * syntax colours so that they are far apart; a theme that has only a few (or
 * one, like Vantablack) adds lighter and darker ones of them.
 */
import { colorDistance, ensureContrast, mixHex, readable } from './colorMath';

export const DEPTHS = 6;

/** The CSS variable for a depth: 0 is the outermost one, and after six they start again. */
export const depthVar = (depth: number): string => `--mj-depth-${(Math.max(0, depth) % DEPTHS) + 1}`;

/** The grey around the email as it is at first (canvasBackdrop.ts): the brackets are drawn on it. */
export const DESK = { dark: '#3a3f42', light: '#d2d4d4' } as const;

/** Colours further apart than this need no lighter or darker ones beside them. */
const CLEAR = 0.055;

export function depthVars(vars: Record<string, string>, mode: 'dark' | 'light'): Record<string, string> {
  const of = (name: string) => vars[`--mj-${name}`];
  // Small text on the code and on the canvas, a line on the desk.
  const seen = (hex: string) => readable(ensureContrast(hex, DESK[mode], 3), [of('code-bg'), of('canvas')]);
  const own = ['yellow', 'magenta', 'blue', 'green', 'orange', 'cyan', 'red'].map((name) => seen(of(name)));
  const toward = mode === 'dark' ? '#ffffff' : '#000000';
  const more = own.flatMap((hex) => [...[0.2, 0.4, 0.6, 0.8].map((t) => mixHex(hex, toward, t)), ...[0.2, 0.4].map((t) => mixHex(hex, of('code-bg'), t))]).map(seen);
  const picked = [own[0]];
  const apart = (hex: string) => Math.min(...picked.map((p) => colorDistance(p, hex)));
  const furthest = (from: string[]) => from.reduce((best, hex) => (apart(hex) > apart(best) ? hex : best));
  while (picked.length < DEPTHS) {
    const best = furthest(own);
    picked.push(apart(best) >= CLEAR ? best : furthest([...own, ...more]));
  }
  return Object.fromEntries(picked.map((hex, i) => [depthVar(i), hex]));
}
