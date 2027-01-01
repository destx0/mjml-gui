/** The project's classes: what is unused, what has no rule, and deleting. */
import grapesjs, { type Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { loadMahSource, readMah } from '../../src/mah/editor';
import { ensureSass } from '../../src/mah/sass';
import { getMahState } from '../../src/mah/editor/state';
import { blocksWith } from '../../src/ui/classes/light';
import { canDelete, deleteClasses, listClasses } from '../../src/ui/classes/model';

let editor: Editor;
const FILES = {
  'styles/system.scss': '.lead { font-size: 18px; }\n\n.old { color: red; }\n\n.tone-warm { color: orange; }\n',
  'components/Card.mah': '<box class="lead"><slot /></box>',
};
beforeEach(async () => {
  await ensureSass();
  document.body.innerHTML = '<div id="gjs"></div>';
  editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
  editor.getModel().loadOnStart();
  loadMahSource(editor, { path: 'emails/A.mah', src: '<head>\n<link rel="stylesheet" href="../styles/system.scss">\n</head>\n<body>\n<p class="lead">One</p>\n<p class="lead ghost">Two</p>\n<p class="tone-$tone">Three</p>\n</body>\n', files: { ...FILES } });
  editor.UndoManager.clear();
});
afterEach(() => editor.destroy());

test('used, unused, maybe used and without a rule', () => {
  const by = Object.fromEntries(listClasses(editor).map((c) => [c.name, c]));
  expect(by.lead).toMatchObject({ unused: false, missing: false });
  expect(by.lead.uses).toHaveLength(3);
  expect(by.ghost).toMatchObject({ missing: true, unused: false });
  expect(by['tone-warm']).toMatchObject({ unused: true, maybe: true });
  expect(Object.values(by).filter(canDelete).map((c) => c.name)).toEqual(['old']);
  expect(blocksWith(editor, 'lead')).toHaveLength(2);
});

test('deleted, and back with one undo', async () => {
  const before = readMah(editor);
  expect(await deleteClasses(editor, ['old'])).toBeUndefined();
  const css = () => getMahState(editor)!.files['styles/system.scss'];
  expect(css()).toBe('.lead { font-size: 18px; }\n\n.tone-warm { color: orange; }\n');
  editor.UndoManager.undo();
  expect(css()).toBe(FILES['styles/system.scss']);
  expect(readMah(editor)).toBe(before);
});
