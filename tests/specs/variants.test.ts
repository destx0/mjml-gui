/** Variants of a component: which belong together, choosing, making, renaming, deleting, and editing side by side. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import { setLibraryActions } from '../../src/library/context';
import { registerSass } from '../../src/mah';
import { compileMahSource } from '../../src/mah/compile';
import { loadMahSource, readMah } from '../../src/mah/editor';
import { setAttrs } from '../../src/mah/editor/attrs';
import { getMahState } from '../../src/mah/editor/state';
import { renameVariant } from '../../src/mah/editor/renameVariant';
import { chooseVariant, deleteVariant, familyOfUse, newVariant } from '../../src/mah/editor/variants';
import { boardOf, boardPath, familyOf, variantLabel, variantTag, withMark, withoutMark } from '../../src/mah/variants';
import { boardUses, lockBoard } from '../../src/ui/variants/lockBoard';
import { boardSource } from '../../src/ui/variants/source';
import { renameEverywhere } from '../../src/codeEditor/nameUses';

registerSass(sass);
const PILL = '<box class="pill">\n  <p style="margin: 0">{{label | Go}}</p>\n  <p>Fixed</p>\n</box>\n';
const FILES = { 'components/Pill.mah': PILL, 'components/Pill2.mah': PILL.replace('Fixed', 'Second'), 'components/PillOutline.mah': withMark(PILL.replace('Fixed', 'Outlined'), 'Pill'), 'components/PillBox.mah': '<box><p>Not one of them</p></box>\n' };

let editor: Editor;
beforeEach(async () => {
  document.body.innerHTML = '<div id="gjs"></div>';
  editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
  editor.getModel().loadOnStart();
  setLibraryActions({ saveFile: () => undefined }, editor);
});
afterEach(() => editor.destroy());
const settle = () => new Promise((r) => setTimeout(r, 5));
const open = (body: string, files: Record<string, string> = FILES) => {
  loadMahSource(editor, { path: 'emails/A.mah', src: `<body>\n${body}\n</body>\n`, files: { ...files } });
  editor.UndoManager.clear();
};
const openBoard = () => {
  loadMahSource(editor, { path: boardPath('Pill'), src: boardSource({ ...FILES }, 'Pill'), files: { ...FILES } });
  lockBoard(editor);
  editor.UndoManager.clear();
};
const uses = () => boardUses(editor);
const file = (tag: string) => getMahState(editor)!.files[`components/${tag}.mah`];
const texts = (use: Component) => (use as any).findType('mahl-text') as Component[];

test('names and families', () => {
  expect(familyOf(FILES, 'PillOutline')).toEqual(['Pill', 'Pill2', 'PillOutline']);
  expect(familyOf(FILES, 'PillBox')).toEqual(['PillBox']);
  expect([variantLabel('Pill', 'Pill'), variantLabel('Pill', 'PillOutlineSmall'), variantLabel('Pill', 'Pill2')]).toEqual(['Default', 'Outline Small', '2']);
  expect([variantTag('Pill', 'outline small'), variantTag('Pill', '…')]).toEqual(['PillOutlineSmall', '']);
  expect(withoutMark(withMark(PILL, 'Pill')).trim()).toBe(PILL.trim());
  expect([boardOf('Pill variants'), boardOf('Pill.mah')]).toEqual(['Pill', undefined]);
});

test('what it says about its family never gets into the email', () => {
  const { html } = compileMahSource('<body><PillOutline /></body>', { path: 'emails/A.mah', host: { readFile: (p: string) => (FILES as Record<string, string>)[p] } });
  expect(html).toContain('Outlined');
  expect(html).not.toContain('variant of');
});

test('chosen from the list, props kept, one undo', () => {
  open('  <Pill label="Buy" />');
  chooseVariant(editor, uses()[0], 'PillOutline');
  expect(readMah(editor)).toContain('<PillOutline label="Buy" />');
  expect(texts(uses()[0])[1].get('content')).toBe('Outlined');
  editor.UndoManager.undo();
  expect(readMah(editor)).toContain('<Pill label="Buy" />');
});

test('a new one is for this use; its name must be free; undo takes both back', () => {
  open('  <Pill />\n  <Pill />');
  expect(newVariant(editor, uses()[0], 'Outline')).toMatch(/already/);
  expect(newVariant(editor, uses()[0], '!')).toMatch(/name/);
  expect(newVariant(editor, uses()[0], 'Small')).toBeUndefined();
  expect(readMah(editor)).toBe('<body>\n  <PillSmall />\n  <Pill />\n</body>\n');
  expect(file('PillSmall')).toBe(withMark(PILL, 'Pill'));
  expect(familyOfUse(editor, uses()[0])?.all.map((v) => [v.label, v.count])).toEqual([['Default', 1], ['2', 0], ['Outline', 0], ['Small', 1]]);
  editor.UndoManager.undo();
  expect(file('PillSmall')).toBeUndefined();
  expect(readMah(editor)).toBe('<body>\n  <Pill />\n  <Pill />\n</body>\n');
});

test('a change to a variant stays in it, and it still says what it belongs to', async () => {
  open('  <PillOutline />');
  editor.select(uses()[0]);
  texts(uses()[0])[1].set('content', 'Changed');
  await settle();
  expect(file('PillOutline')).toContain('Changed');
  expect(familyOf(getMahState(editor)!.files, 'PillOutline')).toEqual(['Pill', 'Pill2', 'PillOutline']);
});

test('renamed everywhere, one from a change too', async () => {
  open('  <Pill2 />');
  expect(await renameVariant(editor, 'Pill2', 'Loud')).toBeUndefined();
  expect(readMah(editor)).toContain('<PillLoud />');
  expect(file('Pill2')).toBeUndefined();
  expect(familyOf(getMahState(editor)!.files, 'PillLoud')).toEqual(['Pill', 'PillLoud', 'PillOutline']);
});

test('the component renamed: its variants follow', () => {
  const out = renameEverywhere(FILES, { kind: 'component', name: 'Pill', component: 'components/Pill.mah' }, 'Tag');
  expect(out['components/PillOutline.mah']).toContain('variant of Tag -->');
});

test('only an unused variant can be deleted', () => {
  open('  <PillOutline />');
  deleteVariant(editor, 'PillOutline');
  deleteVariant(editor, 'Pill');
  expect([file('PillOutline'), file('Pill')].every(Boolean)).toBe(true);
  deleteVariant(editor, 'Pill2');
  expect(file('Pill2')).toBeUndefined();
  editor.UndoManager.undo();
  expect(file('Pill2')).toBe(FILES['components/Pill2.mah']);
});

test('side by side: a change goes into that variant, a prop’s value becomes its default', async () => {
  openBoard();
  expect(uses()).toHaveLength(3);
  const [pill, , outline] = uses();
  editor.select(outline);
  texts(outline)[1].set('content', 'Changed');
  await settle();
  expect(file('PillOutline')).toContain('Changed');
  expect(file('Pill')).toBe(PILL);
  editor.select(pill);
  texts(pill)[0].set('content', 'Start');
  await settle();
  expect(file('Pill')).toContain('{{label | Start}}');
  setAttrs(pill, { label: 'Again' });
  await settle();
  expect(file('Pill')).toContain('{{label | Again}}');
  expect(readMah(editor)).not.toContain('label=');
  expect(Object.keys(getMahState(editor)!.files).filter((p) => p !== boardPath('Pill')).sort()).toEqual(Object.keys(FILES).sort());
  editor.UndoManager.undo();
  expect(file('Pill')).toContain('{{label | Start}}');
});
