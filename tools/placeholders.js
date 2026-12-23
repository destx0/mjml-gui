/**
 * Placeholder images, drawn here instead of fetched from placehold.co:
 * a blob with a loose drawn outline and its size (`600×300`) inside,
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

/**
 * Digits and the times sign as outlines, from Liberation Sans Bold (SIL OFL
 * 1.1): width, then each contour's x,y points, in thousandths of the font
 * size with y going up. Drawn with smooth edges, no font needed.
 */
const GLYPHS = {
  0: [556, '515,344,508,237,489,149,455,80,409,30,349,0,276,-10,145,30,66,148,40,344,42,422,51,489,65,546,86,593,111,632,143,661,181,682,227,694,280,698,354,688,413,659,458,610,490,541,509,453,515,344 377,344,376,403,373,452,368,492,361,524,351,549,338,568,323,581,303,588,279,591,253,588,232,581,216,568,203,549,193,524,186,492,181,452,178,403,177,344,178,286,181,237,186,197,194,165,204,140,217,121,232,108,253,101,277,98,301,101,321,109,337,122,350,142,360,167,368,200,373,239,376,288,377,344'],
  1: [556, '63,0,63,102,233,102,233,571,68,468,68,576,241,688,371,688,371,102,528,102,528,0'],
  2: [556, '35,0,35,95,55,134,81,173,111,210,147,248,189,287,236,328,279,364,313,397,337,424,353,450,363,474,366,499,356,549,326,579,276,589,249,586,227,578,209,565,195,547,185,523,179,494,41,502,54,561,78,609,112,648,157,676,211,693,275,698,343,693,400,676,446,647,479,609,499,562,505,505,503,474,497,445,486,417,472,392,456,368,438,345,417,324,395,303,371,284,347,265,324,246,301,228,279,209,258,191,239,172,221,153,207,134,197,113,516,113,516,0'],
  3: [556, '520,191,513,131,492,82,457,42,408,12,348,-5,276,-11,207,-6,148,11,100,40,62,79,36,128,23,187,163,199,181,144,219,111,275,100,306,103,331,111,352,125,367,144,376,169,379,199,376,227,365,251,346,270,320,283,288,291,248,294,200,294,200,405,245,405,281,407,310,416,333,429,350,447,360,470,363,498,361,524,353,547,340,565,321,578,298,586,271,589,244,586,221,578,202,565,187,548,177,525,172,499,35,509,48,564,72,610,108,648,155,676,210,693,273,698,340,693,396,677,442,650,475,613,496,568,502,515,498,475,486,439,465,409,436,385,399,366,355,354,355,352,404,342,445,325,477,300,501,269,515,233,520,191'],
  4: [556, '459,140,459,0,328,0,328,140,15,140,15,243,306,688,459,688,459,242,551,242,551,140 328,467,328,485,329,504,330,524,331,542,332,556,333,564,322,543,306,517,287,485,127,242,328,242'],
  5: [556, '528,229,521,161,498,103,460,55,409,19,347,-3,273,-10,209,-5,154,11,108,37,71,73,46,118,31,172,168,183,177,156,190,135,206,119,226,108,249,101,275,99,307,103,334,114,357,132,374,157,384,188,387,226,384,260,374,289,358,313,337,331,310,342,278,345,242,340,211,325,185,301,51,301,75,688,488,688,488,586,199,586,188,412,224,437,265,451,312,456,374,449,426,429,469,395,502,349,522,294,528,229'],
  6: [556, '520,225,513,157,493,100,458,53,412,18,356,-3,289,-10,214,0,152,28,102,75,66,141,44,226,37,328,44,441,66,533,103,605,153,657,216,688,292,698,346,694,392,681,430,660,460,629,484,589,501,540,372,522,355,560,327,582,289,590,255,584,226,565,202,535,185,492,174,436,171,367,187,390,208,408,232,423,259,434,289,441,320,443,378,436,426,417,466,384,496,341,514,287,520,225 382,221,379,257,370,287,355,311,335,328,310,338,281,342,252,339,228,329,208,313,193,291,184,266,181,236,184,198,193,165,209,136,230,115,255,102,284,97,313,101,337,112,356,130,371,155,379,185,382,221'],
  7: [556, '512,579,482,531,453,483,425,437,398,391,374,345,353,299,333,252,317,204,304,156,294,106,288,54,286,0,143,0,146,57,153,112,166,166,183,220,204,275,230,330,266,394,318,476,385,575,43,575,43,688,512,688'],
  8: [556, '525,194,518,134,497,84,461,44,413,14,352,-4,279,-10,206,-4,145,14,96,43,60,84,39,134,32,193,36,235,49,272,70,304,98,330,132,349,172,360,172,362,137,373,107,392,82,417,63,447,52,480,48,516,54,568,74,613,108,649,153,677,209,693,277,698,346,693,403,677,448,651,482,614,502,569,508,515,505,479,493,446,474,417,449,392,419,374,383,363,383,361,424,350,459,332,488,306,509,274,521,237,525,194 367,508,365,537,357,561,345,579,327,592,305,600,277,602,227,592,198,560,188,508,198,453,228,420,278,409,305,412,328,419,345,432,357,451,365,476,367,508 383,205,371,265,336,301,276,313,245,310,220,300,199,285,185,263,176,236,173,203,176,166,185,137,199,115,220,99,247,90,280,87,312,90,338,99,358,115,372,137,381,167,383,205'],
  9: [556, '519,355,512,243,489,152,452,81,401,31,338,0,262,-10,206,-5,159,7,120,29,89,60,65,101,47,152,176,170,194,130,223,106,264,98,299,104,329,123,352,153,370,196,380,251,384,317,369,294,349,275,323,260,295,248,264,241,232,239,176,246,128,266,88,301,58,347,41,402,35,468,42,535,63,591,97,637,145,671,204,691,275,698,350,689,412,660,459,613,492,546,512,460,519,355 374,451,371,491,362,525,346,553,325,574,300,587,271,591,243,587,220,576,200,558,185,533,177,503,174,467,177,431,185,401,200,375,219,356,243,345,272,341,300,344,324,354,345,371,361,393,371,420,374,451'],
  '×': [584, '42,159,216,334,44,506,121,582,293,411,465,583,542,506,370,333,542,162,465,84,293,257,119,82'],
};
const DIGIT_HEIGHT = 0.688;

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

/** Where the outlines cross the height `y`, left to right. */
function crossings(shapes, y) {
  const xs = [];
  for (const pts of shapes) for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (a[1] <= y !== b[1] <= y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
  }
  return xs.sort((p, q) => p - q);
}

/** How much of each pixel of row `y` the outlines cover (0–1), into `row`: smooth edges. */
const SUB = 4;
function coverRow(shapes, y, w, row) {
  row.fill(0);
  for (let s = 0; s < SUB; s++) {
    const xs = crossings(shapes, y + (s + 0.5) / SUB);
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
    coverRow([blob], y, w, fill);
    coverRow([outer], y, w, out);
    coverRow([inner], y, w, inn);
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

  // Label: as big as fits inside the blob, up to 40px; none when even 8px doesn't fit.
  const label = Array.from(`${w}×${h}`);
  const ems = label.reduce((sum, ch) => sum + GLYPHS[ch][0], 0) / 1000;
  for (let size = Math.min(40, Math.floor(h * 0.3)); size >= 8; size--) {
    const tall = size * DIGIT_HEIGHT;
    const top = Math.round((h - tall) / 2);
    const rows = [top, h / 2, top + tall].map((y) => crossings([blob], y));
    if (rows.some((xs) => xs.length < 2)) continue;
    const left = Math.max(...rows.map((xs) => xs[0]));
    const right = Math.min(...rows.map((xs) => xs[xs.length - 1]));
    if (ems * size > (right - left) * 0.85) continue;
    let x = (left + right - ems * size) / 2;
    const shapes = [];
    for (const ch of label) {
      const [width, outline] = GLYPHS[ch];
      for (const contour of outline.split(' ')) {
        const n = contour.split(',').map(Number);
        const pts = [];
        for (let i = 0; i < n.length; i += 2) pts.push([x + (n[i] * size) / 1000, top + tall - (n[i + 1] * size) / 1000]);
        shapes.push(pts);
      }
      x += (width * size) / 1000;
    }
    for (let y = Math.max(0, top - 1); y < Math.min(h, top + tall + 2); y++) {
      coverRow(shapes, y, w, fill);
      for (let i = 0; i < w; i++) {
        const a = Math.min(1, fill[i]);
        if (!a) continue;
        const o = (y * w + i) * 4;
        for (let k = 0; k < 3; k++) px[o + k] = Math.round(px[o + k] * (1 - a) + ink[k] * a);
        px[o + 3] = Math.max(px[o + 3], Math.round(a * 255));
      }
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
