/** Renaming across the project: every file, one undo step, the shared library only after a yes. */
import grapesjs, { Editor } from 'grapesjs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import { setLibraryActions } from '../../src/library/context';
import { registerSass } from '../../src/mah';
import { loadMahSource, readMah } from '../../src/mah/editor';
import { projectFiles, renameName } from '../../src/mah/editor/renameName';
import { getMahState } from '../../src/mah/editor/state';

registerSass(sass);
const kit = vi.hoisted(() => ({ said: true, asked: 0 }));
vi.mock('../../src/workspace/ui/kit', async (original) => ({ ...(await original<object>()), confirm: async () => (kit.asked++, kit.said), toast: () => undefined }));

const OPEN = '<head>\n  <link rel="stylesheet" href="../styles/a.scss">\n  <style>\n    .note { color: red }\n  </style>\n</head>\n<body>\n  <p class="note big">Hi</p>\n  <Card title="x" />\n</body>\n';
const FILES = {
  'emails/B.mah': '<body>\n  <Card title="b" />\n  <p class="note">B</p>\n</body>\n',
  'components/Card.mah': '<box>\n  <p class="note">{{title}}</p>\n</box>\n',
  'styles/a.scss': '.big { color: red }\n.note { margin: 0 }\n',
  'styles/shared.scss': '.pill { color: red }\n',
  'library/styles/shared.scss': '.pill { color: red }\n',
};
let editor: Editor;
let disk: Record<string, string | undefined> = {};
beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
  await new Promise((r) => (editor.getModel().loadOnStart(), editor.on('change:readyLoad', r)));
  setLibraryActions({ saveFile: (path, src) => void (disk[path] = src), isShared: (p) => p === 'styles/shared.scss' || p.startsWith('library/') }, editor);
});
afterAll(() => editor.destroy());
const settle = () => new Promise((r) => setTimeout(r, 5));
const open = (src = OPEN) => {
  disk = {};
  kit.asked = 0;
  loadMahSource(editor, { path: 'emails/A.mah', src, files: { ...FILES } });
  editor.UndoManager.clear();
};
const all = (): Record<string, string> => ({ ...getMahState(editor)!.files, 'emails/A.mah': readMah(editor) });

test('a class, everywhere, in one step', async () => {
  open();
  const before = all();
  expect(await renameName(editor, { kind: 'class', name: 'note' }, 'hint')).toBeUndefined();
  await settle();
  const after = all();
  expect(Object.values(after).join('\n')).not.toMatch(/\bnote\b/);
  expect(Object.keys(disk).sort()).toEqual(['components/Card.mah', 'emails/B.mah', 'styles/a.scss']);
  expect(disk['styles/a.scss']).toContain('.hint { margin: 0 }');
  editor.UndoManager.undo();
  await settle();
  expect(all()).toEqual(before);
  expect(disk['emails/B.mah']).toBe(FILES['emails/B.mah']);
  editor.UndoManager.redo();
  await settle();
  expect(all()).toEqual(after);
  expect(editor.UndoManager.hasRedo()).toBe(false);
});

test('a component: its file and every tag, and the canvas still shows it', async () => {
  open();
  const before = all();
  expect(await renameName(editor, { kind: 'component', name: 'Card', component: 'components/Card.mah' }, 'Tile')).toBeUndefined();
  await settle();
  expect(disk).toMatchObject({ 'components/Card.mah': undefined, 'components/Tile.mah': FILES['components/Card.mah'] });
  expect('components/Card.mah' in disk).toBe(true);
  expect(readMah(editor)).toContain('<Tile title="x" />');
  expect(editor.getWrapper()!.toHTML()).toContain('<p>x</p>');
  editor.UndoManager.undo();
  await settle();
  expect(all()).toEqual(before);
  expect(disk['components/Card.mah']).toBe(FILES['components/Card.mah']);
  expect(disk['components/Tile.mah']).toBeUndefined();
});

test('code applied after it, then both undone', async () => {
  open();
  const before = all();
  await renameName(editor, { kind: 'prop', name: 'title', component: 'components/Card.mah' }, 'heading');
  await settle();
  const state = getMahState(editor)!;
  loadMahSource(editor, { path: state.path, src: readMah(editor).replace('>Hi<', '>Ho<'), files: state.files, again: true });
  await settle();
  editor.UndoManager.undo();
  await settle();
  expect(readMah(editor)).toContain('<Card heading="x" />');
  editor.UndoManager.undo();
  await settle();
  expect(all()).toEqual(before);
});

test('the shared library only after a yes', async () => {
  open('<body>\n  <p class="pill">Hi</p>\n</body>\n');
  const before = all();
  kit.said = false;
  expect(await renameName(editor, { kind: 'class', name: 'pill' }, 'tag')).toBe('');
  expect([all(), disk, kit.asked]).toEqual([before, {}, 1]);
  kit.said = true;
  expect(await renameName(editor, { kind: 'class', name: 'pill' }, 'tag')).toBeUndefined();
  expect(all()['library/styles/shared.scss']).toContain('.tag');
  expect(all()['styles/shared.scss']).toContain('.tag');
  expect(Object.keys(projectFiles(editor))).not.toContain('styles/shared.scss');
  expect(await renameName(editor, { kind: 'class', name: 'tag' }, 'big')).toMatch('already');
});
