/**
 * What the artworks at the foot of Studio are made of: flat paper shapes in
 * the theme's own colours, as SVG text. Pure: no DOM.
 */
import type { OmarchyThemePalette } from '../themesData';
import { mixHex as mix } from '../colorMath';

export type Point = [number, number];

/** The colours of a scene, all taken from the theme. */
export interface Inks {
  dark: boolean;
  /** Shades go toward this. */
  ink: string;
  peak: string;
  far: string;
  hill: string;
  near: string;
  ground: string;
  pine: string;
  water: string;
  cream: string;
  /** Trails, strings, birds: thin, and seen against the sky. */
  thread: string;
  warm: string;
  rose: string;
  /** Lit windows, sun, fire. */
  glow: string;
  wood: string;
}

export function inksOf(t: OmarchyThemePalette): Inks {
  const dark = t.mode === 'dark';
  const bg = t.background;
  const ink = dark ? t.darkerBackground : t.foreground;
  /** Toward what it lies on: darker at night, paler by day. */
  const calm = (c: string, night: number, day: number) => mix(c, dark ? ink : bg, dark ? night : day);
  const peak = mix(t.blue, bg, dark ? 0.62 : 0.5);
  const leaf = mix(t.green, t.cyan, 0.5);
  return {
    dark,
    ink,
    peak,
    far: mix(peak, bg, 0.5),
    hill: calm(t.cyan, 0.56, 0.58),
    near: calm(leaf, 0.42, 0.62),
    ground: calm(t.green, 0.28, 0.5),
    pine: calm(leaf, 0.64, 0.12),
    water: calm(t.blue, 0.52, 0.55),
    cream: dark ? mix(t.foreground, '#ffffff', 0.25) : '#fffdf6',
    warm: calm(t.orange, 0.06, 0.12),
    rose: calm(t.red, 0.22, 0.2),
    thread: dark ? mix(t.foreground, '#ffffff', 0.25) : mix(t.foreground, bg, 0.4),
    glow: mix(t.yellow, dark ? '#ffffff' : '#ffd667', dark ? 0.15 : 0.7),
    wood: mix(t.orange, dark ? ink : t.foreground, 0.6),
  };
}

const n = (v: number) => Math.round(v * 10) / 10;
const pts = (list: Point[]) => list.map(([x, y]) => `${n(x)} ${n(y)}`).join('L');

export const shape = (list: Point[], fill: string, extra = '') => `<path d="M${pts(list)}Z" fill="${fill}"${extra}/>`;
/** Its corners are a little round, as cut paper is. */
export const soft = (list: Point[], fill: string, r = 3) => shape(list, fill, ` stroke="${fill}" stroke-width="${r}" stroke-linejoin="round"`);
export const disc = (x: number, y: number, r: number, fill: string, extra = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"${extra}/>`;
export const box = (x: number, y: number, w: number, h: number, fill: string, r = 0, extra = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${r ? ` rx="${n(r)}"` : ''} fill="${fill}"${extra}/>`;
export const line = (d: string, ink: string, w: number, extra = '') => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
/** A sheet of paper that throws a soft shadow on what is behind it. */
export const layer = (...parts: string[]) => `<g filter="url(#s)">${parts.join('')}</g>`;
export const faint = (opacity: number, ...parts: string[]) => `<g opacity="${opacity}">${parts.join('')}</g>`;
export const at = (x: number, y: number, k: number, ...parts: string[]) => `<g transform="translate(${n(x)} ${n(y)}) scale(${k})">${parts.join('')}</g>`;

/** A smooth line through the points. */
export function curve(p: Point[]): string {
  let d = `M${n(p[0][0])} ${n(p[0][1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, e] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]];
    d += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`;
  }
  return d;
}
/** A band of land: everything under a smooth edge that runs the whole width. */
export const land = (w: number, h: number, heights: number[], fill: string) =>
  `<path d="${curve(heights.map((y, i): Point => [-10 + ((w + 20) * i) / (heights.length - 1), y]))}V${h + 10}H-10Z" fill="${fill}"/>`;
export const trail = (p: Point[], ink: string, w = 2) => line(curve(p), ink, w, ' stroke-dasharray="6 6" opacity=".7"');

export function pen(c: Inks) {
  const shade = (fill: string, by = 0.22) => mix(fill, c.ink, by);
  const lit = (fill: string, by = 0.25) => mix(fill, c.cream, by);

  const peak = (x: number, y: number, w: number, base: number, snow = true, fill = c.peak) => {
    const right: Point = [x + w * 1.05, base];
    const down = base - y;
    const s = 0.26;
    const cap: Point[] = [[x, y], [x + w * 1.05 * s, y + down * s], [x + w * 0.13, y + down * (s - 0.07)], [x + w * 0.03, y + down * (s + 0.05)], [x - w * 0.1, y + down * (s - 0.08)], [x - w * s, y + down * s]];
    return (
      shape([[x - w, base], [x, y], right], fill) +
      shape([[x, y], [x + w * 0.1, y + down * 0.45], [x - w * 0.04, y + down * 0.7], [x + w * 0.08, base], right], shade(fill)) +
      (snow ? shape(cap, c.cream) + shape([[x, y], cap[1], cap[2], [x + w * 0.05, y + down * 0.12]], shade(c.cream, 0.16)) : '')
    );
  };

  const pine = (x: number, base: number, h: number, fill = c.pine) => {
    const tiers = h < 34 ? 2 : 3;
    let out = box(x - h * 0.035, base - h * 0.18, h * 0.07, h * 0.18, c.wood);
    for (let i = tiers - 1; i >= 0; i--) {
      const top = base - h + (h * 0.26 * i * 3) / tiers;
      const foot = base - h * 0.14 - (h * 0.27 * (tiers - 1 - i) * 3) / tiers;
      const half = h * (0.15 + (0.16 * (i + 1)) / tiers);
      out += shape([[x - half, foot], [x, top], [x + half, foot]], lit(fill, 0.05 * (tiers - i))) + shape([[x, top], [x + half, foot], [x, foot]], shade(fill, 0.2));
    }
    return out;
  };

  /** A round crown on a short trunk. */
  const tree = (x: number, base: number, r: number, fill = c.pine) =>
    box(x - r * 0.12, base - r * 1.1, r * 0.24, r * 1.1, c.wood) + disc(x + r * 0.42, base - r * 1.7, r * 0.8, shade(fill)) + disc(x - r * 0.12, base - r * 1.6, r, fill) + disc(x - r * 0.35, base - r * 1.85, r * 0.5, lit(fill, 0.12));

  const house = (x: number, base: number, w: number, wall: string, roof: string) => {
    const h = w * 0.64;
    const top = base - h;
    const window = c.dark ? c.glow : shade(c.water, 0.25);
    return (
      box(x + w * 0.72, top - w * 0.46, w * 0.12, w * 0.4, shade(roof, 0.3)) +
      box(x, top, w, h, wall) +
      box(x + w * 0.62, top, w * 0.38, h, shade(wall, 0.12)) +
      soft([[x - w * 0.1, top], [x + w / 2, top - w * 0.5], [x + w * 1.1, top]], roof, 2) +
      box(x + w * 0.16, top + h * 0.32, w * 0.2, h * 0.36, window, 1) +
      box(x + w * 0.48, top + h * 0.32, w * 0.2, h * 0.36, window, 1)
    );
  };

  const letterbox = (x: number, base: number, k = 1) =>
    at(
      x,
      base,
      k,
      box(-3, -48, 6, 48, shade(c.pine, 0.3)),
      `<path d="M-28-42V-60a14 14 0 0 1 14-14H16a14 14 0 0 1 14 14V-42Z" fill="${c.warm}"/>`,
      `<path d="M-28-42V-60a14 14 0 0 1 14-14 12 12 0 0 1 12 12V-42Z" fill="${shade(c.warm, 0.32)}"/>`,
      box(-24, -61, 18, 12, c.cream, 1),
      line('M17-68V-92', c.cream, 3),
      box(17, -93, 14, 10, c.cream, 1),
    );

  /** An envelope with wings. */
  const letter = (x: number, y: number, w: number, turn: number) =>
    `<g transform="translate(${n(x)} ${n(y)}) rotate(${turn}) scale(${n(w) / 40})">` +
    soft([[-4, -9], [-16, -30], [1, -24], [9, -9]], shade(c.cream, 0.2)) +
    box(-20, -13, 40, 26, c.cream, 2) +
    shape([[-19, 12], [0, 0], [19, 12]], shade(c.cream, 0.1)) +
    soft([[-19, -12], [19, -12], [0, 4]], shade(c.cream, 0.18), 1) +
    disc(0, 2.5, 3.4, c.warm) +
    soft([[-1, -5], [-6, -28], [10, -20], [12, -4]], lit(c.cream, 0.6)) +
    '</g>';

  const cloud = (x: number, y: number, w: number) => {
    const u = w / 100;
    const puffs: [number, number, number][] = [[-28, -10, 15], [-6, -20, 24], [22, -13, 18]];
    const all = (dx: number, dy: number, fill: string) => puffs.map(([a, b, r]) => disc(x + (a + dx) * u, y + (b + dy) * u, r * u, fill)).join('') + box(x + (-50 + dx) * u, y + (-14 + dy) * u, 100 * u, 14 * u, fill, 7 * u);
    return all(2, 3, shade(c.cream, 0.2)) + all(0, 0, c.cream);
  };

  /** The moon at night, the sun by day. */
  const orb = (x: number, y: number, r: number) =>
    disc(x, y, r * 2, c.glow, ' opacity=".1"') + disc(x, y, r * 1.5, c.glow, ' opacity=".14"') + disc(x, y, r, c.dark ? c.cream : c.glow) + (c.dark ? disc(x - r * 0.3, y - r * 0.2, r * 0.2, shade(c.cream, 0.14)) + disc(x + r * 0.32, y + r * 0.25, r * 0.15, shade(c.cream, 0.14)) : '');

  const tent = (x: number, base: number, w: number) =>
    at(
      x,
      base,
      w / 100,
      soft([[0, -66], [46, -76], [98, -12], [50, 0]], shade(c.warm, 0.34)),
      soft([[-50, 0], [0, -66], [50, 0]], c.warm),
      shape([[-22, 0], [0, -44], [22, 0]], c.glow),
      shape([[0, -44], [22, 0], [34, 0]], lit(c.warm, 0.3)),
      line('M0-66L-70 0M46-76L116-8', c.thread, 1.6, ' opacity=".6"'),
    );

  const flame = (x: number, base: number, r: number, h: number, fill: string) => `<path d="M${n(x)} ${n(base - h)}C${n(x + r * 0.5)} ${n(base - h * 0.62)} ${n(x + r)} ${n(base - h * 0.5)} ${n(x + r)} ${n(base - r)}A${n(r)} ${n(r)} 0 1 1 ${n(x - r)} ${n(base - r)}C${n(x - r)} ${n(base - h * 0.5)} ${n(x - r * 0.5)} ${n(base - h * 0.62)} ${n(x)} ${n(base - h)}Z" fill="${fill}"/>`;
  const fire = (x: number, base: number, k = 1) =>
    [3, 2, 1].map((i) => `<ellipse cx="${n(x)}" cy="${n(base)}" rx="${n(22 * i * k)}" ry="${n(5 * i * k)}" fill="${c.glow}" opacity=".12"/>`).join('') +
    flame(x, base - 3 * k, 11 * k, 36 * k, c.warm) +
    flame(x + k, base - 3 * k, 7 * k, 23 * k, c.glow) +
    flame(x + k, base - 3 * k, 3.5 * k, 12 * k, c.cream) +
    line(`M${n(x - 14 * k)} ${n(base - 5 * k)}L${n(x + 14 * k)} ${n(base)}M${n(x + 14 * k)} ${n(base - 5 * k)}L${n(x - 14 * k)} ${n(base)}`, c.wood, 5 * k);

  const boat = (x: number, y: number, k = 1) =>
    at(
      x,
      y,
      k,
      line('M0-4V-62', c.wood, 2.4),
      soft([[4, -58], [4, -14], [34, -14]], c.cream, 2),
      soft([[-4, -50], [-4, -14], [-24, -14]], shade(c.cream, 0.14), 2),
      `<path d="M-34-8H38C34 6 24 9 14 9H-14C-24 9-31 4-34-8Z" fill="${c.rose}"/>`,
      box(-34, -8, 72, 4, c.cream, 1),
    );

  const lighthouse = (x: number, base: number, k = 1) =>
    at(
      x,
      base,
      k,
      c.dark ? `<path d="M0-114L-190-138V-84ZM0-114L190-138V-84Z" fill="url(#b)"/>` : '',
      shape([[-16, 0], [-10, -100], [10, -100], [16, 0]], c.cream),
      shape([[-14.8, -20], [-13.5, -42], [13.5, -42], [14.8, -20]], c.rose),
      shape([[-12.3, -62], [-11.1, -82], [11.1, -82], [12.3, -62]], c.rose),
      shape([[3, 0], [2, -100], [10, -100], [16, 0]], c.ink, ' opacity=".14"'),
      box(-14, -104, 28, 5, shade(c.rose, 0.35), 1),
      box(-7, -120, 14, 16, c.glow, 1),
      soft([[-10, -120], [0, -132], [10, -120]], shade(c.rose, 0.2), 2),
    );

  /** Somebody out walking. */
  const walker = (x: number, base: number, k = 1, coat = c.warm) => at(x, base, k, line('M-1-7L-4 0M1-7L4 0', c.ink, 2), soft([[-4, -8], [0, -20], [4, -8]], coat, 2), disc(0, -22, 3.4, c.cream));

  return { shade, lit, peak, pine, tree, house, letterbox, letter, cloud, orb, tent, fire, boat, lighthouse, walker };
}
