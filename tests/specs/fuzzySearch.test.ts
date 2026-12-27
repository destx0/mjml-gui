/**
 * Every search of the app: several words in any order, a slip of the finger,
 * letters left out, and what people call a thing though its name says
 * otherwise. Those words are never shown.
 */
import { FileTree } from '@pierre/trees';
import grapesjs, { type Editor } from 'grapesjs';
import { flushSync } from 'svelte';
import mahmail from '../../src';
import { loadCompat, searchFeatures } from '../../src/compat/data';
import { cssWords } from '../../src/core/cssWords';
import { best, keep, match, wordsOf } from '../../src/core/fuzzy';
import { createDesignPanel } from '../../src/inspector';
import { loadMahSource } from '../../src/mah/editor';
import { blockWords, nameWords } from '../../src/mah/editor/blockWords';
import { mountElements } from '../../src/ui/elements';
import { groupElements, listElements, searchElements } from '../../src/ui/elements/catalog';
import { searchClasses } from '../../src/ui/classes/search';
import { listThemes } from '../../src/ui/theme';
import { themeWords } from '../../src/ui/themeWords';
import { createTreeFilter, matchingPaths } from '../../src/ui/treeFilter';

const frame = (ms = 60) => new Promise((r) => setTimeout(r, ms));

describe('the matcher', () => {
  const names = ['Button', 'Spacer', 'Save version', 'Side by side', 'Background'];
  const find = (q: string) => best(names, q, (n) => n);

  test('words in any order, letters left out, slips', () => {
    expect(find('version save')).toEqual(['Save version']);
    expect(find('spcr')).toEqual(['Spacer']);
    expect(find('bttn')).toEqual(['Button']);
    expect(find('buton')).toEqual(['Button']);
    expect(find('svv')).toEqual(['Save version']);
    expect(find('backgruond')).toEqual(['Background']);
    expect(find('zzzz')).toEqual([]);
    expect(find('')).toEqual(names);
  });

  test('forgives only when nothing is written so', () => {
    expect(best(['Bold', 'Bolt'], 'bold', (n) => n)).toEqual(['Bold']);
    expect(best(['Bolt'], 'bold', (n) => n)).toEqual(['Bolt']);
  });

  test('a name beats a hidden word, a word’s start beats its middle', () => {
    const things = [{ t: 'Box', k: 'line card' }, { t: 'Card', k: 'panel' }, { t: 'Scorecard', k: '' }];
    const found = best(things, 'card', (x) => ({ title: x.t, keywords: x.k })).map((x) => x.t);
    expect(found[0]).toBe('Card');
    expect(match(['card'], { title: 'Card' })!.score).toBeGreaterThan(match(['card'], { title: 'Box', keywords: 'card' })!.score);
    expect(match(['hr'], { title: 'Columns', keywords: 'three' })).toBeNull();
    // `keep` leaves the list in its own order.
    expect(keep(things, 'card', (x) => ({ title: x.t, keywords: x.k })).map((x) => x.t)).toEqual(['Box', 'Card', 'Scorecard']);
  });

  test('accents don’t matter', () => {
    expect(best(['Général'], 'general', (n) => n)).toEqual(['Général']);
    expect(wordsOf('  Two  Words ')).toEqual(['two', 'words']);
  });
});

describe('in the editor', () => {
  let editor: Editor;
  const SRC = '<body>\n  <box>\n    <btn href="https://a.com/">Go</btn>\n    <p>Hi</p>\n  </box>\n</body>\n';
  beforeEach(async () => {
    localStorage.clear();
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    loadMahSource(editor, { path: 'emails/T.mah', src: SRC, files: {} });
    await frame();
  });
  afterEach(() => editor.destroy());

  test('Elements: found by what they are for, best first', () => {
    const items = listElements(editor).filter((i) => !i.component);
    const first = (q: string) => searchElements(items, q)[0]?.key;
    const wanted: Record<string, string> = {
      cta: 'btn', 'call to action': 'btn', buton: 'btn', bttn: 'btn',
      hr: 'hr', separator: 'hr', line: 'hr', dvdr: 'hr',
      avatar: 'img', picture: 'img', hero: 'img',
      headline: 'h2', paragraph: 'p', bullets: 'list', testimonial: 'quote', navbar: 'menu',
      facebook: 'social', youtube: 'video', gap: 'spacer', section: 'box', card: 'box',
      '2 col': 'row-2', 'three columns': 'row-3', loop: 'foreach', html: 'raw', otherwise: 'if-else',
    };
    expect(Object.fromEntries(Object.keys(wanted).map((q) => [q, first(q)]))).toEqual(wanted);
    // A name that nearly fits: not also the hidden words that nearly do ("screenshot").
    expect(searchElements(items, 'spcr').map((i) => i.key)).toEqual(['spacer']);
    // Those that fit are together: the group of the best one is on top.
    expect(groupElements(searchElements(items, 'loop'), ['content', 'layout', 'code'], true)[0].id).toBe('code');
  });

  test('Elements: every block has other words, and none of them show', async () => {
    const builtIn = editor.Blocks.getAll().filter((b: any) => /^mahb-(?!inc-|lib-|ready-)/.test(String(b.id))) as unknown as any[];
    expect(builtIn.length).toBeGreaterThan(20);
    const own = (b: any) => new Set(blockWords(b).toLowerCase().split(/\s+/)).size;
    expect(builtIn.filter((b) => own(b) < 8).map((b) => b.id)).toEqual([]);

    const host = document.body.appendChild(document.createElement('div'));
    const panel = mountElements(editor, host);
    panel.show();
    await frame(5);
    flushSync();
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Search elements"]')!;
    input.value = 'cta';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(host.textContent).toContain('Button');
    expect(host.innerHTML).not.toMatch(/\bcta\b|call to action/i);
    panel.destroy();
  });

  test('Design: a style is found by what people call it', async () => {
    const host = document.body.appendChild(document.createElement('div'));
    const panel = createDesignPanel(editor, host);
    let btn: any;
    editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === 'btn' && (btn = c)));
    editor.select(btn);
    panel.render();
    await frame();
    const input = host.querySelector<HTMLInputElement>('.mjf-find input')!;
    const attrs = (sel: string) => Array.from(host.querySelectorAll(sel)).flatMap((r) => Array.from(r.querySelectorAll('[data-attr]')).map((n) => n.getAttribute('data-attr')!)).join(' ');
    const type = (q: string) => {
      input.value = q;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return attrs('.mjf-row[data-hit]');
    };
    for (const [q, name] of [
      ['round', 'border-radius'], ['corners', 'border-radius'], ['pill', 'border-radius'], ['raduis', 'border-radius'],
      ['bg', 'background-color'], ['fill', 'background-color'], ['backgruond', 'background-color'],
      ['inset', 'padding'], ['pdding', 'padding'], ['stroke', 'border'], ['tracking', 'letter-spacing'], ['bold', 'font-weight'], ['justify', 'align'],
    ]) expect(`${q}: ${type(q)}`).toContain(name);
    // "round" is inside "background", but that isn't what was meant.
    expect(type('round')).not.toContain('background');
    type('bg');
    expect(host.querySelectorAll('[data-best]')).toHaveLength(1);
    expect(attrs('[data-best]')).toContain('background');
    type('');
    expect(host.querySelector('[data-best], [data-miss]')).toBeNull();
    panel.destroy();
  });
});

test('other words for styles', () => {
  const has = (name: string, ...words: string[]) => words.filter((w) => !cssWords(name).split(' ').includes(w));
  expect(has('border-radius', 'corners', 'round', 'pill', 'curve', 'circular')).toEqual([]);
  expect(has('background-color', 'bg', 'fill', 'backdrop', 'surface', 'color')).toEqual([]);
  expect(has('padding-top', 'inner', 'space', 'inset', 'breathing', 'room', 'above')).toEqual([]);
  expect(has('margin', 'outer', 'space', 'gap', 'offset')).toEqual([]);
  expect(has('border', 'stroke', 'outline', 'frame', 'line')).toEqual([]);
  expect(has('max-width', 'size', 'dimensions', 'w', 'wide')).toEqual([]);
  expect(cssWords('border-radius')).not.toContain('stroke');
  expect(cssWords('made-up')).toBe('');
});

test('classes: by name, by what they do, by what that is called', () => {
  const classes: { name: string; summary: string; decls: Record<string, string> }[] = [
    { name: 'lead-text', summary: '18px', decls: { 'font-size': '18px' } },
    { name: 'pill', summary: 'radius 99px', decls: { 'border-radius': '99px' } },
    { name: 'card', summary: '', decls: { 'border-radius': '8px', 'background-color': '#fff' } },
  ];
  const find = (q: string) => searchClasses(classes, q).map((c) => c.name);
  expect(find('.card')).toEqual(['card']);
  expect(find('pill')[0]).toBe('pill');
  expect(find('round')).toEqual(['pill', 'card']);
  expect(find('bg')).toEqual(['card']);
  expect(find('ld txt')).toEqual(['lead-text']);
});

test('themes: by name, by light or dark, by colour', () => {
  const themes = listThemes();
  const find = (q: string) => best(themes, q, (t) => ({ title: t.name, keywords: themeWords(t) }));
  expect(find('evrforest')[0].name).toMatch(/everforest/i);
  expect(find('night').filter((t) => !/night/i.test(t.name) && t.mode !== 'dark')).toEqual([]);
  expect(find('green').map((t) => t.name).join()).toMatch(/everforest/i);
  expect(find('nothing like it')).toEqual([]);
});

test('compatibility: a feature by its nickname', async () => {
  await loadCompat();
  expect(searchFeatures('round corners').map((f) => f.slug)).toContain('css-border-radius');
  expect(searchFeatures('border-raduis')[0].slug).toBe('css-border-radius');
  expect(searchFeatures('gap')[0].slug).toBe('css-gap');
});

test('components by what their name stands for', () => {
  expect(nameWords('IconStat')).toContain('kpi');
  expect(nameWords('SignOff')).toContain('signature');
});

describe('file trees', () => {
  const PATHS = ['components/', 'components/FeatureCard.mah', 'emails/', 'emails/welcome/', 'emails/welcome/Welcome-letter.mah', 'emails/Pension.mah', 'styles/', 'styles/main.css'];

  test('a file with the folders it is in', () => {
    expect(matchingPaths(PATHS, 'letter welcom')).toEqual(['emails/', 'emails/welcome/', 'emails/welcome/Welcome-letter.mah']);
    expect(matchingPaths(PATHS, 'ftrcard')).toEqual(['components/', 'components/FeatureCard.mah']);
  });

  test('the real tree: a slip narrows it, and clearing brings everything back as it was', () => {
    let changed = 0;
    let tree: FileTree;
    const filter = createTreeFilter(() => tree, () => void changed++);
    tree = new FileTree({ paths: [], search: true, flattenEmptyDirectories: false, fileTreeSearchMode: 'expand-matches', onSearchChange: () => filter.onSearchChange() } as never);
    const shown = () => tree.getVisibleRows(0, tree.getVisibleCount() - 1).map((r) => r.path);
    filter.resetPaths(PATHS, { initialExpandedPaths: ['styles/'] });
    const all = ['components/', 'emails/', 'styles/', 'styles/main.css'];
    expect(shown()).toEqual(all);

    tree.setSearch('pension');
    expect(shown()).toEqual(['emails/', 'emails/Pension.mah']);
    tree.setSearch('pensoin');
    expect(shown()).toEqual(['emails/', 'emails/Pension.mah']);
    expect(tree.getFocusedPath()).toBe('emails/Pension.mah');
    tree.setSearch('letter welcom');
    expect(shown()).toEqual(['emails/', 'emails/welcome/', 'emails/welcome/Welcome-letter.mah']);
    tree.setSearch('zzzz');
    expect(shown()).toEqual([]);

    // A file made meanwhile shows when it fits; the folders that were open are remembered.
    tree.setSearch('pensoin');
    filter.resetPaths([...PATHS, 'emails/Pensions.mah'], { initialExpandedPaths: filter.openPaths().slice() });
    expect(shown()).toEqual(['emails/', 'emails/Pension.mah', 'emails/Pensions.mah']);

    tree.setSearch(null);
    expect(shown()).toEqual(all);
    expect(changed).toBe(1);

    // The one picked from the results stays in sight.
    tree.setSearch('ftrcard');
    tree.getItem('components/FeatureCard.mah')!.select();
    tree.setSearch(null);
    expect(shown()).toEqual(['components/', 'components/FeatureCard.mah', 'emails/', 'styles/', 'styles/main.css']);
    tree.cleanUp();
  });
});
