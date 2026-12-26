/**
 * Built-in placeholder images, like placehold.co but generated locally: a
 * pastel blob as big as the image, with a loose drawn outline, labelled with
 * its dimensions (or a short text); around the blob it's see-through.
 * They're self-contained `data:` SVG URIs, so the canvas and previews render
 * them offline, with no image host.
 *
 * Canvas and UI only: SVG fails in Gmail and Outlook, so a placeholder is
 * never written into an image's `src`. Sources name their image with a
 * `cid:` reference (`cid:logo`); the canvas shows the project image of that
 * name, or `cidPlaceholder()` until there is one.
 *
 * Shapes and colors are "random" (pastels), picked from a seed (by
 * default the size and label), so one image always gets the same look: re-rendering or
 * re-exporting never changes the source.
 */

export interface PlaceholderOptions {
  /** Blob color (default: a pastel from `seed`). */
  bg?: string;
  /** Label color (default: a darker shade of the blob's hue). */
  fg?: string;
  /** Label (default `W×H`). An empty string draws no label. */
  text?: string;
  /** Picks the shape and pastel (e.g. the image's name), so same-size images differ. */
  seed?: string;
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

/** A pastel fill color and a readable label color of the same hue, from a seed. */
export function pastelFor(seed: string): { bg: string; fg: string } {
  const n = hash(seed);
  const hue = n % 360;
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
function blobLabel(pts: Point[], h: number, label: string, second: string, short: string, fill: string): string {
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
    for (let size = 28; size >= (sub ? 8 : 7); size--) {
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

/** A blob with its loose outline and its label. */
function blobSvg(w: number, h: number, seed: string, colors: { bg: string; fg: string }, label: string, second = '', short = label): string {
  const line = Math.min(1.5, Math.min(w, h) / 16);
  const fill = blobPoints(seed, w, h, line);
  return (
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>` +
    `<path d='${blobPath(fill)}' fill='${colors.bg}'/>` +
    `<path d='${blobPath(blobPoints(`${seed}~line`, w, h, line))}' fill='none' stroke='${colors.fg}' stroke-opacity='0.75' stroke-width='${line}'/>` +
    `${label ? blobLabel(fill, h, label, second, short, colors.fg) : ''}</svg>`
  );
}

/** SVG markup of a placeholder (sizes in px). */
export function placeholderSvg(width: number, height: number, opts: PlaceholderOptions = {}): string {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const label = opts.text ?? `${w}×${h}`;
  const seed = opts.seed ?? `${w}x${h}:${label}`;
  const colors = pastelFor(seed);
  return blobSvg(w, h, seed, { bg: opts.bg || colors.bg, fg: opts.fg || colors.fg }, label);
}

/** A placeholder image URI for `src` attributes. */
export function placeholderImage(width: number, height = width, opts: PlaceholderOptions = {}): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(placeholderSvg(width, height, opts))}`;
}

/** True for an image made by `placeholderImage`. */
export const isPlaceholderImage = (src: string) => /^data:image\/svg\+xml;charset=utf-8,%3Csvg/.test(String(src || ''));

/** The name of a `cid:` reference (`cid:logo@x` → `logo@x`), or '' for other sources. */
export const cidName = (src: unknown) => {
  const m = /^\s*cid:(.*)$/i.exec(String(src ?? ''));
  return m ? m[1].trim() : '';
};

/** Default box for a `cid:` image with no known size (a fluid image, a background). */
const CID_BOX = { width: 600, height: 300 };

/**
 * What the canvas shows for a `cid:` image that has no project file yet: a
 * pastel blob labelled with the reference and its size, its shape and color
 * picked by the name (so `cid:logo` keeps its look). Never stored in the source or exports.
 */
export function cidPlaceholder(ref: string, width?: number, height?: number): string {
  const name = cidName(ref) || ref.replace(/^cid:/i, '');
  const w = Math.max(16, Math.round(width || CID_BOX.width));
  // Unknown height (`auto`): a 3:2 box (a 16px icon stays square).
  const h = Math.max(16, Math.round(height || (width ? (w <= 96 ? w : w * (2 / 3)) : CID_BOX.height)));
  const dims = `${width ? w : 'auto'}×${height ? h : 'auto'}`;
  const svg = blobSvg(w, h, name, pastelFor(name), `cid:${name}`, dims, name);
  // Safe in quoted attributes and unquoted CSS url(): quotes and parentheses escaped.
  // What it stands in for goes last, for `cidsShown`.
  const uri = (s: string) => encodeURIComponent(s).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');
  return `data:image/svg+xml;charset=utf-8,${uri(svg)}#cid:${uri(name)}`;
}

/** `text` with the stand-ins of `cidPlaceholder` as the references they stand in for (the Inspector). */
export const cidsShown = (text: string): string =>
  text.includes('#cid:')
    ? text.replace(/data:image\/svg\+xml;charset=utf-8,[\w%.!~*-]*#cid:([\w%.!~*-]*)/g, (all, name: string) => {
        try {
          return `cid:${decodeURIComponent(name)}`;
        } catch {
          return all;
        }
      })
    : text;
