/**
 * Every image a real render needs, packed into the request as `cid:` parts.
 *
 * Word and Outlook run on the Windows worker, which can't reach this app: not
 * its `/placeholders/…`, not a project's `assets/…` (blob: URLs in this tab),
 * not the canvas's SVG placeholders. So what the canvas shows goes along:
 *
 * - same-origin, relative, `blob:` and localhost images are fetched here;
 * - SVG (the canvas's `cid:` placeholders, `data:image/svg+xml`) is drawn to
 *   PNG here, because Word and Outlook don't show SVG;
 * - `data:` raster images become parts (smaller request, no re-encoding);
 * - other `http(s)` images stay as they are: the worker downloads them.
 *
 * For a render that goes through the app's own server (`byPath`), pictures in
 * a folder it has open are only named: it reads them itself.
 *
 * `cid:` references with no file get the canvas's own labelled placeholder
 * (`cidPlaceholder`), drawn to PNG at the image's size.
 */
import { diskRef } from '../core/daemon';
import { type InlinePart, partOf } from '../exportImages';
import { cidPlaceholder } from '../placeholder';
import { pref } from '../settings/preferences';

/** Image references: `src`/`background` attributes (quoted or not) and CSS `url()`. */
const ATTR_RE = /(\s(?:src|background)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
const CSS_RE = /url\(\s*(&quot;|['"]?)([^'")\n]*?)\1\s*\)/gi;
const IMG_RE = /<img\b[^>]*>/gi;

const decodeEntities = (s: string) => s.replace(/&amp;|&#38;|&#x26;/gi, '&').trim();

/** Raster bytes of an image this tab can read, by URL (blob:, data:, same origin); small LRU. */
const bytesCache = new Map<string, { bytes: Uint8Array; type: string }>();
const BYTES_MAX = 120;
function remember(url: string, v: { bytes: Uint8Array; type: string }) {
  bytesCache.delete(url);
  bytesCache.set(url, v);
  if (bytesCache.size > BYTES_MAX) bytesCache.delete(bytesCache.keys().next().value as string);
  return v;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });

/** A canvas 2D context, or null where there is none (tests, workers). */
function canvas2d(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  try {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    return ctx ? { canvas, ctx } : null;
  } catch {
    return null;
  }
}

const svgSize = (svg: string): { width: number; height: number } => {
  const num = (name: string) => {
    const m = new RegExp(`<svg\\b[^>]*\\s${name}=["']?(\\d+(?:\\.\\d+)?)`, 'i').exec(svg);
    return m ? Math.round(Number(m[1])) : 0;
  };
  return { width: num('width'), height: num('height') };
};

/** An SVG (as a URL the page can load) drawn to PNG at its own size, or at `width` × `height`. */
export async function svgToPng(url: string, width = 0, height = 0): Promise<Uint8Array | null> {
  if (typeof Image !== 'function') return null;
  // Check for a canvas before loading anything (no canvas: nothing to draw on).
  if (!canvas2d(1, 1)) return null;
  try {
    const img = new Image();
    img.decoding = 'async';
    const loaded = new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('The SVG did not load'));
    });
    img.src = url;
    await withTimeout(loaded, 4000);
    const w = Math.max(1, Math.min(2000, Math.round(width || img.naturalWidth || 600)));
    const h = Math.max(1, Math.min(2000, Math.round(height || img.naturalHeight || Math.round(w / 2))));
    const c = canvas2d(w, h);
    if (!c) return null;
    c.ctx.drawImage(img, 0, 0, w, h);
    const blob = await withTimeout(new Promise<Blob | null>((resolve) => c.canvas.toBlob(resolve, 'image/png')), 4000);
    if (!blob) return null;
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return null;
  }
}

const isSvgType = (t: string) => /^image\/svg\+xml/i.test(t);

/** Whether this tab can read `url` itself (the worker couldn't). */
export function isLocalImage(url: string, base = globalThis.location?.href || 'http://localhost/'): boolean {
  if (/^(?:data|blob):/i.test(url)) return true;
  if (/^cid:/i.test(url) || /^(?:mailto|tel|javascript|about):/i.test(url)) return false;
  let u: URL;
  try {
    u = new URL(url, base);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol)) return false;
  const here = (() => {
    try {
      return new URL(base).origin;
    } catch {
      return '';
    }
  })();
  return (
    u.origin === here ||
    /^(?:localhost|127\.0\.0\.1|\[::1\])$/i.test(u.hostname) ||
    !/^(?:[a-z][\w+.-]*:)?\/\//i.test(url)
  );
}

/** The image at `url` as PNG/JPEG/GIF/… bytes (SVG drawn to PNG), or null. */
async function readImage(
  url: string,
  width: number,
  height: number,
): Promise<{ bytes: Uint8Array; type: string } | null> {
  const key = `${width}x${height}|${url}`;
  const hit = bytesCache.get(key);
  if (hit) return remember(key, hit);
  try {
    if (/^data:/i.test(url)) {
      const m = /^data:([\w/+.-]+)((?:;[^,;]*)*?)(;base64)?,(.*)$/is.exec(url);
      if (!m) return null;
      const type = m[1].toLowerCase();
      if (isSvgType(type)) {
        const svg = m[3] ? new TextDecoder().decode(fromBase64(m[4])) : decodeURIComponent(m[4]);
        const size = svgSize(svg);
        const png = await svgToPng(url, width || size.width, height || size.height);
        return png ? remember(key, { bytes: png, type: 'image/png' }) : null;
      }
      if (!/^image\//.test(type) || !m[3]) return null;
      return remember(key, { bytes: fromBase64(m[4]), type });
    }
    if (typeof fetch !== 'function') return null;
    const res = await withTimeout(fetch(url), 8000);
    if (!res.ok) return null;
    const blob = await res.blob();
    const type = (blob.type || res.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (isSvgType(type) || /\.svg(?:$|[?#])/i.test(url)) {
      const text = await blob.text();
      const size = svgSize(text);
      const png = await svgToPng(
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`,
        width || size.width,
        height || size.height,
      );
      return png ? remember(key, { bytes: png, type: 'image/png' }) : null;
    }
    // A page answered instead (the app's own, for a path that isn't there): not a picture.
    if (/^text\/html/.test(type)) return null;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return remember(key, { bytes, type: /^image\//.test(type) ? type : sniff(bytes) });
  } catch {
    return null;
  }
}

function sniff(d: Uint8Array): string {
  if (d[0] === 0x89 && d[1] === 0x50) return 'image/png';
  if (d[0] === 0xff && d[1] === 0xd8) return 'image/jpeg';
  if (d[0] === 0x47 && d[1] === 0x49 && d[2] === 0x46) return 'image/gif';
  if (d[0] === 0x52 && d[1] === 0x49 && d[8] === 0x57 && d[9] === 0x45) return 'image/webp';
  return 'image/png';
}

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
};

/** Width and height an `<img>` asks for, by its `src` (attributes only; `100%` and `auto` don't count). */
function imgSizes(html: string): Map<string, { width: number; height: number }> {
  const out = new Map<string, { width: number; height: number }>();
  html.replace(IMG_RE, (tag) => {
    const src = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i.exec(tag);
    if (!src) return tag;
    const value = decodeEntities(src[1] ?? src[2] ?? src[3] ?? '');
    const num = (name: string) => {
      const m = new RegExp(`\\s${name}\\s*=\\s*["']?(\\d{1,4})(?:px)?(?=["'\\s>/])`, 'i').exec(tag);
      return m ? Number(m[1]) : 0;
    };
    if (!out.has(value)) out.set(value, { width: num('width'), height: num('height') });
    return tag;
  });
  return out;
}

/**
 * The size a `cid:` placeholder takes (as `cidPlaceholder` draws it on the
 * canvas): the `<img>`'s own width and height; a missing height is 3:2 (a
 * small icon stays square); no size at all is 600×300.
 */
export function placeholderSize(width?: number, height?: number): { width: number; height: number } {
  const w = Math.max(16, Math.min(2000, Math.round(width || 600)));
  const h = Math.max(16, Math.min(2000, Math.round(height || (width ? (w <= 96 ? w : (w * 2) / 3) : 300))));
  return { width: w, height: h };
}

/** PNG bytes of the canvas's placeholder for `cid:name` (null where nothing can draw it). */
const placeholderCache = new Map<string, Uint8Array>();
export async function cidPlaceholderPng(name: string, width?: number, height?: number): Promise<Uint8Array | null> {
  const size = placeholderSize(width, height);
  const style = pref('placeholderStyle');
  const key = `${style}|${name}|${width || 0}x${height || 0}`;
  const hit = placeholderCache.get(key);
  if (hit) return hit;
  let png = await svgToPng(cidPlaceholder(`cid:${name}`, width, height, style), size.width, size.height);
  if (!png && typeof fetch === 'function') {
    // No canvas here: the app's own placeholder of that size (served by serve.js / the dev server).
    try {
      const res = await withTimeout(fetch(`/placeholders/${size.width}x${size.height}.png`), 5000);
      if (res.ok && /^image\/png/i.test(res.headers.get('Content-Type') || 'image/png'))
        png = new Uint8Array(await res.arrayBuffer());
    } catch {
      png = null;
    }
  }
  if (png) {
    placeholderCache.set(key, png);
    if (placeholderCache.size > 200) placeholderCache.delete(placeholderCache.keys().next().value as string);
  }
  return png;
}

/** `cid:` references in `html` with no part in `have` (lowercased names), with their `<img>` size. */
export function missingCidRefs(
  html: string,
  have: Set<string>,
): Array<{ cid: string; width?: number; height?: number }> {
  const sizes = imgSizes(html);
  const out = new Map<string, { cid: string; width?: number; height?: number }>();
  const add = (raw: string) => {
    const url = decodeEntities(raw);
    if (!/^cid:/i.test(url)) return;
    const cid = url.slice(4);
    if (!cid || have.has(cid.toLowerCase()) || out.has(cid.toLowerCase())) return;
    const s = sizes.get(url);
    out.set(cid.toLowerCase(), { cid, width: s?.width || undefined, height: s?.height || undefined });
  };
  html.replace(ATTR_RE, (m, _a, dq, sq, bare) => (add(dq ?? sq ?? bare ?? ''), m));
  html.replace(CSS_RE, (m, _q, url) => (add(url), m));
  return Array.from(out.values());
}

/**
 * `html` with every image this tab can read turned into a `cid:` part, and
 * placeholders for `cid:` references that have none (`inline` already sent).
 */
export async function packImages(
  html: string,
  inline: InlinePart[] = [],
  { base, byPath = false }: { base?: string; byPath?: boolean } = {},
): Promise<{ html: string; inline: InlinePart[] }> {
  const sizes = imgSizes(html);
  const refs = new Map<string, { url: string; width: number; height: number }>();
  const note = (raw: string) => {
    const url = decodeEntities(raw);
    if (!url || refs.has(raw) || !isLocalImage(url, base)) return;
    const s = sizes.get(url);
    refs.set(raw, { url, width: s?.width || 0, height: s?.height || 0 });
  };
  html.replace(ATTR_RE, (m, _a, dq, sq, bare) => (note(dq ?? sq ?? bare ?? ''), m));
  html.replace(CSS_RE, (m, _q, url) => (note(url), m));

  const parts = [...inline];
  const taken = new Set(parts.map((p) => p.cid.toLowerCase()));
  const freeCid = () => {
    let n = parts.length + 1;
    while (taken.has(`mah-img-${n}@mahmail`)) n++;
    const cid = `mah-img-${n}@mahmail`;
    taken.add(cid);
    return cid;
  };
  const byUrl = new Map<string, Promise<string | null>>();
  const cidFor = (url: string, width: number, height: number): Promise<string | null> => {
    // SVG is drawn here, whoever has the file.
    const file = byPath && !/\.svg(?:$|[?#&])/i.test(url) ? diskRef(url) : null;
    const key = file ? url : `${width}x${height}|${url}`;
    let p = byUrl.get(key);
    if (!p && file) {
      const part = partOf(freeCid(), file);
      parts.push(part);
      byUrl.set(key, (p = Promise.resolve(part.cid)));
    }
    if (!p) {
      p = readImage(url, width, height).then((img) => {
        if (!img) return null;
        const cid = freeCid();
        parts.push({
          cid,
          filename: `${cid.split('@')[0]}.${EXT[img.type] || 'png'}`,
          contentType: img.type,
          data: toBase64(img.bytes),
        });
        return cid;
      });
      byUrl.set(key, p);
    }
    return p;
  };
  const done = new Map<string, string>();
  await Promise.all(
    Array.from(refs.entries()).map(async ([raw, r]) => {
      const cid = await cidFor(r.url, r.width, r.height);
      if (cid) done.set(raw, `cid:${cid}`);
    }),
  );
  let out = html;
  if (done.size) {
    out = out
      .replace(ATTR_RE, (m, a: string, dq: string | undefined, sq: string | undefined, bare: string | undefined) => {
        const v = done.get(dq ?? sq ?? bare ?? '');
        if (!v) return m;
        const quote = sq !== undefined ? "'" : '"';
        return `${a}${quote}${v}${quote}`;
      })
      .replace(CSS_RE, (m, q: string, url: string) => {
        const v = done.get(url);
        return v ? `url(${q}${v}${q})` : m;
      });
  }

  // `cid:` images with no file: the canvas's labelled placeholder, as PNG.
  const missing = missingCidRefs(out, new Set(parts.map((p) => p.cid.toLowerCase())));
  const drawn = await Promise.all(
    missing.map(async ({ cid, width, height }) => {
      const png = await cidPlaceholderPng(cid, width, height);
      return png
        ? {
            cid,
            filename: `${cid.replace(/[^\w.-]+/g, '_') || 'image'}.png`,
            contentType: 'image/png',
            data: toBase64(png),
          }
        : null;
    }),
  );
  drawn.forEach((p) => p && parts.push(p));
  return { html: out, inline: parts };
}
