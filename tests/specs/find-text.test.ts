/** Find and replace on the canvas: what matches, and what a replacement leaves alone. */
import grapesjs, { type Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { loadMahSource } from '../../src/mah/editor';
import { findText, replaceIn, replaceText } from '../../src/mah/editor/findText';
import { getMahState } from '../../src/mah/editor/state';

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

describe('replacing in a piece of source', () => {
  test('across tags, entities and white space', () => {
    expect(replaceIn('Hello <b>wor</b>ld', 'hello world', 'Bye')).toBe('Bye');
    expect(replaceIn('A <b>big</b> <i>cat</i>', 'big cat', 'dog')).toBe('A <b>dog</b>');
    expect(replaceIn('Tom &amp; Jerry', 'tom & jerry', 'A & B')).toBe('A &amp; B');
    expect(replaceIn('one&nbsp;two\n   three', 'one two three', 'x')).toBe('x');
    expect(replaceIn('a a a', 'a', 'b', {}, new Set([1]))).toBe('a b a');
    expect(replaceIn('Cat cat', 'cat', 'dog', { matchCase: true })).toBe('Cat dog');
    expect(replaceIn('$5 off', '$5', '$& $1')).toBe('$&amp; $1 off');
  });
  test('not in tags, links or code', () => {
    expect(replaceIn('<a href="https://name.com" title="name">name</a>', 'name', 'x')).toBe('<a href="https://name.com" title="name">x</a>');
    expect(replaceIn('Hi $name, your name', 'name', 'x')).toBe('Hi $name, your x');
    expect(replaceIn('Hi ${user.name} and #if($name)name#end', 'name', 'x')).toBe('Hi ${user.name} and #if($name)x#end');
    expect(replaceIn('Hi $name, your name', '$name', '$first')).toBe('Hi $first, your name');
    expect(replaceIn('one<br>two', 'onetwo', 'x')).toBe('one<br>two');
  });
  test('the words of a list’s items', () => {
    expect(replaceIn('<item title="Fast &amp; free" href="https://free.com" />', 'free', 'a "b"')).toBe('<item title="Fast &amp; a &quot;b&quot;" href="https://free.com" />');
  });
});

describe('on the canvas', () => {
  let editor: Editor;
  const open = (src: string, files: Record<string, string> = {}) => {
    loadMahSource(editor, { path: 'emails/T.mah', src, files });
    editor.UndoManager.clear();
  };
  const source = () => String(editor.Commands.run(cmdGetSource));
  const files = () => getMahState(editor)!.files;
  beforeEach(() => new Promise<void>((done) => {
    localStorage.clear();
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));
  afterEach(async () => {
    await tick(80);
    editor.destroy();
  });

  test('texts, buttons, cells and conditions, in one step', async () => {
    open(`<body><section>
      <h1>Acme news</h1>
      <p>From <b>Ac</b>me, with $acme</p>
      #if($x)
      <btn href="https://acme.com">Go to Acme</btn>
      #end
      <table><tr><td>Acme</td><td>Other <img src="acme.png" alt="Acme" /></td></tr></table>
      <menu><a href="https://acme.com">Acme shop</a></menu>
    </section></body>`);
    const before = source();
    const hits = findText(editor, 'acme');
    expect(hits).toHaveLength(5);
    replaceText(editor, hits, 'acme', 'Beta');
    await tick();
    const after = source();
    expect(after).toContain('<h1>Beta news</h1>');
    expect(after).toContain('From <b>Beta</b>, with $acme');
    expect(after).toContain('<btn href="https://acme.com">Go to Beta</btn>');
    expect(after).toContain('<td>Beta</td>');
    expect(after).toContain('src="acme.png" alt="Acme"');
    expect(after).toContain('<a href="https://acme.com">Beta shop</a>');
    expect(findText(editor, 'acme')).toHaveLength(0);
    editor.UndoManager.undo();
    expect(source()).toBe(before);
    editor.UndoManager.redo();
    expect(source()).toBe(after);
  });

  const Card = '<box>\n  <h2>{{title}}</h2>\n  <p>Made by Acme</p>\n</box>\n';
  test('what a component was given changes here', async () => {
    open('<body><section><Card title="Acme one" /><Card title="Two" /></section></body>', { 'components/Card.mah': Card });
    const hits = findText(editor, 'acme one');
    expect(hits).toHaveLength(1);
    replaceText(editor, hits, 'acme one', 'Beta');
    await tick();
    expect(source()).toContain('<Card title="Beta" />');
    expect(files()['components/Card.mah']).toBe(Card);
  });
  test('all of a component’s uses at once: its file; one of them: a version', async () => {
    open('<body><section><Card title="One" /><Card title="Two" /></section></body>', { 'components/Card.mah': Card });
    let hits = findText(editor, 'acme');
    expect(hits).toHaveLength(2);
    replaceText(editor, [hits[0]], 'acme', 'Beta');
    await tick();
    expect(source()).toContain('<Card2 title="One" />');
    expect(files()['components/Card.mah']).toBe(Card);
    editor.UndoManager.undo();
    await tick();
    expect(source()).toContain('<Card title="One" />');
    hits = findText(editor, 'acme');
    replaceText(editor, hits, 'acme', 'Beta');
    await tick();
    expect(source()).not.toContain('Card2');
    expect(files()['components/Card.mah']).toContain('Made by Beta');
  });
  test('used elsewhere too: the uses here share one version', async () => {
    open('<body><section><Card title="One" /><Card title="Two" /><Card title="Three" /></section></body>', { 'components/Card.mah': Card, 'emails/Other.mah': '<body><Card title="x" /></body>' });
    replaceText(editor, findText(editor, 'acme'), 'acme', 'Beta');
    await tick();
    expect(source().match(/<Card2 /g)).toHaveLength(3);
    expect(files()['components/Card.mah']).toBe(Card);
    expect(files()['components/Card3.mah']).toBeUndefined();
  });
  test('the items of a component’s list', async () => {
    open('<body><section><List>\n<item title="Acme pen" />\n<item title="Book" />\n</List></section></body>', { 'components/List.mah': '<table>\n<each>\n<tr><td>{{title}}</td></tr>\n</each>\n</table>\n' });
    const hits = findText(editor, 'acme');
    expect(hits).toHaveLength(1);
    replaceText(editor, hits, 'acme', 'Beta');
    await tick();
    expect(source()).toContain('<item title="Beta pen" />');
    expect(source()).toContain('<item title="Book" />');
  });
});
