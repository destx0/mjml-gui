import { describe, expect, test } from 'vitest';
import { DERIVED_NAME, buildStudioTree, compareByRank, entryAt, seriesOf, stemOf } from '../../src/htmlTools/studioTree';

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

  test('numbered files (a script’s test cases) group under their name; one alone stays put', () => {
    const up = (id: string, name: string) => ({ id, name, dir: '', kind: 'upload' as const });
    const t = buildStudioTree(
      [up('a', 'promo-2.vm'), up('b', 'promo-10.vm'), up('c', 'promo-1.vm'), up('d', 'other-1.vm'), up('e', 'promo-3.html'), up('f', 'promo.vm')],
      (id) => (id === 'b' ? data(['C1']) : null),
      false,
    );
    expect(t.paths).toEqual([
      'other-1.vm',
      'promo/',
      'promo/promo-1.vm',
      'promo/promo-2.vm',
      'promo-3.html',
      'promo/promo-10/',
      'promo/promo-10/promo-10.vm',
      'promo/promo-10/job.xml',
      `promo/promo-10/${DERIVED_NAME}`,
      'promo/promo-10/cases/',
      'promo/promo-10/cases/C1',
      'promo.vm',
    ]);
    expect(entryAt(t, 'promo')).toEqual({ kind: 'series', count: 3 });
  });

  test('series names', () => {
    expect(seriesOf('promo-12.vm')).toEqual({ stem: 'promo', ext: '.vm' });
    expect(seriesOf('Bad BPS_3.vm.html')).toEqual({ stem: 'Bad BPS', ext: '.vm.html' });
    expect(seriesOf('promo.vm')).toBeNull();
    expect(seriesOf('2024.vm')).toBeNull();
  });

  test('a folder email in its own dedicated subfolder collapses into a single group folder (no double nesting)', () => {
    const t = buildStudioTree(
      [
        { id: 'a', name: 'bad-bps.vm.html', dir: 'bad-bps', kind: 'folder' },
        { id: 'b', name: 'welcome.vm', dir: 'campaigns/welcome', kind: 'folder' },
      ],
      (id) => (id === 'a' ? data(['Case1'], 'APS-B001B.xml') : data(['C1'], 'job.xml')),
      true,
      { names: ['logo.png'], show: true, showMap: true },
    );
    expect(t.paths).toEqual([
      'bad-bps/',
      'bad-bps/bad-bps.vm.html',
      'bad-bps/APS-B001B.xml',
      `bad-bps/${DERIVED_NAME}`,
      'bad-bps/cases/',
      'bad-bps/cases/Case1',
      'campaigns/',
      'campaigns/welcome/',
      'campaigns/welcome/welcome.vm',
      'campaigns/welcome/job.xml',
      `campaigns/welcome/${DERIVED_NAME}`,
      'campaigns/welcome/cases/',
      'campaigns/welcome/cases/C1',
      'Image library/',
      'Image library/cid-map.json',
      'Image library/logo.png',
    ]);
    expect(t.groupPath.get('a')).toBe('bad-bps/');
    expect(t.docPath.get('a')).toBe('bad-bps/bad-bps.vm.html');
    expect(t.groupPath.get('b')).toBe('campaigns/welcome/');
    expect(t.cidMapPath).toBe('Image library/cid-map.json');
    expect(entryAt(t, 'Image library/cid-map.json')).toEqual({ kind: 'cidmap' });
  });

  test('stem', () => {
    expect(stemOf('bad-bps.vm.html')).toBe('bad-bps');
    expect(stemOf('a.htm')).toBe('a');
  });
});
