import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { type PanesOf, previewMin } from '../../src/htmlTools/studio/panes';
import { loadPrefs } from '../../src/htmlTools/studio/types';
import { loadMahSource } from '../../src/mah/editor';
import { menu, prompt } from '../../src/workspace/ui/kit';

const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('A menu fits the window', () => {
  const button = (top: number) => ({ left: 100, right: 130, top, bottom: top + 24 });
  const open = (top: number, height: number) => {
    const spy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height);
    const close = menu(button(top), [{ label: 'One' }]);
    const box = document.querySelector<HTMLElement>('[role="menu"]')!;
    const at = { top: parseFloat(box.style.top), max: parseFloat(box.style.maxHeight) };
    close();
    spy.mockRestore();
    return at;
  };

  test('under its button as tall as the room there, not shorter', () => {
    const at = open(10, 2000);
    expect(at.top).toBe(38);
    expect(at.max).toBe(innerHeight - 8 - 38);
  });

  test('above a button at the bottom', () => {
    const at = open(innerHeight - 30, 200);
    expect(at.top).toBe(innerHeight - 30 - 200 - 4);
  });
});

test('Studio’s preview keeps room beside the open Clients card', () => {
  const min = (right: boolean) => previewMin({ prefs: { ...loadPrefs(), clientsPlace: 'float', right }, mode: 'input', drawerOn: true, empty: false } satisfies PanesOf, 1280);
  expect(min(true)).toBeGreaterThan(min(false) + 264);
});

describe('The email with its test data', () => {
  let editor: Editor;
  const canvas = (sel: string) => (editor.Canvas.getElement() as HTMLElement).querySelector<HTMLElement>(sel)!;
  beforeEach(async () => {
    localStorage.clear();
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [(ed: Editor) => mahmail(ed, { templateLanguage: 'velocity' } as any)] });
    editor.getModel().loadOnStart();
    await new Promise<void>((done) => editor.on('change:readyLoad', () => done()));
    // happy-dom loads no iframe, so the canvas never says it is ready.
    editor.trigger('load', editor);
    loadMahSource(editor, { path: 'emails/T.mah', src: '<body><box><p>One</p><p>Two</p></box></body>', files: {} });
    await wait(5);
  });
  afterEach(async () => {
    await wait();
    editor.destroy();
  });

  test('nothing under it stays selected, and the selection is back after it', async () => {
    const p = editor.getWrapper()!.components().at(0).components().at(0);
    editor.select(p);
    await editor.runCommand('mjml-template-preview');
    await wait(20);
    expect(canvas('.mjtplp').hidden).toBe(false);
    expect(editor.getSelectedAll()).toHaveLength(0);
    canvas('.mjtplp-link').click();
    expect(canvas('.mjtplp').hidden).toBe(true);
    expect(editor.getSelected()).toBe(p);
  });
});

test('a name dialog can’t be confirmed empty: it used to close and do nothing', async () => {
  const asked = prompt('New email', { ok: 'Create' });
  const box = document.querySelector<HTMLElement>('[role="dialog"]')!;
  const input = box.querySelector('input')!;
  const create = [...box.querySelectorAll('button')].find((b) => b.textContent === 'Create')!;
  const enter = () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  expect(create.disabled).toBe(true);
  enter();
  expect(box.isConnected).toBe(true);
  input.value = 'News';
  input.dispatchEvent(new Event('input'));
  expect(create.disabled).toBe(false);
  enter();
  expect(await asked).toBe('News');
});
