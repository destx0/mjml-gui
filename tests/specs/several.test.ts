/** Setting several selected blocks at once: one value for all, one step to undo. */
import grapesjs, { type Component, type Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdGetSource } from '../../src/commands';
import { createDesignPanel } from '../../src/inspector';
import { combined, severalBinding } from '../../src/inspector/several';
import type { Binding } from '../../src/inspector/binding';
import { loadMahSource } from '../../src/mah/editor';

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

describe('several blocks at once', () => {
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
  const source = () => String(editor.Commands.run(cmdGetSource));
  const texts = () => {
    const out: Component[] = [];
    editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === 'p' && out.push(c)));
    return out;
  };

  test('values that differ are mixed', () => {
    const v = (value: string) => ({ value }) as ReturnType<Binding['get']>;
    expect(combined([v('14px'), v('14px')])).toMatchObject({ value: '14px' });
    expect(combined([v('14px'), v('14px')]).mixed).toBeUndefined();
    const mixed = combined([v('14px'), v('18px'), v('14px')]);
    expect(mixed.value).toBe('');
    expect(mixed.mixed).toHaveLength(2);
  });
  test('one block keeps its own binding', () => {
    const one = {} as Binding;
    expect(severalBinding([one])).toBe(one);
  });
  test('the panel sets all of them, and one undo gives all of them back', async () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: '<body><box><p style="font-size: 14px">A</p><p style="font-size: 18px">B</p><p>C</p></box></body>', files: {} });
    editor.UndoManager.clear();
    const before = source();
    const host = document.body.appendChild(document.createElement('div'));
    const panel = createDesignPanel(editor, host);
    editor.select(texts());
    await tick(80);
    const input = host.querySelector<HTMLInputElement>('[data-attr="style:font-size"] input')!;
    expect(input.value).toBe('');
    input.focus();
    input.value = '20';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await tick(50);
    expect(source().match(/font-size: ?20px/g)).toHaveLength(3);
    editor.UndoManager.undo();
    expect(source().replace(/\s|;/g, '')).toBe(before.replace(/\s|;/g, ''));
    panel.destroy();
    host.remove();
  });
  test('width and space between, for blocks of different kinds', async () => {
    loadMahSource(editor, { path: 'emails/T.mah', src: '<body><box gap="8px"><btn href="https://a.b">Go</btn><img src="https://a.b/c.png" width="100" height="50"></box><row gap="4px"><col><p>A</p></col></row></body>', files: {} });
    editor.UndoManager.clear();
    const host = document.body.appendChild(document.createElement('div'));
    const panel = createDesignPanel(editor, host);
    const pick = async (...tags: string[]) => {
      const out: Component[] = [];
      editor.getWrapper()!.onAll((c) => void (tags.includes(String(c.get('mahTag'))) && out.push(c)));
      editor.select(out);
      await tick(80);
    };
    const set = async (attr: string, value: string) => {
      const input = host.querySelector<HTMLInputElement>(`[data-attr="${attr}"] input`)!;
      input.focus();
      input.value = value;
      ['input', 'change'].forEach((name) => input.dispatchEvent(new Event(name, { bubbles: true })));
      await tick(50);
    };
    await pick('btn', 'img');
    await set('width', '200');
    expect(source()).toMatch(/<btn[^>]* width="200px"/);
    expect(source()).toMatch(/<img[^>]* width="200" height="100"/);
    await pick('box', 'row');
    await set('gap', '12');
    expect(source().match(/gap="12px"/g)).toHaveLength(2);
    editor.UndoManager.undo();
    expect(source().match(/gap="12px"/g)).toBe(null);
    panel.destroy();
    host.remove();
  });
});
