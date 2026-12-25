/** Conditions beside the email: which brackets there are, and how they nest. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { loadMahSource } from '../../src/mah/editor';
import { logicMarks } from '../../src/mah/editor/logicMarks';
import { gutterFor } from '../../src/canvasResize';

let editor: Editor;
beforeEach(() => new Promise<void>((done) => {
  localStorage.clear();
  editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
  editor.getModel().loadOnStart();
  editor.on('change:readyLoad', () => done());
}));
afterEach(() => editor.destroy());

const marks = async (body: string) => {
  loadMahSource(editor, { path: 'emails/T.mah', src: `<body>\n<section>\n${body.replace(/(?=<|#)(?<!<\w+>\d)/g, '\n')}\n</section>\n</body>`, files: {} });
  await new Promise((r) => setTimeout(r, 20));
  return logicMarks(editor.getWrapper()).map((m) => [m.code, m.level, m.opens, m.blocks.map((c: Component) => c.get('mahTag')).join(' ')]);
};

test('each branch has its own bracket, all of one condition at the same distance', async () => {
  expect(await marks('#if($a)<p>1</p>#if($b)<h1>2</h1>#end<p>3</p>#else<h2>4</h2>#end')).toEqual([
    ['#if($a)', 1, true, 'p h1 p'],
    ['#if($b)', 0, true, 'h1'],
    ['#else', 1, true, 'h2'],
  ]);
});

test('one inside a box, a #set, and one without its #end', async () => {
  expect(await marks('#set($x = 1)#foreach($i in $list)<box>#if($i)<p>1</p>#end</box>')).toEqual([
    ['#set($x = 1)', 0, false, ''],
    ['#foreach($i in $list)', 1, true, 'box'],
    ['#if($i)', 0, true, 'p'],
  ]);
});

test('an email that fills the canvas leaves room for the brackets beside it, others stay as they were', () => {
  const at = (start: number, canvas = 1156, width = 1024) => gutterFor({ __mjSideMarks: { room: 118, start } }, canvas, width);
  expect(gutterFor({}, 1156, 1024)).toBe(24);
  expect(at(212)).toBe(24);
  expect(at(0)).toBe(118);
  // A phone has the desk beside it.
  expect(at(0, 1156, 320)).toBe(24);
});
