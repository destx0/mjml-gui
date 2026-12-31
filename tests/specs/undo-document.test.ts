/** The tracked document behind undo: steps, trials and versions, and the models staying the same objects. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { loadMahSource } from '../../src/mah/editor';
import { setAttrs } from '../../src/mah/editor/attrs';
import { retag } from '../../src/mah/editor/designRows';

const SRC = `<body width="600">\n  <box class="a">\n    <p>One</p>\n    <p>Two</p>\n  </box>\n  <box class="b">\n    <p>Three</p>\n  </box>\n</body>\n`;

let editor: Editor;
const tick = () => new Promise((r) => setTimeout(r, 5));
const source = () => String(editor.runCommand(cmdGetSource));
const sections = () => editor.getWrapper()!.components().models as Component[];

beforeEach(async () => {
  editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: SRC, files: {} }));
  await tick();
  editor.UndoManager.clear();
});
afterEach(async () => {
  await tick();
  editor.destroy();
});

describe('undo', () => {
  test('a text made a heading and back stays selected', async () => {
    const one = sections()[0].components().at(0);
    editor.select(one);
    await tick();
    const heading = retag(editor, one, 'h2')!;
    await tick();
    expect(editor.getSelected()).toBe(heading);
    editor.UndoManager.undo();
    expect(editor.getSelected()).toBe(one);
    editor.UndoManager.redo();
    expect(editor.getSelected()).toBe(heading);
  });

  test('a move is one step, and brings back the same component', async () => {
    const [a, b] = sections();
    const two = a.components().at(1);
    const before = source();
    two.move(b, { at: 0 });
    await tick();
    expect(two.parent()).toBe(b);
    editor.UndoManager.undo();
    expect(source()).toBe(before);
    expect(a.components().at(1)).toBe(two);
    expect(two.parent()).toBe(a);
    expect(editor.UndoManager.hasUndo()).toBe(false);
  });

  test('a change made outside undo does not throw off the steps before it', async () => {
    const [a, b] = sections();
    const [one, two] = a.components().models;
    const extra = two.clone();
    a.append(extra, { at: 2 });
    await tick();
    // Moves everything after it up by one.
    editor.UndoManager.skip(() => one.remove());
    await tick();
    editor.UndoManager.undo();
    expect(a.components().models).toEqual([two]);
    expect(b.components().length).toBe(1);
  });

  test('a slider is one step, back to before it was touched', async () => {
    const [a] = sections();
    const before = source();
    [1, 2, 3].forEach((n) => setAttrs(a, { width: `${n}` }, { avoidStore: true }));
    await tick();
    setAttrs(a, { width: '4' });
    await tick();
    editor.UndoManager.undo();
    expect(source()).toBe(before);
    expect(editor.UndoManager.hasUndo()).toBe(false);
  });

  test('group(): one step over several components', async () => {
    const before = source();
    let first = '';
    setAttrs(sections()[0], { title: 'x' });
    first = source();
    editor.UndoManager.group(() => {
      sections().forEach((s) => setAttrs(s, { id: `s${s.index()}` }));
      sections()[1].components().at(0).move(sections()[0], { at: 0 });
    });
    editor.UndoManager.undo();
    expect(source()).toBe(first);
    editor.UndoManager.undo();
    expect(source()).toBe(before);
  });

  test('undo redraws once: each changed component gets one change event', async () => {
    const [a] = sections();
    editor.UndoManager.group(() => ['1', '2', '3'].forEach((n) => setAttrs(a, { title: n, id: n })));
    let changes = 0;
    a.on('change:mahAttrs', () => changes++);
    editor.UndoManager.undo();
    expect(changes).toBe(1);
  });
});

describe('tryOut()', () => {
  test('cancel leaves the email, undo and redo as they were; keep is one step', async () => {
    const um = editor.UndoManager;
    const [a, b] = sections();
    setAttrs(a, { title: 'first' });
    await tick();
    setAttrs(a, { title: 'second' });
    await tick();
    um.undo();
    const before = source();
    const change = () => {
      a.components().at(0).move(b, { at: 1 });
      b.components().at(0).replaceWith('<p>New</p>');
    };
    um.tryOut(change).cancel();
    expect(source()).toBe(before);
    expect([um.hasUndo(), um.hasRedo()]).toEqual([true, true]);

    const trial = um.tryOut(change);
    const after = source();
    expect(after).not.toBe(before);
    trial.keep();
    trial.cancel();
    expect(source()).toBe(after);
    um.undo();
    expect(source()).toBe(before);
  });
});

describe('versions', () => {
  test('compare and restore, across moves, as one undo step', async () => {
    const um = editor.UndoManager;
    const [a, b] = sections();
    const [one, two] = a.components().models;
    const start = um.getVersion();
    const before = source();
    setAttrs(one, { title: 'x' });
    two.move(b, { at: 0 });
    b.components().at(1).remove();
    await tick();
    const edited = source();
    const diff = um.compareVersions(start, um.getVersion());
    expect(diff.added).toEqual([]);
    expect(diff.removed.length).toBe(1);
    expect(diff.changed.sort()).toEqual([one, a, b].map((c) => c.cid).sort());

    expect(um.restoreVersion(start)).toBe(true);
    expect(source()).toBe(before);
    expect(a.components().at(1)).toBe(two);
    um.undo();
    expect(source()).toBe(edited);
    um.redo();
    expect(source()).toBe(before);
    um.clear();
    expect(um.restoreVersion(start)).toBe(false);
  });

  test('a version still works after its steps fell off the end of undo', async () => {
    const um = editor.UndoManager;
    um.getInstance().setMaxLength(5);
    const before = source();
    const start = um.getVersion();
    const [a] = sections();
    a.addClass('gone');
    a.remove();
    for (let i = 0; i < 230; i++) {
      setAttrs(sections()[0], { title: `${i}` });
      um.getInstance().runGroup(() => {});
    }
    expect(um.getStack().length).toBe(5);
    expect(um.restoreVersion(start)).toBe(true);
    expect(source()).toBe(before);
    expect(sections()[0]).toBe(a);
    expect(a.getClasses()).toEqual([]);
  });

  test('takes a block out of a removed one it had moved into', async () => {
    const um = editor.UndoManager;
    const before = source();
    const start = um.getVersion();
    const [a, b] = sections();
    const box = b.clone();
    a.append(box);
    await tick();
    b.move(box, { at: 0 });
    await tick();
    um.restoreVersion(start);
    expect(source()).toBe(before);
    expect(b.parent()).toBe(editor.getWrapper());
    expect(box.components().includes(b)).toBe(false);
    um.undo();
    expect(b.parent()).toBe(box);
  });
});

test('an email that was closed is let go', async () => {
  const um = editor.UndoManager;
  const [old] = sections();
  // Opened again as the code view's Apply does, without history kept.
  um.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: SRC, files: {} }));
  um.clear();
  expect(Object.values(editor.Components.allById())).not.toContain(old);
  const holds = (c: any): boolean => 'previousModels' in c.opt || 'keepIds' in c.opt || c.components().models.some(holds);
  expect(sections().some(holds)).toBe(false);
});

test('a class and a CSS rule change are steps too', async () => {
  const um = editor.UndoManager;
  const [a] = sections();
  a.addClass('x');
  await tick();
  const rule = editor.Css.setRule('.x', { color: 'red' });
  await tick();
  rule.addStyle({ color: 'blue' });
  await tick();
  um.undo();
  expect(rule.getStyle()).toEqual({ color: 'red' });
  um.undo();
  expect(editor.Css.getRule('.x')).toBeFalsy();
  um.undo();
  expect(a.getClasses()).toEqual([]);
  um.redo();
  um.redo();
  expect([a.getClasses(), editor.Css.getRule('.x')!.getStyle()]).toEqual([['x'], { color: 'red' }]);
});
