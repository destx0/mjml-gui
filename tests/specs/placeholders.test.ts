/** @jest-environment node */
import { inflateSync } from 'zlib';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { SET, fileName, parseName, placeholderPng, placeholderMiddleware } = require('../../tools/placeholders');

/** Width, height and RGB rows of a PNG made by placeholderPng. */
function decode(png: Buffer) {
  expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const idat = png.indexOf('IDAT');
  const raw = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
  const pixel = (x: number, y: number) => Array.from(raw.subarray(y * (w * 3 + 1) + 1 + x * 3, y * (w * 3 + 1) + 4 + x * 3));
  return { w, h, rows: raw.length / (w * 3 + 1), pixel };
}

describe('placeholder images (no image host)', () => {
  test('a PNG of the asked size, in the asked color, with a label', () => {
    const img = decode(placeholderPng(600, 300, '3b82f6'));
    expect([img.w, img.h, img.rows]).toEqual([600, 300, 300]);
    expect(img.pixel(0, 0)).toEqual([0x3b, 0x82, 0xf6]);
    // Something is drawn in the middle band (glyph and label).
    let ink = 0;
    for (let x = 0; x < 600; x += 2) for (let y = 60; y < 240; y += 2) ink += img.pixel(x, y).join() === '59,130,246' ? 0 : 1;
    expect(ink).toBeGreaterThan(200);
  });

  test('tiny and huge sizes stay valid; sizes are capped', () => {
    expect(decode(placeholderPng(1, 1)).w).toBe(1);
    expect(decode(placeholderPng(9999, 10)).w).toBe(2000);
  });

  test('names: the build set round-trips; the dev server draws any size', () => {
    for (const spec of SET) expect(parseName(fileName(spec))).toEqual(spec);
    expect(parseName('640x480.png')).toEqual([640, 480, '78c5d6']);
    expect(parseName('640x480.jpg')).toBeNull();
    const headers: Record<string, string> = {};
    let body: Buffer | null = null;
    const next = jest.fn();
    placeholderMiddleware({ url: '/placeholders/64x32-ef4444.png' }, { setHeader: (k: string, v: string) => (headers[k] = v), end: (b: Buffer) => (body = b) }, next);
    expect(headers['Content-Type']).toBe('image/png');
    expect(decode(body!).w).toBe(64);
    placeholderMiddleware({ url: '/fonts/x.woff2' }, {}, next);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
