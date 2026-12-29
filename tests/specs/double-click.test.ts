/** A double click edits what it is on: the picture pop-up, and a colour, link or choice of a component beside its part. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import { setLibraryActions, setLibraryContext } from '../../src/library/context';
import { registerSass } from '../../src/mah';
import { loadMahSource, readMah } from '../../src/mah/editor';
import { editPart } from '../../src/mah/editor/partEdit';
import { closePartPopup } from '../../src/mah/editor/partPopup';
import { getMahState } from '../../src/mah/editor/state';
import { closePictures } from '../../src/ui/pictures';

registerSass(sass);
let editor: Editor;
const HERO = '<box>\n  <h1>{{title | Hello}}</h1>\n  <img src="{{image | cid:Banner}}" width="212" height="200" alt="">\n</box>\n';
const LIST = '<box>\n  <each name="cards">\n    <img src="{{photo}}" width="50" height="50" alt="">\n  </each>\n</box>\n';

beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
});
beforeEach(() => {
  setLibraryContext({ assetUrl: (p) => (p === 'assets/logo.png' ? 'blob:logo' : undefined), assets: () => ['assets/logo.png'] }, editor);
  setLibraryActions({ saveFile: () => {} }, editor);
});
afterEach(() => closePictures());
afterAll(() => editor.destroy());

const settle = () => new Promise((r) => setTimeout(r, 5));
const open = (body: string) => {
  loadMahSource(editor, { path: 'emails/A.mah', src: `<body>\n${body}\n</body>\n`, files: { 'components/Hero.mah': HERO, 'components/List.mah': LIST } });
  editor.UndoManager.clear();
};
const images = () => {
  const out: Component[] = [];
  editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === 'img' && out.push(c)));
  return out;
};
const twice = (c: Component) => editPart(editor, c);
const popup = () => document.querySelector<HTMLElement>('[data-picture-popup]');
const input = (label: string) => popup()!.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
const type = (label: string, value: string) => {
  input(label).value = value;
  input(label).dispatchEvent(new Event('input', { bubbles: true }));
};
const press = (words: string) => [...popup()!.querySelectorAll('button')].find((b) => b.textContent!.trim().includes(words))!.click();
const submit = () => popup()!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

test('a picture: a chosen size and a cid name of one’s own, one undo', async () => {
  open('  <img src="cid:old" width="300" height="200" alt="">');
  expect(twice(images()[0])).toBe(true);
  expect([input('CID name').value, input('Width').value, input('Height').value]).toEqual(['old', '300', '200']);
  press('600×300');
  await settle();
  type('CID name', ' cid:my "summer" sale ');
  await settle();
  submit();
  await settle();
  expect(popup()).toBeNull();
  expect(readMah(editor)).toContain('<img src="cid:my-summer-sale" width="600" height="300" alt="">');
  editor.UndoManager.undo();
  expect(readMah(editor)).toContain('<img src="cid:old" width="300" height="200" alt="">');
});

test('a size that isn’t one, or no name: nothing to use', async () => {
  open('  <img src="cid:old" width="300" height="200" alt="">');
  twice(images()[0]);
  for (const [w, name] of [['0', 'a'], ['9000', 'a'], ['abc', 'a'], ['300', '  ']]) {
    type('Width', w);
    type('CID name', name);
    await settle();
    submit();
    expect(popup()).not.toBeNull();
  }
  expect(readMah(editor)).toContain('cid:old');
});

test('a width in percent stays when only the name changes', async () => {
  open('  <img src="cid:old" width="100%" height="200" alt="">');
  twice(images()[0]);
  type('CID name', 'new');
  await settle();
  submit();
  expect(readMah(editor)).toContain('<img src="cid:new" width="100%" height="200" alt="">');
});

test('one of the project’s pictures', async () => {
  open('  <Hero />\n  <Hero />');
  twice(images()[0]);
  popup()!.querySelector<HTMLElement>('[aria-label="logo.png"]')!.click();
  await settle();
  // This use only; the size is the component's.
  expect(readMah(editor)).toBe('<body>\n  <Hero image="assets/logo.png" />\n  <Hero />\n</body>\n');
  expect(getMahState(editor)!.files['components/Hero.mah']).toBe(HERO);
});

test('in a component: the name goes to this use, a new size makes it a variant', async () => {
  open('  <Hero title="A" />\n  <Hero title="B" />');
  twice(images()[1]);
  type('CID name', 'beach');
  await settle();
  submit();
  await settle();
  expect(readMah(editor)).toBe('<body>\n  <Hero title="A" />\n  <Hero title="B" image="cid:beach" />\n</body>\n');
  twice(images()[1]);
  press('600×300');
  await settle();
  submit();
  await settle();
  expect(readMah(editor)).toBe('<body>\n  <Hero title="A" />\n  <Hero2 title="B" image="cid:beach" />\n</body>\n');
  expect(getMahState(editor)!.files['components/Hero2.mah']).toContain('width="600" height="300"');
  expect(getMahState(editor)!.files['components/Hero.mah']).toBe(HERO);
});

test('a background: a name, no size', async () => {
  open('  <box style="background-image:url(cid:sky);padding:10px"><p>Words</p></box>');
  let box!: Component;
  let words!: Component;
  editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === 'box' && (box = c), c.get('mahTag') === 'p' && (words = c)));
  expect(twice(words)).toBe(false);
  expect(twice(box)).toBe(true);
  expect(input('Width')).toBeNull();
  type('CID name', 'sea');
  await settle();
  submit();
  expect(readMah(editor)).toMatch(/background-image:\s*url\(cid:sea\)/);
});

test('a repeated item leads to its setting', () => {
  open('  <List>\n    <item into="cards" photo="cid:a" />\n  </List>');
  const asked: string[] = [];
  editor.on('mah:show-field', (n: string) => asked.push(n));
  expect(twice(images()[0])).toBe(true);
  expect(popup()).toBeNull();
  expect(asked).toEqual(['each:cards']);
});

test('Escape closes it and changes nothing', () => {
  open('  <img src="cid:old" width="300" height="200" alt="">');
  twice(images()[0]);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(popup()).toBeNull();
  expect(readMah(editor)).toContain('cid:old');
});

describe('the other settings of a part', () => {
  const PROMO = '<box style="background-color: {{tint:color | #ffffff}}">\n  <p>{{words}}</p>\n  <btn href="{{url | https://a.example}}">{{label | Go}}</btn>\n  <div class="{{size:select(small,large) | small}}"></div>\n  <p>Fixed</p>\n</box>\n';
  const load = (body: string, more: Record<string, string> = {}) => {
    loadMahSource(editor, { path: 'emails/A.mah', src: `<body>\n${body}\n</body>\n`, files: { 'components/Promo.mah': PROMO, ...more } });
    editor.UndoManager.clear();
  };
  const part = (tag: string, i = 0) => {
    const out: Component[] = [];
    editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === tag && out.push(c)));
    return out[i];
  };
  const pop = () => document.querySelector<HTMLElement>('.mah-part-pop:not([data-leaving])');
  const attrs = () => Array.from(pop()?.querySelectorAll<HTMLElement>('[data-attr]') || [], (f) => f.dataset.attr);
  const set = (el: HTMLInputElement | HTMLSelectElement, value: string) => {
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  afterEach(() => closePartPopup());

  test('a colour, on this use only', async () => {
    load('  <Promo words="A" />\n  <Promo words="B" />');
    expect(twice(part('box', 1))).toBe(true);
    expect(attrs()).toEqual(['tint']);
    set(pop()!.querySelector<HTMLInputElement>('input[type="text"]')!, '#ff0000');
    await settle();
    expect(readMah(editor)).toBe('<body>\n  <Promo words="A" />\n  <Promo words="B" tint="#ff0000" />\n</body>\n');
    expect(getMahState(editor)!.files['components/Promo.mah']).toBe(PROMO);
  });

  test('a button: its words are typed, its link is beside it', async () => {
    load('  <Promo words="A" />');
    // Not all: the text's own double click goes on.
    expect(twice(part('btn'))).toBe(false);
    expect(attrs()).toEqual(['url']);
    set(pop()!.querySelector<HTMLInputElement>('input[type="text"]')!, 'https://b.example');
    await settle();
    expect(readMah(editor)).toContain('<Promo words="A" url="https://b.example" />');
  });

  test('a choice; words alone and fixed parts have no pop-up', () => {
    load('  <Promo words="A" />');
    twice(part('div'));
    expect(attrs()).toEqual(['size']);
    closePartPopup();
    twice(part('p'));
    expect(pop()).toBeNull();
    twice(part('p', 1));
    expect(pop()).toBeNull();
  });

  test('through a component in a component', async () => {
    load('  <Outer />', { 'components/Outer.mah': '<box>\n  <Promo words="In" tint="{{shade | #eeeeee}}" />\n</box>\n' });
    twice(part('box', 1));
    expect(attrs()).toEqual(['shade']);
    set(pop()!.querySelector<HTMLInputElement>('input')!.closest('.mjf-color')!.querySelector<HTMLInputElement>('input[type="text"]')!, '#00ff00');
    await settle();
    expect(readMah(editor)).toContain('<Outer shade="#00ff00" />');
  });

  test('a button of the email itself has its link too, a plain box nothing', () => {
    load('  <box><btn href="https://x.example">Go</btn></box>');
    twice(part('btn'));
    expect(attrs()).toEqual(['href']);
    closePartPopup();
    expect(twice(part('box'))).toBe(false);
    expect(pop()).toBeNull();
  });
});
