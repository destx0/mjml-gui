import { describe, expect, test } from 'vitest';
import { DERIVED_NAME, buildStudioTree, compareByRank, entryAt, stemOf } from '../../src/htmlTools/studioTree';

describe('Studio files tree', () => {
  const data = (cases: string[], xmlName = 'job.xml') => ({ xmlName, cases });

  test('an email with test data is a folder: the email, its XML, derived.vm, cases/', () => {
    const t = buildStudioTree(
      [
        { id: 'a', name: 'bad-bps.vm.html', dir: '', kind: 'upload' },
        { id: 'b', name: 'promo.vm', dir: '', kind: 'upload' },
      ],
      (id) => (id === 'a' ? data(['Case1', 'Case/2', 'Case1']) : null),
      false,
    );
    expect(t.paths).toEqual([
      'bad-bps/',
      'bad-bps/bad-bps.vm.html',
      'bad-bps/job.xml',
      `bad-bps/${DERIVED_NAME}`,
      'bad-bps/cases/',
      'bad-bps/cases/Case1',
      'bad-bps/cases/Case∕2',
      'bad-bps/cases/Case1 (2)',
      'promo.vm',
    ]);
    expect(entryAt(t, 'bad-bps')).toEqual({ kind: 'group', id: 'a' });
    expect(entryAt(t, 'bad-bps/cases/Case1 (2)')).toEqual({ kind: 'case', id: 'a', index: 2 });
    expect(t.docPath.get('a')).toBe('bad-bps/bad-bps.vm.html');
    expect(t.xmlPath.get('a')).toBe('bad-bps/job.xml');
    expect(t.casePaths.get('a')).toHaveLength(3);
  });

  test('folder files keep their folders; uploads go under "Added here"; no clash with a real folder', () => {
    const t = buildStudioTree(
      [
        { id: 'u', name: 'x.html', dir: '', kind: 'upload' },
        { id: 'f2', name: 'b.vm', dir: 'letters', kind: 'folder' },
        { id: 'f1', name: 'letters.vm', dir: '', kind: 'folder' },
      ],
      (id) => (id === 'f1' ? data([], 'letters.vm') : null),
      true,
    );
    // "letters/" is a real folder: the data folder takes the file's whole name; its XML can't share the email's name.
    expect(t.groupPath.get('f1')).toBe('letters.vm/');
    expect(t.xmlPath.get('f1')).toBe('letters.vm/data-letters.vm');
    expect(t.docPath.get('f2')).toBe('letters/b.vm');
    expect(t.docPath.get('u')).toBe('Added here/x.html');
    // Sorted as built, with "Added here" last.
    const sorted = t.paths.filter((p) => !p.slice(0, -1).includes('/')).map((p) => ({ path: p, basename: p })).sort(compareByRank(t.rank));
    expect(sorted.map((x) => x.path).pop()).toBe('Added here/');
  });

  test('stem', () => {
    expect(stemOf('bad-bps.vm.html')).toBe('bad-bps');
    expect(stemOf('a.htm')).toBe('a');
  });
});
