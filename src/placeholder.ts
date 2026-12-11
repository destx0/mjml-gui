/**
 * Built-in placeholder images, like placehold.co but generated locally: a
 * flat pastel box of the given size labelled with its dimensions (or a
 * short text). They're self-contained `data:` SVG URIs, so the canvas and
 * previews render them offline, with no image host.
 *
 * Canvas and UI only: SVG fails in Gmail and Outlook, so a placeholder is
 * never written into an image's `src`. Sources name their image with a
 * `cid:` reference (`cid:logo`); the canvas shows the project image of that
 * name, or `cidPlaceholder()` until there is one.
 *
 * Colors are "random" pastels picked from a seed (by default the size and
 * label), so one image always gets the same color: re-rendering or
 * re-exporting never changes the source.
 */

export interface PlaceholderOptions {
  /** Box color (default: a pastel from `seed`). */
  bg?: string;
  /** Label color (default: a darker shade of the box's hue). */
  fg?: string;
  /** Label (default `W×H`). An empty string draws no label. */
  text?: string;
  /** Picks the pastel (e.g. the image's name), so same-size images differ. */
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

/** A pastel box color and a readable label color of the same hue, from a seed. */
export function pastelFor(seed: string): { bg: string; fg: string } {
  const n = hash(seed);
  const hue = n % 360;
  const sat = 0.55 + ((n >>> 9) % 20) / 100;
  return { bg: hslHex(hue, sat, 0.86), fg: hslHex(hue, 0.4, 0.32) };
}

const xmlText = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** SVG markup of a placeholder (sizes in px). */
export function placeholderSvg(width: number, height: number, opts: PlaceholderOptions = {}): string {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const label = opts.text ?? `${w}×${h}`;
  const colors = pastelFor(opts.seed ?? `${w}x${h}:${label}`);
  // Label fits the box: about a fifth of the short side, never tiny or huge.
  const size = Math.max(8, Math.min(48, Math.round(Math.min(h * 0.28, (w * 1.6) / Math.max(label.length, 1)))));
  const text = label
    ? `<text x='50%' y='50%' dominant-baseline='central' text-anchor='middle' font-family='Arial, Helvetica, sans-serif' font-size='${size}' font-weight='700' fill='${opts.fg || colors.fg}'>${xmlText(label)}</text>`
    : '';
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'><rect width='100%' height='100%' fill='${opts.bg || colors.bg}'/>${text}</svg>`;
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
 * pastel box labelled with the reference and its size, colored by the name
 * (so `cid:logo` keeps its color). Never stored in the source or exports.
 */
export function cidPlaceholder(ref: string, width?: number, height?: number): string {
  const name = cidName(ref) || ref.replace(/^cid:/i, '');
  const w = Math.max(16, Math.round(width || CID_BOX.width));
  // Unknown height (`auto`): a 3:2 box (a 16px icon stays square).
  const h = Math.max(16, Math.round(height || (width ? (w <= 96 ? w : w * (2 / 3)) : CID_BOX.height)));
  const colors = pastelFor(name);
  const label = `cid:${name}`;
  const dims = `${width ? w : 'auto'}×${height ? h : 'auto'}`;
  // Two lines (name, size) when the box is tall enough; just the name otherwise.
  const size = Math.max(7, Math.min(28, Math.round(Math.min(h * 0.22, (w * 1.5) / Math.max(label.length, 1)))));
  const small = Math.max(6, Math.round(size * 0.75));
  const twoLines = h >= size * 2.6 + 8;
  const font = `font-family='Arial, Helvetica, sans-serif' text-anchor='middle' fill='${colors.fg}'`;
  const text = twoLines
    ? `<text x='50%' y='${h / 2 - size * 0.15}' ${font} font-size='${size}' font-weight='700'>${xmlText(label)}</text>` +
      `<text x='50%' y='${h / 2 + small * 1.2}' ${font} font-size='${small}'>${xmlText(dims)}</text>`
    : `<text x='50%' y='50%' dominant-baseline='central' ${font} font-size='${size}' font-weight='700'>${xmlText(label)}</text>`;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>` +
    `<rect width='100%' height='100%' fill='${colors.bg}'/>` +
    `<rect x='0.5' y='0.5' width='${w - 1}' height='${h - 1}' fill='none' stroke='${colors.fg}' stroke-opacity='0.35' stroke-dasharray='4 3'/>` +
    `${text}</svg>`;
  // Safe in quoted attributes and unquoted CSS url(): quotes and parentheses escaped.
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29')}`;
}
