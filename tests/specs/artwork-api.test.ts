/**
 * @vitest-environment node
 * The painted artworks' downloads: the files, a portable copy's way through the mahMail server, nothing else.
 */
import * as fs from 'fs';
import * as path from 'path';
import { PAINTED_ARTS } from '../../src/ui/footArt/painted';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { createArtworkApi } = require('../../tools/artwork-api.js');

const DIR = path.resolve(__dirname, '../../artwork');
const NONE = path.join(DIR, 'none');
const webp = Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1');

const ask = (api: any, url: string, method = 'GET') =>
  new Promise<{ status: number; type?: string; body?: Buffer | string } | false>((resolve) => {
    const out = { status: 0, type: '' };
    const res = {
      writeHead: (status: number, headers: Record<string, string>) => Object.assign(out, { status, type: headers['Content-Type'] }),
      end: (body?: Buffer | string) => resolve({ ...out, body }),
    };
    if (!api({ url, method }, res)) resolve(false);
  });

test('every picture the app offers is there, as large as it says', async () => {
  const api = createArtworkApi({ fetchRemote: null });
  expect(PAINTED_ARTS).toHaveLength(9);
  for (const a of PAINTED_ARTS) {
    expect(fs.statSync(path.join(DIR, a.file)).size).toBe(a.bytes);
    expect(await ask(api, `/api/artwork/${a.file}`)).toMatchObject({ status: 200, type: 'image/webp' });
  }
  expect(fs.readdirSync(DIR).sort()).toEqual(PAINTED_ARTS.map((a) => a.file).sort());
});

test('only pictures, by their names', async () => {
  const api = createArtworkApi({ fetchRemote: null });
  expect(await ask(api, '/api/update/latest.json')).toBe(false);
  for (const url of ['/api/artwork/', '/api/artwork/../package.json', '/api/artwork/%2e%2e/.env', '/api/artwork/x.webp', '/api/artwork/x.0123abcd.webp']) expect(await ask(api, url)).toMatchObject({ status: 404 });
  expect(await ask(api, `/api/artwork/${PAINTED_ARTS[0].file}`, 'POST')).toMatchObject({ status: 404 });
});

test('a portable copy gets it from the mahMail server, and passes on nothing but a picture', async () => {
  const asked: string[] = [];
  const api = (answer: () => Promise<Buffer>) => createArtworkApi({ dir: NONE, fetchRemote: (name: string) => (asked.push(name), answer()) });
  const url = '/api/artwork/linocut.0123abcd.webp';
  const good = api(async () => webp);
  expect(await ask(good, url)).toMatchObject({ status: 200, body: webp });
  expect(asked).toEqual(['linocut.0123abcd.webp']);
  expect(await ask(api(async () => Buffer.from('<html>Sign in to the proxy</html>')), url)).toMatchObject({ status: 502 });
  expect(await ask(api(() => Promise.reject(new Error('offline'))), url)).toMatchObject({ status: 502 });
});
