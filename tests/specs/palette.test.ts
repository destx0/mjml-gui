import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { flushSync } from 'svelte';
import { PaletteItem, activePlaces, availableCommands, isPaletteOpen, openPalette, providePlace } from '../../src/core/palette';
import { mountPalette } from '../../src/palette';
import { CATALOG, bind, commandInfo, flip } from '../../src/palette/catalog';
import { assign, clashes, resetKeys } from '../../src/palette/clash';
import { recordKeys } from '../../src/palette/recorder';
import { isSum } from '../../src/palette/calculator';
import { chordKeys, chordOf, isReserved, isTextEdit, isTyping, keysFor, normalChord, setKeys } from '../../src/palette/keys';
import { keep, match, pieces, wordsOf } from '../../src/core/fuzzy';
import { favouriteIds, lastSearch, moveFavourite, recentIds, rememberUse, toggleFavourite } from '../../src/palette/recents';
import { commandRows, fileRows, grouped, plainRows } from '../../src/palette/results';
import { textRows } from '../../src/palette/textSearch';
import { paletteButton } from '../../src/ui/paletteButton';
import { SETTINGS, isChanged, resetSetting, setSetting } from '../../src/settings/schema';
import { SETTINGS_SECTIONS } from '../../src/settings/sections';
import { appPreferences } from '../../src/settings/preferences';

const score = (q: string, title: string, more = {}) => match(wordsOf(q), { title, ...more })?.score ?? -1;
const item = (title: string, more: Partial<PaletteItem> = {}): PaletteItem => ({ id: title, title, ...more });
const titles = (rows: { item: PaletteItem }[]) => rows.map((r) => r.item.title);
const none = { recent: [], choices: () => null };

describe('palette matching', () => {
  test('every word counts, in any order; word starts beat the middle', () => {
    expect(score('mode dark', 'Dark mode')).toBeGreaterThan(0);
    expect(score('dark zebra', 'Dark mode')).toBe(-1);
    expect(score('save', 'Save version')).toBeGreaterThan(score('save', 'Autosave'));
    expect(score('hero', 'Hero.mah')).toBeGreaterThan(score('hero', 'SuperHeroBanner.mah'));
  });

  test('slips and accents are forgiven, but only when nothing is written so', () => {
    expect(score('buton', 'Insert button')).toBeGreaterThan(0);
    expect(score('dupicate', 'Duplicate')).toBeGreaterThan(0);
    expect(score('duplciate', 'Duplicate')).toBeGreaterThan(0);
    expect(score('hieght', 'Line height')).toBeGreaterThan(0);
    expect(score('general', 'Général')).toBeGreaterThan(0);
    expect(score('zebra', 'Duplicate')).toBe(-1);
    expect(score('send', 'Seen by')).toBe(-1);
    const list = ['Border', 'Boarder', 'Padding'];
    expect(keep(list, 'border', (x) => x)).toEqual(['Border']);
    expect(keep(list, 'paddnig', (x) => x)).toEqual(['Padding']);
    expect(keep(list, '', (x) => x)).toEqual(list);
  });

  test('scattered letters find word starts, not noise', () => {
    expect(score('svv', 'Save version')).toBeGreaterThan(0);
    expect(score('xqz', 'Save version')).toBe(-1);
  });

  test('keywords and categories find it too, below the title', () => {
    expect(score('colour', 'Theme', { keywords: 'colour color' })).toBeGreaterThan(0);
    expect(score('theme', 'Theme')).toBeGreaterThan(score('theme', 'Aura', { category: 'Theme' }));
  });

  test('marks cut the title for showing', () => {
    const m = match(['mode'], { title: 'Dark mode' })!;
    expect(pieces('Dark mode', m.marks)).toEqual([['Dark ', false], ['mode', true]]);
  });
});

describe('palette keys', () => {
  const press = (key: string, mods: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key, ...mods });

  test('chords read from the press, letters by layout', () => {
    expect(chordOf(press('p', { ctrlKey: true }))).toBe('Mod+P');
    expect(chordOf(press('P', { ctrlKey: true, shiftKey: true }))).toBe('Mod+Shift+P');
    expect(chordOf(press('F1'))).toBe('F1');
    expect(chordOf(press('Shift', { shiftKey: true }))).toBe('');
    // Alt changed the character: the key's place says which it was.
    const alt = press('å', { altKey: true, code: 'KeyA' });
    // The test DOM calls any Alt AltGr, which writes characters and is no shortcut.
    Object.defineProperty(alt, 'getModifierState', { value: () => false });
    expect(chordOf(alt)).toBe('Alt+A');
  });

  test('written chords are normalised and shown as keys', () => {
    expect(normalChord('Shift+Ctrl+p')).toBe('Mod+Shift+P');
    expect(chordKeys('Mod+Shift+P')).toEqual(['Ctrl', 'Shift', 'P']);
    expect(isReserved('Mod+W')).toBe(true);
    expect(isTyping('Shift+A')).toBe(true);
    expect(isTyping('F1')).toBe(false);
  });

  test('changed shortcuts are kept; the default again forgets them', () => {
    setKeys('go.studio', ['Mod+Alt+S'], []);
    expect(keysFor('go.studio', [])).toEqual(['Mod+Alt+S']);
    setKeys('go.studio', [], []);
    expect(keysFor('go.studio', [])).toEqual([]);
    resetKeys();
  });

  test('a new shortcut is taken from the command that had it', () => {
    assign('go.studio', 'Mod+Alt+C');
    expect(keysFor('go.studio')).toEqual(['Mod+Alt+C']);
    expect(keysFor('palette.classes', commandInfo('palette.classes')!.keys)).toEqual([]);
    resetKeys();
  });
});

describe('command catalog', () => {
  test('ids are one of a kind, each named and drawn', () => {
    expect(new Set(CATALOG.map((c) => c.id)).size).toBe(CATALOG.length);
    CATALOG.forEach((c) => expect(c.title && c.icon, c.id).toBeTruthy());
  });

  test('no two defaults clash where both could answer, and none is the browser’s', () => {
    const bad = CATALOG.flatMap((c) => (c.keys || []).map(normalChord).flatMap((k) => (isReserved(k) ? [`${c.id} ${k} reserved`] : clashes(c.id, k).map((o) => `${c.id} / ${o.id}: ${k}`))));
    expect(bad).toEqual([]);
  });

  test('bind leaves out what does not work now', () => {
    const run = vi.fn();
    const got = bind({ 'go.studio': run, 'go.send': null, 'go.png': false, 'view.outlines': flip(true, run) });
    expect(got.map((c) => c.id)).toEqual(['go.studio', 'view.outlines']);
    expect(got[1]).toMatchObject({ value: 'On', checked: true, keep: true });
  });
});

describe('palette results', () => {
  test('commands: recent first, then groups in one piece each', () => {
    const commands = [item('A', { category: 'Edit' }), item('B', { category: 'View' }), item('C', { category: 'Edit' })];
    const rows = commandRows('', { commands, recent: ['B'], choices: () => null });
    expect(rows.map((r) => [r.heading, r.item.title])).toEqual([['Recently used', 'B'], ['Edit', 'A'], [undefined, 'C']]);
  });

  test('a deep command’s choices are found from the first list', () => {
    const theme = item('Theme', { deep: true, step: () => ({ title: 'Theme', items: () => [] }) });
    const common = commandRows('', { commands: [item('X'), { ...item('Export'), id: 'export.menu' }], recent: [], choices: () => null });
    expect(common[0]).toMatchObject({ heading: 'Common', item: { id: 'export.menu' } });
    const rows = commandRows('nord', { commands: [theme], recent: [], choices: () => [item('Nord')] });
    expect(rows[0]).toMatchObject({ parent: 'Theme', item: { title: 'Nord' } });
  });

  test('files come before what is inside a command, even when that fits better', () => {
    const insert = item('Insert element', { deep: true, step: () => ({ title: '', items: () => [] }) });
    const rows = fileRows('hero', { files: [item('Hero.mah', { group: 'Acme' })], here: 'Acme', commands: [insert], recent: [], choices: () => [item('Hero')] });
    expect(titles(rows)).toEqual(['Hero.mah', 'Hero']);
    expect(rows.map((r) => r.heading)).toEqual(['Files', 'Commands']);
  });

  test('files of where you are come first', () => {
    const files = [item('Welcome.mah', { id: '1', group: 'Other' }), item('Welcome.mah', { id: '2', group: 'Acme' })];
    expect(fileRows('welcome', { files, here: 'Acme', commands: [], ...none }).map((r) => r.item.id)).toEqual(['2', '1']);
  });

  test('sections keep their order until something is typed', () => {
    const list = [item('Zed'), item('Footer'), item('Foo')];
    expect(titles(plainRows('', list))).toEqual(['Zed', 'Footer', 'Foo']);
    expect(titles(plainRows('foo', list))[0]).toBe('Foo');
  });

  test('grouped keeps the order groups first come in', () => {
    expect(grouped([item('1', { group: 'a' }), item('2', { group: 'b' }), item('3', { group: 'a' })], (i) => i.group || '').map((i) => i.id)).toEqual(['1', '3', '2']);
  });
});

describe('text in files', () => {
  const file = (text: string) => ({ id: 'f', name: 'f.mah', icon: 'mail' as const, text, open: vi.fn() });

  test('one row a line, with its number and the hit', () => {
    const f = file('one\n  Button button\nbutton');
    const rows = textRows([f], 'button');
    expect(rows.map((r) => r.value)).toEqual(['2', '3']);
    expect(rows[0].title.slice(...rows[0].hit!)).toBe('Button');
    void rows[1].run!('');
    expect(f.open).toHaveBeenCalledWith(3);
  });

  test('a capital letter asks for that case', () => {
    expect(textRows([file('button\nButton')], 'Button').map((r) => r.value)).toEqual(['2']);
  });
});

describe('one shortcut, one command', () => {
  beforeEach(() => void resetKeys());
  afterEach(() => void resetKeys());

  test('two added ones clash too; the second takes it, the first is told apart by its title', () => {
    assign('setting:studio.wrap', 'Mod+Alt+9', [], 'Wrap lines');
    expect(clashes('setting:studio.dark', 'Mod+Alt+9').map((c) => c.title)).toEqual(['Wrap lines']);
    // … and with a command of the catalog, either way round.
    expect(clashes('go.studio', 'Mod+Alt+9').map((c) => c.id)).toEqual(['setting:studio.wrap']);
    expect(clashes('setting:studio.wrap', 'Mod+Alt+9')).toEqual([]);
    assign('setting:studio.dark', 'Mod+Alt+9', [], 'Dark mode');
    expect(keysFor('setting:studio.wrap')).toEqual([]);
    expect(keysFor('setting:studio.dark')).toEqual(['Mod+Alt+9']);
  });

  test('a default that comes back is taken from who had it meanwhile', () => {
    const files = commandInfo('palette.files')!;
    assign('palette.files', 'Mod+Alt+9', files.keys);
    assign('setting:studio.dark', 'Mod+P', [], 'Dark mode');
    assign('go.studio', 'Mod+P');
    expect(keysFor('setting:studio.dark')).toEqual([]);
    expect(resetKeys('palette.files').map((c) => c.id)).toEqual(['go.studio']);
    expect(keysFor('palette.files', files.keys)).toEqual(['Mod+P']);
    expect(keysFor('go.studio')).toEqual([]);
    expect(clashes('palette.files', 'Mod+P')).toEqual([]);
    expect(resetKeys('palette.files')).toEqual([]);
  });

  test('the recorder turns down what edits text, and lets undo have its own back', async () => {
    const record = async (cmd: { id: string; title: string }, key: string, mods: KeyboardEventInit = {}) => {
      const done = recordKeys(cmd);
      await new Promise((r) => setTimeout(r, 5));
      window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true, ...mods }));
      const said = document.querySelector('[role="status"].mjws-hint')!.textContent;
      (Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Save') as HTMLElement).click();
      await done;
      return said;
    };
    for (const key of ['a', 'c', 'v', 'x', 'z', 'y']) {
      expect(isTextEdit(`Mod+${key.toUpperCase()}`)).toBe(true);
      expect(await record({ id: 'go.studio', title: 'Studio' }, key)).toMatch(/is for editing text/);
      expect(keysFor('go.studio')).toEqual([]);
    }
    expect(await record({ id: 'go.studio', title: 'Studio' }, 'Z', { shiftKey: true })).toMatch(/is for editing text/);
    setKeys('edit.undo', ['Mod+Alt+9'], ['Mod+Z']);
    expect(await record({ id: 'edit.undo', title: 'Undo' }, 'z')).not.toMatch(/is for editing text/);
    expect(keysFor('edit.undo', ['Mod+Z'])).toEqual(['Mod+Z']);
  });
});

describe('the palette', () => {
  let off: () => void;
  const offs: (() => void)[] = [];
  const box = () => document.querySelector('[data-palette]');
  const field = () => box()!.querySelector('input')!;
  const rows = () => Array.from(box()!.querySelectorAll('[role=option]')).map((r) => r.textContent!.replace(/\s+/g, ' ').trim());
  const settle = async () => {
    await new Promise((r) => setTimeout(r, 5));
    flushSync();
  };
  const press = async (key: string, mods: KeyboardEventInit = {}) => {
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true, ...mods }));
    await settle();
  };
  const type = async (text: string) => {
    field().value = text;
    field().dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const place = (p: Partial<Parameters<typeof providePlace>[0]>) => offs.push(providePlace({ id: 'test', priority: 10, active: () => true, ...p }));

  beforeEach(() => {
    document.body.innerHTML = '';
    appPreferences.reset();
    resetKeys();
    off = mountPalette();
  });
  afterEach(() => {
    off();
    offs.splice(0).forEach((f) => f());
  });

  test('copy, paste and undo stay the field’s, also when a command was given them', async () => {
    const run = vi.fn();
    place({ commands: () => bind({ 'go.studio': run }) });
    const input = document.body.appendChild(document.createElement('input'));
    // As kept by a version that let it.
    setKeys('go.studio', ['Mod+V', 'Mod+A']);
    input.focus();
    for (const key of ['v', 'a']) {
      const e = new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true });
      input.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    }
    expect(run).not.toHaveBeenCalled();
    input.blur();
    await press('v', { ctrlKey: true });
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('a sum is nothing to search for again', async () => {
    const ask = async (text: string) => {
      await press('p', { ctrlKey: true });
      await type(text);
      await press('Escape');
      box() && (await press('Escape'));
      expect(box()).toBeNull();
      return lastSearch();
    };
    expect(await ask('welcome')).toBe('welcome');
    for (const text of ['=24*2', '=1,000*2', '24*2', '= 5 +', '>=3*3']) expect(await ask(text)).toBe('welcome');
    expect(isSum('2026-12-26')).toBe(false);
    expect(await ask('footer')).toBe('footer');
  });

  test('Ctrl+P opens files, Ctrl+Shift+P and F1 commands, Esc closes and gives the focus back', async () => {
    const input = document.body.appendChild(document.createElement('input'));
    input.focus();
    await press('p', { ctrlKey: true });
    expect(field().value).toBe('');
    await press('Escape');
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(input);
    await press('P', { ctrlKey: true, shiftKey: true });
    expect(field().value).toBe('>');
    await press('Escape');
    await press('F1');
    expect(field().value).toBe('>');
  });

  test('Ctrl+P in commands goes to the files; again, to the next one', async () => {
    place({ files: () => [item('a.mah'), item('b.mah')] });
    openPalette('>');
    await settle();
    await press('p', { ctrlKey: true });
    expect(rows()).toEqual(['a.mah', 'b.mah']);
    await press('p', { ctrlKey: true });
    expect(box()!.querySelector('[aria-selected=true]')!.textContent).toContain('b.mah');
  });

  test('Enter runs a command once the palette is gone, and remembers it', async () => {
    const run = vi.fn(() => expect(isPaletteOpen()).toBe(false));
    place({ commands: () => bind({ 'go.studio': run }) });
    openPalette('>', 'studio');
    await settle();
    await press('Enter');
    expect(run).toHaveBeenCalledTimes(1);
    expect(recentIds()[0]).toBe('go.studio');
  });

  test('a switch flips in place', async () => {
    let on = false;
    place({ commands: () => bind({ 'view.outlines': flip(on, () => (on = !on)) }) });
    openPalette('>', 'outlines');
    await settle();
    expect(rows()[0]).toContain('Off');
    await press('Enter');
    expect(on).toBe(true);
    expect(rows()[0]).toContain('On');
  });

  test('choices: previewed while moving, put back on Esc', async () => {
    const preview = vi.fn();
    const cancel = vi.fn();
    const pick = vi.fn();
    place({ commands: () => bind({ 'app.theme': { step: () => ({ title: 'Theme', cancel, items: () => [item('Nord', { preview: () => preview('nord'), run: pick }), item('Aura', { preview: () => preview('aura') })] }) } }) });
    openPalette('>', 'theme');
    await settle();
    await press('Enter');
    expect(rows()).toEqual(['Nord', 'Aura']);
    expect(preview).not.toHaveBeenCalled();
    await press('ArrowDown');
    expect(preview).toHaveBeenLastCalledWith('aura');
    await press('Escape');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(field().value).toBe('>theme');
    await press('Enter');
    await press('Enter');
    expect(pick).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  test('sections, classes and lines come from the page', async () => {
    const go = vi.fn();
    place({ symbols: () => [item('Header')], classes: async () => [item('.btn')], line: { count: () => 50, now: () => 3, go } });
    openPalette('@');
    await settle();
    expect(rows()).toEqual(['Header']);
    await type('#');
    expect(rows()).toEqual(['.btn']);
    await type(':999');
    await press('Enter');
    expect(go).toHaveBeenCalledWith(50);
  });

  test('a file opens at a line', async () => {
    const runAt = vi.fn();
    place({ files: () => [item('Welcome.mah', { run: vi.fn(), runAt })] });
    openPalette('', 'welcome:12');
    await settle();
    await press('Enter');
    expect(runAt).toHaveBeenCalledWith(12);
  });

  test('Space+Tab runs its command once a press, not after Space is let go', async () => {
    const run = vi.fn();
    place({ commands: () => bind({ 'code.full': run }) });
    const up = (key = ' ') => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
    const pause = () => new Promise((r) => setTimeout(r, 10));
    await press(' ');
    await press('Tab');
    await press('Tab', { repeat: true });
    expect(run).toHaveBeenCalledTimes(1);
    expect(up()).toBe(false); // a focused button isn't clicked by it
    await pause();
    up('Tab');
    await pause();
    await press('Tab');
    up('Tab');
    await pause();
    await press(' ', { ctrlKey: true });
    await press('Tab');
    up('Tab');
    await pause();
    up();
    await pause();
    expect(run).toHaveBeenCalledTimes(1);
    // Pressed as one, Tab a moment first.
    await press('Tab');
    await press(' ');
    up('Tab');
    await pause();
    up();
    await pause();
    expect(run).toHaveBeenCalledTimes(2);
    expect(chordKeys(normalChord('Space+Tab'))).toEqual(['Space', 'Tab']);
  });

  test('an input method’s held keys (release and press, over and over) are one press', async () => {
    const run = vi.fn();
    place({ commands: () => bind({ 'code.full': run }) });
    const send = (type: string, key: string) => document.body.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
    const hold = (key: string) => [0, 1, 2].forEach(() => (send('keyup', key), send('keydown', key)));
    send('keydown', ' ');
    hold(' ');
    send('keydown', 'Tab');
    hold('Tab');
    send('keyup', 'Tab');
    send('keyup', ' ');
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('Space+Tab in a field takes back the space it typed', async () => {
    const run = vi.fn();
    place({ commands: () => bind({ 'code.full': run }) });
    const input = document.body.appendChild(document.createElement('input'));
    input.value = 'hero';
    input.focus();
    await press(' ');
    input.value = 'hero ';
    await press('Tab');
    expect(run).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('hero');
  });

  test('keys sent on from a canvas nobody listened to still count', async () => {
    const run = vi.fn();
    place({ commands: () => bind({ 'code.full': run }) });
    const frame = document.body.appendChild(document.createElement('iframe'));
    const send = (type: string, key: string) => frame.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
    send('keydown', ' ');
    send('keydown', 'Tab');
    send('keyup', ' ');
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('a shortcut runs its command, but not over a dialog', async () => {
    const run = vi.fn();
    place({ commands: () => bind({ 'go.settings': run }) });
    await press(',', { ctrlKey: true, code: 'Comma' });
    expect(run).toHaveBeenCalledTimes(1);
    document.body.appendChild(document.createElement('div')).className = 'mjws-backdrop';
    await press(',', { ctrlKey: true, code: 'Comma' });
    expect(run).toHaveBeenCalledTimes(1);
  });

  test('of two places with one command, the top one answers', () => {
    place({ id: 'low', priority: 1, commands: () => [item('x', { detail: 'low' })] });
    place({ id: 'high', priority: 5, commands: () => [item('x', { detail: 'high' })] });
    place({ id: 'off', priority: 9, active: () => false, commands: () => [item('x', { detail: 'off' })] });
    expect(activePlaces().map((p) => p.id)).toEqual(['high', 'low']);
    expect(availableCommands().map((c) => c.detail)).toEqual(['high']);
  });

  test('the header button opens it and shows its shortcut', async () => {
    const btn = document.body.appendChild(paletteButton());
    expect(btn.textContent).toContain('Ctrl');
    btn.click();
    await settle();
    expect(box()).toBeTruthy();
  });

  test('recents keep one of each, newest first', () => {
    rememberUse('a');
    rememberUse('b');
    rememberUse('a');
    expect(recentIds().slice(0, 2)).toEqual(['a', 'b']);
  });
});

describe('settings schema', () => {
  const sections = SETTINGS_SECTIONS.map((s) => s.id as string);

  test('each has an id of its own, a section and a default its control can show', () => {
    expect(new Set(SETTINGS.map((s) => s.id)).size).toBe(SETTINGS.length);
    SETTINGS.forEach((s) => {
      expect(sections, s.id).toContain(s.section);
      const c = s.control;
      if (c.kind === 'toggle') expect(typeof s.def, s.id).toBe('boolean');
      if (c.kind === 'choice') expect(c.options.map((o) => o.value), s.id).toContain(String(s.def));
      if (c.kind === 'number') expect(Number(s.def) >= c.min && Number(s.def) <= c.max, s.id).toBe(true);
    });
  });

  test('app preferences change and go back through it', () => {
    const own = SETTINGS.filter((s) => s.section === 'palette' && s.control.kind === 'toggle');
    expect(own.length).toBeGreaterThan(3);
    own.forEach((s) => {
      setSetting(s, !s.def);
      expect(isChanged(s), s.id).toBe(true);
      resetSetting(s);
      expect(isChanged(s), s.id).toBe(false);
    });
  });
});

describe('favourites', () => {
  test('come first, in their order, in both lists', () => {
    const commands = [item('a', { category: 'X' }), item('b', { category: 'X' }), item('c', { category: 'Y' })];
    const files = [item('one', { group: 'P' }), item('two', { group: 'P' })];
    const rows = commandRows('', { ...none, commands, favs: ['c', 'a'], recent: ['a', 'b'] });
    expect(titles(rows)).toEqual(['c', 'a', 'b']);
    expect(rows.map((r) => r.heading)).toEqual(['Favourites', undefined, 'Recently used']);
    expect(titles(fileRows('', { ...none, commands, files, here: 'P', favs: ['two', 'b'] }))).toEqual(['two', 'b', 'one']);
  });

  test('are kept, moved and taken off', () => {
    favouriteIds().slice().forEach(toggleFavourite);
    ['x', 'y', 'z'].forEach(toggleFavourite);
    moveFavourite('z', -1);
    expect(favouriteIds()).toEqual(['x', 'z', 'y']);
    toggleFavourite('z');
    expect(favouriteIds()).toEqual(['x', 'y']);
    ['x', 'y'].forEach(toggleFavourite);
  });
});
