/** mahMail's own file tree: rows, folders, the filter, the keys, renaming. */
import { flushSync } from 'svelte';
import { FileTreeModel, foldersOf, mountFileTree, type TreeLook } from '../../src/ui/tree';

const PATHS = ['components/', 'components/FeatureCard.mah', 'emails/', 'emails/welcome/', 'emails/welcome/Welcome-letter.mah', 'emails/Pension.mah', 'styles/', 'styles/main.css'];
const make = (over: object = {}) => {
  const calls = { picked: [] as string[], folders: 0, renamed: [] as string[], refused: [] as string[] };
  const opts = {
    label: 'Files',
    searchLabel: 'Filter',
    look: (): TreeLook => ({}),
    onPick: (p: string) => void calls.picked.push(p),
    onFolders: () => void calls.folders++,
    rename: { can: (p: string) => !p.endsWith('/'), run: (from: string, to: string) => void calls.renamed.push(`${from} → ${to}`), refuse: (why: string) => void calls.refused.push(why) },
    ...over,
  };
  const tree = new FileTreeModel(opts);
  tree.setPaths(PATHS, ['styles/']);
  return { tree, calls, opts, shown: () => tree.rows.map((r) => r.path) };
};

test('rows: as listed, folders that are missing made, each with its place', () => {
  expect(foldersOf('a/b/c.mah')).toEqual(['a/', 'a/b/']);
  const { tree, shown } = make();
  expect(shown()).toEqual(['components/', 'emails/', 'styles/', 'styles/main.css']);
  tree.setPaths(['x/y/z.vm', 'a.vm'], ['x/', 'x/y/']);
  expect(tree.rows).toEqual([
    { path: 'x/', name: 'x', folder: true, level: 1, open: true, place: 1, of: 2 },
    { path: 'x/y/', name: 'y', folder: true, level: 2, open: true, place: 1, of: 1 },
    { path: 'x/y/z.vm', name: 'z.vm', folder: false, level: 3, open: false, place: 1, of: 1 },
    { path: 'a.vm', name: 'a.vm', folder: false, level: 1, open: false, place: 2, of: 2 },
  ]);
});

test('the filter: a slip narrows it, and clearing brings everything back as it was', () => {
  const { tree, shown, calls } = make();
  const all = shown();
  tree.query = 'pension';
  expect(shown()).toEqual(['emails/', 'emails/Pension.mah']);
  tree.query = 'pensoin';
  expect(shown()).toEqual(['emails/', 'emails/Pension.mah']);
  expect(tree.focused).toBe('emails/Pension.mah');
  tree.query = 'letter welcom';
  expect(shown()).toEqual(['emails/', 'emails/welcome/', 'emails/welcome/Welcome-letter.mah']);
  // A folder closed while filtering is closed for that filter only.
  tree.toggle('emails/');
  expect(shown()).toEqual(['emails/']);
  tree.query = 'zzzz';
  expect(shown()).toEqual([]);

  // A file made meanwhile shows when it fits.
  tree.query = 'pensoin';
  tree.setPaths([...PATHS, 'emails/Pensions.mah']);
  expect(shown()).toEqual(['emails/', 'emails/Pension.mah', 'emails/Pensions.mah']);
  expect(tree.openFolders()).toEqual(['styles/']);
  tree.query = '  ';
  expect(shown()).toEqual(all);

  // The one picked from the results stays in sight.
  tree.query = 'ftrcard';
  tree.press('Enter');
  expect(calls.picked).toEqual(['components/FeatureCard.mah']);
  tree.query = '';
  expect(shown()).toEqual(['components/', 'components/FeatureCard.mah', 'emails/', 'styles/', 'styles/main.css']);
});

test('the keys of a tree', () => {
  const { tree, calls } = make();
  const after = (...keys: string[]) => (keys.forEach((k) => tree.press(k)), tree.focused);
  expect(after('ArrowDown')).toBe('components/');
  expect(after('ArrowRight')).toBe('components/');
  expect(tree.isOpen('components/')).toBe(true);
  expect(after('ArrowRight')).toBe('components/FeatureCard.mah');
  expect(after('ArrowLeft')).toBe('components/');
  expect(after('ArrowLeft')).toBe('components/');
  expect(tree.isOpen('components/')).toBe(false);
  expect(after('End')).toBe('styles/main.css');
  expect(after('ArrowDown')).toBe('styles/main.css');
  expect(after('Enter')).toBe('styles/main.css');
  expect(after('Home', 'Enter')).toBe('components/');
  expect(tree.isOpen('components/')).toBe(true);
  expect(calls.picked).toEqual(['styles/main.css']);
  expect(calls.folders).toBe(3);
  expect(tree.press('x')).toBe(false);
  // Letters: on to the next that starts so; several in a row are a word.
  expect(tree.type('s', 1000) && tree.focused).toBe('styles/');
  expect(tree.type('e', 3000) && tree.focused).toBe('emails/');
  expect(tree.type('m', 3100) && tree.focused).toBe('emails/');
  tree.setOpen('emails/', true);
  expect(tree.type('p', 9000) && tree.focused).toBe('emails/Pension.mah');
  expect(tree.type('q', 12000)).toBe(false);
});

test('a folder that is a file too: its name opens it, and once open folds it', () => {
  const { tree, calls } = make({ look: (p: string) => ({ opens: p === 'emails/' }) });
  tree.pick('emails/');
  expect([calls.picked, tree.isOpen('emails/')]).toEqual([['emails/'], false]);
  tree.pick('emails/');
  expect([calls.picked, tree.isOpen('emails/')]).toEqual([['emails/'], true]);
});

test('another name: the whole new path, never one that is taken', () => {
  const { tree, calls } = make();
  expect(tree.startRenaming('emails/')).toBe(false);
  for (const name of ['Bonus.mah', 'pension.mah', ' ', null, 'WELCOME']) {
    expect(tree.startRenaming('emails/Pension.mah')).toBe(true);
    tree.finishRenaming(name);
  }
  // Only the case is another one: still its own name.
  expect(calls.renamed).toEqual(['emails/Pension.mah → emails/Bonus.mah', 'emails/Pension.mah → emails/pension.mah']);
  expect(calls.refused).toEqual(['There is already a “WELCOME” here.']);
});

describe('drawn', () => {
  let drawn: ReturnType<typeof mountFileTree>;
  const host = document.createElement('div');
  const start = (over: object = {}) => {
    const { opts, calls } = make(over);
    document.body.append(host);
    drawn = mountFileTree(host, opts);
    drawn.tree.setPaths(PATHS, ['styles/']);
    flushSync();
    return calls;
  };
  const row = (path: string) => (flushSync(), host.querySelector<HTMLElement>(`[data-item-path="${path}"]`));
  const list = () => host.querySelector<HTMLElement>('[role="tree"]')!;
  const key = (el: Element, k: string, more: object = {}) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more });
    el.dispatchEvent(e);
    flushSync();
    return e.defaultPrevented;
  };
  afterEach(() => {
    drawn.destroy();
    host.remove();
    host.textContent = '';
  });

  test('what is open, changed or worth a word is on its row', () => {
    start({ look: (p: string): TreeLook => (p === 'styles/main.css' ? { active: true, icon: 'style', mark: { text: '3', title: '3 rules' } } : {}) });
    drawn.tree.setStatus(new Map([['styles/main.css', 'modified']]));
    expect(row('styles/main.css')!.dataset.status).toBe('modified');
    expect(row('styles/')!.dataset.status).toBe('inside');
    expect(row('styles/main.css')!.getAttribute('aria-label')).toBe('main.css, 3 rules');
    expect(row('styles/main.css')!.className).toContain('is-active');
    expect(row('styles/main.css')!.textContent).toContain('main.css');
    expect(row('components/')!.getAttribute('aria-expanded')).toBe('false');
  });

  test('the list keeps the focus; the filter’s arrows and Enter are the list’s, Esc empties it', () => {
    const calls = start();
    drawn.focus();
    flushSync();
    expect(document.activeElement).toBe(list());
    expect(list().getAttribute('aria-activedescendant')).toBe(row('components/')!.id);
    expect(key(list(), 'ArrowDown')).toBe(true);
    expect(list().getAttribute('aria-activedescendant')).toBe(row('emails/')!.id);
    // Shortcuts of the app go through.
    expect(key(list(), 'e', { ctrlKey: true })).toBe(false);

    drawn.openSearch();
    const field = document.activeElement as HTMLInputElement;
    expect(field.tagName).toBe('INPUT');
    field.value = 'pens';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    expect(row('styles/')).toBeNull();
    key(field, 'Enter');
    expect(calls.picked).toEqual(['emails/Pension.mah']);
    expect(key(field, 'Escape')).toBe(true);
    expect(row('styles/')).toBeTruthy();
    expect(field.value).toBe('');
    // Empty already: Esc is for what is around it.
    expect(key(field, 'Escape')).toBe(false);
  });

  test('right-click, the button and the menu key: the same menu, of the right row', () => {
    const asked: string[] = [];
    let done = () => {};
    start({ onMenu: (p: string, _at: unknown, over: () => void) => (asked.push(p), (done = over), p !== 'styles/') });
    const ask = (el: Element, button = 2) => {
      const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(ask(row('emails/')!.querySelector('.name')!)).toBe(true);
    expect(row('emails/')!.className).toContain('is-asked');
    done();
    expect(row('emails/')!.className).not.toContain('is-asked');
    row('components/')!.querySelector<HTMLElement>('.more')!.click();
    done();
    drawn.tree.focus('styles/main.css');
    expect(ask(list(), 0)).toBe(true);
    // None of its own, or beside the rows: the page's menu comes.
    expect(ask(row('styles/')!)).toBe(false);
    expect(ask(list())).toBe(false);
    expect(asked).toEqual(['emails/', 'components/', 'styles/main.css', 'styles/']);
  });

  test('renaming in place: the name without its ending is picked, Enter keeps it, Esc doesn’t', () => {
    const calls = start();
    drawn.tree.focus('styles/main.css');
    key(list(), 'F2');
    const field = row('styles/main.css')!.querySelector('input')!;
    expect([field.value, field.selectionStart, field.selectionEnd]).toEqual(['main.css', 0, 4]);
    field.value = 'brand.css';
    key(field, 'Enter');
    expect(calls.renamed).toEqual(['styles/main.css → styles/brand.css']);
    expect(document.activeElement).toBe(list());
    key(list(), 'F2');
    const again = row('styles/main.css')!.querySelector('input')!;
    again.value = 'no.css';
    key(again, 'Escape');
    expect(calls.renamed).toHaveLength(1);
    expect(row('styles/main.css')!.querySelector('input')).toBeNull();
  });

  test('a big folder: only some of the rows are in the page', () => {
    start();
    drawn.tree.setPaths(Array.from({ length: 5000 }, (_, i) => `mail-${i}.html`));
    flushSync();
    expect(drawn.tree.rows).toHaveLength(5000);
    expect(host.querySelectorAll('[role="treeitem"]').length).toBeLessThan(100);
    expect(row('mail-0.html')!.getAttribute('aria-setsize')).toBe('5000');
  });
});
