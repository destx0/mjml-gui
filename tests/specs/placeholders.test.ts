/** @vitest-environment node */
import { inflateSync } from 'zlib';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { SET, fileName, parseName, placeholderPng, placeholderMiddleware, servePlaceholder } = require('../../tools/placeholders');

/** Width, height and RGBA pixels of a PNG made by placeholderPng. */
function decode(png: Buffer) {
  expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  const idat = png.indexOf('IDAT');
  const raw = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
  const pixel = (x: number, y: number) => Array.from(raw.subarray(y * (w * 4 + 1) + 1 + x * 4, y * (w * 4 + 1) + 5 + x * 4));
  return { w, h, rows: raw.length / (w * 4 + 1), pixel };
}

describe('placeholder images (no image host)', () => {
  test('a PNG of the asked size, a blob in the asked color, with a label', () => {
    const img = decode(placeholderPng(600, 300, '3b82f6'));
    expect([img.w, img.h, img.rows]).toEqual([600, 300, 300]);
    // See-through in the corners, filled inside.
    for (const [x, y] of [[0, 0], [599, 0], [0, 299], [599, 299]]) expect(img.pixel(x, y)[3]).toBe(0);
    expect(img.pixel(300, 70)).toEqual([0x3b, 0x82, 0xf6, 255]);
    // The label is drawn in the middle band.
    let ink = 0;
    for (let x = 150; x < 450; x++) for (let y = 125; y < 175; y++) ink += img.pixel(x, y).join() === '59,130,246,255' ? 0 : 1;
    expect(ink).toBeGreaterThan(200);
  });

  test('tiny and huge sizes stay valid; sizes are capped', () => {
    expect(decode(placeholderPng(1, 1)).w).toBe(1);
    expect(decode(placeholderPng(9999, 10)).w).toBe(2000);
  });

  test('names: the build set round-trips; the dev server draws any size', () => {
    for (const spec of SET) expect(parseName(fileName(spec))).toEqual(spec);
    expect(parseName('640x480.png')).toEqual([640, 480, '78c5d6']);
    expect(parseName('723x411')).toEqual([723, 411, '78c5d6']);
    expect(parseName('80.png')).toEqual([80, 80, '78c5d6']);
    expect(parseName('600X300-f00.png')).toEqual([600, 300, 'ff0000']);
    expect(parseName('600%C3%97300.png')).toEqual([600, 300, '78c5d6']);
    expect(parseName('640x480.jpg')).toBeNull();
    expect(parseName('0x10.png')).toBeNull();
    expect(parseName('2001x10.png')).toBeNull();
    const headers: Record<string, string> = {};
    let body: Buffer | null = null;
    const next = vi.fn();
    placeholderMiddleware({ url: '/placeholders/64x32-ef4444.png' }, { setHeader: (k: string, v: string) => (headers[k] = v), end: (b: Buffer) => (body = b) }, next);
    expect(headers['Content-Type']).toBe('image/png');
    expect(decode(body!).w).toBe(64);
    placeholderMiddleware({ url: '/fonts/x.woff2' }, {}, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  test('the server: any size, HEAD without a body, a hint for bad names, other paths untouched', () => {
    const res = () => {
      const r: any = { headers: {} as Record<string, unknown>, body: undefined as Buffer | undefined, statusCode: 0 };
      r.setHeader = (k: string, v: unknown) => (r.headers[k] = v);
      r.end = (b?: Buffer) => (r.body = b);
      return r;
    };
    const get = res();
    expect(servePlaceholder({ method: 'GET', url: '/placeholders/1200x630-1f2937.png?v=2' }, get)).toBe(true);
    expect([get.statusCode, decode(get.body).w, decode(get.body).h]).toEqual([200, 1200, 630]);
    const head = res();
    servePlaceholder({ method: 'HEAD', url: '/placeholders/50x50.png' }, head);
    expect([head.statusCode, head.body, head.headers['Content-Length'] > 0]).toEqual([200, undefined, true]);
    const bad = res();
    servePlaceholder({ method: 'GET', url: '/placeholders/huge-9999x9999.png' }, bad);
    expect(bad.statusCode).toBe(404);
    expect(servePlaceholder({ method: 'GET', url: '/fonts/x.woff2' }, res())).toBe(false);
    expect(servePlaceholder({ method: 'POST', url: '/placeholders/50.png' }, res())).toBe(false);
  });
});
