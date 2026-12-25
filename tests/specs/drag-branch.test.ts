/** One branch of a condition dragged by itself. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { loadMahSource } from '../../src/mah/editor';
import { branchAt, branchPart, opposite } from '../../src/mah/editor/drag/branch';
import { perform } from '../../src/mah/editor/drag/drop';
import type { Mode } from '../../src/mah/editor/drag/spots';

let editor: Editor;
const source = () => String(editor.runCommand(cmdGetSource)).replace(/\n\s*/g, '').replace(/^.*?<section>|<\/section>.*$/g, '');
const open = (inner: string) => {
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: `<body width="600">\n<section>\n${inner.replace(/(?=<\w|#)/g, '\n')}\n</section>\n</body>\n`, files: {} }));
  editor.UndoManager.clear();
};
const list = () => editor.getWrapper()!.components().at(0).components().models as Component[];
const line = (code: string) => list().find((c) => String(c.get('mahValue') || '').trim().replace('(', ' (').split(' ')[0] === code)!;
const text = (words: string) => list().find((c) => c.get('mahTag') === 'p' && c.toHTML().includes(words))!;
const drag = (from: string, mode: Mode, target: Component, copy = false) => {
  const part = branchPart(line(from))!;
  const branch = copy ? undefined : branchAt(part, { mode, target }, (c) => c.parent());
  const before = source();
  editor.UndoManager.group(() => perform({ editor, part, copy, take: () => [], widthOf: () => 600 }, { spot: { mode, target, branch }, choices: [] }));
  const after = source();
  editor.UndoManager.undo();
  expect(source()).toBe(before);
  return after;
};

beforeAll(() => new Promise<void>((done) => {
  editor = grapesjs.init({ container: '#gjs', storageManager: false, plugins: [mahmail] });
  editor.getModel().loadOnStart();
  editor.on('change:readyLoad', () => done());
}));
afterAll(() => editor.destroy());

test.each([
  ['$a', '!$a'], ['!$a', '$a'], ['$user.isNew()', '!$user.isNew()'], ['$a && $b', '!($a && $b)'], ['!($a && $b)', '$a && $b'], ['!($a) && ($b)', '!(!($a) && ($b))'],
  ['$n == 3', '$n != 3'], ['$t != "a b"', '$t == "a b"'], ['$n > 3', '!($n > 3)'], ['$a == 1 || $b', '!($a == 1 || $b)'], ['$t == "$x"', '!($t == "$x")'],
])('the opposite of %s', (code, other) => expect(opposite(code)).toBe(other));

test('#else and #if change places, each still shown when it was', () => {
  open('#if($a)<p>1</p><p>2</p>#else<p>3</p>#end<p>4</p>');
  const swapped = '#if(!$a)<p>3</p>#else<p>1</p><p>2</p>#end<p>4</p>';
  expect(drag('#else', 'before', text('1'))).toBe(swapped);
  expect(drag('#if', 'after', text('3'))).toBe(swapped);
});

test('out of it: a condition of its own', () => {
  open('<p>0</p>#if($a)<p>1</p>#else<p>3</p>#end<p>4</p>');
  expect(drag('#else', 'after', text('4'))).toBe('<p>0</p>#if($a)<p>1</p>#end<p>4</p>#if(!$a)<p>3</p>#end');
  expect(drag('#if', 'before', text('0'))).toBe('#if($a)<p>1</p>#end<p>0</p>#if(!$a)<p>3</p>#end<p>4</p>');
  // A copy leaves it as it is.
  expect(drag('#else', 'after', text('4'), true)).toBe('<p>0</p>#if($a)<p>1</p>#else<p>3</p>#end<p>4</p>#if(!$a)<p>3</p>#end');
});

test('with an #elseif: the conditions go along, #else stays last', () => {
  open('#if($a)<p>1</p>#elseif($b && $c)<p>2</p>#else<p>3</p>#end<p>4</p>');
  expect(drag('#elseif', 'before', text('1'))).toBe('#if($b && $c)<p>2</p>#elseif($a)<p>1</p>#else<p>3</p>#end<p>4</p>');
  expect(drag('#if', 'after', text('3'))).toBe('#if($b && $c)<p>2</p>#elseif($a)<p>1</p>#else<p>3</p>#end<p>4</p>');
  expect(drag('#if', 'after', text('4'))).toBe('#if($b && $c)<p>2</p>#else<p>3</p>#end<p>4</p>#if($a)<p>1</p>#end');
  expect(drag('#else', 'after', text('4'))).toBe('#if($a)<p>1</p>#elseif($b && $c)<p>2</p>#end<p>4</p>#if(!($a || ($b && $c)))<p>3</p>#end');
  expect(branchAt(branchPart(line('#else'))!, { mode: 'before', target: text('1') }, (c) => c.parent())).toBe(2);
});

test('empty branches too, and one alone goes as a whole', () => {
  open('#if($a)#else<p>3</p>#end');
  expect(drag('#else', 'after', line('#if'))).toBe('#if(!$a)<p>3</p>#else#end');
  open('#if($a)<p>1</p>#end');
  expect(branchPart(line('#if'))).toBeUndefined();
});
