/** Components edited where they are used: the file follows, a second use makes a version, props stay props, undo. */
import grapesjs, { Component, Editor } from 'grapesjs';
import { readdirSync, readFileSync } from 'fs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import { setLibraryActions } from '../../src/library/context';
import { registerSass } from '../../src/mah';
import { formatMah } from '../../src/mah/format';
import { loadMahSource, readMah } from '../../src/mah/editor';
import { getAttrs, setAttrs } from '../../src/mah/editor/attrs';
import { componentSourceOf } from '../../src/mah/editor/componentSource';
import { useEverywhere, useInfo, useOriginal } from '../../src/mah/editor/componentEdit';
import { includeSlotsOf } from '../../src/mah/editor/convert';
import { getMahState } from '../../src/mah/editor/state';

registerSass(sass);

const demo: Record<string, string> = {};
['nest-retirement', 'little-wren'].forEach((root) =>
  readdirSync(`examples/${root}/components`).forEach((f) => (demo[`components/${f}`] = readFileSync(`examples/${root}/components/${f}`, 'utf8'))),
);

const CARD = '<box class="card">\n  <p class="t">{{title | Hello}}</p>\n  <p style="color: {{ink | #111}}; margin: 0">Fixed <b>words</b></p>\n  <content>\n    <p>Example</p>\n  </content>\n</box>\n';

let editor: Editor;
const disk: Record<string, string | undefined> = {};

beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
  setLibraryActions({ saveFile: (path, src) => void (disk[path.replace('components/', '')] = src) }, editor);
});
afterAll(() => editor.destroy());

/** Let the change be looked at, and the next one be a step of its own. */
const settle = () => new Promise((r) => setTimeout(r, 5));
const open = (body: string, files: Record<string, string> = {}) => {
  Object.keys(disk).forEach((k) => delete disk[k]);
  const src = `<body>\n${body}\n</body>\n`;
  loadMahSource(editor, { path: 'emails/A.mah', src, files: { 'components/Card.mah': CARD, ...files } });
  editor.UndoManager.clear();
  return src;
};
const uses = () => (editor.getWrapper() as any).findType('mahl-include') as Component[];
const file = (name: string) => getMahState(editor)!.files[`components/${name}.mah`];
const texts = (use: Component) => (use as any).findType('mahl-text') as Component[];

test.each(Object.keys(demo))('%s is written back as it is', (path) => {
  const name = path.slice(11, -4);
  open(`  <${name} />`, demo);
  const use = uses()[0];
  const same = { src: formatMah(demo[path]), props: {} };
  expect(componentSourceOf(use, path, editor)).toEqual(same);
  editor.select(use);
  expect(componentSourceOf(use, path, editor)).toEqual(same);
  editor.select(undefined as any);
  expect(readMah(editor)).toBe(`<body>\n  <${name} />\n</body>\n`);
});

test('parts are locked until the component is selected', async () => {
  open('  <Card />\n  <p>Below</p>');
  const [use] = uses();
  const [, fixed] = texts(use);
  expect(fixed.get('selectable')).toBe(false);
  editor.select(use);
  expect(fixed.get('selectable')).toBe(true);
  editor.select(fixed);
  await settle();
  expect(fixed.get('mahFrozen')).toBe(false);
  editor.select(editor.getWrapper()!.components().at(1));
  await settle();
  expect(fixed.get('selectable')).toBe(false);
});

test('the only use: a change goes into the component, and undo takes it back', async () => {
  const src = open('  <Card />');
  const [use] = uses();
  editor.select(use);
  const fixed = texts(use)[1];
  editor.select(fixed);
  setAttrs(fixed, { 'style:padding': '4px' });
  await settle();
  expect(file('Card')).toContain('color: {{ink | #111}}; margin: 0; padding: 4px');
  expect(disk['Card.mah']).toBe(file('Card'));
  expect(readMah(editor)).toBe(src);
  fixed.set('content', 'Other words');
  await settle();
  expect(file('Card')).toContain('>Other words</p>');
  editor.UndoManager.undo();
  expect(file('Card')).toContain('Fixed <b>words</b>');
  editor.UndoManager.undo();
  expect(file('Card')).toBe(CARD);
  expect(disk['Card.mah']).toBe(CARD);
  expect(editor.UndoManager.hasUndo()).toBe(false);
  editor.UndoManager.redo();
  expect(file('Card')).toContain('padding: 4px');
});

test('what is a prop changes for this use only', async () => {
  open('  <Card title="One" />\n  <Card title="Two" />');
  const [one] = uses();
  editor.select(one);
  const [title, fixed] = texts(one);
  title.set('content', 'First <b>card</b>');
  await settle();
  setAttrs(fixed, { 'style:color': '#abc' });
  await settle();
  expect(file('Card')).toBe(CARD);
  expect(readMah(editor)).toBe('<body>\n  <Card title="First <b>card</b>" ink="#abc" />\n  <Card title="Two" />\n</body>\n');
  editor.UndoManager.undo();
  editor.UndoManager.undo();
  expect(readMah(editor)).toBe('<body>\n  <Card title="One" />\n  <Card title="Two" />\n</body>\n');
  expect(texts(uses()[0])[0].get('content')).toBe('One');
});

test('used elsewhere: this one becomes a version', async () => {
  const src = open('  <Card title="One" />\n  <Card title="Two" />');
  const [one, two] = uses();
  editor.select(one);
  expect(useInfo(editor, one)).toEqual({ count: 2, shared: true });
  texts(one)[1].remove();
  await settle();
  expect(file('Card')).toBe(CARD);
  expect(file('Card2')).not.toContain('Fixed');
  expect(file('Card2')).toContain('{{title | Hello}}');
  expect(readMah(editor)).toBe('<body>\n  <Card2 title="One" />\n  <Card title="Two" />\n</body>\n');
  expect(texts(two)).toHaveLength(3);
  expect(useInfo(editor, one)).toEqual({ count: 1, shared: false, original: 'Card.mah' });
  // Its next change stays in the version.
  setAttrs(texts(one)[0], { class: 'big' });
  await settle();
  expect(file('Card2')).toContain('class="big"');
  expect(file('Card3')).toBeUndefined();
  editor.UndoManager.undo();
  editor.UndoManager.undo();
  expect(readMah(editor)).toBe(src);
  expect(file('Card2')).toBeUndefined();
  expect('Card2.mah' in disk && disk['Card2.mah']).toBeUndefined();
  editor.UndoManager.redo();
  expect(file('Card2')).not.toContain('Fixed');
  expect(readMah(editor)).toContain('<Card2 title="One" />');
});

test('another email that uses it counts', async () => {
  open('  <Card />', { 'emails/B.mah': '<body>\n  <Card />\n</body>\n' });
  const [use] = uses();
  editor.select(use);
  texts(use)[1].remove();
  await settle();
  expect(readMah(editor)).toContain('<Card2 />');
});

test('a version for all, or back to the original', async () => {
  open('  <Card title="One" />\n  <Card title="Two" />');
  const [one, two] = uses();
  editor.select(one);
  texts(one)[1].remove();
  await settle();
  useEverywhere(editor, one);
  await settle();
  expect(readMah(editor)).toBe('<body>\n  <Card title="One" />\n  <Card title="Two" />\n</body>\n');
  expect(file('Card')).not.toContain('Fixed');
  expect(file('Card2')).toBeUndefined();
  expect(texts(two)).toHaveLength(2);
  editor.UndoManager.undo();
  expect(file('Card')).toBe(CARD);
  expect(readMah(editor)).toContain('<Card2');
  expect(texts(uses()[1])).toHaveLength(3);
  useOriginal(editor, one);
  await settle();
  expect(readMah(editor)).toBe('<body>\n  <Card title="One" />\n  <Card title="Two" />\n</body>\n');
  expect(texts(one)).toHaveLength(3);
});

test('blocks added to and taken out of a component', async () => {
  open('  <Card />');
  const [use] = uses();
  editor.select(use);
  const box = use.components().at(0);
  box.append({ type: 'mahl-text', tagName: 'p', mahTag: 'p', mahAttrs: [], content: 'New' } as any, { at: 0 });
  await settle();
  expect(file('Card')).toMatch(/<box class="card">\n {2}<p>New<\/p>/);
  // Out into the email, with what it showed.
  const title = texts(use)[1];
  title.move(editor.getWrapper()!, { at: 0 });
  await settle();
  expect(file('Card')).not.toContain('{{title');
  expect(readMah(editor)).toContain('<p class="t">Hello</p>');
});

test('a doubled part with a prop keeps its own words', async () => {
  open('  <Card title="One" />');
  const [use] = uses();
  editor.select(use);
  const title = texts(use)[0];
  const [copy] = [(title.parent() as Component).append(title.clone(), { at: 1 })[0]];
  await settle();
  expect(file('Card').match(/\{\{title/g)).toHaveLength(2);
  copy.set('content', 'Mine');
  await settle();
  expect(file('Card')).toContain('<p class="t">Mine</p>');
  expect(getAttrs(use)).toEqual([{ name: 'title', value: 'One' }]);
});

test('example text becomes this use’s content when it is changed', async () => {
  open('  <Card />\n  <Card />');
  const [use] = uses();
  editor.select(use);
  const [slot] = includeSlotsOf(use);
  slot.components().at(0).set('content', 'My text');
  await settle();
  expect(readMah(editor)).toBe('<body>\n  <Card>\n    <p>My text</p>\n  </Card>\n  <Card />\n</body>\n');
  expect(file('Card')).toBe(CARD);
  editor.select(undefined as any);
  expect(readMah(editor)).toContain('My text');
});

test('content given to a component is the email’s, not the component’s', async () => {
  open('  <Card>\n    <p>Mine</p>\n  </Card>');
  const [use] = uses();
  const mine = includeSlotsOf(use)[0].components().at(0);
  editor.select(mine);
  mine.set('content', 'Changed');
  await settle();
  expect(file('Card')).toBe(CARD);
  expect(readMah(editor)).toContain('<p>Changed</p>');
});

describe('a component in a component', () => {
  const files = { 'components/Group.mah': '<box>\n  <p>Group</p>\n  <Card title="{{head | In}}" />\n</box>\n' };

  test('changes from the inside out', async () => {
    open('  <Group />\n  <Group />', files);
    const [group] = uses();
    editor.select(group);
    const inner = uses().find((u) => u.get('mahTag') === 'Card')!;
    expect(inner.get('selectable')).toBe(true);
    expect(texts(inner)[1].get('selectable')).toBe(false);
    editor.select(inner);
    expect(texts(inner)[1].get('selectable')).toBe(true);
    texts(inner)[1].remove();
    await settle();
    expect(file('Card')).toBe(CARD);
    expect(file('Group')).toBe(files['components/Group.mah']);
    expect(file('Card2')).not.toContain('Fixed');
    expect(file('Group2')).toContain('<Card2 title="{{head | In}}" />');
    expect(readMah(editor)).toBe('<body>\n  <Group2 />\n  <Group />\n</body>\n');
    editor.UndoManager.undo();
    expect(readMah(editor)).toBe('<body>\n  <Group />\n  <Group />\n</body>\n');
    expect(file('Card2')).toBeUndefined();
    expect(file('Group2')).toBeUndefined();
  });

  test('its title goes through to the outer use', async () => {
    open('  <Group />', files);
    editor.select(uses()[0]);
    const inner = uses().find((u) => u.get('mahTag') === 'Card')!;
    editor.select(inner);
    texts(inner)[0].set('content', 'New head');
    await settle();
    expect(readMah(editor)).toBe('<body>\n  <Group head="New head" />\n</body>\n');
    expect(file('Group')).toBe(files['components/Group.mah']);
  });
});

test('a list is kept as it is written', async () => {
  const LIST = '<box>\n  <p>Top</p>\n  <each>\n    <p>{{name}}</p>\n  </each>\n</box>\n';
  open('  <Many>\n    <item name="a" />\n    <item name="b" />\n  </Many>', { 'components/Many.mah': LIST });
  const [use] = uses();
  editor.select(use);
  texts(use)[0].set('content', 'Head');
  await settle();
  expect(file('Many')).toBe(LIST.replace('Top', 'Head'));
});

test('right-click on a part of a component: Detach takes the component apart, one undo puts it back', async () => {
  const { elementItems } = await import('../../src/contextMenu/element');
  const commented = `<!-- A card. -->\n${CARD}`;
  open('<section><Card title="Hi"><p>In</p></Card><p>Own</p></section>', { 'components/Card.mah': commented });
  await settle();
  const menu = (c: Component) => (editor.select(c), elementItems(editor, c).flatMap((i: any) => (i.label ? [i] : [])));
  const labels = (c: Component) => menu(c).map((i) => i.label);
  const [use] = uses();
  const said = (t: string) => ((editor.getWrapper() as any).findType('mahl-text') as Component[]).find((c) => c.getInnerHTML() === t)!;
  expect(labels(use)).toContain('Detach from the component');
  // The email's own blocks, also those in its content area, aren't parts.
  expect([...labels(said('In')), ...labels(said('Own'))].filter((l) => /Detach/.test(l))).toEqual([]);
  editor.UndoManager.clear();
  menu(said('Hi')).find((i) => i.label === 'Card')!.items.find((i: any) => i.label === 'Detach from the component').run();
  await settle();
  expect(uses()).toHaveLength(0);
  expect(file('Card')).toBe(commented);
  // The card is selected, not the comment its file begins with.
  expect(editor.getSelected()!.get('mahTag')).toBe('box');
  editor.UndoManager.undo();
  await settle();
  expect(uses()).toHaveLength(1);
});
