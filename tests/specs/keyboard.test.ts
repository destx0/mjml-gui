import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { getDarkSettings, setDarkSettings } from '../../src/darkMode';
import { isNumberValue } from '../../src/inspector/fields';
import { loadMahSource } from '../../src/mah/editor';
import { setBodyAttrs, setHeadValue } from '../../src/mah/editor/emailSettings';
import { headValue } from '../../src/mah/editor/head';
import { readMah } from '../../src/mah/editor/source';
import { setCovered } from '../../src/ui/cover';
import { leave } from '../../src/ui/feel';
import mountPopupKeys from '../../src/ui/popupKeys';

const EMAIL = `<head><title>Hi</title><meta name="preheader" content="Say &quot;hi&quot;"></head>
<body width="600">
  <box><h1>One</h1><p>Two</p></box>
</body>
`;

describe('The keyboard', () => {
  let editor: Editor;
  const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
  const press = (key: string, init: KeyboardEventInit = {}, on: EventTarget = document.body) => {
    const code = { Delete: 46, Escape: 27, Enter: 13 }[key] ?? key.toUpperCase().charCodeAt(0);
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    Object.defineProperty(e, 'keyCode', { value: code });
    Object.defineProperty(e, 'which', { value: code });
    on.dispatchEvent(e);
    on.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    return e;
  };
  const title = () => editor.getWrapper()!.components().at(0).components().at(0);
  const hasTitle = () => readMah(editor).includes('<h1>One</h1>');

  beforeEach(async () => {
    localStorage.clear();
    document.body.innerHTML = '<div id="gjs"></div>';
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    await new Promise<void>((done) => editor.on('change:readyLoad', () => done()));
    loadMahSource(editor, { path: 'emails/T.mah', src: EMAIL, files: {} });
    await wait();
    editor.UndoManager.clear();
  });
  afterEach(async () => {
    setCovered(editor, 'test', false);
    await wait();
    editor.destroy();
  });

  test('the email’s settings are undone and redone', async () => {
    const start = readMah(editor);
    const steps = [
      () => setBodyAttrs(editor, { width: '640' }),
      () => setHeadValue(editor, 'title', 'Bye'),
      () => setHeadValue(editor, 'preheader', ''),
      () => setDarkSettings(editor, { ...getDarkSettings(editor), scheme: 'light dark' } as any),
    ];
    const seen = [start];
    for (const step of steps) {
      step();
      await wait();
      seen.push(readMah(editor));
    }
    expect(new Set(seen).size).toBe(5);
    for (const want of seen.slice(0, -1).reverse()) {
      editor.UndoManager.undo();
      await wait();
      expect(readMah(editor)).toBe(want);
    }
    for (const want of seen.slice(1)) {
      editor.UndoManager.redo();
      await wait();
      expect(readMah(editor)).toBe(want);
    }
  });

  test('undoing the first setting of a file without <head> takes the <head> away too', async () => {
    loadMahSource(editor, { path: 'components/T.mah', src: '<box><p>One</p></box>\n', files: {} });
    await wait();
    const start = readMah(editor);
    setDarkSettings(editor, { scheme: 'light dark' } as any);
    await wait();
    expect(readMah(editor)).toContain('<head>');
    editor.UndoManager.undo();
    await wait();
    expect(readMah(editor)).toBe(start);
    editor.UndoManager.redo();
    await wait();
    expect(readMah(editor)).toContain('<head>');
  });

  test('quotes in the preview text read as quotes', () => {
    expect(headValue(editor, 'preheader')).toBe('Say "hi"');
  });

  test('Delete removes the selection, but not behind a page or from a menu', () => {
    editor.select(title());
    setCovered(editor, 'test', true);
    press('Delete');
    expect(hasTitle()).toBe(true);
    setCovered(editor, 'test', false);

    const menu = document.body.appendChild(document.createElement('div'));
    menu.innerHTML = '<div role="menu"><button>A</button></div>';
    menu.querySelector('button')!.focus();
    press('Delete', {}, menu.querySelector('button')!);
    expect(hasTitle()).toBe(true);
    menu.remove();

    press('Delete');
    expect(hasTitle()).toBe(false);
  });

  test('a component that undo took away is not selected any more', async () => {
    const [added] = editor.getWrapper()!.components().at(0).append('<p>New</p>');
    await wait();
    editor.select(added);
    editor.UndoManager.undo();
    await wait();
    expect(editor.getSelectedAll()).not.toContain(added);
  });

  test('two pages over the editor: it stays covered until both are gone', () => {
    const root = editor.getContainer()!;
    setCovered(editor, 'test', true);
    setCovered(editor, 'other', true);
    setCovered(editor, 'test', false);
    expect(root.hasAttribute('inert')).toBe(true);
    setCovered(editor, 'other', false);
    expect(root.hasAttribute('inert')).toBe(false);
  });

  test('a number field takes numbers with a unit, not 12x', () => {
    expect(['12', '12px', '1.5', '50%'].map((v) => isNumberValue(v))).toEqual([true, true, true, true]);
    expect(['12x', 'abc'].map((v) => isNumberValue(v))).toEqual([false, false]);
  });

  test('arrow keys, Home and End walk through a menu', () => {
    mountPopupKeys();
    const host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = '<div role="menu"><button>A</button><button disabled>B</button><button>C</button></div>';
    host.querySelectorAll('button').forEach((b) => (b.getClientRects = () => [{}] as any));
    const walk = (key: string) => {
      press(key, {}, document.activeElement!);
      return document.activeElement!.textContent;
    };
    host.querySelector('button')!.focus();
    expect(['ArrowDown', 'ArrowDown', 'End', 'Home', 'ArrowUp'].map(walk)).toEqual(['C', 'A', 'C', 'A', 'C']);
    host.remove();
  });

  // The popup, or a dialog's backdrop with it, is still in the page while it fades.
  test.each(['the popup', 'what is behind it'])('Escape gives the focus back while %s still fades out', async (what) => {
    mountPopupKeys();
    const drawn = Element.prototype.getClientRects;
    const animate = Element.prototype.animate;
    Element.prototype.getClientRects = () => [{}] as any;
    Element.prototype.animate = () => ({}) as Animation;
    const host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = '<button>Open</button><div class="back"><div role="dialog"><button>In</button></div></div>';
    const [opener, inside] = Array.from(host.querySelectorAll('button'));
    const back = host.querySelector<HTMLElement>('.back')!;
    try {
      opener.focus();
      // As a browser says it: jsdom leaves out where the focus came from.
      inside.focus();
      inside.dispatchEvent(new FocusEvent('focusin', { bubbles: true, relatedTarget: opener }));
      press('Escape', {}, inside);
      leave(what === 'the popup' ? (back.firstElementChild as HTMLElement) : back, {});
      inside.blur();
      await wait(80);
      expect(back.isConnected && !!back.parentElement!.querySelector('[data-leaving]')).toBe(true);
      expect(document.activeElement).toBe(opener);
    } finally {
      Element.prototype.getClientRects = drawn;
      Element.prototype.animate = animate;
      host.remove();
    }
  });
});
