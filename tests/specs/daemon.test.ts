// @vitest-environment node
import fs from 'node:fs/promises';
import path from 'node:path';
import { type TestDaemon, startTestDaemon } from '../helpers/daemon';

let d: TestDaemon;
let ws: { id: string; name: string; path: string };
beforeEach(async () => {
  d = await startTestDaemon();
  ws = await d.open();
});
afterEach(() => d.stop());

const file = (rel: string, extra = '') => `/api/ws/${ws.id}/file?path=${encodeURIComponent(rel)}${extra}`;
const op = (name: string, body: object) => d.call('POST', `/api/ws/${ws.id}/${name}`, body);
const disk = (rel: string) => path.join(d.folder, rel);

describe('who may use the daemon', () => {
  it('answers only pages of this computer', async () => {
    expect((await d.raw('GET', '/api/daemon/info')).json).toMatchObject({ app: 'mahmail-daemon' });
    const refused: Record<string, string>[] = [
      { Host: 'mahmail.pugg.in' },
      { Host: `evil.example:${d.port}` },
      { Host: 'localhost:1' },
      { Origin: 'https://evil.example' },
      { Origin: 'http://localhost:3000' },
      { Origin: 'null' },
      { 'Sec-Fetch-Site': 'cross-site' },
      { 'Sec-Fetch-Site': 'same-site' },
      // Through the tunnel the public copy is behind, even with a local Host.
      { 'CF-Connecting-IP': '1.2.3.4' },
      { 'X-Forwarded-For': '1.2.3.4' },
      { Forwarded: 'for=1.2.3.4' },
    ];
    for (const headers of refused) {
      const r = await d.raw('GET', '/api/daemon/info', { headers });
      expect(r.status, JSON.stringify(headers)).toBe(404);
      expect(r.text).not.toContain(d.info.session);
      expect((await d.raw('GET', `/api/ws/${ws.id}`, { headers: { 'X-Mahmail-Session': d.info.session, ...headers } })).status).toBe(404);
    }
  });

  it('wants the session, and as a header for what changes something', async () => {
    await fs.writeFile(disk('a.html'), 'x');
    expect((await d.raw('GET', file('a.html'))).status).toBe(401);
    expect((await d.raw('GET', file('a.html'), { headers: { 'X-Mahmail-Session': 'guess' } })).status).toBe(401);
    const Cookie = `mahmail_session_${d.port}=${d.info.session}`;
    expect((await d.raw('GET', file('a.html'), { headers: { Cookie } })).text).toBe('x');
    expect((await d.raw('PUT', file('a.html'), { headers: { Cookie }, body: 'y' })).status).toBe(401);
    expect(await fs.readFile(disk('a.html'), 'utf8')).toBe('x');
    const set = (await d.raw('GET', '/api/daemon/info')).headers['set-cookie']![0];
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/SameSite=Strict/);
  });
});

it('a guest may look, an editor may write, only the owner opens folders', async () => {
  await fs.writeFile(disk('a.html'), 'x');
  const other = (await d.open(await fs.mkdir(path.join(d.top, 'other'), { recursive: true }).then(() => path.join(d.top, 'other')))).id;
  const as = (role: string) => {
    const { secret } = d.daemon.grant({ role, actor: `a ${role}`, workspaces: [ws.id] });
    return (method: string, url: string, body?: unknown) => d.call(method, url, body, { 'X-Mahmail-Session': secret, 'X-Mahmail-Client': 'theirs' });
  };
  const [viewer, editor] = [as('viewer'), as('editor')];
  expect((await viewer('GET', file('a.html'))).text).toBe('x');
  expect((await viewer('POST', `/api/ws/${ws.id}/scan`, {})).status).toBe(200);
  expect((await viewer('PUT', file('a.html'), 'y')).status).toBe(403);
  for (const name of ['remove', 'rename', 'copy', 'mkdir']) expect((await viewer('POST', `/api/ws/${ws.id}/${name}`, { path: 'a.html', from: 'a.html', to: 'b' })).status, name).toBe(403);
  const l = await d.listen();
  await d.daemon.events.ready(ws.id);
  expect((await editor('PUT', file('a.html'), 'y')).status).toBe(200);
  expect((await l.next((n) => n.type === 'files')).by).toEqual({ client: 'theirs', actor: 'a editor' });
  l.stop();
  for (const guest of [viewer, editor]) {
    expect((await guest('GET', `/api/ws/${other}`)).status).toBe(403);
    expect((await guest('GET', '/api/daemon/dirs')).status).toBe(403);
    expect((await guest('POST', '/api/daemon/open', { path: d.top })).status).toBe(403);
  }
});

describe('the fence around an opened folder', () => {
  it('reads and writes nothing outside it', async () => {
    await fs.writeFile(path.join(d.top, 'secret.txt'), 'secret');
    await fs.mkdir(path.join(d.top, 'emails-other'));
    await fs.symlink(d.top, disk('up'));
    await fs.symlink(path.join(d.top, 'secret.txt'), disk('link.txt'));
    await fs.symlink(path.join(d.top, 'not-there-yet.txt'), disk('dangling.txt'));
    for (const rel of ['../secret.txt', 'a/../../secret.txt', '/../secret.txt', 'up/secret.txt', 'link.txt', '..', 'a\0b', '../emails-other/x']) {
      const r = await d.call('GET', file(rel));
      expect(r.status, rel).toBeGreaterThanOrEqual(400);
      expect(r.text).not.toBe('secret');
      expect((await d.call('PUT', file(rel), 'gone')).status, rel).toBe(403);
      expect((await op('copy', { from: rel, to: 'in.txt' })).status, rel).toBe(403);
    }
    expect((await d.call('PUT', file('dangling.txt'), 'x')).status).toBe(403);
    expect((await op('rename', { from: 'up/secret.txt', to: 'mine.txt' })).status).toBe(403);
    expect((await op('remove', { path: 'up/secret.txt' })).status).toBe(403);
    expect((await op('remove', { path: '', recursive: true })).status).toBe(403);
    expect((await op('list', { path: 'up' })).status).toBe(403);
    expect((await op('stat', { paths: ['../secret.txt', 'up/secret.txt'] })).json.entries).toEqual([null, null]);
    expect((await op('scan', {})).json.files).toEqual([]);
    expect(await fs.readFile(path.join(d.top, 'secret.txt'), 'utf8')).toBe('secret');
    await expect(fs.stat(path.join(d.top, 'not-there-yet.txt'))).rejects.toThrow();
    // The link itself can go; what it leads to stays.
    expect((await op('remove', { path: 'up', recursive: true })).status).toBe(200);
    expect(await fs.readFile(path.join(d.top, 'secret.txt'), 'utf8')).toBe('secret');
  });

  it('only knows folders that were opened, and none that is too wide', async () => {
    expect((await d.call('GET', '/api/ws/0123456789abcdef')).status).toBe(404);
    for (const wide of ['/', '/home', process.env.HOME!]) expect((await d.call('POST', '/api/daemon/open', { path: wide })).status, wide).toBe(403);
    expect((await d.call('POST', '/api/daemon/open', { path: 'emails' })).status).toBe(400);
    expect((await d.call('POST', '/api/daemon/open', { path: path.join(d.top, 'nope') })).status).toBe(404);
    expect((await d.open()).id).toBe(ws.id);
  });

  it('a page from the folder can’t run as the app', async () => {
    await fs.writeFile(disk('a.html'), '<script>1</script>');
    await fs.writeFile(disk('a.svg'), '<svg/>');
    const html = await d.call('GET', file('a.html'));
    expect(html.headers['content-type']).toBe('application/octet-stream');
    for (const r of [html, await d.call('GET', file('a.svg'))]) {
      expect(r.headers['content-security-policy']).toContain('sandbox');
      expect(r.headers['x-content-type-options']).toBe('nosniff');
    }
  });
});

describe('files', () => {
  it('a write names the version it was made from', async () => {
    const first = await d.call('PUT', file('deep/a.html', '&expected=none'), 'one');
    expect(first.status).toBe(200);
    const read = await d.call('GET', file('deep/a.html'));
    expect(read.headers['x-mahmail-rev']).toBe(first.json.rev);
    expect((await d.call('PUT', file('deep/a.html', '&expected=none'), 'x')).status).toBe(409);

    await fs.writeFile(disk('deep/a.html'), 'by someone else');
    const late = await d.call('PUT', file('deep/a.html', `&expected=${first.json.rev}`), 'mine');
    expect(late.status).toBe(409);
    expect(late.json).toMatchObject({ code: 'ECONFLICT', current: { size: 15 } });
    expect(await fs.readFile(disk('deep/a.html'), 'utf8')).toBe('by someone else');
    expect((await d.call('PUT', file('deep/a.html', `&expected=${late.json.current.rev}`), 'mine')).status).toBe(200);

    await fs.rm(disk('deep/a.html'));
    expect((await d.call('PUT', file('deep/a.html', `&expected=${first.json.rev}`), 'mine')).status).toBe(409);
  });

  it('of two writes from the same version one wins', async () => {
    const { rev } = (await d.call('PUT', file('a.html'), 'base')).json;
    const both = await Promise.all(['left', 'right!'].map((t) => d.call('PUT', file('a.html', `&expected=${rev}`), t)));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await fs.readdir(d.folder)).toEqual(['a.html']);
  });

  it('lists, scans, reads many, renames, copies and removes', async () => {
    await fs.mkdir(disk('mail/.git/hooks'), { recursive: true });
    await fs.mkdir(disk('node_modules'));
    for (const f of ['mail/a.vm', 'mail/b.html', 'mail/logo.png', 'node_modules/x.html', '.hidden.html']) await fs.writeFile(disk(f), f);
    expect((await op('scan', { ext: ['.vm', '.html'], skip: ['node_modules'] })).json.files.map((f: any) => f.path)).toEqual(['.hidden.html', 'mail/a.vm', 'mail/b.html']);
    expect((await op('list', { path: 'mail' })).json.entries).toContainEqual({ name: 'a.vm', kind: 'file' });
    expect((await op('read', { paths: ['mail/a.vm', 'nope'] })).json.files).toEqual([expect.objectContaining({ text: 'mail/a.vm' }), { path: 'nope', code: 'ENOENT' }]);
    expect((await op('rename', { from: 'mail/a.vm', to: 'mail/b.html' })).status).toBe(409);
    expect((await op('rename', { from: 'mail/a.vm', to: 'mail/A.vm' })).status).toBe(200);
    expect((await op('copy', { from: 'mail', to: 'mail/in' })).status).toBe(409);
    expect((await op('copy', { from: 'mail', to: 'again' })).status).toBe(200);
    expect(await fs.readFile(disk('again/A.vm'), 'utf8')).toBe('mail/a.vm');
    expect((await op('remove', { path: 'again' })).status).toBe(409);
    expect((await op('remove', { path: 'again', recursive: true })).status).toBe(200);
    for (const rel of ['mail/.git/hooks/pre-commit', 'mail/.git/config', '.git', 'mail/.GIT/HOOKS/x', 'git~1/hooks/x']) expect((await d.call('PUT', file(rel), 'x')).status, rel).toBe(403);
  });

  it('pictures come with a tag, and not twice', async () => {
    await fs.writeFile(disk('logo.png'), 'png');
    const first = await d.call('GET', file('logo.png'));
    expect(first.headers['content-type']).toBe('image/png');
    const again = await d.call('GET', file('logo.png'), undefined, { 'If-None-Match': first.headers.etag! });
    expect(again.status).toBe(304);
    expect((await d.call('GET', file('logo.png', `&v=${first.headers['x-mahmail-rev']}`))).headers['cache-control']).toContain('immutable');
  });

  it('the picker lists folders, never files', async () => {
    await fs.writeFile(path.join(d.top, 'a.txt'), '');
    const r = (await d.call('GET', `/api/daemon/dirs?path=${encodeURIComponent(d.top)}`)).json;
    expect(r.dirs.map((x: any) => x.name)).toContain('emails');
    expect(JSON.stringify(r.dirs)).not.toContain('a.txt');
    expect(r.parent).toBe(path.dirname(d.top));
  });
});

describe('news', () => {
  it('tells what changed on disk, once, with who did it', async () => {
    const l = await d.listen();
    await d.daemon.events.ready(ws.id);
    await fs.mkdir(disk('new'));
    await fs.writeFile(disk('new/a.html'), 'x');
    const made = await l.next((n) => n.type === 'files' && n.paths.includes('new/a.html'));
    expect(made).toMatchObject({ ws: ws.id });
    expect(made.by).toEqual({ client: null, actor: 'disk' });
    await new Promise((r) => setTimeout(r, 300));

    l.news.length = 0;
    await d.call('PUT', file('new/a.html'), 'mine', { 'X-Mahmail-Client': 'tab1' });
    expect(await l.next((n) => n.type === 'files')).toMatchObject({ paths: ['new/a.html'], by: { client: 'tab1', actor: 'owner' } });
    await new Promise((r) => setTimeout(r, 300));

    // An editor that writes beside the file and swaps.
    l.news.length = 0;
    await fs.writeFile(disk('new/a.html.tmp'), 'theirs');
    await fs.rename(disk('new/a.html.tmp'), disk('new/a.html'));
    const swap = await l.next((n) => n.type === 'files' && n.paths.includes('new/a.html'));
    expect(swap.by.actor).toBe('disk');
    l.stop();
  });

  it('a commit made elsewhere is news of Git, not of files', async () => {
    await fs.mkdir(disk('.git/refs/heads'), { recursive: true });
    await fs.mkdir(disk('.git/objects'));
    const l = await d.listen();
    await d.daemon.events.ready(ws.id);
    await fs.writeFile(disk('.git/objects/x'), '1');
    await fs.writeFile(disk('.git/refs/heads/main'), 'abc');
    expect(await l.next((n) => n.type === 'git')).toMatchObject({ ws: ws.id, dirs: [''] });
    expect(l.news.filter((n) => n.type === 'files')).toEqual([]);
    l.stop();
  });

  it('a watched folder can be renamed inside, and removed', async () => {
    await fs.mkdir(disk('one'));
    const l = await d.listen();
    await d.daemon.events.ready(ws.id);
    await fs.rename(disk('one'), disk('two'));
    await l.next((n) => n.type === 'files' && n.paths.includes('two'));
    await fs.rm(d.folder, { recursive: true });
    await new Promise((r) => setTimeout(r, 200));
    expect((await d.raw('GET', '/api/daemon/info')).status).toBe(200);
    l.stop();
  });
});

it('a second start knows the opened folders', async () => {
  const again = await startTestDaemon({ dataDir: path.join(d.top, 'data') });
  expect((await again.call('GET', `/api/ws/${ws.id}`)).json).toEqual(ws);
  expect(again.info.boot).not.toBe(d.info.boot);
  expect(again.info.session).not.toBe(d.info.session);
  await again.stop();
});
