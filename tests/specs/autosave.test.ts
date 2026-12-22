/** GrapesJS without a storage (`storageManager: false`, as in the app): a change isn't serialized just to be dropped. */
import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { loadMahSource } from '../../src/mah/editor';

describe('changes without a storage', () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', storageManager: false, plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
  });

  test('an edit updates once, syncs the text being typed, and never copies the project', async () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: '<body>\n  <p>Bravo</p>\n</body>\n', files: {} });
    await new Promise((r) => setTimeout(r, 20));
    const em = editor.getModel();
    const p = editor.getWrapper()!.components().models[0];
    em.loadTriggered = true; // set by the first frame's load, which happy-dom doesn't do
    let copies = 0;
    let updates = 0;
    let synced = 0;
    editor.on('project:get', () => copies++);
    editor.on('update', () => updates++);
    p.on('sync:content', () => synced++);
    em.setEditing({ model: p } as any);
    p.addStyle({ color: 'red' });
    await new Promise((r) => setTimeout(r, 30));
    em.setEditing(false);
    expect({ copies, updates, synced, dirty: editor.getDirtyCount() }).toEqual({ copies: 0, updates: 1, synced: 1, dirty: 0 });
  });
});
