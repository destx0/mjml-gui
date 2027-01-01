/** Three-way merges: the same answers as Git's own. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mergeLines } from '../../src/core/merge3';
import { mergeText } from '../../src/workspace/gitRepo';

const l = (s: string) => (s ? s.split(' ') : []);

test('what one side changed is taken, what both changed alike is taken once', () => {
  expect(mergeLines(l('a b c d'), l('A b c d'), l('a b c'))).toEqual([{ ok: l('A b c') }]);
  expect(mergeLines(l('a b c'), l('a x c'), l('a x c'))).toEqual([{ ok: l('a x c') }]);
  expect(mergeLines([], [], [])).toEqual([]);
});

test('lines next to each other are one place, and a place both changed is left open', () => {
  expect(mergeLines(l('a b c'), l('A b c'), l('a B c'))).toEqual([{ ours: l('A b'), base: l('a b'), theirs: l('a B') }, { ok: ['c'] }]);
  // Added by both at the same spot; deleted here and changed there.
  expect(mergeLines(l('a b'), l('a x b'), l('a y b'))).toEqual([{ ok: ['a'] }, { ours: ['x'], base: [], theirs: ['y'] }, { ok: ['b'] }]);
  expect(mergeLines(l('a b c'), l('a c'), l('a B c'))).toEqual([{ ok: ['a'] }, { ours: [], base: ['b'], theirs: ['B'] }, { ok: ['c'] }]);
});

test('200 random merges: clean when Git’s is, with the same text', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mahmail-merge-'));
  let seed = 7;
  const r = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const edit = (lines: string[]) => {
    const out = [...lines];
    for (let i = r(4); i >= 0; i--) {
      const at = r(out.length + 1);
      const kind = r(3);
      if (!kind) out.splice(at, 0, `n${r(5)}`);
      else if (kind === 1) out.splice(at, 1 + r(2));
      else if (at < out.length) out[at] = `c${r(5)}`;
    }
    return out;
  };
  for (let i = 0; i < 200; i++) {
    const base = Array.from({ length: 4 + r(14) }, () => `l${r(9)}`);
    const texts = [base, edit(base), edit(base)].map((x) => `${x.join('\n')}\n`);
    ['base', 'ours', 'theirs'].forEach((f, j) => fs.writeFileSync(path.join(dir, f), texts[j]));
    const git = spawnSync('git', ['merge-file', '-p', '--diff-algorithm=minimal', 'ours', 'base', 'theirs'], { cwd: dir, encoding: 'utf8' });
    const we = mergeText(texts[0], texts[1], texts[2]);
    expect(we.clean, texts.join('---\n')).toBe(git.status === 0);
    if (we.clean) expect(we.text).toBe(git.stdout);
  }
  fs.rmSync(dir, { recursive: true });
});
