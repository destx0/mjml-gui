/**
 * Placeholder images, drawn here instead of fetched from placehold.co:
 * a flat box with an image glyph and its size (`600×300`) in a pixel font.
 * PNG, because Gmail and Outlook don't show SVG, written with Node's zlib
 * only (no image library).
 *
 * Any size, like placehold.co: `/placeholders/600x300.png`,
 * `/placeholders/600x300-3b82f6.png`, `/placeholders/80.png` (square). The
 * hosted app (`mahmail-serve`) and the dev server draw them on request;
 * `npm run build:app` also writes a fixed set to `dist-app/placeholders/`
 * for static hosting without either server.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/** The images the build ships (the editor's default assets use them). */
const SET = [
  [80, 80, '3b82f6'],
  [80, 80, '10b981'],
  [80, 80, 'f59e0b'],
  [80, 80, 'ef4444'],
  [350, 250, '78c5d6'],
  [600, 300, '78c5d6'],
  [600, 200, '8ba4f9'],
  [300, 200, 'f4a7b9'],
  [120, 120, '10b981'],
  [48, 48, '3b82f6'],
];

/** 5×7 pixel glyphs: digits and the times sign. */
const GLYPHS = {
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '×': ['00000', '10001', '01010', '00100', '01010', '10001', '00000'],
};

const hex = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/** Readable label color for a box color: white on dark/saturated, near-black on light. */
function inkFor(bg) {
  const [r, g, b] = bg.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.45 ? [32, 38, 46] : [255, 255, 255];
}

/** Raw RGB pixels of a placeholder. */
function draw(w, h, bgHex) {
  const bg = hex(bgHex);
  const ink = inkFor(bg);
  const soft = mix(bg, ink, 0.35);
  const px = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) bg.forEach((v, k) => (px[i * 3 + k] = v));
  const set = (x, y, c) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const o = (y * w + x) * 3;
    px[o] = c[0];
    px[o + 1] = c[1];
    px[o + 2] = c[2];
  };

  const label = `${w}×${h}`;
  const short = Math.min(w, h);
  // Label: integer pixel scale, about an eighth of the height, always fits the width.
  const cols = label.length * 6 - 1;
  const scale = Math.max(1, Math.min(Math.floor((w * 0.7) / cols), Math.floor(h / 8 / 7)));
  const textH = 7 * scale;
  const showText = w >= cols && h >= 7 + 4;
  // Glyph: a framed picture (sun, two hills) above the label when there is room.
  const icon = Math.round(Math.min(short * 0.42, Math.max(12, h - textH * 2.6)));
  const showIcon = icon >= 12 && h >= icon + (showText ? textH * 2 : 0) + 8;
  const gap = Math.max(3, Math.round(scale * 2.5));
  const total = (showIcon ? icon : 0) + (showIcon && showText ? gap : 0) + (showText ? textH : 0);
  let y0 = Math.round((h - total) / 2);

  if (showIcon) {
    const x0 = Math.round((w - icon) / 2);
    const iw = icon;
    const ih = Math.round(icon * 0.78);
    const top = y0 + Math.round((icon - ih) / 2);
    const t = Math.max(1, Math.round(icon / 14));
    for (let y = 0; y < ih; y++)
      for (let x = 0; x < iw; x++) {
        const edge = x < t || y < t || x >= iw - t || y >= ih - t;
        // Hills: two triangles on the bottom edge.
        const fx = x / iw;
        const fy = 1 - y / ih;
        const hill = fy < 0.62 - Math.abs(fx - 0.36) * 1.3 || fy < 0.44 - Math.abs(fx - 0.72) * 1.1;
        const sx = x - iw * 0.72;
        const sy = y - ih * 0.3;
        const sun = sx * sx + sy * sy < (iw * 0.1) ** 2;
        if (edge || hill || sun) set(x0 + x, top + y, soft);
      }
    y0 += icon + (showText ? gap : 0);
  }

  if (showText) {
    let x = Math.round((w - cols * scale) / 2);
    for (const ch of label) {
      const g = GLYPHS[ch];
      for (let gy = 0; gy < 7; gy++)
        for (let gx = 0; gx < 5; gx++)
          if (g[gy][gx] === '1') for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) set(x + gx * scale + dx, y0 + gy * scale + dy, ink);
      x += 6 * scale;
    }
  }
  return px;
}

/** CRC-32 of PNG chunks: zlib's own (Node 20.15+, 22.2+), else a table (older Node, e.g. an office PC's). */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 =
  typeof zlib.crc32 === 'function'
    ? (buf) => zlib.crc32(buf)
    : (buf) => {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
      };

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

/** PNG bytes of a `w`×`h` placeholder in `bg` (`rrggbb`). */
function placeholderPng(w, h, bg = '78c5d6') {
  w = Math.max(1, Math.min(MAX_SIDE, Math.round(w)));
  h = Math.max(1, Math.min(MAX_SIDE, Math.round(h)));
  const px = draw(w, h, bg);
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) px.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    // Flat boxes compress to almost nothing at any level; 6 draws big ones several times faster than 9.
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Largest side drawn on request (a 2000×2000 PNG is drawn in well under a second). */
const MAX_SIDE = 2000;

/**
 * `600x300-3b82f6.png` → [600, 300, '3b82f6'], or null. Also `600x300`,
 * `600X300.png`, `80.png` (square) and a 3-digit color (`-f00`).
 */
function parseName(name) {
  const m = /^(\d{1,4})(?:[x×](\d{1,4}))?(?:-([0-9a-f]{6}|[0-9a-f]{3}))?(?:\.png)?$/i.exec(decodeURIComponent(name));
  if (!m) return null;
  const w = Number(m[1]);
  const h = m[2] === undefined ? w : Number(m[2]);
  if (!w || !h || w > MAX_SIDE || h > MAX_SIDE) return null;
  const c = (m[3] || '78c5d6').toLowerCase();
  return [w, h, c.length === 3 ? c.replace(/./g, (d) => d + d) : c];
}

const fileName = ([w, h, bg]) => `${w}x${h}-${bg}.png`;

/** Write the build set into `dir`. */
function writePlaceholders(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const spec of SET) fs.writeFileSync(path.join(dir, fileName(spec)), placeholderPng(...spec));
}

/** Recently drawn images (a page often repeats a size). */
const recent = new Map();
function cachedPng(spec) {
  const key = fileName(spec);
  let png = recent.get(key);
  if (png) recent.delete(key);
  else png = placeholderPng(...spec);
  recent.set(key, png);
  if (recent.size > 200) recent.delete(recent.keys().next().value);
  return png;
}

/**
 * Serves `/placeholders/<w>x<h>[-rrggbb][.png]`, any size up to 2000px, for
 * the dev server and `mahmail-serve`. Returns true when it answered.
 */
function servePlaceholder(req, res) {
  const m = /^\/placeholders\/([^/?#]+)/.exec(req.url || '');
  if (!m || (req.method && req.method !== 'GET' && req.method !== 'HEAD')) return false;
  let spec = null;
  try {
    spec = parseName(m[1]);
  } catch {
    // malformed escape
  }
  if (!spec) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(`Not a placeholder: use /placeholders/<width>x<height>[-rrggbb].png, sides 1–${MAX_SIDE}`);
    return true;
  }
  const png = cachedPng(spec);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Length', png.length);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(req.method === 'HEAD' ? undefined : png);
  return true;
}

/** Dev server (Express-style) middleware around `servePlaceholder`. */
function placeholderMiddleware(req, res, next) {
  if (!servePlaceholder(req, res)) next();
}

module.exports = { SET, MAX_SIDE, placeholderPng, parseName, fileName, writePlaceholders, servePlaceholder, placeholderMiddleware };

if (require.main === module) {
  const dir = process.argv[2] || path.resolve(__dirname, '..', 'dist-app', 'placeholders');
  writePlaceholders(dir);
  console.log(`wrote ${SET.length} placeholders to ${dir}`);
}
