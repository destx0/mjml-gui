/**
 * @jest-environment node
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as zlib from 'zlib';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { inlineImages, collectEmails, parseArgs } = require('../../tools/outlook-render-cli.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { zip, crc32 } = require('../../tools/zip.js');

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001', 'hex');

describe('outlook-render CLI', () => {
  let root: string;
  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-olr-'));
    fs.mkdirSync(path.join(root, 'emails'));
    fs.mkdirSync(path.join(root, 'assets'));
    fs.writeFileSync(path.join(root, 'assets', 'logo.png'), PNG);
    fs.writeFileSync(path.join(root, 'assets', 'hero.jpg'), PNG);
    fs.writeFileSync(path.join(root, 'emails', 'a.mah'), '');
    fs.writeFileSync(path.join(root, 'emails', 'b.html'), '');
    fs.writeFileSync(path.join(root, 'emails', 'notes.txt'), '');
  });
  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  test('finds the emails of a project, and single files', () => {
    expect(collectEmails([root]).map((e: any) => e.rel)).toEqual(['emails/a.mah', 'emails/b.html']);
    const one = collectEmails([path.join(root, 'emails', 'b.html')]);
    expect(one).toEqual([{ file: path.join(root, 'emails', 'b.html'), root, rel: 'emails/b.html' }]);
  });

  test('project images travel as parts; a missing cid gets a placeholder', () => {
    const html = '<img src="assets/logo.png"><td background="./assets/hero.jpg"><div style="background:url(assets/logo.png)"></div><img src="cid:hero"><img src="cid:ghost" width="120" height="30"><img src="assets/none.png">';
    const out = inlineImages(html, root);
    expect(out.html).toBe('<img src="cid:logo"><td background="cid:hero"><div style="background:url(cid:logo)"></div><img src="cid:hero"><img src="cid:ghost" width="120" height="30"><img src="assets/none.png">');
    expect(out.inline.map((p: any) => [p.cid, p.contentType])).toEqual([
      ['logo', 'image/png'],
      ['hero', 'image/jpeg'],
      ['ghost', 'image/png'],
    ]);
    expect(Buffer.from(out.inline[0].data, 'base64')).toEqual(PNG);
  });

  test('flags', () => {
    const { targets, o } = parseArgs(['x', '--mode', 'outlook', '--worker', 'http://127.0.0.1:1', '--fresh', '-j', '2']);
    expect(targets).toEqual(['x']);
    expect(o).toMatchObject({ mode: 'outlook', worker: 'http://127.0.0.1:1', fresh: true, concurrency: 2 });
  });
});

describe('zip writer', () => {
  test('entries come back out byte for byte', () => {
    const files = [
      { name: 'w/start.bat', data: Buffer.from('@echo off\r\n') },
      { name: 'w/big.ps1', data: Buffer.alloc(20000, 'a') },
    ];
    const buf = zip(files);
    expect(buf.readUInt32LE(0)).toBe(0x04034b50);
    const end = buf.length - 22;
    expect(buf.readUInt32LE(end)).toBe(0x06054b50);
    expect(buf.readUInt16LE(end + 10)).toBe(2);
    // Walk the local headers and inflate each entry.
    let at = 0;
    for (const f of files) {
      const nameLen = buf.readUInt16LE(at + 26);
      const size = buf.readUInt32LE(at + 18);
      expect(buf.slice(at + 30, at + 30 + nameLen).toString()).toBe(f.name);
      expect(buf.readUInt32LE(at + 14)).toBe(crc32(f.data));
      const data = zlib.inflateRawSync(buf.slice(at + 30 + nameLen, at + 30 + nameLen + size));
      expect(data.equals(f.data)).toBe(true);
      at += 30 + nameLen + size;
    }
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
  });
});
