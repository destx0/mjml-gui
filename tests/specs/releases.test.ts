import grapesjs, { Editor } from 'grapesjs';
import { flushSync } from 'svelte';
import grapesJSMJML from '../../src';
import { cmdReleases, evReleases } from '../../src/core/contracts';
import { APP_VERSION } from '../../src/core/version';
import { ERAS, RELEASES } from '../../src/releases/data';
import type { ReleasesHandle } from '../../src/releases/page';
import { KINDS, chaptersOf, compareVersions, eraDates, filterEras, piecesOf, releaseId, releaseText } from '../../src/releases/search';
import type { Release } from '../../src/releases/types';
import { OMARCHY_THEMES, contrastRatio, deriveThemeTokens, mixHex } from '../../src/ui/themeTokens';
import pkg from '../../package.json';

const counted = RELEASES.filter((r) => !r.early);
const early = RELEASES.filter((r) => r.early);
const lines = (r: Release) => KINDS.flatMap((k) => r[k.id] || []);
const found = (query: string, filter: Parameters<typeof filterEras>[2] = 'all') => filterEras(ERAS, query, filter).flatMap((e) => e.releases);

describe('what the release log says', () => {
  test('every counted version once, from 1.74.0 back to the first', () => {
    expect(counted.length).toBeGreaterThanOrEqual(123);
    expect(counted.map((r) => r.version)).toContain('1.74.0');
    expect(counted[counted.length - 1].version).toBe('1.0.9');
    expect(new Set(counted.map((r) => r.version)).size).toBe(counted.length);
    counted.forEach((r) => expect(r.version).toMatch(/^\d+\.\d+\.\d+$/));
  });

  test('no step of the numbering is missing', () => {
    counted.slice(0, -1).forEach((r, i) => {
      const [a, b, c] = r.version.split('.').map(Number);
      const [x, y, z] = counted[i + 1].version.split('.').map(Number);
      const next = (a === x && ((b === y && c === z + 1) || (b === y + 1 && c === 0))) || (a === x + 1 && b === 0 && c === 0);
      expect(next, `${counted[i + 1].version} → ${r.version}`).toBe(true);
    });
  });

  test('newest first, by version and by day', () => {
    RELEASES.slice(1).forEach((r, i) => {
      expect(RELEASES[i].date >= r.date, `${RELEASES[i].title} / ${r.title}`).toBe(true);
      expect(compareVersions(RELEASES[i].version, r.version)).toBeGreaterThanOrEqual(0);
    });
  });

  test('builds from before versions were counted all say 1.0.8, back to the first day', () => {
    expect(early.every((r) => r.version === '1.0.8')).toBe(true);
    expect(RELEASES[RELEASES.length - 1].date).toBe('2026-10-06');
  });

  test('each has a real day, a headline, a summary and something that changed', () => {
    RELEASES.forEach((r) => {
      expect(new Date(r.date).toISOString().slice(0, 10)).toBe(r.date);
      expect(r.title.trim().length).toBeGreaterThan(5);
      expect(r.title).not.toMatch(/\.$/);
      expect(r.summary.trim()).toMatch(/\S{2,}.*[.?!]$/);
      expect(lines(r).length, r.title).toBeGreaterThan(0);
      expect(new Set(lines(r)).size).toBe(lines(r).length);
      [r.title, r.summary, ...lines(r)].forEach((t) => expect(t.split('`').length % 2, t).toBe(1));
    });
    ERAS.forEach((e) => expect(e.title && e.summary && e.releases.length).toBeTruthy());
  });

  test('text knows `code` only: other marks would show as they are', () => {
    RELEASES.forEach((r) => {
      const story = r.story ? [...r.story.moving, ...r.story.diagrams.flatMap((d) => [d.title, d.text]), ...r.story.changes.flatMap((c) => [c.what, c.before, c.now]), ...r.story.chapters.flatMap((c) => [c.title, c.text])] : [];
      [r.title, r.summary, ...lines(r), ...story].forEach((t) => {
        expect(t).not.toMatch(/\*\*|<\/?b>/);
        expect(t.split('`').length % 2, t).toBe(1);
      });
    });
  });

  test('addresses are unique and need no escaping', () => {
    const ids = RELEASES.map(releaseId);
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => expect(encodeURIComponent(id)).toBe(id));
  });

  test('never ahead of the app itself', () => {
    expect(APP_VERSION).toBe(pkg.version);
    expect(compareVersions(RELEASES[0].version, APP_VERSION)).toBeLessThanOrEqual(0);
  });
});

describe('finding a release', () => {
  test('nothing asked: everything as it is', () => {
    expect(filterEras(ERAS, '  ')).toBe(ERAS);
  });

  test('by version: all of it', () => {
    const [r, ...others] = found('v1.60.0');
    expect(others).toEqual([]);
    expect(lines(r)).toEqual(lines(RELEASES.find((x) => x.version === '1.60.0')!));
  });

  test('by headline, by day, by words of a line', () => {
    expect(found('command palette').map((r) => r.version)).toContain('1.22.0');
    expect(found('october 6').map((r) => r.date)).toEqual(['2026-10-06']);
    expect(found('1.6').map((r) => r.version)).not.toContain('1.16.0');
    const [undo] = found('Selecting something is no longer an undo step');
    expect(undo.version).toBe('1.21.1');
    expect(lines(undo)).toEqual(['Selecting something is no longer an undo step.']);
  });

  test('a kind leaves only its lines, and releases that have any', () => {
    const fixes = found('', 'fixes');
    expect(fixes.length).toBeGreaterThan(20);
    fixes.forEach((r) => expect([r.features, r.improvements, !!r.fixes?.length]).toEqual([[], [], true]));
    expect(found('v1.60.0', 'fixes')).toEqual([]);
  });

  test('a slip of the finger is forgiven, nonsense is not found', () => {
    expect(found('comand palete').map((r) => r.version)).toContain('1.22.0');
    expect(filterEras(ERAS, 'zzzqqq')).toEqual([]);
  });

  test('a major version: every line in one chapter, and a search leaves the chapters that have it', () => {
    const two = RELEASES.find((r) => r.version === '2.0.0')!;
    expect(chaptersOf(two)).toHaveLength(two.story!.chapters.length);
    expect(chaptersOf(two).flatMap((c) => KINDS.flatMap((k) => c[k.id] || [])).sort()).toEqual(lines(two).sort());
    const [hit] = found('Git LFS').filter((r) => r.version === '2.0.0');
    expect(chaptersOf(hit).map((c) => [c.title, KINDS.flatMap((k) => c[k.id] || [])])).toEqual([['Versions', ['Line endings and Git LFS follow this computer’s own Git settings.']]]);
    expect(chaptersOf(found('', 'fixes').find((r) => r.version === '2.0.0')!).map((c) => c.title)).toEqual(['Folders']);
    const text = releaseText(two);
    [...lines(two), ...two.story!.moving, two.story!.changes[0].now].forEach((t) => expect(text).toContain(t.replace(/`/g, '')));
  });

  test('does not touch the data', () => {
    const before = JSON.stringify(ERAS);
    found('outlook', 'fixes');
    expect(JSON.stringify(ERAS)).toBe(before);
  });
});

describe('how it is shown', () => {
  test('code and the searched words in a line', () => {
    expect(piecesOf('Drag an `#if` around', 'IF drag')).toEqual([
      { text: 'Drag', code: false, hit: true },
      { text: ' an ', code: false, hit: false },
      { text: '#', code: true, hit: false },
      { text: 'if', code: true, hit: true },
      { text: ' around', code: false, hit: false },
    ]);
    expect(piecesOf('a (b', '(')).toHaveLength(3);
  });

  test('dates of a stretch, and a release as text', () => {
    expect(eraDates(ERAS[ERAS.length - 1])).toBe('Oct 6 – Dec 11, 2026');
    expect(releaseText(RELEASES.find((r) => r.version === '1.59.2')!)).toMatch(/^mahMail v1\.59\.2 · December 25, 2026\nDrag a block out of its condition\n\n.+\n\nFixes\n- /);
  });

  // The tag's colours, as ReleaseEntry.svelte mixes them, on the page's ground.
  test('tags and small text read at 4.5:1 in every theme', () => {
    OMARCHY_THEMES.map(deriveThemeTokens).forEach(({ id, vars }) => {
      const ground = mixHex(vars['--mj-canvas'], vars['--mj-bg'], 0.55);
      KINDS.forEach(({ tone }) => {
        const text = mixHex(vars['--mj-fg'], vars[tone], 0.6);
        expect(contrastRatio(text, mixHex(ground, vars[tone], 0.1)), `${id} ${tone}`).toBeGreaterThanOrEqual(4.5);
      });
      expect(contrastRatio(vars['--mj-fg-2'], ground), `${id} --mj-fg-2`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(vars['--mj-accent'], ground), `${id} --mj-accent`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(vars['--mj-accent-fg'], vars['--mj-accent']), `${id} --mj-accent-fg`).toBeGreaterThanOrEqual(4.5);
    });
  });
});

describe('the page', () => {
  let editor: Editor;
  const root = () => document.querySelector<HTMLElement>('[data-page="releases"]')!;
  const open = async () => {
    await (editor.runCommand(cmdReleases) as ReleasesHandle).ready;
    flushSync();
  };
  const search = async (text: string) => {
    const field = root().querySelector<HTMLInputElement>('input[type="search"]')!;
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 150));
    flushSync();
  };
  const press = (key: string) => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    flushSync();
  };

  beforeEach(async () => {
    history.replaceState(null, '', '/');
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    await new Promise<void>((done) => editor.on('change:readyLoad', () => done()));
  });
  afterEach(() => editor.destroy());

  test('opens once with every release, says which version this is, and closes', async () => {
    const events: boolean[] = [];
    editor.on(evReleases, (on: boolean) => events.push(on));
    await open();
    expect(root().querySelector('header h1')!.textContent).toBe('Release log');
    expect(root().querySelector('[data-version]')!.textContent).toBe(`v${pkg.version}`);
    expect(root().querySelector('[data-count]')!.textContent).toBe(`${RELEASES.length} releases`);
    expect(root().querySelectorAll('article').length).toBe(RELEASES.length);
    editor.runCommand(cmdReleases);
    expect(document.querySelectorAll('[data-page="releases"]').length).toBe(1);
    editor.stopCommand(cmdReleases);
    expect(root()).toBeNull();
    expect(events).toEqual([true, false]);
  });

  test('closed before it has loaded: nothing opens afterwards', async () => {
    const page = editor.runCommand(cmdReleases) as ReleasesHandle;
    page.close();
    await page.ready;
    expect(document.querySelector('.page-overlay')).toBeNull();
  });

  test('search and filter narrow it; Esc clears, then closes', async () => {
    await open();
    expect([...root().querySelectorAll<HTMLElement>('[data-diagram]')].map((d) => d.dataset.diagram)).toEqual(['parts', 'saves', 'ways']);
    await search('command palette');
    const articles = () => root().querySelectorAll('article');
    expect(articles().length).toBeLessThan(RELEASES.length);
    expect(root().querySelector('mark')).toBeTruthy();
    root().querySelectorAll<HTMLElement>('[role="radio"]')[3].click();
    flushSync();
    expect(root().querySelectorAll('[data-kind]:not([data-kind="fixes"])').length).toBe(0);
    expect(root().querySelectorAll('[data-changes], [data-moving], [data-diagram]').length).toBe(0);
    await search('zzzqqq');
    expect(root().querySelector('[data-empty]')!.textContent).toContain('No release mentions “zzzqqq” in its fixes.');
    press('Escape');
    expect(articles().length).toBe(RELEASES.length);
    press('Escape');
    expect(root()).toBeNull();
  });

  test('opens at the version its address names, and J goes on from there', async () => {
    history.replaceState(null, '', '/releases#v1.60.0');
    await open();
    const current = () => root().querySelector('nav [aria-current="true"]')!.getAttribute('href');
    expect(current()).toBe('#v1.60.0');
    press('j');
    expect(current()).toBe('#v1.59.2');
    expect(location.hash).toBe('#v1.59.2');
  });
});
