/** Variants of a component: which belong together, choosing, making, renaming, deleting, and editing side by side. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import { setLibraryActions } from '../../src/library/context';
import { registerSass } from '../../src/mah';
import { compileMahSource } from '../../src/mah/compile';
import { compileOpenMah, loadMahSource, readMah } from '../../src/mah/editor';
import { setAttrs } from '../../src/mah/editor/attrs';
import { getMahState } from '../../src/mah/editor/state';
import { renameVariant } from '../../src/mah/editor/renameVariant';
import { componentAtOffset, rangeOfComponent } from '../../src/mah/editor/sourceMap';
import { chooseVariant, deleteVariant, familyOfUse, newVariant } from '../../src/mah/editor/variants';
import { boardOf, boardPath, familyOf, variantLabel, variantTag, withMark, withoutMark } from '../../src/mah/variants';
import { boardUses, lockBoard } from '../../src/ui/variants/lockBoard';
import { boardSource } from '../../src/ui/variants/source';
import { elementItems } from '../../src/contextMenu/element';
import { canvasItems } from '../../src/contextMenu/canvas';
import { mahEmailSections, mahSections } from '../../src/mah/editor/inspector';
import { accepts } from '../../src/mah/editor/drag/place';
import { planFor } from '../../src/mah/editor/drag/drop';
import { MAH_BLOCK_PREFIX } from '../../src/mah/editor/blocks';
import { insertBlock } from '../../src/mah/editor/keys';
import { askRenameVariant } from '../../src/mah/editor/renameVariant';
import { askNewVariant } from '../../src/mah/editor/variants';
import { componentName } from '../../src/mah/variants';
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

describe('side by side in the code and in the preview', () => {
  const LARGE = Object.fromEntries(Object.entries(FILES).map(([path, src]) => [path, src.replace('<p>', '<h1>Big</h1>\n  <p>')]));

  test.each([['beside each other', FILES], ['below each other', LARGE]])('all of them are there, %s', (_how, files) => {
    const src = boardSource({ ...files }, 'Pill');
    loadMahSource(editor, { path: boardPath('Pill'), src, files: { ...files } });
    expect(readMah(editor)).toBe(src);
    ['<Pill', '<Pill2', '<PillOutline'].forEach((tag) => expect(src).toMatch(new RegExp(`${tag}[\\s/>]`)));
    const { html, errors } = compileOpenMah(editor);
    expect(errors).toEqual([]);
    ['Fixed', 'Second', 'Outlined'].forEach((words) => expect(html).toContain(words));
  });

  test('a variant and its place in the code belong together', () => {
    openBoard();
    const src = readMah(editor);
    uses().forEach((use) => {
      const at = rangeOfComponent(editor, src, use)!;
      expect(src.slice(at.start, at.end)).toMatch(new RegExp(`^<${use.get('mahTag')}\\b`));
      expect(componentAtOffset(editor, src, at.start + 1)).toBe(use);
    });
  });

  test('what is around them stays locked, also after code was applied', () => {
    openBoard();
    const around = () => editor.getWrapper()!.components().models[0];
    const locked = () => ['selectable', 'draggable', 'droppable', 'removable', 'editable'].map((k) => around().get(k));
    expect(locked()).toEqual([false, false, false, false, false]);
    const { path, files } = getMahState(editor)!;
    loadMahSource(editor, { path, src: readMah(editor), files, again: true });
    expect(around().get('mahFrozen')).toBe(true);
    expect(locked()).toEqual([false, false, false, false, false]);
    expect(uses().map((u) => u.get('removable'))).toEqual([false, false, false]);
  });
});

describe('side by side only the variants are kept', () => {
  const TEXT = { type: 'mahl-text', tagName: 'p', mahTag: 'p', mahAttrs: [], content: 'New' };
  const P = `${MAH_BLOCK_PREFIX}p`;
  const all = () => editor.getWrapper()!.find('*').length;

  test('nothing can be put next to them', () => {
    openBoard();
    const root = editor.getWrapper()!;
    const before = all();
    const [pill] = uses();
    expect(editor.Blocks.get(P)).toBeTruthy();
    expect(accepts(root, [TEXT])).toBe(false);
    expect(planFor(editor, [TEXT], { mode: 'inside', target: root }, undefined)).toBeUndefined();
    expect(planFor(editor, [TEXT], { mode: 'after', target: pill }, undefined)).toBeUndefined();
    const cards = planFor(editor, [TEXT], { mode: 'on', target: pill }, undefined)?.choices.map((c) => c.id) || [];
    expect(cards.filter((id) => !id.startsWith('prop-'))).toEqual([]);
    editor.select(pill);
    expect(insertBlock(editor, P)).toBeUndefined();
    editor.select();
    expect(insertBlock(editor, P)).toBeUndefined();
    editor.select(texts(pill)[0]);
    editor.runCommand('core:copy');
    editor.select(pill);
    editor.runCommand('core:paste');
    expect(all()).toBe(before);
  });

  test('in a variant it can, and it is saved', async () => {
    openBoard();
    const [, , outline] = uses();
    editor.select(outline);
    editor.select(texts(outline)[1]);
    expect(insertBlock(editor, P)).toBeDefined();
    await settle();
    expect(file('PillOutline').match(/<p/g)).toHaveLength(3);
  });

  test('an email takes them as before', () => {
    open('  <Pill />');
    expect(accepts(editor.getWrapper()!, [TEXT])).toBe(true);
    expect(insertBlock(editor, P)).toBeDefined();
  });

  test('its menu offers nothing that would be lost', () => {
    const labels = (use: Component) => {
      editor.select(use);
      return elementItems(editor, use).flatMap((i) => [i.label, ...(i.strip || []).map((s) => s.label)]);
    };
    const lost = ['Cut', 'Duplicate', 'Insert after', 'Insert in it', 'Replace with', 'Wrap in'];
    openBoard();
    [uses()[0], texts(uses()[0])[0]].forEach((c) => expect(labels(c).filter((l) => lost.includes(l))).toEqual([]));
    expect(labels(uses()[1])).toContain('Rename…');
    open('  <Pill />');
    expect(labels(uses()[0])).toEqual(expect.arrayContaining(['Cut', 'Duplicate', 'Insert after', 'Wrap in']));
  });

  test('no settings of an email', () => {
    openBoard();
    const { el } = mahEmailSections(editor);
    expect(el.querySelectorAll('input, select, textarea')).toHaveLength(0);
    expect(el.textContent).toContain('isn’t an email');
    expect(mahSections(editor, uses()[0]).el.querySelector('[data-attr="mah:show-when"]')).toBeNull();
    const frame = editor.Canvas.getFrameEl();
    if (frame) expect(canvasItems(editor, { target: document.body, path: [], frame, keyboard: false, x: 0, y: 0 })?.map((i) => i.label) ?? []).not.toContain('Email settings');
    open('  <Pill />');
    expect(mahEmailSections(editor).el.querySelector('[aria-label="Title"]')).not.toBeNull();
  });

  test('a default with a quote in it goes into an attribute whole', async () => {
    const files = { 'components/Pic.mah': '<box>\n  <img src="cid:a" alt="{{label | Tea}}">\n</box>\n' };
    loadMahSource(editor, { path: boardPath('Pic'), src: boardSource(files, 'Pic'), files: { ...files } });
    lockBoard(editor);
    const [pic] = uses();
    editor.select(pic);
    setAttrs(pic, { label: 'It\'s 5" wide' });
    await settle();
    expect(file('Pic')).toContain('alt="{{label | It\'s 5&quot; wide}}"');
  });
});

test('letters with accents are kept as plain ones', () => {
  expect(variantTag('CtaButton', 'Grün groß')).toBe('CtaButtonGrunGross');
  expect(variantTag('CtaButton', 'GROẞ Ærø łódź')).toBe('CtaButtonGROSSAeroLodz');
});

test('a new component has a name its tag can have', () => {
  expect(['My Button', 'icon-card', 'IconCard', 'Größe élan', 'CTA', '2 columns', 'Кнопка', 'A'].map(componentName)).toEqual(['MyButton', 'IconCard', 'IconCard', 'GrosseElan', 'Cta', 'Component2Columns', 'Component', 'AComponent']);
});

describe('the name of a variant', () => {
  afterEach(() => document.querySelectorAll('.mjws-backdrop').forEach((b) => b.remove()));
  const dialog = async () => {
    await vi.waitFor(() => expect(document.querySelector('.mjws-dialog input')).not.toBeNull());
    const root = document.querySelector<HTMLElement>('.mjws-dialog')!;
    return { input: root.querySelector('input')!, ok: root.querySelector<HTMLButtonElement>('.mjws-btn-primary')!, problem: root.querySelector<HTMLElement>('.mjws-problem')! };
  };
  const type = (input: HTMLInputElement, value: string) => ((input.value = value), input.dispatchEvent(new Event('input')));

  test.each([
    ['new', () => askNewVariant(editor, uses()[0])],
    ['renamed', () => askRenameVariant(editor, 'Pill2')],
  ])('%s: one that is taken is said there, and what was typed stays', async (_name, ask) => {
    open('  <Pill />\n  <Pill2 />');
    const done = ask();
    const { input, ok, problem } = await dialog();
    expect(problem.hidden).toBe(true);
    type(input, 'Outline');
    ok.click();
    await vi.waitFor(() => expect(problem.hidden).toBe(false));
    expect(problem.textContent).toMatch(/already/);
    expect([input.isConnected, input.value]).toEqual([true, 'Outline']);
    type(input, 'Outline big');
    expect(problem.hidden).toBe(true);
    ok.click();
    await done;
    expect(file('PillOutlineBig')).toBeDefined();
  });
});
