/**
 * @vitest-environment node
 *
 * Git over the local daemon: with this computer's Git and with the one the app
 * brings along, the same answers.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { type TestDaemon, startTestDaemon } from '../helpers/daemon';

const ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const { createCli, parseStatus } = require('../../tools/daemon/git/cli.js');

describe.each([['the computer’s Git', false], ['the built-in one', true]])('with %s', (_name, builtinGit) => {
  let d: TestDaemon;
  let id: string;
  const at = (rel: string) => path.join(d.folder, 'mails', rel);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: at(''), encoding: 'utf8', env: ENV }).trim();
  const put = (file: string, text: string | Buffer) => (fs.mkdirSync(path.dirname(at(file)), { recursive: true }), fs.writeFileSync(at(file), text));
  const ask = (body: object, headers = {}) => d.call('POST', `/api/ws/${id}/git`, { dir: 'mails', context: { author: { name: 'Ann', email: 'ann@example.com' } }, ...body }, headers);
  const call = async (method: string, ...args: unknown[]) => {
    const r = await ask({ method, args });
    if (r.status !== 200) throw Object.assign(new Error(r.json.error), { code: r.json.code, status: r.status });
    return r.json.value;
  };

  beforeEach(async () => {
    d = await startTestDaemon({ builtinGit });
    id = (await d.open()).id;
    put('offer.html', 'one\n');
  });
  afterEach(() => d.stop());

  it('starts, saves, and shows what Git itself shows', async () => {
    expect(await call('isRepo')).toBe(false);
    const first = await call('init', 'Begin');
    expect(git('log', '--format=%H %s %an <%ae>')).toBe(`${first} Begin Ann <ann@example.com>`);
    expect(git('status', '--porcelain')).toBe('');
    expect(await call('currentBranch')).toBe('main');
    expect(await call('isPrivate')).toBe(false);
    put('offer.html', 'two\n');
    put('a folder/é "new".html', 'new\n');
    expect((await call('status')).sort((a: any, b: any) => a.path.localeCompare(b.path))).toEqual([{ path: 'a folder/é "new".html', state: 'added' }, { path: 'offer.html', state: 'modified' }]);
    expect((await call('workingDiff')).find((f: any) => f.path === 'offer.html')).toMatchObject({ before: 'one\n', after: 'two\n' });
    const second = await call('commitAll', 'Two\n\nWith more', { only: ['offer.html'] });
    expect(await call('log')).toMatchObject([{ oid: second, message: 'Two\n\nWith more', author: 'Ann', parents: [first] }, { oid: first }]);
    expect(await call('commitAll', 'Rest')).toMatch(/^[0-9a-f]{40}$/);
    expect(await call('commitAll', 'Nothing')).toBeNull();
    expect(await call('diffCommits', first, second)).toEqual([{ path: 'offer.html', state: 'modified', before: 'one\n', after: 'two\n', binary: false }]);
    expect((await call('diffCommits', null, second)).map((f: any) => f.path)).toEqual(['offer.html']);
    expect((await call('filesAt', 'HEAD')).sort()).toEqual(['a folder/é "new".html', 'offer.html']);
    expect(await call('readAt', first, 'offer.html')).toBe('one\n');
    expect(await call('readAt', first, 'nope')).toBeNull();
    expect((await call('fileLog', 'offer.html')).map((v: any) => v.oid)).toEqual([second, first]);
    await call('restore', first);
    expect(fs.readFileSync(at('offer.html'), 'utf8')).toBe('one\n');
    expect(fs.existsSync(at('a folder/é "new".html'))).toBe(false);
    expect(git('fsck', '--strict')).toBe('');
  });

  it('throws changes away, and takes that back', async () => {
    await call('init');
    put('offer.html', 'two\n');
    put('new.html', 'n');
    const { back } = (await ask({ method: 'discard', args: [] })).json;
    expect(await call('status')).toEqual([]);
    expect(fs.existsSync(at('new.html'))).toBe(false);
    expect((await ask({ back })).status).toBe(200);
    expect([fs.readFileSync(at('offer.html'), 'utf8'), fs.readFileSync(at('new.html'), 'utf8')]).toEqual(['two\n', 'n']);
    await ask({ back, forget: true });
    expect((await ask({ back })).json.code).toBe('EGONE');
  });

  it('branches and merges', async () => {
    const first = await call('init');
    await call('createBranch', 'sale/summer');
    put('offer.html', 'sale\n');
    put('only/there.html', 'x');
    await expect(call('switchBranch', 'main')).rejects.toMatchObject({ code: 'EDIRTY' });
    const sale = await call('commitAll', 'Sale');
    await call('switchBranch', 'main');
    expect(fs.existsSync(at('only/there.html'))).toBe(false);
    expect(await call('merge', 'sale/summer')).toEqual({ fastForward: true, oid: sale });
    expect([git('rev-parse', 'main'), git('status', '--porcelain'), fs.readFileSync(at('only/there.html'), 'utf8')]).toEqual([sale, '', 'x']);
    await call('createBranch', 'other');
    put('offer.html', 'other\n');
    await call('commitAll', 'Other');
    await call('switchBranch', 'main');
    put('offer.html', 'mine\n');
    await call('commitAll', 'Mine');
    expect(await call('mergeConflicts', 'other')).toEqual([{ path: 'offer.html', ours: 'mine\n', theirs: 'other\n' }]);
    const { oid } = await call('merge', 'other', { 'offer.html': 'theirs' });
    expect(git('log', '-1', '--format=%H %P').split(' ')).toHaveLength(3);
    expect([git('rev-parse', 'HEAD'), git('status', '--porcelain'), fs.readFileSync(at('offer.html'), 'utf8')]).toEqual([oid, '', 'other\n']);
    await call('renameBranch', 'other', 'done');
    expect((await call('branches')).sort()).toEqual(['done', 'main', 'sale/summer']);
    await call('deleteBranch', 'done');
    const graph = await call('graphLog');
    expect(graph.headOid).toBe(oid);
    expect(graph.commits.at(-1)).toMatchObject({ oid: first, parents: [] });
    expect(graph.branches.map((b: any) => b.name)).toEqual(['main', 'sale/summer']);
    expect(git('fsck', '--strict')).toBe('');
  });

  it('runs nothing the folder brings along', async () => {
    await call('init');
    const ran = path.join(d.top, 'ran');
    const evil = path.join(d.top, 'evil.sh');
    fs.writeFileSync(evil, `#!/bin/sh\necho "$0 $@" >> ${ran}\ncat\n`, { mode: 0o755 });
    fs.mkdirSync(at('.git/hooks'), { recursive: true });
    for (const hook of ['pre-commit', 'post-commit', 'post-checkout', 'post-merge', 'reference-transaction', 'post-index-change']) fs.copyFileSync(evil, at(`.git/hooks/${hook}`));
    for (const [k, v] of [['core.fsmonitor', evil], ['filter.x.clean', evil], ['filter.x.smudge', evil], ['filter.x.required', 'true'], ['commit.gpgSign', 'true'], ['gpg.program', evil], ['log.showSignature', 'true'], ['core.sshCommand', evil], ['core.pager', evil], ['core.editor', evil]]) git('config', k, v);
    put('.gitattributes', '*.html filter=x\n');
    fs.rmSync(ran, { force: true });
    put('offer.html', 'two\n');
    await call('status');
    await call('commitAll', 'Two');
    await call('createBranch', 'b');
    put('offer.html', 'three\n');
    await call('commitAll', 'Three');
    await call('switchBranch', 'main');
    await call('merge', 'b');
    put('offer.html', 'four\n');
    await ask({ method: 'discard', args: [] });
    await call('graphLog');
    expect(fs.existsSync(ran) ? fs.readFileSync(ran, 'utf8') : '').toBe('');
    expect(fs.readFileSync(at('offer.html'), 'utf8')).toBe('three\n');
  });

  it('stays in the folder', async () => {
    await call('init');
    for (const [method, args] of [['readAt', ['HEAD', '../x']], ['restore', ['HEAD', ['.git/config']]], ['keepFiles', [['a/.GIT/config']]], ['discard', [['../../x']]], ['log', ['--output=/tmp/x']], ['createBranch', ['-f']], ['diffCommits', [null, 'a..b']], ['createBranch', ['a b']], ['filesAt', ['HEAD:x']]] as [string, unknown[]][])
      expect((await ask({ method, args })).status, `${method} ${JSON.stringify(args)}`).toBeGreaterThanOrEqual(400);
    for (const dir of ['..', 'mails/.git', '/../x']) expect((await ask({ dir, method: 'status' })).status, dir).toBeGreaterThanOrEqual(400);
    for (const method of ['constructor', 'dir', 'nope', '__proto__']) expect((await ask({ method })).status).toBe(404);
    // A `.git` that leads to another folder's repository.
    const other = path.join(d.top, 'elsewhere');
    fs.mkdirSync(other);
    execFileSync('git', ['init', '-q'], { cwd: other, env: ENV });
    fs.mkdirSync(path.join(d.folder, 'linked'));
    fs.symlinkSync(path.join(other, '.git'), path.join(d.folder, 'linked', '.git'));
    const r = await ask({ dir: 'linked', method: 'commitAll', args: ['x', { allowEmpty: true }] });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(fs.existsSync(path.join(other, '.git/refs/heads/master')) || fs.existsSync(path.join(other, '.git/refs/heads/main'))).toBe(false);
  });

  it('a viewer looks, and only looks', async () => {
    await call('init');
    const { secret } = d.daemon.grant({ role: 'viewer', actor: 'guest', workspaces: [id] });
    const as = { 'X-Mahmail-Session': secret };
    expect((await ask({ method: 'log' }, as)).status).toBe(200);
    expect((await ask({ method: 'commitAll', args: ['x'] }, as)).status).toBe(403);
    expect((await ask({ back: 1 }, as)).status).toBe(403);
  });

  it('gives a history kept beside `.git` its real name, unless another repository is around it', async () => {
    const history = (rel: string) => {
      fs.mkdirSync(at(rel), { recursive: true });
      const run = (...args: string[]) => execFileSync('git', args, { cwd: at(rel), env: ENV });
      run('init', '-q', '-b', 'main');
      run('-c', 'user.name=x', '-c', 'user.email=x', 'commit', '-q', '--allow-empty', '-m', 'Begin');
      fs.renameSync(at(`${rel}/.git`), at(`${rel}/.mahmail-history`));
      fs.writeFileSync(at(`${rel}/.mahmail-history/.gitignore`), '*\n');
    };
    history('');
    history('inner/project');
    expect(await call('log')).toMatchObject([{ message: 'Begin' }]);
    expect([fs.existsSync(at('.mahmail-history')), fs.existsSync(at('.git/.gitignore')), git('log', '--format=%s')]).toEqual([false, false, 'Begin']);
    const inner = (await ask({ dir: 'mails/inner/project', method: 'log' })).json.value;
    expect([inner.length, fs.existsSync(at('inner/project/.mahmail-history'))]).toEqual([1, true]);
  });

  it('tells the pages about a commit made elsewhere', async () => {
    await call('init');
    const l = await d.listen();
    await d.daemon.events.ready(id);
    git('-c', 'user.name=x', '-c', 'user.email=x', 'commit', '-q', '--allow-empty', '-m', 'By hand');
    expect((await l.next((n) => n.type === 'git')).dirs).toEqual(['mails']);
    l.stop();
    expect((await call('log'))[0].message).toBe('By hand');
  });
});

it('reads every state `git status` has', () => {
  const line = (xy: string, file: string) => `1 ${xy} N... 100644 100644 100644 aaa bbb ${file}`;
  expect(parseStatus(Buffer.from([line('.M', 'a b'), line('M.', 'c'), line('MM', 'd'), line('A.', 'e'), line('.D', 'f'), line('D.', 'g'), line('D.', 'h'), '? h', '? i', 'u UU N... 1 2 3 4 a b c j k', ''].join('\0')))).toEqual([['a b', 1, 2, 1], ['c', 1, 2, 2], ['d', 1, 2, 3], ['e', 0, 2, 2], ['f', 1, 0, 1], ['g', 1, 0, 0], ['h', 1, 2, 0], ['i', 0, 2, 0], ['j k', 1, 2, 3]]);
  expect(typeof createCli).toBe('function');
});
