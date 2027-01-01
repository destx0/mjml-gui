/**
 * @vitest-environment node
 */
import { TextDecoder, TextEncoder } from 'util';
Object.assign(globalThis, { TextEncoder, TextDecoder });

import { writeFile } from '../../src/workspace/fsa';
import { createRepo, GraphVersion } from '../../src/workspace/git';
import { computeGitGraph, renderContinuationRailHtml, renderGraphCellHtml, WORKING_TREE_OID } from '../../src/versions/gitGraph';
import { memRoot } from '../helpers/memoryFsa';

describe('git DAG (graphLog, branchRefs, diffCommits, workingDiff)', () => {
  test('walks multiple branches and merges in topological order with branch refs', async () => {
    const root = memRoot();
    await writeFile(root, '/proj/emails/welcome.mah', '<body><p>v1</p></body>\n');
    const repo = createRepo(root, '/proj', () => ({ author: { name: 'Tester', email: 't@localhost' } }));
    const c1 = (await repo.init('Initial'))!;

    await repo.createBranch('feature');
    await writeFile(root, '/proj/styles/theme.css', ':root { --ink: #111; }\n');
    const cFeat = (await repo.commitAll('Add theme'))!;

    await repo.switchBranch('main');
    await writeFile(root, '/proj/emails/welcome.mah', '<body><p>v2 on main</p></body>\n');
    const cMain = (await repo.commitAll('Update main'))!;

    const graphBeforeMerge = await repo.graphLog();
    expect(graphBeforeMerge.headOid).toBe(cMain);
    expect(graphBeforeMerge.branches.map((b) => b.name).sort()).toEqual(['feature', 'main']);
    const oidsBefore = graphBeforeMerge.commits.map((c) => c.oid);
    expect(oidsBefore).toHaveLength(3);
    // Children must appear above their parent c1.
    expect(oidsBefore.indexOf(cMain)).toBeLessThan(oidsBefore.indexOf(c1));
    expect(oidsBefore.indexOf(cFeat)).toBeLessThan(oidsBefore.indexOf(c1));

    const merged = await repo.merge('feature');
    expect(merged.oid).toBeTruthy();

    const graphAfterMerge = await repo.graphLog();
    expect(graphAfterMerge.commits[0].oid).toBe(merged.oid);
    expect(graphAfterMerge.commits[0].parents).toEqual([cMain, cFeat]);
    expect(graphAfterMerge.commits[0].refs.map((r) => r.name)).toContain('main');
  });

  test('diffCommits and workingDiff return accurate before/after text and states', async () => {
    const root = memRoot();
    await writeFile(root, '/proj/emails/welcome.mah', '<p>one</p>\n');
    const repo = createRepo(root, '/proj', () => ({ author: { name: 'Tester', email: 't@localhost' } }));
    const c1 = (await repo.init('Init'))!;

    const rootDiff = await repo.diffCommits(null, c1);
    expect(rootDiff).toEqual([{ path: 'emails/welcome.mah', state: 'added', before: null, after: '<p>one</p>\n', binary: false }]);

    await writeFile(root, '/proj/emails/welcome.mah', '<p>two</p>\n');
    await writeFile(root, '/proj/styles/system.css', '.a { color: red; }\n');
    const wip = await repo.workingDiff();
    expect(wip).toEqual([
      { path: 'emails/welcome.mah', state: 'modified', before: '<p>one</p>\n', after: '<p>two</p>\n', binary: false },
      { path: 'styles/system.css', state: 'added', before: null, after: '.a { color: red; }\n', binary: false },
    ]);

    const c2 = (await repo.commitAll('Update + add style'))!;
    const c2Diff = await repo.diffCommits(c1, c2);
    expect(c2Diff).toEqual(wip);
  });
});

describe('computeGitGraph layout & SVG renderer', () => {
  const mk = (oid: string, parents: string[], refs: GraphVersion['refs'] = []): GraphVersion => ({
    oid,
    message: oid,
    author: 'Tester',
    timestamp: 1000,
    parents,
    refs,
  });

  test('assigns distinct swimlanes for diverged branches and merges them back cleanly', () => {
    // Topological order: merge (m) → main2 (b) + feat1 (f) → root (r)
    const commits: GraphVersion[] = [
      mk('m', ['b', 'f'], [{ name: 'main', oid: 'm', current: true }]),
      mk('b', ['r']),
      mk('f', ['r'], [{ name: 'feature', oid: 'f', current: false }]),
      mk('r', []),
    ];

    const layout = computeGitGraph(commits, { headOid: 'm', hasWorkingChanges: true });
    expect(layout.laneCount).toBe(2);
    expect(layout.rows.map((r) => r.oid)).toEqual([WORKING_TREE_OID, 'm', 'b', 'f', 'r']);

    const wipRow = layout.rows[0];
    expect(wipRow.isWorkingTree).toBe(true);
    expect(wipRow.col).toBe(0);

    const mergeRow = layout.rows[1];
    expect(mergeRow.isHead).toBe(true);
    expect(mergeRow.isMerge).toBe(true);
    expect(mergeRow.col).toBe(0);
    // Branches out to lane 0 (first parent) and lane 1 (second parent).
    expect(mergeRow.bottomSegments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fromCol: 0, toCol: 0 }),
        expect.objectContaining({ fromCol: 0, toCol: 1 }),
      ]),
    );

    const featRow = layout.rows[3];
    expect(featRow.col).toBe(1);
    // Converges back into root on lane 0.
    expect(featRow.bottomSegments).toEqual(expect.arrayContaining([expect.objectContaining({ fromCol: 1, toCol: 0 })]));

    const rootRow = layout.rows[4];
    expect(rootRow.col).toBe(0);
    expect(rootRow.continuationLanes).toEqual([]);

    // SVG helpers produce valid markup for node + continuation rails.
    expect(renderGraphCellHtml(mergeRow, layout.laneCount)).toContain('<svg');
    expect(renderContinuationRailHtml(mergeRow, layout.laneCount)).toContain('<line');
  });
});
