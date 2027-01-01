/** A project in a folder the app's own server has: live changes, and saves that never replace someone else's. */
import grapesjs, { type Editor } from 'grapesjs';
import fs from 'node:fs';
import path from 'node:path';
import mahmail from '../../src';
import { findDaemon, setDaemon } from '../../src/core/daemon';
import { getLibraryContext } from '../../src/library/context';
import { scanFolder } from '../../src/send/folder';
import { openDaemonFolder } from '../../src/workspace/daemonFs';
import { type Session, createSession } from '../../src/workspace/session';
import { createWorkspace, type Project } from '../../src/workspace/workspace';
import { type TestDaemon, startTestDaemon } from '../helpers/daemon';
import { memRoot } from '../helpers/memoryFsa';

vi.mock('../../src/workspace/idb', () => ({ kvGet: async () => undefined, kvSet: async () => {}, kvDel: async () => {} }));

const mail = (text: string) => `<body>\n  <box>\n    <p>${text}</p>\n  </box>\n</body>\n`;
const realFetch = globalThis.fetch;
let d: TestDaemon;
let root: FileSystemDirectoryHandle;
let project: Project;
const disk = (rel: string) => path.join(d.folder, 'first', rel);
const onDisk = (rel: string) => fs.readFileSync(disk(rel), 'utf8');

beforeEach(async () => {
  d = await startTestDaemon({ builtinGit: true });
  vi.stubGlobal('location', { hostname: 'localhost', origin: d.url, href: d.url });
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const { body } = init;
    const bytes = body == null ? undefined : typeof body === 'string' ? body : Buffer.from(new Uint8Array(await new Blob([body as BlobPart]).arrayBuffer()));
    const r = await d.raw(init.method ?? 'GET', String(url).replace(d.url, ''), { headers: init.headers as Record<string, string>, body: bytes });
    const headers = new Headers(Object.entries(r.headers).filter((h): h is [string, string] => typeof h[1] === 'string'));
    return { ok: r.status < 300, status: r.status, headers, json: async () => JSON.parse(r.text), text: async () => r.text, blob: async () => new Blob([r.text]) };
  }) as never;
  await findDaemon();
  root = await openDaemonFolder(d.folder);
  project = await createWorkspace(root).createProject('First', { start: 'empty' });
});
afterEach(async () => {
  setDaemon(null);
  globalThis.fetch = realFetch;
  vi.unstubAllGlobals();
  await d.stop();
});

it('reads a project in few calls, and the same as the browser does', async () => {
  const inMemory = await createWorkspace(memRoot()).createProject('First', { start: 'empty' });
  fs.mkdirSync(disk('styles/brand'));
  fs.writeFileSync(disk('styles/brand/x.css'), 'p{}');
  await inMemory.writeStylesheet('styles/brand/x.css', 'p{}');
  const sorted = (files: Record<string, string>) => Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)));
  expect(sorted(await project.mahFiles())['styles/brand/x.css']).toBe('p{}');
  expect(Object.keys(sorted(await project.mahFiles()))).toEqual(Object.keys(sorted(await inMemory.mahFiles())));
  expect(await project.stylesheets()).toEqual(await inMemory.stylesheets());
  expect(await project.updatedAt()).toBeGreaterThan(Date.now() - 60_000);
  const calls = vi.spyOn(globalThis, 'fetch');
  await project.mahFiles();
  expect(calls.mock.calls.length).toBeLessThanOrEqual(4);
});

it('shows pictures from the folder, a changed one under a new address', async () => {
  fs.mkdirSync(disk('assets'), { recursive: true });
  fs.writeFileSync(disk("assets/it's (1).png"), 'one');
  const ctx = await project.libraryContext();
  const url = ctx.assetUrl!("assets/it's (1).png")!;
  expect(url).toMatch(/^http:\/\/localhost:\d+\/api\/ws\/[^'()]+$/);
  expect((await d.call('GET', url.replace(d.url, ''))).text).toBe('one');
  expect(project.assetPathOf(url)).toBe("assets/it's (1).png");
  fs.writeFileSync(disk("assets/it's (1).png"), 'other');
  await project.loadAssetUrls();
  expect(project.assetUrl("assets/it's (1).png")).not.toBe(url);
  fs.rmSync(disk("assets/it's (1).png"));
  expect([...(await project.loadAssetUrls()).keys()]).toEqual([]);
});

it('Send lists the newest .eml files without reading them', async () => {
  fs.mkdirSync(path.join(d.folder, 'mails/.hidden'), { recursive: true });
  ['mails/old.eml', 'mails/new.EML', 'mails/.hidden/x.eml', 'mails/a.txt'].forEach((f, i) => {
    fs.writeFileSync(path.join(d.folder, f), f);
    fs.utimesSync(path.join(d.folder, f), 1000 + i, 1000 + i);
  });
  const found = await scanFolder(root);
  expect(found.map((f) => f.path)).toEqual(['mails/new.EML', 'mails/old.eml']);
  expect(await (await found[0].file()).text()).toBe('mails/new.EML');
  expect((await scanFolder(root, 1)).map((f) => f.path)).toEqual(['mails/new.EML']);
});

describe('the open email', () => {
  let editor: Editor;
  let session: Session;
  const EMAIL = 'emails/Welcome.mah';
  const say = (text: string) => editor.getWrapper()!.findType('mahl-text')[0].set('content', text);
  beforeEach(async () => {
    localStorage.clear();
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    await new Promise((r) => {
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', r);
    });
    editor.trigger('load', editor);
    session = createSession(editor);
    session.useWorkspace(root);
    fs.writeFileSync(disk(EMAIL), mail('Welcome'));
    await session.openProject('first', { kind: 'email', name: 'Welcome.mah' });
    await new Promise((r) => setTimeout(r, 20));
  });
  afterEach(() => editor.destroy());

  it('saves over its own version, again and again', async () => {
    const ask = vi.fn();
    session.onConflict(ask);
    say('One');
    await Promise.all([session.flush(), session.flush()]);
    say('Two');
    await session.flush();
    // Written by this page elsewhere, and touched without a change.
    await session.state.project!.writeEmail('Welcome.mah', mail('Two '));
    say('Three');
    await session.flush();
    fs.utimesSync(disk(EMAIL), new Date(), new Date(5000));
    say('Four');
    await session.flush();
    expect(onDisk(EMAIL)).toContain('Four');
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks before it replaces someone else’s, either way', async () => {
    const ask = vi.fn(async () => 'disk' as 'disk' | 'mine');
    session.onConflict(ask);
    say('Mine');
    fs.writeFileSync(disk(EMAIL), mail('Theirs'));
    await session.flush();
    expect(ask).toHaveBeenCalledWith('Welcome.mah', false);
    expect(onDisk(EMAIL)).toContain('Theirs');
    expect(session.readCanvas()).toContain('Theirs');
    await new Promise((r) => setTimeout(r, 20));
    ask.mockResolvedValue('mine');
    say('Mine again');
    fs.writeFileSync(disk(EMAIL), mail('Theirs, later'));
    await session.flush();
    expect(onDisk(EMAIL)).toContain('Mine again');
    say('Kept');
    fs.rmSync(disk(EMAIL));
    await session.flush();
    expect(ask).toHaveBeenLastCalledWith('Welcome.mah', true);
    expect(onDisk(EMAIL)).toContain('Kept');
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it('another file changed meanwhile isn’t replaced either', async () => {
    fs.writeFileSync(disk('styles/basic.css'), '/* theirs */\n');
    await expect(session.saveStylesheet('styles/basic.css', '/* mine */')).rejects.toMatchObject({ code: 'ESTALE' });
    expect(onDisk('styles/basic.css')).toBe('/* theirs */\n');
    await session.state.project!.mahFiles();
    await session.saveStylesheet('styles/basic.css', '/* mine */');
    expect(onDisk('styles/basic.css')).toBe('/* mine */\n');
    expect(getLibraryContext(editor).assets!()).toEqual([]);
  });
});
