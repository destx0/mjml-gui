/**
 * PNG fixer maths: where a source lands in the output (fit, alignment, a
 * per-image transform and hand-moved offset), resizing from a handle, its
 * opaque bounds, and the file name it saves as.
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
  /** An image's width and height scale together (its W/H fields and handles; Shift flips it). */
  ratio: boolean;
  /** The settings panel's tab. */
  tab: 'image' | 'canvas';
}

/** One image's own resize, rotation and flips, on top of the shared fit. */
export interface Transform {
  /** Scale of the fitted size, per axis (1 = as the fit makes it). */
  sx: number;
  sy: number;
  /** Degrees clockwise, 0–359. */
  rot: number;
  fx: boolean;
  fy: boolean;
}

export const IDENTITY: Transform = { sx: 1, sy: 1, rot: 0, fx: false, fy: false };
export const isIdentity = (t: Transform) => t.sx === 1 && t.sy === 1 && t.rot === 0 && !t.fx && !t.fy;
export const normRot = (deg: number) => ((Math.round(deg) % 360) + 360) % 360;
const quarter = (deg: number) => deg % 90 === 0;

/** The axis-aligned box of a w × h rectangle turned by `deg` (exact for quarter turns). */
export function rotatedBox(w: number, h: number, deg: number): { w: number; h: number } {
  const r = normRot(deg);
  if (r === 0 || r === 180) return { w, h };
  if (r === 90 || r === 270) return { w: h, h: w };
  const a = (r * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const s = Math.abs(Math.sin(a));
  return { w: w * c + h * s, h: w * s + h * c };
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
  ratio: true,
  tab: 'canvas',
};

export const MAX_SIZE = 4096;
export const clampSize = (v: number) => Math.max(1, Math.min(MAX_SIZE, Math.round(v) || 1));

export interface Placement {
  /** The part of the source drawn. */
  src: Rect;
  /** The size the shared fit gives it (before the image's own scale). */
  baseW: number;
  baseH: number;
  /** The drawn size, before rotation, in output pixels. */
  dw: number;
  dh: number;
  /** Its box once rotated: top left and size, in output pixels. */
  x: number;
  y: number;
  bw: number;
  bh: number;
  /** Its centre (the rotation's pivot). */
  cx: number;
  cy: number;
  rot: number;
  fx: boolean;
  fy: boolean;
  /** Part of it falls outside the output. */
  clipped: boolean;
  /** Centred on each axis (for the drag guides). */
  centredX: boolean;
  centredY: boolean;
}

/**
 * Where a source of `size` (opaque `bounds`) lands: the shared fit sizes it
 * (its rotated box fits), the image's transform scales and turns it, and the
 * alignment, or `moved` (its box's top left), places it.
 */
export function place(s: FixSettings, size: { w: number; h: number }, bounds: Rect | null, moved: { x: number; y: number } | null, t: Transform = IDENTITY): Placement {
  const src = s.trim && bounds ? bounds : { x: 0, y: 0, w: size.w, h: size.h };
  const rot = normRot(t.rot);
  let baseW = src.w;
  let baseH = src.h;
  if (s.fit === 'contain' || s.fit === 'cover') {
    const r = rotatedBox(src.w, src.h, rot);
    const k = (s.fit === 'contain' ? Math.min : Math.max)(s.w / r.w, s.h / r.h);
    baseW = Math.max(1, Math.round(src.w * k));
    baseH = Math.max(1, Math.round(src.h * k));
  } else if (s.fit === 'stretch') {
    const side = rot === 90 || rot === 270;
    baseW = side ? s.h : s.w;
    baseH = side ? s.w : s.h;
  }
  const dw = Math.max(1, Math.round(baseW * t.sx));
  const dh = Math.max(1, Math.round(baseH * t.sy));
  const box = rotatedBox(dw, dh, rot);
  // Quarter turns keep whole pixels; other angles round their box up.
  const bw = quarter(rot) ? box.w : Math.ceil(box.w - 1e-6);
  const bh = quarter(rot) ? box.h : Math.ceil(box.h - 1e-6);
  const x = moved ? moved.x : Math.round(((s.w - bw) * s.ax) / 2);
  const y = moved ? moved.y : Math.round(((s.h - bh) * s.ay) / 2);
  return {
    src,
    baseW,
    baseH,
    dw,
    dh,
    x,
    y,
    bw,
    bh,
    cx: x + bw / 2,
    cy: y + bh / 2,
    rot,
    fx: t.fx,
    fy: t.fy,
    clipped: x < 0 || y < 0 || x + bw > s.w || y + bh > s.h,
    centredX: Math.abs(x * 2 + bw - s.w) <= 1,
    centredY: Math.abs(y * 2 + bh - s.h) <= 1,
  };
}

/**
 * Drag a resize handle (`hx`, `hy` in -1/0/1: which side) by `dx`, `dy`
 * output pixels. Returns the new drawn size and centre, the opposite side
 * staying put. `keep` scales both axes together.
 */
export function resizeFrom(p: Pick<Placement, 'dw' | 'dh' | 'cx' | 'cy' | 'rot'>, hx: -1 | 0 | 1, hy: -1 | 0 | 1, dx: number, dy: number, keep: boolean): { dw: number; dh: number; cx: number; cy: number } {
  const a = (p.rot * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  // The pointer's move along the image's own axes.
  const ux = dx * cos + dy * sin;
  const uy = -dx * sin + dy * cos;
  let w = p.dw + hx * ux;
  let h = p.dh + hy * uy;
  if (keep) {
    // Corners follow the diagonal; an edge scales the other side with it.
    const k = hx && hy ? (hx * ux * p.dw + hy * uy * p.dh) / (p.dw * p.dw + p.dh * p.dh) + 1 : hx ? w / p.dw : h / p.dh;
    w = p.dw * k;
    h = p.dh * k;
  }
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));
  // The opposite side stays: the centre moves half the growth, along the image's axes.
  const lx = (hx * (w - p.dw)) / 2;
  const ly = (hy * (h - p.dh)) / 2;
  return { dw: w, dh: h, cx: p.cx + lx * cos - ly * sin, cy: p.cy + lx * sin + ly * cos };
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
  if (typeof r.ratio === 'boolean') s.ratio = r.ratio;
  if (r.tab === 'image' || r.tab === 'canvas') s.tab = r.tab;
  return s;
}
