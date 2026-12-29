import { describe, expect, test } from 'vitest';
import { DERIVED_NAME, buildStudioTree, compareByRank, entryAt, seriesOf, stemOf } from '../../src/htmlTools/studioTree';

describe('Studio files tree', () => {
  const data = (cases: string[], xmlName = 'job.xml') => ({ xmlName, cases });

  test('an email with test data stays at its level and opens to its XML, derived.vm, cases/', () => {
    const t = buildStudioTree(
      [
        { id: 'a', name: 'bad-bps.vm.html', dir: '', kind: 'upload' },
        { id: 'b', name: 'promo.vm', dir: '', kind: 'upload' },
      ],
      (id) => (id === 'a' ? data(['Case1', 'Case/2', 'Case1']) : null),
      false,
    );
    expect(t.paths).toEqual([
      'bad-bps.vm.html/',
      'bad-bps.vm.html/job.xml',
      `bad-bps.vm.html/${DERIVED_NAME}`,
      'bad-bps.vm.html/cases/',
      'bad-bps.vm.html/cases/Case1',
      'bad-bps.vm.html/cases/Case∕2',
      'bad-bps.vm.html/cases/Case1 (2)',
      'promo.vm',
    ]);
    expect(entryAt(t, 'bad-bps.vm.html')).toEqual({ kind: 'doc', id: 'a' });
    expect(entryAt(t, 'bad-bps.vm.html/cases/Case1 (2)')).toEqual({ kind: 'case', id: 'a', index: 2 });
    expect(t.docPath.get('a')).toBe('bad-bps.vm.html/');
    expect(t.xmlPath.get('a')).toBe('bad-bps.vm.html/job.xml');
    expect(t.casePaths.get('a')).toHaveLength(3);
  });

  test('a folder says whether its emails are Velocity or HTML; a mixed one says neither', () => {
    const file = (path: string) => ({ id: path, name: path.split('/').pop()!, dir: path.split('/').slice(0, -1).join('/'), kind: 'folder' as const });
    const docs = ['letters/a.vm', 'letters/uk/b.vm.html', 'web/c.html', 'web/d.htm', 'mixed/e.vm', 'mixed/f.html', 'out/HTML/g.html', 'out/vm/h.vm', 'out/vm/i.html'].map(file);
    const t = buildStudioTree([...docs, { id: 'u', name: 'u.vm', dir: '', kind: 'upload' }], () => null, true);
    const holds = (path: string) => {
      const e = entryAt(t, path);
      return e?.kind === 'dir' ? e.holds : e;
    };
    expect(['letters', 'letters/uk', 'web', 'mixed', 'out', 'out/HTML', 'out/vm', 'Added here'].map(holds)).toEqual(['vm', 'vm', 'html', undefined, undefined, 'html', 'vm', undefined]);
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
    expect(t.xmlPath.get('f1')).toBe('letters.vm/letters.vm');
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
      'promo/promo-10.vm/',
      'promo/promo-10.vm/job.xml',
      `promo/promo-10.vm/${DERIVED_NAME}`,
      'promo/promo-10.vm/cases/',
      'promo/promo-10.vm/cases/C1',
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

  test('a folder email in its own dedicated subfolder shows without that folder', () => {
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
      'bad-bps.vm.html/',
      'bad-bps.vm.html/APS-B001B.xml',
      `bad-bps.vm.html/${DERIVED_NAME}`,
      'bad-bps.vm.html/cases/',
      'bad-bps.vm.html/cases/Case1',
      'campaigns/',
      'campaigns/welcome.vm/',
      'campaigns/welcome.vm/job.xml',
      `campaigns/welcome.vm/${DERIVED_NAME}`,
      'campaigns/welcome.vm/cases/',
      'campaigns/welcome.vm/cases/C1',
      'Image library/',
      'Image library/cid-map.json',
      'Image library/logo.png',
    ]);
    expect(t.docPath.get('a')).toBe('bad-bps.vm.html/');
    expect(t.cidMapPath).toBe('Image library/cid-map.json');
    expect(entryAt(t, 'Image library/cid-map.json')).toEqual({ kind: 'cidmap' });
  });

  test('emails share a level with data or without, each in its own folder or not', () => {
    const f = (id: string, name: string, dir: string) => ({ id, name, dir, kind: 'folder' as const });
    const top = (docs: ReturnType<typeof f>[]) => buildStudioTree(docs, (id) => (id === 'b' ? data([]) : null), true).paths.filter((p) => !p.slice(0, -1).includes('/'));
    expect(top([f('c', 'c.vm', 'c'), f('a', 'a.vm', ''), f('b', 'b.vm', 'b')])).toEqual(['a.vm', 'b.vm/', 'c.vm']);
    // Of another name, shared, or in the way of one beside it: the folder says something.
    expect(top([f('b', 'index.vm', 'b')])).toEqual(['b/']);
    expect(top([f('a', 'x.vm', 'x'), f('b', 'y.vm', 'x')])).toEqual(['x/']);
    expect(top([f('a', 'x.vm', ''), f('b', 'x.vm', 'x')])).toEqual(['x.vm', 'x/']);
  });

  test('stem', () => {
    expect(stemOf('bad-bps.vm.html')).toBe('bad-bps');
    expect(stemOf('a.htm')).toBe('a');
  });
});
