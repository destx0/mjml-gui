/** What the right-click menu does to blocks: around them, apart, in their place, tables, lists, their look. Each is one step for Undo. */
import grapesjs, { Component, Editor } from 'grapesjs';
import * as sass from 'sass';
import grapesJSMJML from '../../src';
import { elementItems } from '../../src/contextMenu/element';
import { registerSass } from '../../src/mah';
import { loadMahSource, readMah } from '../../src/mah/editor';
import { moveWays } from '../../src/mah/editor/drag';
import {
  addColumn, addListItem, addTableColumn, addTableRow, canReplaceWith, equalColumns, group, groupable, keeps, removeColumn, removeTableColumn, removeTableRow, replaceWith, reverseColumns, tablePlace, ungroup,
} from '../../src/mah/editor/arrange';
import { clearLook, copyLook, pasteLook } from '../../src/mah/editor/look';

registerSass(sass);

let editor: Editor;
beforeAll(async () => {
  editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
  await new Promise((r) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', r);
  });
});
afterAll(() => editor.destroy());

const settle = () => new Promise((r) => setTimeout(r, 5));
const wrap = (body: string) => `<body>\n${body}\n</body>\n`;
const open = (body: string) => {
  loadMahSource(editor, { path: 'emails/A.mah', src: wrap(body), files: {} });
  editor.UndoManager.clear();
  return readMah(editor);
};
const every = (c: Component): Component[] => c.components().models.flatMap((k: Component) => [k, ...every(k)]);
const all = (tag: string) => every(editor.getWrapper()!).filter((c) => c.get('mahTag') === tag);
const the = (tag: string, n = 0) => all(tag)[n];
const src = () => readMah(editor).replace(/\s*\n\s*/g, '');
const body = () => src().replace(/^.*?<body>|<\/body>.*$/g, '');

/** Does it, says what came of it, and that one Undo takes all of it back. */
async function step(before: string, run: () => unknown): Promise<string> {
  await settle();
  run();
  await settle();
  const after = body();
  editor.UndoManager.undo();
  await settle();
  expect(readMah(editor)).toBe(before);
  return after;
}

describe('around and apart', () => {
  test('a box around two texts, in their order', async () => {
    const was = open('  <p>One</p>\n  <p>Two</p>\n  <p>Three</p>');
    editor.select([the('p', 1), the('p', 0)]);
    expect(await step(was, () => group(editor))).toBe('<box><p>One</p><p>Two</p></box><p>Three</p>');
  });

  test('two side by side', async () => {
    const was = open('  <p>One</p>\n  <btn>Go</btn>');
    editor.select([the('p'), the('btn')]);
    const got = await step(was, () => group(editor, 'columns'));
    expect(got).toMatch(/^<row[^>]*><col[^>]*><p>One<\/p><\/col><col[^>]*><btn>Go<\/btn><\/col><\/row>$/);
  });

  test('a column, an item: nothing goes around them', () => {
    open('  <row>\n    <col width="50%"><p>A</p></col>\n    <col width="50%"><p>B</p></col>\n  </row>');
    editor.select(the('col'));
    expect(groupable(editor)).toEqual([]);
  });

  test.each([
    ['box', '  <box>\n    <p>One</p>\n    <p>Two</p>\n  </box>', '<p>One</p><p>Two</p>'],
    ['row', '  <row>\n    <col width="50%">\n      <p>One</p>\n    </col>\n    <col width="50%">\n      <p>Two</p>\n    </col>\n  </row>', '<p>One</p><p>Two</p>'],
    ['ul', '  <ul>\n    <li>One</li>\n    <li>Two</li>\n  </ul>', '<p>One</p><p>Two</p>'],
  ])('%s comes apart', async (tag, from, to) => {
    const was = open(from);
    expect(await step(was, () => ungroup(editor, the(tag)))).toBe(to);
  });
});

describe('something else in its place', () => {
  test('the words stay', async () => {
    const was = open('  <p>Hello <b>you</b></p>\n  <p>Below</p>');
    expect(keeps(editor, the('p'), 'mahb-quote')).toBe('text');
    expect(await step(was, () => replaceWith(editor, the('p'), 'mahb-quote'))).toMatch(/^<blockquote[^>]*><p[^>]*>Hello <b>you<\/b><\/p><\/blockquote><p>Below<\/p>$/);
    expect(await step(was, () => replaceWith(editor, the('p'), 'mahb-btn'))).toMatch(/^<btn[^>]*>Hello you<\/btn><p>Below<\/p>$/);
  });

  test('a list keeps a line for each item', async () => {
    const was = open('  <ul>\n    <li>One</li>\n    <li>Two</li>\n  </ul>');
    expect(await step(was, () => replaceWith(editor, the('ul'), 'mahb-p'))).toMatch(/^<p[^>]*>One<br ?\/?>Two<\/p>$/);
  });

  test('a box turned into a section keeps what is in it', async () => {
    const was = open('  <box>\n    <p>One</p>\n    <btn>Go</btn>\n  </box>');
    expect(keeps(editor, the('box'), 'mahb-section')).toBe('content');
    expect(await step(was, () => replaceWith(editor, the('box'), 'mahb-section'))).toMatch(/^<section[^>]*><p>One<\/p><btn>Go<\/btn><\/section>$/);
  });

  test('the same again is no replacement; nor is anything for a column', () => {
    open('  <row>\n    <col width="50%"><p>A</p></col>\n    <col width="50%"><p>B</p></col>\n  </row>');
    expect(canReplaceWith(editor, the('p'), 'mahb-p')).toBe(false);
    expect(canReplaceWith(editor, the('col'), 'mahb-p')).toBe(false);
  });
});

describe('columns, tables, lists', () => {
  const ROW = '  <row>\n    <col width="30%">\n      <p>A</p>\n    </col>\n    <col width="70%">\n      <p>B</p>\n    </col>\n  </row>';
  const widths = () => all('col').map((c) => c.get('mahAttrs')!.find((a: any) => a.name === 'width')?.value);

  test('columns: one more, equal, reversed, one less', async () => {
    const was = open(ROW);
    expect((await step(was, () => addColumn(editor, the('col'), 'left'))).match(/<col/g)).toHaveLength(3);
    await step(was, () => {
      equalColumns(editor, the('row'));
      expect(widths()).toEqual(['50%', '50%']);
    });
    expect(await step(was, () => reverseColumns(editor, the('row')))).toMatch(/>B<.*>A</);
    expect(await step(was, () => removeColumn(editor, the('col')))).not.toContain('A');
  });

  const TABLE = '  <table>\n    <tr>\n      <th>H1</th>\n      <th>H2</th>\n    </tr>\n    <tr>\n      <td>a</td>\n      <td>b</td>\n    </tr>\n  </table>';
  test('tables: rows and columns come and go, a heading row gets a heading', async () => {
    const was = open(TABLE);
    const place = () => tablePlace(the('td'))!;
    expect(await step(was, () => addTableRow(editor, place(), 'above'))).toContain('</tr><tr><td>—</td><td>—</td></tr><tr><td>a</td>');
    expect(await step(was, () => addTableColumn(editor, place(), 'right'))).toBe('<table><tr><th>H1</th><th>Heading</th><th>H2</th></tr><tr><td>a</td><td>—</td><td>b</td></tr></table>');
    expect(await step(was, () => removeTableColumn(editor, place()))).toBe('<table><tr><th>H2</th></tr><tr><td>b</td></tr></table>');
    expect(await step(was, () => removeTableRow(editor, place()))).toBe('<table><tr><th>H1</th><th>H2</th></tr></table>');
  });

  test('an item after this one', async () => {
    const was = open('  <ul>\n    <li>One</li>\n    <li>Two</li>\n  </ul>');
    expect(await step(was, () => addListItem(editor, the('li')))).toBe('<ul><li>One</li><li>New point</li><li>Two</li></ul>');
  });
});

describe('the look goes along', () => {
  test('class and style replace those of the other; its words stay', async () => {
    const was = open('  <p class="lead" style="color: #112233">One</p>\n  <h2 class="big" style="margin: 0">Two</h2>');
    copyLook(the('p'));
    expect(await step(was, () => pasteLook(editor, [the('h2')]))).toBe('<p class="lead" style="color: #112233">One</p><h2 class="lead" style="color:#112233">Two</h2>');
    expect(await step(was, () => clearLook(editor, [the('p')]))).toBe('<p>One</p><h2 class="big" style="margin: 0">Two</h2>');
  });
});

describe('every kind has a menu of its own', () => {
  const names = (c: Component) => {
    editor.select(c);
    return elementItems(editor, c).map((i) => i.label).filter(Boolean);
  };
  test('named on top, with what only it can do', () => {
    open('  <h1>Title</h1>\n  <p>Text</p>\n  <img src="a.png" alt="A cup">\n  <btn href="https://example.com">Go</btn>\n  <ul>\n    <li>One</li>\n  </ul>\n  <row>\n    <col width="50%">\n      <hr>\n    </col>\n    <col width="50%">\n    </col>\n  </row>\n  <table>\n    <tr>\n      <td>a</td>\n    </tr>\n  </table>');
    const menus = Object.fromEntries(['h1', 'p', 'img', 'btn', 'ul', 'li', 'row', 'col', 'td', 'hr'].map((t) => [t, names(the(t))]));
    expect(menus.p).toContain('Edit text');
    expect(menus.img).toContain('Replace picture…');
    expect(menus.btn).toEqual(expect.arrayContaining(['Edit text', 'Change link…']));
    expect(menus.img).toEqual(expect.arrayContaining(['Add a link…', 'Edit alt text…']));
    expect(menus.ul).toEqual(expect.arrayContaining(['Add an item', 'Number the items']));
    expect(menus.row).toEqual(expect.arrayContaining(['Add a column', 'Layout']));
    expect(menus.col).toEqual(expect.arrayContaining(['Add a column', 'Delete the column']));
    expect(menus.td).toContain('Rows and columns');
    expect(menus.hr).toEqual(expect.arrayContaining(['Columns around it', 'More']));
    const said = Object.values(menus).map((m) => m.join());
    expect(new Set(said).size).toBe(said.length);
    // Short enough for a small screen: the name on top aside, and the strip's four in one.
    Object.entries(menus).forEach(([tag, m]) => expect([tag, m.length - 1 <= 9]).toEqual([tag, true]));
  });

  /** The rows under one, and of the menu itself without a name. */
  const under = (c: Component, label?: string): string[] => {
    editor.select(c);
    const list = elementItems(editor, c);
    const items = label ? list.find((i) => i.label === label)!.items! : list;
    return (typeof items === 'function' ? (items as () => typeof list)() : items).map((i) => i.label).filter(Boolean);
  };
  const more = (c: Component, label: string) => {
    editor.select(c);
    const items = elementItems(editor, c).find((i) => i.label === 'More')!.items as ReturnType<typeof elementItems>;
    return (items.find((i) => i.label === label)?.items as typeof items | undefined)?.map((i) => i.label).filter(Boolean) ?? [];
  };

  test('only what can be done now: where it can move, a look that is there', () => {
    open('  <p>One</p>\n  <ul>\n    <li>a</li>\n    <li>b</li>\n  </ul>\n  <p style="color: red">Two</p>');
    const [first] = all('li');
    const ways = (c: Component) => (editor.select(c), moveWays(editor));
    expect(ways(first)).toEqual(['down']);
    expect(ways(all('li')[1])).toEqual(['up']);
    expect(ways(the('p'))).toContain('down');
    // Looking changes nothing.
    expect(editor.UndoManager.hasUndo()).toBe(false);
    expect(under(the('p'), 'More')).not.toContain('Look');
    expect(more(all('p')[1], 'Look')).toEqual(expect.arrayContaining(['Copy its look', 'Make all texts and lists like this', 'Clear the look']));
  });

  test('what a quote, a divider, a grid and a video can do', () => {
    open('  <blockquote><p>Said</p></blockquote>\n  <hr>\n  <grid cols="2">\n    <p>a</p>\n    <p>b</p>\n  </grid>\n  <video src="https://example.com/f" poster="p.png" alt="Play" />');
    expect(under(the('blockquote'))).toEqual(expect.arrayContaining(['Edit text', 'Align']));
    expect(under(the('hr'), 'More')).toContain('Hide on');
    expect(under(the('grid'))).toEqual(expect.arrayContaining(['Add a cell', 'Columns']));
    expect(under(the('video'))).toEqual(expect.arrayContaining(['Change the poster…', 'Open the video']));
    elementItems(editor, the('grid')).find((i) => i.label === 'Add a cell')!.run!();
    expect(src()).toMatch(/<p>b<\/p>\s*<p>b<\/p>/);
  });

  test('several: what can be done with them together', () => {
    open('  <p>One</p>\n  <p>Two</p>');
    editor.select(all('p'));
    const items = elementItems(editor, the('p'));
    expect(items[0]).toMatchObject({ title: true, label: '2 selected' });
    expect(items.map((i) => i.label)).toEqual(expect.arrayContaining(['Group in a box', 'Put side by side', 'Align', 'Copy their code']));
  });
});
