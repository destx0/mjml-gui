/**
 * Email document parking (`mahPark.ts`) + GrapesJS UndoManager `park()`/`adopt()`:
 * switching between `.mah` tabs A -> B -> A preserves undo/redo history,
 * selection, and detects external disk changes + LRU eviction at 8 docs.
 */
import grapesjs, { type Editor } from 'grapesjs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import { registerSass } from '../../src/mah';
import { getMahState, loadMahSource, readMah } from '../../src/mah/editor';
import { readAttr, setAttrs } from '../../src/mah/editor/attrs';
import {
  MAX_PARKED_MAH,
  clearParkedMah,
  hasParkedMah,
  parkCurrentMah,
  parkedMahCount,
  tryAdoptMah,
} from '../../src/workspace/views/mahPark';

registerSass(sass);

const DOC_A = `<body class="email" width="600">\n  <section>\n    <column>\n      <text>Alpha Original</text>\n    </column>\n  </section>\n</body>\n`;
const DOC_B = `<body class="email" width="600">\n  <section>\n    <column>\n      <text>Beta Original</text>\n    </column>\n  </section>\n</body>\n`;

let editor: Editor;

beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
});

afterEach(() => {
  clearParkedMah(editor);
});

afterAll(() => editor.destroy());

const openDoc = (key: string, path: string, src: string) => {
  loadMahSource(editor, { path, src, files: { [path]: src }, doc: key });
  editor.UndoManager.clear();
};

const firstText = () => {
  const found: any[] = [];
  editor.getWrapper()?.onAll((c: any) => c.get('mahTag') === 'text' && found.push(c));
  return found[0];
};

describe('mah document parking & GrapesJS park()/adopt()', () => {
  test('A -> B -> A preserves undo/redo stack and selected component', () => {
    const keyA = 'ws/proj/emails/A.mah';
    const keyB = 'ws/proj/emails/B.mah';
    openDoc(keyA, 'emails/A.mah', DOC_A);

    const textA = firstText();
    expect(textA).toBeTruthy();

    // Two distinct undo steps on email A.
    editor.UndoManager.group(() => {
      setAttrs(textA, { color: '#111111' });
    });
    editor.UndoManager.group(() => {
      setAttrs(textA, { color: '#222222' });
    });
    expect(editor.UndoManager.hasUndo()).toBe(true);
    expect(editor.UndoManager.hasRedo()).toBe(false);

    // Undo one step so BOTH undo and redo are available before parking.
    editor.UndoManager.undo();
    expect(editor.UndoManager.hasUndo()).toBe(true);
    expect(editor.UndoManager.hasRedo()).toBe(true);
    expect(readAttr(textA, 'color')).toBe('#111111');
    const sourceAAtPark = readMah(editor);

    // Select the text component before switching to B.
    editor.select(textA);
    expect(editor.getSelected()).toBe(textA);

    // Park A and load B.
    const parkedA = parkCurrentMah(editor, DOC_A);
    expect(parkedA).not.toBeNull();
    expect(hasParkedMah(editor, keyA)).toBe(true);

    openDoc(keyB, 'emails/B.mah', DOC_B);
    expect(getMahState(editor)?.doc).toBe(keyB);
    expect(readMah(editor)).toContain('Beta Original');

    // Edit B and park B.
    const textB = firstText();
    editor.UndoManager.group(() => {
      setAttrs(textB, { color: '#999999' });
    });
    expect(editor.UndoManager.hasUndo()).toBe(true);
    parkCurrentMah(editor, DOC_B);

    // Adopt A back (disk unchanged).
    const resA = tryAdoptMah(editor, keyA, DOC_A);
    expect(resA).toBe('adopted');
    expect(getMahState(editor)?.doc).toBe(keyA);
    expect(readMah(editor)).toBe(sourceAAtPark);
    expect(editor.getSelected()?.get('mahTag')).toBe('text');
    expect(editor.UndoManager.hasUndo()).toBe(true);
    expect(editor.UndoManager.hasRedo()).toBe(true);

    // Redo brings back #222222; two undos bring back original without color.
    editor.UndoManager.redo();
    expect(readAttr(firstText(), 'color')).toBe('#222222');
    editor.UndoManager.undo();
    expect(readAttr(firstText(), 'color')).toBe('#111111');
    editor.UndoManager.undo();
    expect(readAttr(firstText(), 'color')).toBeUndefined();
    expect(editor.UndoManager.hasUndo()).toBe(false);

    // Adopt B back and verify its edit & undo stack also survived!
    parkCurrentMah(editor, DOC_A);
    const resB = tryAdoptMah(editor, keyB, DOC_B);
    expect(resB).toBe('adopted');
    expect(readAttr(firstText(), 'color')).toBe('#999999');
    expect(editor.UndoManager.hasUndo()).toBe(true);
    editor.UndoManager.undo();
    expect(readAttr(firstText(), 'color')).toBeUndefined();
  });

  test('detects external disk change and evicts stale parked doc', () => {
    const keyA = 'ws/proj/emails/Changed.mah';
    openDoc(keyA, 'emails/Changed.mah', DOC_A);
    parkCurrentMah(editor, DOC_A);
    openDoc('ws/proj/emails/Other.mah', 'emails/Other.mah', DOC_B);

    const modifiedDisk = DOC_A.replace('Alpha Original', 'Alpha Modified Externally');
    const res = tryAdoptMah(editor, keyA, modifiedDisk);
    expect(res).toBe('disk-changed');
    expect(hasParkedMah(editor, keyA)).toBe(false);
  });

  test('enforces LRU cap of 8 parked documents', () => {
    for (let i = 1; i <= MAX_PARKED_MAH + 2; i++) {
      const key = `ws/proj/emails/Doc${i}.mah`;
      const src = DOC_A.replace('Alpha Original', `Doc ${i}`);
      openDoc(key, `emails/Doc${i}.mah`, src);
      parkCurrentMah(editor, src);
    }
    expect(parkedMahCount(editor)).toBe(MAX_PARKED_MAH);
    expect(hasParkedMah(editor, 'ws/proj/emails/Doc1.mah')).toBe(false);
    expect(hasParkedMah(editor, 'ws/proj/emails/Doc2.mah')).toBe(false);
    expect(hasParkedMah(editor, `ws/proj/emails/Doc${MAX_PARKED_MAH + 2}.mah`)).toBe(true);
  });
});
