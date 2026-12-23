/**
 * Placeholder images, drawn here instead of fetched from placehold.co:
 * a blob with a loose drawn outline and its size (`600×300`) in a pixel font,
 * see-through around it, like the canvas's own (src/placeholder.ts).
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

/** Readable label color for a blob color: white on dark/saturated, near-black on light. */
function inkFor(bg) {
  const [r, g, b] = bg.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.45 ? [32, 38, 46] : [255, 255, 255];
}

/** FNV-1a with a finalizer: the shape of a size and color is always the same. */
function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A closed, gently waving outline that fills the `w`×`h` box less `inset`. */
function blobPoints(seed, w, h, inset) {
  const n = hash(seed);
  const phase2 = ((n & 0xffff) / 0x10000) * Math.PI * 2;
  const phase3 = ((n >>> 16) / 0x10000) * Math.PI * 2;
  const pts = [];
  for (let i = 0; i < 180; i++) {
    const t = (i / 180) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const r =
      (Math.abs(c) ** 2.7 + Math.abs(s) ** 2.7) ** (-1 / 2.7) * (1 + 0.05 * Math.sin(2 * t + phase2)) * (1 + 0.09 * Math.sin(3 * t + phase3));
    pts.push([r * c, r * s]);
  }
  const fit = (k, size) => {
    const all = pts.map((p) => p[k]);
    const min = Math.min(...all);
    const scale = (size - 2 * inset) / (Math.max(...all) - min);
    return (v) => inset + (v - min) * scale;
  };
  const x = fit(0, w);
  const y = fit(1, h);
  return pts.map((p) => [x(p[0]), y(p[1])]);
}

/** The outline moved outwards by `d` (inwards when negative). */
const offset = (pts, d) =>
  pts.map((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [p[0] + (dy / len) * d, p[1] - (dx / len) * d];
  });

/** Where the outline crosses the height `y`, left to right. */
function crossings(pts, y) {
  const xs = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
  }
  return xs.sort((p, q) => p - q);
}

/** How much of each pixel of row `y` the outline covers (0–1), into `row`: smooth edges. */
const SUB = 4;
function coverRow(pts, y, w, row) {
  row.fill(0);
  for (let s = 0; s < SUB; s++) {
    const xs = crossings(pts, y + (s + 0.5) / SUB);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.max(0, xs[i]);
      const to = Math.min(w, xs[i + 1]);
      for (let x = Math.floor(from); x < to; x++) row[x] += (Math.min(to, x + 1) - Math.max(from, x)) / SUB;
    }
  }
}

/** Raw RGBA pixels of a placeholder. */
function draw(w, h, bgHex) {
  const bg = hex(bgHex);
  const ink = inkFor(bg);
  const edge = mix(bg, [0, 0, 0], 0.4);
  const px = Buffer.alloc(w * h * 4);

  const seed = `${w}x${h}-${bgHex}`;
  const line = Math.min(1.5, Math.min(w, h) / 16);
  const blob = blobPoints(seed, w, h, line);
  const drawn = blobPoints(`${seed}~line`, w, h, line);
  const outer = offset(drawn, line / 2);
  const inner = offset(drawn, -line / 2);
  const fill = new Float64Array(w);
  const out = new Float64Array(w);
  const inn = new Float64Array(w);
  for (let y = 0; y < h; y++) {
    coverRow(blob, y, w, fill);
    coverRow(outer, y, w, out);
    coverRow(inner, y, w, inn);
    for (let x = 0; x < w; x++) {
      const stroke = Math.max(0, Math.min(1, out[x] - inn[x]));
      const under = Math.min(1, fill[x]) * (1 - stroke);
      const alpha = stroke + under;
      if (alpha <= 0) continue;
      const o = (y * w + x) * 4;
      for (let k = 0; k < 3; k++) px[o + k] = Math.round((edge[k] * stroke + bg[k] * under) / alpha);
      px[o + 3] = Math.round(alpha * 255);
    }
  }

  // Label: the largest whole pixel scale that stays inside the blob, up to about an eighth of the height.
  const label = `${w}×${h}`;
  const cols = label.length * 6 - 1;
  for (let scale = Math.max(1, Math.floor(h / 8 / 7)); scale >= 1; scale--) {
    const top = Math.round((h - 7 * scale) / 2);
    const rows = [top, h / 2, top + 7 * scale].map((y) => crossings(blob, y));
    if (rows.some((xs) => xs.length < 2)) continue;
    const left = Math.max(...rows.map((xs) => xs[0]));
    const right = Math.min(...rows.map((xs) => xs[xs.length - 1]));
    if (cols * scale > (right - left) * 0.85) continue;
    let x = Math.round((left + right - cols * scale) / 2);
    for (const ch of label) {
      for (let gy = 0; gy < 7 * scale; gy++)
        for (let gx = 0; gx < 5 * scale; gx++) {
          if (GLYPHS[ch][Math.floor(gy / scale)][Math.floor(gx / scale)] !== '1') continue;
          const o = ((top + gy) * w + x + gx) * 4;
          ink.forEach((v, k) => (px[o + k] = v));
          px[o + 3] = 255;
        }
      x += 6 * scale;
    }
    break;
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
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    // Flat shapes compress to almost nothing at any level; 6 draws big ones several times faster than 9.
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
