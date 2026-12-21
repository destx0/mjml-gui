/**
 * PNG fixer pixels: decode a file into a canvas, and draw a placed source
 * into the output (the same whole-pixel render for the stage, the thumbnails
 * and every file saved). Browser canvas only, no UI.
 */
import { FixSettings, IDENTITY, Placement, Rect, Transform, opaqueBounds, outputName, place } from './geometry';

/** Sources bigger than this on a side are refused (the canvas would be huge). */
export const MAX_SOURCE = 8192;

export interface Source {
  id: number;
  name: string;
  img: HTMLCanvasElement;
  bounds: Rect;
  /** Its box's top left, when set by hand. */
  moved: { x: number; y: number } | null;
  t: Transform;
  /** Sized by Fit or Fill (kept through turns, and what Apply to all repeats), until resized by hand. */
  fitTo: 'fit' | 'fill' | null;
}

let nextId = 1;
export const newSource = (name: string, img: HTMLCanvasElement): Source => ({
  id: nextId++,
  name,
  img,
  bounds: boundsOf(img),
  moved: null,
  t: { ...IDENTITY },
  fitTo: null,
});

export function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Decode an image file into a canvas (any format the browser reads; the output is always PNG). */
export function decode(file: File): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h) return reject(new Error('empty'));
      if (w > MAX_SOURCE || h > MAX_SOURCE) return reject(new Error('too big'));
      const c = canvasOf(w, h);
      c.getContext('2d')!.drawImage(img, 0, 0);
      resolve(c);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable'));
    };
    img.src = url;
  });
}

export function boundsOf(c: HTMLCanvasElement): Rect {
  try {
    return opaqueBounds(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  } catch {
    return { x: 0, y: 0, w: c.width, h: c.height };
  }
}

export const placeOf = (S: FixSettings, s: Source, moved = s.moved, t = s.t): Placement => place(S, { w: s.img.width, h: s.img.height }, s.bounds, moved, t);

/** Draw a placed image into `c`, whose top left is output pixel (`ox`, `oy`), at `scale`. */
export function drawPlaced(c: CanvasRenderingContext2D, S: FixSettings, s: Source, p: Placement, ox: number, oy: number, scale: number) {
  const kx = (p.dw * scale) / p.src.w;
  const ky = (p.dh * scale) / p.src.h;
  // Shrinking and free angles are always smooth; enlarging is crisp unless turned off.
  c.imageSmoothingEnabled = kx < 1 || ky < 1 || p.rot % 90 !== 0 || ((kx > 1 || ky > 1) && !S.crisp);
  c.imageSmoothingQuality = 'high';
  c.save();
  c.translate((p.cx - ox) * scale, (p.cy - oy) * scale);
  c.rotate((p.rot * Math.PI) / 180);
  c.scale(p.fx ? -1 : 1, p.fy ? -1 : 1);
  c.drawImage(s.img, p.src.x, p.src.y, p.src.w, p.src.h, (-p.dw * scale) / 2, (-p.dh * scale) / 2, p.dw * scale, p.dh * scale);
  c.restore();
}

/** Draw a source's output into `canvas` at `scale` × the output size. */
export function render(S: FixSettings, s: Source, canvas: HTMLCanvasElement, scale = 1): Placement {
  const p = placeOf(S, s);
  const w = Math.max(1, Math.round(S.w * scale));
  const h = Math.max(1, Math.round(S.h * scale));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const c = canvas.getContext('2d');
  if (!c) return p;
  c.clearRect(0, 0, w, h);
  if (S.bg) {
    c.fillStyle = S.bg;
    c.fillRect(0, 0, w, h);
  }
  drawPlaced(c, S, s, p, 0, 0, scale);
  return p;
}

/** The whole placed image (also what hangs over the canvas), its box at 1×. */
export function renderGhost(S: FixSettings, s: Source, p: Placement, canvas: HTMLCanvasElement) {
  canvas.width = Math.max(1, p.bw);
  canvas.height = Math.max(1, p.bh);
  const c = canvas.getContext('2d');
  if (!c) return;
  c.clearRect(0, 0, canvas.width, canvas.height);
  drawPlaced(c, S, s, p, p.x, p.y, 1);
}

export const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/png'));

/** The files one source saves as: the output size, and @2x when asked. */
export async function pngsOf(S: FixSettings, s: Source): Promise<{ name: string; blob: Blob }[]> {
  const files = [];
  for (const k of S.x2 ? [1, 2] : [1]) {
    const c = canvasOf(1, 1);
    render(S, s, c, k);
    files.push({ name: outputName(S.pattern, s.name, S.w, S.h, k), blob: await toBlob(c) });
  }
  return files;
}
