/**
 * @vitest-environment node
 */
import { TextDecoder, TextEncoder } from 'util';
Object.assign(globalThis, { TextEncoder, TextDecoder });

import { createGitFs, exists, list, readText, rename, writeFile } from '../../src/workspace/fsa';
import { createRepo, FALLBACK_GIT_DIR, mergeText } from '../../src/workspace/git';
import { memRoot } from '../helpers/memoryFsa';

describe('File System Access helpers', () => {
  test('write, read, list, rename', async () => {
    const root = memRoot();
    await writeFile(root, '/p/emails/a.mjml', '<mjml></mjml>');
    expect(await readText(root, 'p/emails/a.mjml')).toBe('<mjml></mjml>');
    expect((await list(root, 'p')).map((e) => e.name)).toEqual(['emails']);
    await rename(root, 'p/emails/a.mjml', 'p/emails/b.mjml');
    expect(await exists(root, 'p/emails/a.mjml')).toBe(null);
    expect(await exists(root, 'p/emails/b.mjml')).toBe('file');
  });

  test('git fs adapter reports node-style errors', async () => {
    const fs = createGitFs(memRoot()).promises;
    await expect(fs.readFile('/nope')).rejects.toMatchObject({ code: 'ENOENT' });
    await fs.mkdir('/d');
    await expect(fs.mkdir('/d')).rejects.toMatchObject({ code: 'EEXIST' });
    await fs.writeFile('/d/f', 'x');
    await expect(fs.rmdir('/d')).rejects.toMatchObject({ code: 'ENOTEMPTY' });
    expect((await fs.stat('/d/f')).isFile()).toBe(true);
    expect(await fs.readFile('/d/f', { encoding: 'utf8' })).toBe('x');
  });
});

describe('project repo', () => {
  const setup = async () => {
    const root = memRoot();
    await writeFile(root, '/proj/emails/welcome.mjml', 'one\ntwo\nthree\n');
    const repo = createRepo(root, '/proj', () => ({ name: 'Tester', email: 't@localhost' }));
    await repo.init('Create project');
    return { root, repo };
  };

  test('init commits the files; status sees edits, additions and deletions', async () => {
    const { root, repo } = await setup();
    expect(await repo.isRepo()).toBe(true);
    expect((await repo.log()).map((v) => v.message)).toEqual(['Create project']);
    expect(await repo.status()).toEqual([]);

    await writeFile(root, '/proj/emails/welcome.mjml', 'one\nTWO\nthree\n');
    await writeFile(root, '/proj/emails/new.mjml', 'new');
    expect(await repo.status()).toEqual([
      { path: 'emails/new.mjml', state: 'added' },
      { path: 'emails/welcome.mjml', state: 'modified' },
    ]);
    const oid = await repo.commitAll('Edit');
    expect(oid).toBeTruthy();
    expect(await repo.status()).toEqual([]);
    expect(await repo.commitAll('Nothing')).toBe(null);
    expect((await repo.log())[0]).toMatchObject({ message: 'Edit', author: 'Tester' });
  });

  test('restore brings an old version back as uncommitted changes', async () => {
    const { root, repo } = await setup();
    const [first] = await repo.log();
    await writeFile(root, '/proj/emails/welcome.mjml', 'changed\n');
    await writeFile(root, '/proj/emails/extra.mjml', 'x');
    await repo.commitAll('Second');
    await repo.restore(first.oid);
    expect(await readText(root, 'proj/emails/welcome.mjml')).toBe('one\ntwo\nthree\n');
    expect(await exists(root, 'proj/emails/extra.mjml')).toBe(null);
    expect((await repo.status()).map((s) => s.state).sort()).toEqual(['deleted', 'modified']);
    expect(await repo.readAt(first.oid, 'emails/welcome.mjml')).toBe('one\ntwo\nthree\n');
  });

  test('discard throws away edits and new files', async () => {
    const { root, repo } = await setup();
    await writeFile(root, '/proj/emails/welcome.mjml', 'oops');
    await writeFile(root, '/proj/emails/tmp.mjml', 'tmp');
    await repo.discard();
    expect(await readText(root, 'proj/emails/welcome.mjml')).toBe('one\ntwo\nthree\n');
    expect(await exists(root, 'proj/emails/tmp.mjml')).toBe(null);
    expect(await repo.status()).toEqual([]);
  });

  test('branches: create, switch (refused when dirty), merge cleanly', async () => {
    const { root, repo } = await setup();
    await repo.createBranch('redesign');
    expect(await repo.currentBranch()).toBe('redesign');
    await writeFile(root, '/proj/emails/welcome.mjml', 'one\ntwo\nthree\nfour\n');
    await repo.commitAll('Add four');

    await writeFile(root, '/proj/emails/welcome.mjml', 'dirty');
    await expect(repo.switchBranch('main')).rejects.toMatchObject({ code: 'EDIRTY' });
    await repo.discard();
    await repo.switchBranch('main');
    expect(await readText(root, 'proj/emails/welcome.mjml')).toBe('one\ntwo\nthree\n');

    await writeFile(root, '/proj/emails/welcome.mjml', 'zero\none\ntwo\nthree\n');
    await repo.commitAll('Add zero');
    expect(await repo.mergeConflicts('redesign')).toEqual([]);
    await repo.merge('redesign');
    expect(await readText(root, 'proj/emails/welcome.mjml')).toBe('zero\none\ntwo\nthree\nfour\n');
    expect((await repo.branches()).sort()).toEqual(['main', 'redesign']);
  });

  test('merge conflicts are listed, then resolved by picking a side', async () => {
    const { root, repo } = await setup();
    await repo.createBranch('b');
    await writeFile(root, '/proj/emails/welcome.mjml', 'one\nTHEIRS\nthree\n');
    await repo.commitAll('theirs');
    await repo.switchBranch('main');
    await writeFile(root, '/proj/emails/welcome.mjml', 'one\nOURS\nthree\n');
    await repo.commitAll('ours');

    const conflicts = await repo.mergeConflicts('b');
    expect(conflicts.map((c) => c.path)).toEqual(['emails/welcome.mjml']);
    await repo.merge('b', { 'emails/welcome.mjml': 'theirs' });
    expect(await readText(root, 'proj/emails/welcome.mjml')).toBe('one\nTHEIRS\nthree\n');
    expect((await repo.log())[0].parents).toHaveLength(2);
  });

  test('merge: delete/modify, add/add and binary conflicts resolve by side', async () => {
    const { root, repo } = await setup();
    const png = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0xfe, n]);
    await writeFile(root, '/proj/assets/a.png', png(1));
    await writeFile(root, '/proj/emails/gone.mjml', 'x\n');
    await repo.commitAll('base');
    await repo.createBranch('b');
    await writeFile(root, '/proj/assets/a.png', png(2));
    await writeFile(root, '/proj/emails/new.mjml', 'theirs\n');
    await writeFile(root, '/proj/emails/gone.mjml', 'edited\n');
    await repo.commitAll('theirs');
    await repo.switchBranch('main');
    await writeFile(root, '/proj/assets/a.png', png(3));
    await writeFile(root, '/proj/emails/new.mjml', 'ours\n');
    await createGitFs(root).promises.unlink('/proj/emails/gone.mjml');
    await repo.commitAll('ours');

    const conflicts = await repo.mergeConflicts('b');
    expect(conflicts.map((c) => c.path)).toEqual(['assets/a.png', 'emails/gone.mjml', 'emails/new.mjml']);
    expect(conflicts[0].ours).toBe('(binary file)');
    await repo.merge('b', { 'assets/a.png': 'theirs', 'emails/new.mjml': 'ours', 'emails/gone.mjml': 'ours' });
    const fs = createGitFs(root).promises;
    expect(Array.from(new Uint8Array((await fs.readFile('/proj/assets/a.png')) as any))).toEqual(Array.from(png(2)));
    expect(await readText(root, 'proj/emails/new.mjml')).toBe('ours\n');
    expect(await exists(root, 'proj/emails/gone.mjml')).toBe(null);
    expect((await repo.log())[0].parents).toHaveLength(2);
    expect(await repo.isDirty()).toBe(false);
  });

  test('merge: fast-forward', async () => {
    const { root, repo } = await setup();
    await repo.createBranch('b');
    await writeFile(root, '/proj/emails/welcome.mjml', 'ff\n');
    const tip = await repo.commitAll('ahead');
    await repo.switchBranch('main');
    await repo.merge('b');
    expect(await repo.head()).toBe(tip);
    expect(await readText(root, 'proj/emails/welcome.mjml')).toBe('ff\n');
  });

  test('falls back to .mahmail-history when Chromium FSA blocks .git', async () => {
    const root = memRoot({ blockDotGit: true });
    await writeFile(root, '/proj/emails/welcome.mjml', 'hello\n');
    const repo = createRepo(root, '/proj', () => ({ name: 'Tester', email: 't@localhost' }));
    await repo.init('Create project');

    expect(await exists(root, `/proj/${FALLBACK_GIT_DIR}`)).toBe('directory');
    expect(await repo.isRepo()).toBe(true);
    expect(await repo.status()).toEqual([]);
    expect((await repo.log()).map((v) => v.message)).toEqual(['Create project']);

    // Reopening from scratch detects the fallback gitdir and works identically.
    const reopened = createRepo(root, '/proj', () => ({ name: 'Tester', email: 't@localhost' }));
    expect(await reopened.isRepo()).toBe(true);
    expect(await reopened.status()).toEqual([]);

    await writeFile(root, '/proj/emails/welcome.mjml', 'updated\n');
    expect(await reopened.status()).toEqual([{ path: 'emails/welcome.mjml', state: 'modified' }]);
    await reopened.commitAll('Edit');
    expect(await reopened.status()).toEqual([]);

    await reopened.createBranch('alt');
    expect((await reopened.branches()).sort()).toEqual(['alt', 'main']);
    await reopened.switchBranch('main');
    expect(await reopened.currentBranch()).toBe('main');
  });
});

test('mergeText: clean three-way merge and conflicts', () => {
  expect(mergeText('a\nb\nc', 'A\nb\nc', 'a\nb\nC')).toEqual({ clean: true, text: 'A\nb\nC' });
  expect(mergeText('a', 'x', 'y').clean).toBe(false);
});
