// @vitest-environment node
/** The app's folder code over the real daemon: the same calls as over the browser's own folders. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { daemonFetch, findDaemon, onDaemonNews, pageId, sendNews, setDaemon } from '../../src/core/daemon';
import { indexImages, inlineParts } from '../../src/htmlTools/imageLibrary';
import { readFolderFile, scanFolder, scanFolderImages, writeFolderFile } from '../../src/htmlTools/folderSync';
import { createEmailInFolder, diskTimes, loadEmailDataFromFolder, writeEmailXmlToFolder } from '../../src/htmlTools/studioFolder';
import { DaemonDir, onFolderChange, openDaemonFolder, revive } from '../../src/workspace/daemonFs';
import * as fsa from '../../src/workspace/fsa';
import { type TestDaemon, startTestDaemon } from '../helpers/daemon';
import { memRoot } from '../helpers/memoryFsa';

let d: TestDaemon;
let root: FileSystemDirectoryHandle;
const realFetch = globalThis.fetch;
const asPage = () => {
  globalThis.fetch = ((url: string, init?: RequestInit) => realFetch(String(url).startsWith('/') ? d.url + url : url, init)) as typeof fetch;
  vi.stubGlobal('location', { hostname: 'localhost', origin: d.url, href: d.url });
};
beforeEach(async () => {
  d = await startTestDaemon();
  asPage();
  await findDaemon();
  root = await openDaemonFolder(d.folder);
});
afterEach(async () => {
  setDaemon(null);
  globalThis.fetch = realFetch;
  vi.unstubAllGlobals();
  await d.stop();
});
const disk = (rel: string) => path.join(d.folder, rel);

it('there is no daemon for the public copy, and it isn’t asked', async () => {
  setDaemon(null);
  const asked = vi.fn();
  globalThis.fetch = asked as never;
  vi.stubGlobal('location', { hostname: 'mahmail.pugg.in' });
  expect(await findDaemon()).toBeNull();
  expect(asked).not.toHaveBeenCalled();
  expect(revive(root)).toBeNull();
  const own = memRoot();
  expect(revive(own)).toBe(own);
  setDaemon(null);
  vi.stubGlobal('location', { hostname: 'localhost' });
  globalThis.fetch = (async () => new Response('Not Found', { status: 404 })) as never;
  expect(await findDaemon()).toBeNull();
});

it.each(['daemon', 'browser'])('the same folder helpers work over a %s folder', async (kind) => {
  const r = kind === 'daemon' ? root : memRoot();
  await fsa.writeFile(r, 'a/b.txt', 'héllo');
  await fsa.writeFile(r, '/a/c.bin', new Uint8Array([0, 1, 255]));
  expect(await fsa.readText(r, 'a/b.txt')).toBe('héllo');
  expect(await fsa.readTextOr(r, 'a/none.txt', 'else')).toBe('else');
  await expect(fsa.readText(r, 'a/none.txt')).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await fsa.exists(r, 'a')).toBe('directory');
  expect(await fsa.exists(r, 'a/b.txt')).toBe('file');
  expect(await fsa.exists(r, 'x/y')).toBeNull();
  expect(await fsa.list(r, 'a')).toEqual([{ name: 'b.txt', kind: 'file' }, { name: 'c.bin', kind: 'file' }]);
  await fsa.rename(r, 'a/b.txt', 'd/e.txt');
  await expect(fsa.rename(r, 'd/e.txt', 'a/c.bin')).rejects.toMatchObject({ code: 'EEXIST' });
  await fsa.copy(r, 'a', 'z');
  expect(new Uint8Array(await (await (await fsa.getFile(r, 'z/c.bin')).getFile()).arrayBuffer())).toEqual(new Uint8Array([0, 1, 255]));
  await expect(fsa.remove(r, 'a')).rejects.toMatchObject({ code: 'ENOTEMPTY' });
  const back = await fsa.keep(r, ['a']);
  await fsa.remove(r, 'a', true);
  await back();
  expect(await fsa.exists(r, 'a/c.bin')).toBe('file');
  await expect(r.getFileHandle('a')).rejects.toMatchObject({ name: 'TypeMismatchError' });
  await expect(r.getDirectoryHandle('q')).rejects.toMatchObject({ name: 'NotFoundError' });
  const names: string[] = [];
  for await (const h of (r as any).values()) names.push(`${h.kind} ${h.name}`);
  expect(names.sort()).toEqual(['directory a', 'directory d', 'directory z']);
});

it('a kept folder opens again without a question', async () => {
  const kept = structuredClone(root);
  expect(kept).not.toBeInstanceOf(DaemonDir);
  const again = revive(kept)!;
  expect(await (again as any).queryPermission()).toBe('granted');
  expect(await again.isSameEntry(root)).toBe(true);
  await fsa.writeFile(again, 'x.txt', '1');
  expect(await fs.readFile(disk('x.txt'), 'utf8')).toBe('1');
  expect((again as any).absPath).toBe(d.folder);
});

it('Studio scans in the order of the tree, and finds test data', async () => {
  for (const f of ['b/z.vm', 'b/a10.html', 'b/a9.html', 'top.html', 'a/one.vm', 'b/derived.vm', 'node_modules/n.html', 'b/x.txt']) await fsa.writeFile(root, f, f);
  const entries = await scanFolder(root, { maxDepth: 8, maxFiles: 100 });
  expect(entries.map((e) => e.path)).toEqual(['top.html', 'a/one.vm', 'b/a9.html', 'b/a10.html', 'b/z.vm']);
  const one = entries[1];
  await writeEmailXmlToFolder(root, 'a', 'data.xml', '<a/>');
  expect(await loadEmailDataFromFolder(root, one, entries)).toMatchObject({ xmlName: 'data.xml', xml: '<a/>' });
  const times = await diskTimes(root, ['a/data.xml', 'a/none']);
  expect(times.get('a/data.xml')).toBeGreaterThan(0);
  expect(times.get('a/none')).toBe(0);
  expect(await createEmailInFolder(root, 'new.vm', 'hi')).toMatchObject({ path: 'new/new.vm', rev: expect.any(String) });
});

it('a save never writes over someone else’s change', async () => {
  const entry = await createEmailInFolder(root, 'a.html', 'one');
  let was = { ...(await readFolderFile(entry)) };
  // Touched, with the same text: that is no conflict.
  await fs.writeFile(disk('a/a.html'), 'one');
  const saved = await writeFolderFile(entry, 'two', was);
  expect(saved).toMatchObject({ size: 3 });
  was = { ...saved!, text: 'two' };
  await fs.writeFile(disk('a/a.html'), 'theirs');
  expect(await writeFolderFile(entry, 'mine', was)).toBeNull();
  expect(await fs.readFile(disk('a/a.html'), 'utf8')).toBe('theirs');
  await fs.rm(disk('a/a.html'));
  expect(await writeFolderFile(entry, 'mine', was)).toMatchObject({ size: 4 });
});

it('images stay on disk until something needs their bytes', async () => {
  await fsa.writeFile(root, 'images/logo.png', new Uint8Array([1, 2, 3]));
  const [img] = await scanFolderImages(root);
  expect(img).toMatchObject({ name: 'logo.png', path: 'images/logo.png', onDisk: { size: 3 } });
  expect(img.file).toBeUndefined();
  const index = indexImages([], [{ name: img.name, type: 'image/png', path: img.path, source: 'folder', onDisk: img.onDisk }]);
  expect(await inlineParts(new Map([['logo', index.find('cid:logo')!]]))).toEqual([{ cid: 'logo', filename: 'logo.png', contentType: 'image/png', data: 'AQID' }]);
  const served = await daemonFetch(img.onDisk!.url);
  expect(served.headers.get('content-type')).toBe('image/png');
});

it('a server that was started again is met again', async () => {
  const old = d;
  await fsa.writeFile(root, 'a.txt', '1');
  setDaemon({ version: 'test', boot: 'x', platform: 'linux', session: 'an old one', role: 'owner', actor: 'owner' });
  expect(await fsa.readText(root, 'a.txt')).toBe('1');
  expect(old.info.session).toBeTruthy();
  globalThis.fetch = (async () => Promise.reject(new TypeError('failed'))) as never;
  await expect(fsa.readText(root, 'a.txt')).rejects.toMatchObject({ code: 'EOFFLINE' });
});

it('only what others changed in this folder is news to it', () => {
  const ws = (root as unknown as DaemonDir).ws;
  const seen: unknown[] = [];
  const by = { client: null, actor: 'disk' };
  const project = new DaemonDir(ws, 'shop', 'shop', d.folder) as unknown as FileSystemDirectoryHandle;
  const stop = onFolderChange(project, pageId, (c) => seen.push(c));
  sendNews({ type: 'hello', boot: 'x' });
  sendNews({ type: 'files', ws, paths: ['shop/a.mah'], by: { client: pageId, actor: 'owner' } });
  sendNews({ type: 'files', ws: 'other', paths: ['shop/a.mah'], by });
  sendNews({ type: 'files', ws, paths: ['shopping/a.mah'], by });
  expect(seen).toEqual([]);
  sendNews({ type: 'files', ws, paths: ['shop/a.mah', 'b'], by });
  sendNews({ type: 'git', ws, dirs: ['shop'] });
  sendNews({ type: 'hello', boot: 'y', again: true });
  expect(seen).toEqual([{ paths: ['a.mah'], git: false, by }, { paths: [], git: true }, { paths: [], git: false }]);
  stop();
  expect(onDaemonNews).toBeTypeOf('function');
});
