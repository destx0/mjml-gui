/**
 * PNG fixer maths: where a source lands in the output (fit, alignment, a
 * hand-moved offset), its opaque bounds, and the file name it saves as.
 * Pure functions, no DOM, so they are tested on their own.
 */

export type Fit = 'none' | 'contain' | 'cover' | 'stretch';
/** 0 = left/top, 1 = centre, 2 = right/bottom. */
export type Align = 0 | 1 | 2;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FixSettings {
  w: number;
  h: number;
  /** Width and height move together. */
  link: boolean;
  fit: Fit;
  ax: Align;
  ay: Align;
  /** '' = transparent, else a CSS colour. */
  bg: string;
  /** Use the opaque bounds instead of the whole source. */
  trim: boolean;
  /** Nearest-neighbour when scaling. */
  crisp: boolean;
  /** Also save a double-size copy. */
  x2: boolean;
  /** `{name}`, `{w}` and `{h}` are filled in; `.png` is added. */
  pattern: string;
}

export const DEFAULT_SETTINGS: FixSettings = {
  w: 60,
  h: 60,
  link: true,
  fit: 'none',
  ax: 1,
  ay: 1,
  bg: '',
  trim: false,
  crisp: true,
  x2: false,
  pattern: '{name}-{w}x{h}',
};

export const MAX_SIZE = 4096;
export const clampSize = (v: number) => Math.max(1, Math.min(MAX_SIZE, Math.round(v) || 1));

export interface Placement {
  /** The part of the source drawn. */
  src: Rect;
  /** Where it lands in the output, in output pixels. */
  x: number;
  y: number;
  dw: number;
  dh: number;
  /** Part of it falls outside the output. */
  clipped: boolean;
  /** Centred on each axis (for the drag guides). */
  centredX: boolean;
  centredY: boolean;
}

/** Where a source of `size` (opaque `bounds`) lands; `moved` overrides the alignment. */
export function place(s: FixSettings, size: { w: number; h: number }, bounds: Rect | null, moved: { x: number; y: number } | null): Placement {
  const src = s.trim && bounds ? bounds : { x: 0, y: 0, w: size.w, h: size.h };
  let dw = src.w;
  let dh = src.h;
  if (s.fit === 'contain' || s.fit === 'cover') {
    const k = (s.fit === 'contain' ? Math.min : Math.max)(s.w / src.w, s.h / src.h);
    dw = Math.max(1, Math.round(src.w * k));
    dh = Math.max(1, Math.round(src.h * k));
  } else if (s.fit === 'stretch') {
    dw = s.w;
    dh = s.h;
  }
  const x = moved ? moved.x : Math.round(((s.w - dw) * s.ax) / 2);
  const y = moved ? moved.y : Math.round(((s.h - dh) * s.ay) / 2);
  return {
    src,
    x,
    y,
    dw,
    dh,
    clipped: x < 0 || y < 0 || x + dw > s.w || y + dh > s.h,
    centredX: Math.abs(x * 2 + dw - s.w) <= 1,
    centredY: Math.abs(y * 2 + dh - s.h) <= 1,
  };
}

/** Snap a dragged offset to the centre when it is within `within` px of it. */
export function snapCentre(v: number, d: number, out: number, within = 1): number {
  const c = Math.round((out - d) / 2);
  return Math.abs(v - c) <= within ? c : v;
}

/** The smallest rectangle holding every pixel with any alpha (the whole image when it is all transparent). */
export function opaqueBounds(data: Uint8ClampedArray, w: number, h: number): Rect {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (!data[row + x * 4 + 3]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? { x: 0, y: 0, w, h } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** `icon.png` + `{name}-{w}x{h}` → `icon-60x60.png` (`@2x` before the extension for the double copy). */
export function outputName(pattern: string, source: string, w: number, h: number, scale = 1): string {
  const name = source.replace(/\.[^./\\]+$/, '') || 'image';
  const base = (pattern.trim() || DEFAULT_SETTINGS.pattern)
    .replace(/\{name\}/g, name)
    .replace(/\{w\}/g, String(w * scale))
    .replace(/\{h\}/g, String(h * scale))
    .replace(/[\\/:*?"<>|]+/g, '-');
  return `${base}${scale > 1 ? '@2x' : ''}.png`;
}

/** Names made unique within a batch: `a.png`, `a (2).png`. */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const k = n.toLowerCase();
    const count = (seen.get(k) || 0) + 1;
    seen.set(k, count);
    return count === 1 ? n : n.replace(/(\.png)$/i, ` (${count})$1`);
  });
}

/** Settings read back from storage: anything missing or wrong falls back to the default. */
export function readSettings(raw: unknown): FixSettings {
  const s = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  const align = (v: unknown, d: Align): Align => (v === 0 || v === 1 || v === 2 ? v : d);
  if (typeof r.w === 'number') s.w = clampSize(r.w);
  if (typeof r.h === 'number') s.h = clampSize(r.h);
  if (typeof r.link === 'boolean') s.link = r.link;
  if (r.fit === 'none' || r.fit === 'contain' || r.fit === 'cover' || r.fit === 'stretch') s.fit = r.fit;
  s.ax = align(r.ax, s.ax);
  s.ay = align(r.ay, s.ay);
  if (typeof r.bg === 'string' && (r.bg === '' || /^#[0-9a-f]{6}$/i.test(r.bg))) s.bg = r.bg;
  if (typeof r.trim === 'boolean') s.trim = r.trim;
  if (typeof r.crisp === 'boolean') s.crisp = r.crisp;
  if (typeof r.x2 === 'boolean') s.x2 = r.x2;
  if (typeof r.pattern === 'string' && r.pattern.trim()) s.pattern = r.pattern.slice(0, 120);
  return s;
}
