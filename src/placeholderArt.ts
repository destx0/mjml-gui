/**
 * How placeholder images are drawn (`placeholder.ts` says when): one drawing
 * per style, as SVG, from a seed. The same seed draws the same picture, so an
 * image keeps its look; any name will do, a random `cid:` too.
 *
 * Previews show them, and test sends and `.eml` files carry them as PNG where
 * an image has no file: no fonts, filters or blending beyond plain SVG.
 */

export const PLACEHOLDER_STYLES = ['landscape', 'clouds', 'faces', 'blob'] as const;
export type PlaceholderStyle = (typeof PLACEHOLDER_STYLES)[number];

export interface Drawing {
  w: number;
  h: number;
  seed: string;
  colors: { bg: string; fg: string };
  label: string;
  /** Under the label, where there is room for two lines. */
  second?: string;
  /** What is left of the label where it doesn't fit (`logo` of `cid:logo`). */
  short?: string;
}

/** FNV-1a hash of a string (stable across sessions and machines). */
function hash(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // Finalizer (murmur3 fmix32): similar names ("calendar", "calculator") spread apart.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** `hsl()` → `#rrggbb` (hex, which every email client understands). */
function hslHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** The hue a seed gets. */
const hueFor = (seed: string) => hash(seed) % 360;

/** A pastel fill color and a readable label color of the same hue, from a seed. */
export function pastelFor(seed: string): { bg: string; fg: string } {
  const n = hash(seed);
  const hue = hueFor(seed);
  const sat = 0.55 + ((n >>> 9) % 20) / 100;
  return { bg: hslHex(hue, sat, 0.86), fg: hslHex(hue, 0.4, 0.32) };
}

const xmlText = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

type Point = [number, number];

/**
 * A closed, gently waving outline that fills the `w`×`h` box less `inset`,
 * as the corner points of a smooth curve (`blobPath`). The seed sets the
 * waves. tools/placeholders.js draws the same kind of shape as PNG.
 */
function blobPoints(seed: string, w: number, h: number, inset: number): Point[] {
  const n = hash(seed);
  const phase2 = ((n & 0xffff) / 0x10000) * Math.PI * 2;
  const phase3 = ((n >>> 16) / 0x10000) * Math.PI * 2;
  const pts: Point[] = [];
  for (let i = 0; i < 32; i++) {
    const t = (i / 32) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const r =
      (Math.abs(c) ** 2.7 + Math.abs(s) ** 2.7) ** (-1 / 2.7) *
      (1 + 0.05 * Math.sin(2 * t + phase2)) *
      (1 + 0.09 * Math.sin(3 * t + phase3));
    pts.push([r * c, r * s]);
  }
  const fit = (k: 0 | 1, size: number) => {
    const all = pts.map((p) => p[k]);
    const min = Math.min(...all);
    const scale = (size - 2 * inset) / (Math.max(...all) - min);
    return (v: number) => inset + (v - min) * scale;
  };
  const x = fit(0, w);
  const y = fit(1, h);
  return pts.map((p) => [x(p[0]), y(p[1])]);
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Smooth closed path: curves between the middles of the sides. */
function blobPath(pts: Point[]): string {
  const mid = (i: number) => {
    const a = pts[i % pts.length];
    const b = pts[(i + 1) % pts.length];
    return `${round1((a[0] + b[0]) / 2)} ${round1((a[1] + b[1]) / 2)}`;
  };
  return `M${mid(0)}${pts.map((_p, i) => {
    const p = pts[(i + 1) % pts.length];
    return `Q${round1(p[0])} ${round1(p[1])} ${mid(i + 1)}`;
  }).join('')}Z`;
}

/** The free width inside the blob from `top` to `bottom`: its left and right edge. */
function blobSpan(pts: Point[], top: number, bottom: number): Point {
  let left = -Infinity;
  let right = Infinity;
  for (let k = 0; k <= 4; k++) {
    const y = top + ((bottom - top) * k) / 4;
    const xs: number[] = [];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    });
    if (xs.length < 2) return [0, 0];
    left = Math.max(left, Math.min(...xs));
    right = Math.min(right, Math.max(...xs));
  }
  return [left, right];
}

/** About how wide bold Arial sets `text`, in ems (there may be no canvas to measure with). */
const textEms = (text: string) =>
  Array.from(text).reduce((sum, c) => sum + (/[iljtfrI.,:;'|! -]/.test(c) ? 0.36 : /[mwMW@%…]/.test(c) ? 0.95 : /[A-Z]/.test(c) ? 0.72 : /[^\x20-\xff]/.test(c) ? 1 : 0.6), 0);

/** The label, as big as fits in the blob: with its second line if there is room, cut short if there isn't any. */
function blobLabel(pts: Point[], h: number, label: string, second: string, short: string, fill: string, largest = 28): string {
  const place = (text: string, sub: string, size: number) => {
    const small = Math.max(7, Math.round(size * 0.72));
    const tall = sub ? size + small * 1.35 : size;
    if (tall > h * 0.75) return null;
    const top = (h - tall) / 2;
    const [left, right] = blobSpan(pts, top, top + tall);
    const room = right - left - Math.max(4, size * 0.8);
    const fits = Math.max(textEms(text) * size, textEms(sub) * small) <= room;
    const x = round1((left + right) / 2);
    const line = (t: string, y: number, s: number, bold: string) => `<text x='${x}' y='${round1(y)}' font-size='${s}'${bold}>${xmlText(t)}</text>`;
    const svg = line(text, top + size * 0.84, size, " font-weight='700'") + (sub ? line(sub, top + size + small * 1.1, small, '') : '');
    return { fits, room, svg };
  };
  const wrap = (svg: string) => `<g font-family='Arial, Helvetica, sans-serif' text-anchor='middle' fill='${fill}'>${svg}</g>`;
  for (const sub of second ? [second, ''] : [''])
    for (let size = largest; size >= (sub ? 8 : 7); size--) {
      const at = place(label, sub, size);
      if (at?.fits) return wrap(at.svg);
    }
  let cut = Array.from(short);
  const whole = cut.length;
  while (cut.length >= 3) {
    const at = place(cut.join('') + (cut.length < whole ? '…' : ''), '', 7);
    if (!at) return '';
    if (at.fits) return wrap(at.svg);
    cut = cut.slice(0, -1);
  }
  return '';
}

const open = (w: number, h: number) => `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>`;

/** A pastel blob as big as the image, with a loose drawn outline; see-through around it. */
function blob({ w, h, seed, colors, label, second = '', short = label }: Drawing): string {
  const line = Math.min(1.5, Math.min(w, h) / 16);
  const fill = blobPoints(seed, w, h, line);
  return (
    `<path d='${blobPath(fill)}' fill='${colors.bg}'/>` +
    `<path d='${blobPath(blobPoints(`${seed}~line`, w, h, line))}' fill='none' stroke='${colors.fg}' stroke-opacity='0.75' stroke-width='${line}'/>` +
    (label ? blobLabel(fill, h, label, second, short, colors.fg) : '')
  );
}

/** Random numbers from 0 to 1, the same ones for the same seed (mulberry32). */
function randomFrom(seed: string): () => number {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

/** Smaller than this, a picture has no room for words. */
const LABEL_FROM = { w: 60, h: 28 };

/** The label on a white pill in the middle of a picture; none where it would cover most of it. */
function pill({ w, h, label, second = '' }: Drawing, fg: string): string {
  if (!label || w < LABEL_FROM.w || h < LABEL_FROM.h) return '';
  for (const sub of second ? [second, ''] : [''])
    for (let size = Math.min(15, Math.max(8, Math.round(Math.min(w, h) * 0.12))); size >= 7; size--) {
      const small = Math.max(7, Math.round(size * 0.8));
      const tall = (sub ? size + small * 1.3 : size) + size * 0.9;
      const wide = Math.max(textEms(label) * size, textEms(sub) * small) + size * 1.4;
      if (wide > w * 0.86 || tall > h * 0.6) continue;
      const top = (h - tall) / 2;
      const text = (t: string, y: number, s: number, bold: string) => `<text x='${round1(w / 2)}' y='${round1(y)}' font-size='${s}'${bold}>${xmlText(t)}</text>`;
      return (
        `<rect x='${round1((w - wide) / 2)}' y='${round1(top)}' width='${round1(wide)}' height='${round1(tall)}' rx='${round1(Math.min(tall / 2, size))}' fill='#ffffff' fill-opacity='0.92'/>` +
        `<g font-family='Arial, Helvetica, sans-serif' text-anchor='middle' fill='${fg}'>${text(label, top + size * 1.3, size, " font-weight='700'")}${sub ? text(sub, top + size * 1.3 + small * 1.25, small, '') : ''}</g>`
      );
    }
  return '';
}

/** The ground from a waving line at `y` down to the bottom edge. */
function ground(w: number, h: number, y: number, swing: number, phase: number): string {
  // Wide banners get more hills, not longer ones.
  const turns = Math.max(1, Math.min(6, w / h / 1.9));
  const steps = Math.ceil(turns * 12);
  let d = `M0 ${h}`;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * turns;
    d += `L${round1((i / steps) * w)} ${round1(y + swing * (Math.sin(t * Math.PI * 2 + phase) + 0.4 * Math.sin(t * 12 + phase * 2)))}`;
  }
  return `${d}L${w} ${h}Z`;
}

/** Hills in one colour, and a sun. */
function landscape(d: Drawing): string {
  const { w, h, seed } = d;
  const random = randomFrom(seed);
  const hue = hueFor(seed);
  const phase = random() * 6;
  const sun = w * (0.2 + random() * 0.6);
  const hill = (y: number, swing: number, more: number, color: string) => `<path d='${ground(w, h, h * y, h * swing, phase + more)}' fill='${color}'/>`;
  return (
    `<rect width='${w}' height='${h}' fill='${hslHex(hue, 0.65, 0.9)}'/>` +
    `<circle cx='${round1(sun)}' cy='${round1(h * 0.3)}' r='${round1(Math.min(w, h) * 0.13)}' fill='#fcd573'/>` +
    hill(0.56, 0.13, 0, hslHex(hue, 0.45, 0.76)) +
    hill(0.7, 0.1, 2, hslHex(hue, 0.42, 0.62)) +
    hill(0.86, 0.07, 4, hslHex(hue, 0.42, 0.46)) +
    pill(d, hslHex(hue, 0.4, 0.28))
  );
}

/** Puffy clouds on a clear sky. */
function clouds(d: Drawing): string {
  const { w, h, seed } = d;
  const random = randomFrom(seed);
  const hue = hueFor(seed);
  const unit = Math.min(w, h) / 84;
  const cloud = (x: number, y: number, size: number, opacity: number) =>
    `<g transform='translate(${round1(x)} ${round1(y)}) scale(${Math.round(size * 100) / 100})' fill='#ffffff' fill-opacity='${opacity}'>` +
    `<path d='M-17.500 14a8.500 8.500 0 0 1-2-16.800A11 11 0 0 1-6-13 14 14 0 0 1 20.300-8 9 9 0 0 1 23 9.500 8.500 8.500 0 0 1 19.500 14Z'/></g>`;
  const phase = random() * 6;
  const count = Math.max(2, Math.min(8, Math.round((w / h) * 1.6)));
  let out = '';
  for (let i = 0; i < count; i++) {
    const [x, y, size] = [random(), random(), random()];
    out += cloud((w * (i + 0.2 + x * 0.6)) / count, h * (i % 2 ? 0.74 : 0.25) + y * h * 0.08, unit * (0.6 + size * 0.35), i % 2 ? 1 : 0.85);
  }
  return (
    `<rect width='${w}' height='${h}' fill='${hslHex(hue, 0.62, 0.8)}'/>` +
    `<path d='${ground(w, h, h * 0.72, h * 0.05, phase)}' fill='${hslHex(hue, 0.6, 0.87)}'/>` +
    out +
    pill(d, hslHex(hue, 0.4, 0.28))
  );
}

/** A blob with a face: its eyes and mouth go by the seed too. */
function faces(d: Drawing): string {
  const { w, h, seed, label, second = '', short = label } = d;
  const random = randomFrom(seed);
  const hue = hueFor(seed);
  const ink = hslHex(hue, 0.45, 0.24);
  const points = blobPoints(seed, w, h, 1);
  const m = Math.min(w, h);
  // The words go under the face; too small for both, the face has it all.
  const words = label && w >= LABEL_FROM.w && h >= 56 ? faceLabel(points, h, label, second, short, ink) : '';
  const apart = m * (0.13 + random() * 0.05);
  const r = m * 0.045;
  const x = w / 2 + (random() - 0.5) * m * 0.12;
  const y = h * (words ? 0.34 : 0.42);
  const eyes = Math.floor(random() * 3);
  const mouth = Math.floor(random() * 3);
  const line = round1(Math.max(1, m * 0.025));
  const stroke = `stroke='${ink}' stroke-width='${line}' stroke-linecap='round' stroke-linejoin='round'`;
  const smileY = y + m * 0.14;
  const wide = m * 0.075;
  const both = (draw: (side: number) => string) => draw(-1) + draw(1);
  return (
    `<path d='${blobPath(points)}' fill='${hslHex(hue, 0.62, 0.82)}'/>` +
    both((side) =>
      eyes === 1
        ? `<path d='M${round1(x + side * apart - r * 1.3)} ${round1(y)}q${round1(r * 1.3)} ${round1(-r * 2)} ${round1(r * 2.6)} 0' fill='none' ${stroke}/>`
        : `<ellipse cx='${round1(x + side * apart)}' cy='${round1(y)}' rx='${round1(r)}' ry='${round1(r * (eyes ? 1.5 : 1))}' fill='${ink}'/>`,
    ) +
    both((side) => `<ellipse cx='${round1(x + side * apart * 1.75)}' cy='${round1(smileY - m * 0.03)}' rx='${round1(r * 1.3)}' ry='${round1(r * 0.85)}' fill='${hslHex((hue + 335) % 360, 0.75, 0.7)}' fill-opacity='0.7'/>`) +
    (mouth === 2
      ? `<ellipse cx='${round1(x)}' cy='${round1(smileY + m * 0.01)}' rx='${round1(wide * 0.5)}' ry='${round1(wide * 0.6)}' fill='${ink}'/>`
      : `<path d='M${round1(x - wide)} ${round1(smileY)}q${round1(wide)} ${round1(wide * 1.5)} ${round1(wide * 2)} 0${mouth ? 'Z' : ''}' fill='${mouth ? ink : 'none'}' ${stroke}/>`) +
    words
  );
}

/** The label in the lower part of the blob. */
function faceLabel(points: Point[], h: number, label: string, second: string, short: string, fill: string): string {
  // `blobLabel` centres it: in what is below the face, moved up to there.
  const top = h * 0.56;
  const room = h * 0.4;
  const svg = blobLabel(points.map(([x, y]): Point => [x, y - top]), room, label, second, short, fill, 16);
  return svg && `<g transform='translate(0 ${round1(top)})'>${svg}</g>`;
}

const DRAW: Record<PlaceholderStyle, (d: Drawing) => string> = { landscape, clouds, faces, blob };

/** SVG markup of a placeholder in a style. */
export const drawPlaceholder = (style: PlaceholderStyle, d: Drawing): string => `${open(d.w, d.h)}${DRAW[style](d)}</svg>`;
