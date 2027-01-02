/**
 * Colours as classic Outlook (Word) reads them in `bgcolor` and VML `color`
 * attributes: `#rrggbb` only. CSS keeps whatever the author wrote; these
 * attributes get the hex form, or nothing when the colour can't be one
 * (see-through, a Velocity reference, `currentColor`).
 */

const NAMED: Record<string, string> = {
  aliceblue: 'f0f8ff', antiquewhite: 'faebd7', aqua: '00ffff', aquamarine: '7fffd4', azure: 'f0ffff', beige: 'f5f5dc', bisque: 'ffe4c4',
  black: '000000', blanchedalmond: 'ffebcd', blue: '0000ff', blueviolet: '8a2be2', brown: 'a52a2a', burlywood: 'deb887', cadetblue: '5f9ea0',
  chartreuse: '7fff00', chocolate: 'd2691e', coral: 'ff7f50', cornflowerblue: '6495ed', cornsilk: 'fff8dc', crimson: 'dc143c', cyan: '00ffff',
  darkblue: '00008b', darkcyan: '008b8b', darkgoldenrod: 'b8860b', darkgray: 'a9a9a9', darkgreen: '006400', darkgrey: 'a9a9a9', darkkhaki: 'bdb76b',
  darkmagenta: '8b008b', darkolivegreen: '556b2f', darkorange: 'ff8c00', darkorchid: '9932cc', darkred: '8b0000', darksalmon: 'e9967a',
  darkseagreen: '8fbc8f', darkslateblue: '483d8b', darkslategray: '2f4f4f', darkslategrey: '2f4f4f', darkturquoise: '00ced1', darkviolet: '9400d3',
  deeppink: 'ff1493', deepskyblue: '00bfff', dimgray: '696969', dimgrey: '696969', dodgerblue: '1e90ff', firebrick: 'b22222', floralwhite: 'fffaf0',
  forestgreen: '228b22', fuchsia: 'ff00ff', gainsboro: 'dcdcdc', ghostwhite: 'f8f8ff', gold: 'ffd700', goldenrod: 'daa520', gray: '808080',
  green: '008000', greenyellow: 'adff2f', grey: '808080', honeydew: 'f0fff0', hotpink: 'ff69b4', indianred: 'cd5c5c', indigo: '4b0082',
  ivory: 'fffff0', khaki: 'f0e68c', lavender: 'e6e6fa', lavenderblush: 'fff0f5', lawngreen: '7cfc00', lemonchiffon: 'fffacd', lightblue: 'add8e6',
  lightcoral: 'f08080', lightcyan: 'e0ffff', lightgoldenrodyellow: 'fafad2', lightgray: 'd3d3d3', lightgreen: '90ee90', lightgrey: 'd3d3d3',
  lightpink: 'ffb6c1', lightsalmon: 'ffa07a', lightseagreen: '20b2aa', lightskyblue: '87cefa', lightslategray: '778899', lightslategrey: '778899',
  lightsteelblue: 'b0c4de', lightyellow: 'ffffe0', lime: '00ff00', limegreen: '32cd32', linen: 'faf0e6', magenta: 'ff00ff', maroon: '800000',
  mediumaquamarine: '66cdaa', mediumblue: '0000cd', mediumorchid: 'ba55d3', mediumpurple: '9370db', mediumseagreen: '3cb371',
  mediumslateblue: '7b68ee', mediumspringgreen: '00fa9a', mediumturquoise: '48d1cc', mediumvioletred: 'c71585', midnightblue: '191970',
  mintcream: 'f5fffa', mistyrose: 'ffe4e1', moccasin: 'ffe4b5', navajowhite: 'ffdead', navy: '000080', oldlace: 'fdf5e6', olive: '808000',
  olivedrab: '6b8e23', orange: 'ffa500', orangered: 'ff4500', orchid: 'da70d6', palegoldenrod: 'eee8aa', palegreen: '98fb98',
  paleturquoise: 'afeeee', palevioletred: 'db7093', papayawhip: 'ffefd5', peachpuff: 'ffdab9', peru: 'cd853f', pink: 'ffc0cb', plum: 'dda0dd',
  powderblue: 'b0e0e6', purple: '800080', rebeccapurple: '663399', red: 'ff0000', rosybrown: 'bc8f8f', royalblue: '4169e1', saddlebrown: '8b4513',
  salmon: 'fa8072', sandybrown: 'f4a460', seagreen: '2e8b57', seashell: 'fff5ee', sienna: 'a0522d', silver: 'c0c0c0', skyblue: '87ceeb',
  slateblue: '6a5acd', slategray: '708090', slategrey: '708090', snow: 'fffafa', springgreen: '00ff7f', steelblue: '4682b4', tan: 'd2b48c',
  teal: '008080', thistle: 'd8bfd8', tomato: 'ff6347', turquoise: '40e0d0', violet: 'ee82ee', wheat: 'f5deb3', white: 'ffffff',
  whitesmoke: 'f5f5f5', yellow: 'ffff00', yellowgreen: '9acd32',
};

export const isNamedColor = (word: string) => Object.prototype.hasOwnProperty.call(NAMED, word.toLowerCase());

const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

/** A CSS channel: `255`, `100%`. */
function channel(v: string): number | undefined {
  const m = /^(-?\d*\.?\d+)(%?)$/.exec(v.trim());
  if (!m) return undefined;
  return m[2] ? (Number(m[1]) * 255) / 100 : Number(m[1]);
}

/** Alpha: `0.5`, `50%`; undefined when absent. */
function alphaOf(v: string | undefined): number | undefined {
  if (v === undefined) return undefined;
  const m = /^(-?\d*\.?\d+)(%?)$/.exec(v.trim());
  if (!m) return NaN;
  return m[2] ? Number(m[1]) / 100 : Number(m[1]);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** `#rrggbb` for an opaque CSS colour, else undefined. */
export function toHex(value: string | null | undefined): string | undefined {
  const v = (value || '').trim().toLowerCase();
  // A Velocity reference (`$brand`) is only known when the template is merged.
  if (!v || v.includes('$')) return undefined;
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    const h = m[1];
    if (h.length === 3) return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
    if (h.length === 6) return `#${h}`;
    if (h.length === 4) return h[3] === 'f' ? `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}` : undefined;
    if (h.length === 8) return h.slice(6) === 'ff' ? `#${h.slice(0, 6)}` : undefined;
    return undefined;
  }
  if (NAMED[v]) return `#${NAMED[v]}`;
  m = /^(rgba?|hsla?)\(([^)]*)\)$/.exec(v);
  if (!m) return undefined;
  const parts = m[2].includes(',') ? m[2].split(',').map((s) => s.trim()) : m[2].replace('/', ' / ').split(/\s+/).filter(Boolean);
  const slash = parts.indexOf('/');
  const nums = slash >= 0 ? parts.slice(0, slash) : parts.slice(0, 3);
  const alpha = alphaOf(slash >= 0 ? parts[slash + 1] : parts[3]);
  if (alpha !== undefined && !(alpha >= 1)) return undefined;
  if (nums.length !== 3) return undefined;
  if (m[1].startsWith('rgb')) {
    const rgb = nums.map(channel);
    if (rgb.some((c) => c === undefined || Number.isNaN(c))) return undefined;
    return `#${rgb.map((c) => hex2(c!)).join('')}`;
  }
  const h = parseFloat(nums[0]);
  const s = parseFloat(nums[1]) / 100;
  const l = parseFloat(nums[2]) / 100;
  if ([h, s, l].some(Number.isNaN)) return undefined;
  return `#${hslToRgb(((h % 360) + 360) % 360, s, l).map(hex2).join('')}`;
}

/** WCAG relative luminance of an opaque colour (0 black … 1 white), or undefined. */
export function luminance(value: string | null | undefined): number | undefined {
  const hex = toHex(value);
  if (!hex) return undefined;
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two opaque colours (1 … 21), or undefined. */
export function contrastRatio(a: string | null | undefined, b: string | null | undefined): number | undefined {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === undefined || lb === undefined) return undefined;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The lightness (L*) white turns into: #333333. */
const DARKEST = 21.247;

type Triple = [number, number, number];
const WHITE: Triple = [0.95047, 1, 1.08883];
const linear = (c: number) => (c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92);
const gamma = (c: number) => (c > 0.0031308 ? 1.055 * c ** (1 / 2.4) - 0.055 : 12.92 * c);

function labOf([r, g, b]: Triple): Triple {
  const [lr, lg, lb] = [r, g, b].map((c) => linear(c / 255));
  const xyz = [0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb, 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb, 0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb];
  const [x, y, z] = xyz.map((v, i) => v / WHITE[i]).map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
function rgbOf([l, a, b]: Triple): Triple {
  const y = (l + 16) / 116;
  const [x, yy, z] = [a / 500 + y, y, y - b / 200].map((v, i) => (v ** 3 > 0.008856 ? v ** 3 : (v - 16 / 116) / 7.787) * WHITE[i]);
  return [3.2404542 * x - 1.5371385 * yy - 0.4985314 * z, -0.969266 * x + 1.8760108 * yy + 0.041556 * z, 0.0556434 * x - 0.2040259 * yy + 1.0572252 * z].map((c) =>
    Math.round(Math.min(1, Math.max(0, gamma(c))) * 255),
  ) as Triple;
}

/** `color` (as computed: `rgb(…)`) in the dark, its lightness turned over and its hue kept (Microsoft's formula, see `outlookDark.ts`); null: nothing to change. */
export function darkened(color: string): string | null {
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(color);
  if (!m || m[4] === '0') return null;
  const [l, a, b] = labOf([Number(m[1]), Number(m[2]), Number(m[3])]);
  const rgb = rgbOf([(100 - l) * ((100 - DARKEST) / 100) + DARKEST, a, b]);
  return m[4] === undefined ? `rgb(${rgb.join(', ')})` : `rgba(${rgb.join(', ')}, ${m[4]})`;
}
