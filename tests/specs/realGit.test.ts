/**
 * @vitest-environment node
 *
 * A repository made by Git itself, opened as Studio opens a folder: packed
 * objects, a server's copy of the branch, commits and stagings from outside.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRepo } from '../../src/workspace/git';

const notFound = () => Object.assign(new Error('NotFoundError'), { name: 'NotFoundError' });
const mismatch = () => Object.assign(new Error('TypeMismatchError'), { name: 'TypeMismatchError' });

/** A folder on disk with the browser's folder API. */
class DiskDir {
  kind = 'directory' as const;
  constructor(public at: string, public name = path.basename(at)) {}
  private kindOf(p: string) {
    return fs.existsSync(p) ? (fs.statSync(p).isDirectory() ? 'directory' : 'file') : null;
  }
  async getDirectoryHandle(name: string, o: { create?: boolean } = {}) {
    const p = path.join(this.at, name);
    if (this.kindOf(p) === 'file') throw mismatch();
    if (!this.kindOf(p)) o.create ? fs.mkdirSync(p) : (() => { throw notFound(); })();
    return new DiskDir(p);
  }
  async getFileHandle(name: string, o: { create?: boolean } = {}) {
    const p = path.join(this.at, name);
    if (this.kindOf(p) === 'directory') throw mismatch();
    if (!this.kindOf(p)) o.create ? fs.writeFileSync(p, '') : (() => { throw notFound(); })();
    return {
      kind: 'file' as const,
      name,
      getFile: async () => {
        const bytes = fs.readFileSync(p);
        return { name, size: bytes.length, lastModified: fs.statSync(p).mtimeMs, text: async () => bytes.toString('utf8'), arrayBuffer: async () => new Uint8Array(bytes).buffer };
      },
      createWritable: async () => {
        const parts: Buffer[] = [];
        return { write: async (d: string | Uint8Array) => void parts.push(Buffer.from(d as any)), close: async () => fs.writeFileSync(p, Buffer.concat(parts)), abort: async () => {} };
      },
    };
  }
  async removeEntry(name: string) {
    fs.rmSync(path.join(this.at, name), { recursive: true });
  }
  async *values() {
    for (const n of fs.readdirSync(this.at)) yield this.kindOf(path.join(this.at, n)) === 'directory' ? await this.getDirectoryHandle(n) : await this.getFileHandle(n);
  }
}

let top: string;
let dir: string;
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } }).trim();
const put = (file: string, text: string) => (fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }), fs.writeFileSync(path.join(dir, file), text));
const open = () => createRepo(new DiskDir(dir) as any, '', () => ({ author: { name: '', email: '' }, scope: { track: /\.(html|vm|xml)$/ } }));

beforeEach(() => {
  top = fs.mkdtempSync(path.join(os.tmpdir(), 'mah-git-'));
  dir = path.join(top, 'mails');
  fs.mkdirSync(dir);
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Repo Name');
  git('config', 'user.email', 'repo@example.com');
  put('offer.html', '<p>One</p>\n');
  put('letters/welcome.html', '<p>Welcome</p>\n');
  put('notes.txt', 'notes\n');
  git('add', '-A');
  git('commit', '-qm', 'First');
  put('offer.html', '<p>Two</p>\n');
  git('commit', '-qam', 'Offer two');
});
afterEach(() => fs.rmSync(top, { recursive: true, force: true }));

test('a packed repository is clean, and what is saved here is what Git sees', async () => {
  git('gc', '-q');
  const repo = open();
  expect(await repo.isRepo()).toBe(true);
  expect(await repo.status()).toEqual([]);
  put('offer.html', '<p>Three</p>\n');
  expect(await repo.status()).toEqual([{ path: 'offer.html', state: 'modified' }]);
  await repo.commitAll('Offer three');
  expect(git('log', '-1', '--format=%an <%ae> %s')).toBe('Repo Name <repo@example.com> Offer three');
  expect(git('status', '--porcelain')).toBe('');
  expect(() => git('fsck', '--strict')).not.toThrow();
});

test('only the chosen files go into a version, also when Git staged the others', async () => {
  put('offer.html', '<p>Three</p>\n');
  put('letters/welcome.html', '<p>Hi</p>\n');
  put('new.html', '<p>New</p>\n');
  git('add', '-A');
  const repo = open();
  await repo.commitAll('Only the letter', { only: ['letters/welcome.html'] });
  expect(git('show', '--name-only', '--format=%s')).toBe('Only the letter\n\nletters/welcome.html');
  expect((await repo.status()).map((f) => `${f.state} ${f.path}`)).toEqual(['added new.html', 'modified offer.html']);
  expect(fs.readFileSync(path.join(dir, 'offer.html'), 'utf8')).toBe('<p>Three</p>\n');
});

test('one file’s versions are the ones Git lists', async () => {
  git('switch', '-qc', 'red');
  put('offer.html', '<p>Red</p>\n');
  git('commit', '-qam', 'Offer red');
  git('switch', '-q', 'main');
  put('letters/welcome.html', '<p>Hi</p>\n');
  git('commit', '-qam', 'Welcome hi');
  git('merge', '-q', '--no-edit', 'red');
  const repo = open();
  expect((await repo.fileLog('offer.html')).map((v) => v.message)).toEqual(git('log', '--format=%s', '--', 'offer.html').split('\n'));
  expect((await repo.fileLog('letters/welcome.html')).map((v) => v.message)).toEqual(['Welcome hi', 'First']);
  expect(await repo.fileLog('nothing.html')).toEqual([]);
});

test('what the server doesn’t have yet, and what is only there', async () => {
  const repo = open();
  expect(await repo.tracking()).toBe(null);
  git('init', '-q', '--bare', '-b', 'main', path.join(top, 'server.git'));
  git('remote', 'add', 'origin', path.join(top, 'server.git'));
  git('push', '-qu', 'origin', 'main');
  expect(await repo.tracking()).toEqual({ name: 'origin/main', ahead: 0, behind: 0 });
  // The same version as here: nothing to say about it.
  expect((await repo.graphLog()).commits[0].refs.map((r) => r.name)).toEqual(['main']);
  put('offer.html', '<p>Three</p>\n');
  await repo.commitAll('Offer three');
  expect(await repo.tracking()).toEqual({ name: 'origin/main', ahead: 1, behind: 0 });
  expect((await repo.graphLog()).commits.map((c) => c.refs.map((r) => r.name))).toEqual([['main'], ['origin/main'], []]);
  git('push', '-q');
  git('reset', '-q', '--hard', 'HEAD~2');
  expect(await repo.tracking()).toEqual({ name: 'origin/main', ahead: 0, behind: 2 });
});

test('files with Windows line endings, as Git for Windows checks them out, aren’t changed', async () => {
  const windows = ['-c', 'core.autocrlf=true'];
  put('offer.html', '<p>Two</p>\n<p>more</p>\n');
  git('commit', '-qam', 'Longer');
  // As `core.autocrlf` in the computer's own settings: nothing in the repository says so.
  const config = fs.readFileSync(path.join(dir, '.git/config'), 'utf8');
  fs.rmSync(path.join(dir, 'offer.html'));
  git(...windows, 'checkout', '--', 'offer.html');
  expect(fs.readFileSync(path.join(dir, 'offer.html'), 'utf8')).toContain('\r\n');
  const repo = open();
  expect(await repo.status()).toEqual([]);
  put('offer.html', '<p>Two</p>\r\n<p>less</p>\r\n');
  expect(await repo.workingDiff()).toMatchObject([{ before: '<p>Two</p>\n<p>more</p>\n', after: '<p>Two</p>\n<p>less</p>\n' }]);
  await repo.commitAll('Less');
  expect(git('show', 'HEAD:offer.html')).not.toContain('\r');
  expect(git(...windows, 'status', '--porcelain')).toBe('');
  await repo.createBranch('x');
  await repo.renameBranch('x', 'y');
  await repo.switchBranch('main');
  await repo.deleteBranch('y');
  expect(fs.readFileSync(path.join(dir, '.git/config'), 'utf8')).toBe(config);
});

test('discarding on a commit without a branch goes back to that commit', async () => {
  git('checkout', '-q', 'HEAD~1');
  put('offer.html', '<p>Mine</p>\n');
  const back = await open().discard(['offer.html']);
  expect(fs.readFileSync(path.join(dir, 'offer.html'), 'utf8')).toBe('<p>One</p>\n');
  await back();
  expect(fs.readFileSync(path.join(dir, 'offer.html'), 'utf8')).toBe('<p>Mine</p>\n');
});

test('a worktree’s .git file is no repository here, and is left alone', async () => {
  const tree = path.join(top, 'tree');
  git('worktree', 'add', '-q', tree, '-b', 'side');
  const repo = createRepo(new DiskDir(tree) as any, '');
  expect(await repo.isRepo()).toBe(false);
  expect(await repo.isElsewhere()).toBe(true);
  const was = fs.readFileSync(path.join(tree, '.git'), 'utf8');
  await repo.init('Own');
  expect(fs.readFileSync(path.join(tree, '.git'), 'utf8')).toBe(was);
  expect(await repo.isPrivate()).toBe(true);
});
