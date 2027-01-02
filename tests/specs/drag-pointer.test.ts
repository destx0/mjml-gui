/** What the pointer does in time: quick drops, resting, moving on, scrolling. The places themselves are in drag-session.test.ts. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { loadMahSource } from '../../src/mah/editor';
import { DragSession } from '../../src/mah/editor/drag/session';
import type { Rect } from '../../src/mah/editor/drag/spots';
import { Stage } from '../../src/mah/editor/drag/stage';

let editor: Editor;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const box = () => editor.getWrapper()!.components().at(0) as Component;
/** The texts in the section, in order; one that took another in is a `tag(…)`. */
const list = () => box().components().models.map((c: Component) => (c.get('mahTag') === 'p' ? String(c.get('content')) : `${c.get('mahTag')}()`)).join(' ');
const NEW = { type: 'mahl-text', mahTag: 'p', mahAttrs: [], content: 'New' } as any;

beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
  // No layout here: lines of 20 px, 20 px apart, one under the other, 600 wide.
  vi.spyOn(Stage.prototype, 'clip').mockReturnValue({ left: 0, top: 0, right: 600, bottom: 1000 });
  vi.spyOn(Stage.prototype, 'toPage').mockImplementation((p) => p);
  vi.spyOn(Stage.prototype, 'measure').mockImplementation(function (this: Stage) {
    const rects = (this as unknown as { rects: Map<Component, Rect> }).rects;
    rects.clear();
    const all = box().components().models as Component[];
    rects.set(editor.getWrapper()!, { left: 0, top: 0, width: 600, height: 1000 });
    rects.set(box(), { left: 0, top: 0, width: 600, height: 20 + all.length * 40 });
    // What is in a combined one is where that is.
    all.forEach((c, i) => [c, ...c.findType('mahl-text')].forEach((x) => rects.set(x, { left: 0, top: 20 + i * 40, width: 600, height: 20 })));
  });
});
afterAll(async () => {
  vi.restoreAllMocks();
  await wait(5);
  editor.destroy();
});
beforeEach(() => {
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: '<body width="600">\n<box>\n<p>One</p>\n<p>Two</p>\n<p>Three</p>\n</box>\n</body>\n', files: {} }));
  editor.UndoManager.clear();
});

test('let go before anything was shown: it lands there, and one undo takes it back', async () => {
  const before = String(editor.runCommand(cmdGetSource));
  const s = new DragSession(editor, { items: [NEW] });
  s.move({ x: 300, y: 300 });
  s.move({ x: 300, y: 64 });
  expect(s.current).toBeUndefined();
  expect(s.drop()).toBeTruthy();
  expect(list()).toBe('One New Two Three');
  await wait(5);
  editor.UndoManager.undo();
  expect(String(editor.runCommand(cmdGetSource))).toBe(before);
});

test('let go on the middle without a rest: above or below it, never combined unseen', () => {
  const s = new DragSession(editor, { items: [NEW] });
  s.move({ x: 300, y: 71 });
  s.drop();
  expect(list()).toBe('One Two New Three');
});

test('a rest on the middle combines, on the lower third it does not; what was shown is what it gives', async () => {
  for (const [y, combined] of [[70, true], [77, false]] as const) {
    const s = new DragSession(editor, { items: [NEW] });
    s.move({ x: 300, y });
    await wait(130);
    expect(s.current!.spot.mode).toBe(combined ? 'on' : 'after');
    const shown = list();
    s.drop();
    expect(list()).toBe(shown);
    editor.UndoManager.undo();
    await wait(5);
  }
});

test('from the middle on to below it: no longer combined', async () => {
  const s = new DragSession(editor, { items: [NEW] });
  s.move({ x: 300, y: 70 });
  await wait(130);
  expect(s.current!.spot.mode).toBe('on');
  s.move({ x: 300, y: 76 });
  await wait(130);
  expect(s.current!.spot.mode).toBe('after');
  s.cancel();
  expect(list()).toBe('One Two Three');
});

test('out of the email nothing is dropped', async () => {
  const s = new DragSession(editor, { items: [NEW] });
  s.move({ x: 300, y: 70 });
  await wait(130);
  s.move({ x: 900, y: 70 });
  s.drop();
  expect(list()).toBe('One Two Three');
  expect(editor.UndoManager.hasUndo()).toBe(false);
});
