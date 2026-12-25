/** Lines that differ from the last version: finding them, and putting one change back. */
import { ChangeMarks, MarkedCode, createChangeMarks } from '../../src/codeEditor/changeMarks';
import { lineChanges, splitLines } from '../../src/core/lineDiff';

/** The old lines with every change applied must be the new ones. */
const applied = (old: string[], now: string[]) => {
  const out: string[] = [];
  let at = 0;
  for (const c of lineChanges(old, now)) {
    out.push(...old.slice(at, c.was), ...now.slice(c.now, c.nowEnd));
    at = c.wasEnd;
  }
  return [...out, ...old.slice(at)];
};
let seed = 7;
const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
const edited = (lines: string[]) => {
  const out = [...lines];
  for (let i = 0; i < 1 + random(5); i++) out.splice(random(out.length + 1), random(3), ...Array.from({ length: random(3) }, () => `n${random(4)}`));
  return out;
};

/** An editor of plain text. */
const code = (text: string) => {
  const state = { text, marks: [] as unknown[] };
  const ops = {
    getInputValue: () => state.text,
    setChanges: (m: unknown[]) => (state.marks = m),
    applySourceEdit: (a: number, b: number, t: string) => ((state.text = state.text.slice(0, a) + t + state.text.slice(b)), true),
  } as unknown as MarkedCode;
  return { state, ops };
};
const marksOf = async (base: string | null, now: string) => {
  const { state, ops } = code(now);
  const marks: ChangeMarks = createChangeMarks({ code: () => ops, current: () => 'a.html', base: async () => base, show: () => {} });
  marks.reset();
  await new Promise((r) => setTimeout(r));
  return { state, marks };
};

test('the changes turn the old lines into the new ones, and are few', () => {
  expect(lineChanges(['a', 'b', 'c'], ['a', 'x', 'c'])).toEqual([{ was: 1, wasEnd: 2, now: 1, nowEnd: 2 }]);
  expect(lineChanges(['a', 'b'], ['a', 'b'])).toEqual([]);
  expect(lineChanges(['a', 'b', 'c', 'd'], ['b', 'c', 'x', 'd'])).toHaveLength(2);
  for (let i = 0; i < 400; i++) {
    const old = Array.from({ length: random(12) }, () => `n${random(5)}`);
    const now = edited(old);
    expect(applied(old, now)).toEqual(now);
  }
});

test('new, changed and taken-out lines are told apart', async () => {
  const { state } = await marksOf('a\nb\nc\nd\ne', 'a\nB\nc\ne\nf');
  expect(state.marks).toMatchObject([
    { kind: 'modified', first: 2, last: 2, was: 'b' },
    { kind: 'deleted', first: 3, last: 3, was: 'd' },
    { kind: 'added', first: 5, last: 5 },
  ]);
});

test('a new file and one without versions have no marks', async () => {
  expect((await marksOf(null, 'a\nb')).marks.any()).toBe(false);
});

test('Windows line endings alone are no change', async () => {
  expect((await marksOf('a\nb\n', 'a\r\nb\r\n')).marks.any()).toBe(false);
});

test.each(['\n', '\r\n'])('putting every change back gives the old text (%j)', async (eol) => {
  for (let i = 0; i < 80; i++) {
    const old = Array.from({ length: 1 + random(10) }, () => `n${random(5)}`);
    const now = edited(old);
    // Without a line break nothing says which kind the text has.
    if (now.length < 2) continue;
    const { state, marks } = await marksOf(old.join('\n'), now.join(eol));
    for (let n = 0; n < 40 && marks.any(); n++) marks.putBack((state.marks[0] as { first: number }).first);
    expect(splitLines(state.text)).toEqual(old);
  }
});
