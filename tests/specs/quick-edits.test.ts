/** Quick ways to edit: sums in number fields, number keys for opacity, several texts at once, a part of a component in one click. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { createDesignPanel } from '../../src/inspector';
import { loadMahSource } from '../../src/mah/editor';
import { selectPart } from '../../src/mah/editor/deepSelect';
import { editTogether, textsOf } from '../../src/mah/editor/textsTogether';
import { headsFor } from '../../src/workspace/ui/menu';

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

describe('quick edits', () => {
  let editor: Editor;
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
  const open = (body: string, files = {}) => {
    loadMahSource(editor, { path: 'emails/T.mah', src: `<body><section>${body}</section></body>`, files });
    editor.UndoManager.clear();
  };
  const source = () => String(editor.Commands.run(cmdGetSource)).replace(/([a-z]):\s+/g, '$1:');
  const all = (tag: string) => {
    const out: Component[] = [];
    editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === tag && out.push(c)));
    return out;
  };
  const press = (id: string, shortcut: string) => (editor.Keymaps.get(id) as any).handler(editor, 0, { h: { shortcut } });

  test('sums, also from each one’s own value', async () => {
    open('<p style="font-size: 14px">A</p><p style="font-size: 18px">B</p>');
    const host = document.body.appendChild(document.createElement('div'));
    const panel = createDesignPanel(editor, host);
    const type = async (value: string) => {
      const input = host.querySelector<HTMLInputElement>('[data-attr="style:font-size"] input, input[data-attr="style:font-size"]')!;
      input.focus();
      input.value = value;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await tick(40);
    };
    editor.select(all('p')[0]);
    await tick(80);
    await type('10 + 2*3');
    expect(source()).toContain('font-size:16px');
    await type('nonsense');
    expect(source()).toContain('font-size:16px');
    editor.select(all('p'));
    await tick(80);
    await type('*2');
    expect(source()).toContain('font-size:32px');
    expect(source()).toContain('font-size:36px');
    (panel as any).destroy?.();
    host.remove();
  });

  test('number keys set the opacity; two quick ones are one number and one step', () => {
    open('<p>A</p><p>B</p>');
    const before = source();
    editor.select(all('p'));
    press('mah:opacity', '4');
    expect(source().match(/opacity:0\.4\b/g)).toHaveLength(2);
    press('mah:opacity', '5');
    expect(source().match(/opacity:0\.45/g)).toHaveLength(2);
    editor.UndoManager.undo();
    expect(source()).toBe(before);
    press('mah:opacity', '7');
    press('mah:opacity', '0');
    expect(source()).toContain('opacity:0.7');
  });
  test('0 on its own takes it away', () => {
    open('<p style="opacity: 0.5">A</p>');
    editor.select(all('p')[0]);
    press('mah:opacity', '0');
    expect(source()).not.toContain('opacity');
  });

  // Writing itself needs a real browser: checked there.
  test('which texts are written at once', () => {
    open('<p>Same</p><h2>Same</h2><img src="a.png" /><btn href="#">Go</btn>');
    editor.select([all('p')[0], all('h2')[0], all('img')[0], all('btn')[0]]);
    expect(textsOf(editor)).toHaveLength(3);
  });
  test('one text is edited as always', () => {
    open('<p>A</p>');
    editor.select(all('p')[0]);
    expect(editTogether(editor)).toBe(false);
  });

  test('a part of a component is selected at once, also in a component in it', async () => {
    open('<Card /><p>Out</p>', { 'components/Card.mah': '<box><p>In</p><Badge /></box>', 'components/Badge.mah': '<p>Deep</p>' });
    await tick(60);
    const text = (t: string) => all('p').find((c) => c.toHTML().includes(t))!;
    expect(text('Deep').get('selectable')).toBe(false);
    selectPart(editor, text('Deep'));
    await tick();
    expect(editor.getSelectedAll()).toEqual([text('Deep')]);
    editor.select(undefined as any);
    await tick();
    const pick = { model: text('In'), event: { ctrlKey: true } as MouseEvent, done: false };
    editor.trigger('canvas:pick', pick);
    expect(pick.done).toBe(true);
    expect(editor.getSelected()).toBe(text('In'));
    const plain = { model: text('Out'), event: { ctrlKey: true } as MouseEvent, done: false };
    editor.trigger('canvas:pick', plain);
    expect(plain.done).toBe(false);
  });
});

test('the way to an open submenu', () => {
  const box = { left: 200, right: 360, top: 100, bottom: 300 };
  expect(headsFor({ x: 100, y: 110 }, { x: 110, y: 120 }, box)).toBe(true);
  expect(headsFor({ x: 100, y: 110 }, { x: 101, y: 125 }, box)).toBe(false);
  expect(headsFor({ x: 100, y: 110 }, { x: 95, y: 112 }, box)).toBe(false);
  // Opened to the left.
  expect(headsFor({ x: 460, y: 110 }, { x: 450, y: 118 }, box)).toBe(true);
});
