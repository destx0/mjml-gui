/** Where the keys, the pointer and the selection are for: the canvas, a panel, a popover. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { anchoredPan, getCanvasScale, setCanvasScale, setCustomWidth, watchCanvasFit, wheelZoomFactor } from '../../src/canvasResize';
import { canvasItems } from '../../src/contextMenu/canvas';
import { placeItems } from '../../src/contextMenu/places';
import { webAddress } from '../../src/core/webAddress';
import { providePlace } from '../../src/core/palette';
import { bind } from '../../src/palette/catalog';
import { linkField } from '../../src/inspector/links';
import { loadMahSource, readMah } from '../../src/mah/editor';
import { createMahBinding } from '../../src/mah/editor/binding';
import { canvasCss } from '../../src/mah/editor/canvas';
import { textSizeBinding } from '../../src/mah/editor/colors';
import { getMahOverrides } from '../../src/mah/editor/responsive';
import { resetValue } from '../../src/inspector/fields/base';
import { getResponsive } from '../../src/responsive';
import { popoverPlace, richTextActions } from '../../src/richText';
import { shelfPlace } from '../../src/ui/elements/shelfPlace';
import { mountShell } from '../../src/ui/shell';

const EMAIL = `<body width="600">
  <box><h1>One</h1><p>Two</p></box>
  <Card />
</body>
`;
const FILES = { 'components/Card.mah': '<box class="card"><p>Inside</p></box>\n' };

let editor: Editor;
const wait = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const press = (key: string, on: Element = document.activeElement || document.body, init: KeyboardEventInit = {}) => {
  const code = { Delete: 46, Backspace: 8, Escape: 27 }[key] ?? key.toUpperCase().charCodeAt(0);
  const e = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  ['keyCode', 'which'].forEach((k) => Object.defineProperty(e, k, { value: code }));
  on.dispatchEvent(e);
  on.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
};
const all = (type: string) => (editor.getWrapper() as any).findType(type) as Component[];
const title = () => editor.getWrapper()!.components().at(0).components().at(0);
/** In the page, outside the canvas, with the focus. */
const focused = (html: string, pick = '*') => {
  const host = document.body.appendChild(document.createElement('div'));
  host.dataset.test = '';
  host.innerHTML = html;
  const el = host.querySelector<HTMLElement>(pick)!;
  el.focus();
  return el;
};

beforeEach(async () => {
  localStorage.clear();
  document.body.innerHTML = '<div id="gjs"></div>';
  editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
  editor.getModel().loadOnStart();
  await new Promise<void>((done) => editor.on('change:readyLoad', () => done()));
  loadMahSource(editor, { path: 'emails/T.mah', src: EMAIL, files: FILES });
  await wait();
  editor.UndoManager.clear();
});
afterEach(async () => {
  await wait();
  editor.destroy();
});

describe('shortcuts', () => {
  test('only what one types in is a text field', () => {
    const typed = (html: string, pick?: string) => {
      const el = focused(html, pick);
      const is = editor.Canvas.isInputFocused();
      el.closest('[data-test]')!.remove();
      return is;
    };
    for (const type of ['', 'text', 'search', 'url', 'tel', 'email', 'password', 'number']) expect(typed(`<input type="${type}">`), type).toBe(true);
    for (const html of ['<select></select>', '<textarea></textarea>', '<div role="textbox" tabindex="0"></div>', '<div contenteditable="true" tabindex="0"></div>']) expect(typed(html), html).toBe(true);
    expect(typed('<div class="monaco-editor"><div tabindex="0" id="m"></div></div>', '#m')).toBe(true);
    for (const html of ['<input type="checkbox">', '<input type="color">', '<input type="range">', '<button></button>', '<span class="gjs-pn-btn" role="button" tabindex="0"></span>', '<div class="mjf-sec-head" role="button" tabindex="0"></div>', '<div tabindex="-1"></div>', '<div contenteditable="false" tabindex="0"></div>'])
      expect(typed(html), html).toBe(false);
  });

  test('a field in a web component (the file tree’s rename) is one too', () => {
    const host = focused('<x-tree></x-tree>', 'x-tree');
    const field = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('input'));
    const root = host.shadowRoot!;
    Object.defineProperty(root, 'activeElement', { value: field });
    const active = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(host);
    expect(editor.Canvas.isInputFocused()).toBe(true);
    active.mockRestore();
  });

  test.each([
    ['a toolbar button', '<span class="gjs-pn-btn" role="button" tabindex="0"></span>'],
    ['the heading of a section', '<div class="mjf-sec-head" role="button" tabindex="0"></div>'],
    ['the name of a property', '<div class="mjf-row-lab" tabindex="-1"></div>'],
  ])('from %s Ctrl+D and Ctrl+Z work, and Delete leaves the block alone', async (_, html) => {
    // Ctrl+D is the shell's.
    mountShell(editor, {} as any);
    await wait();
    const start = readMah(editor);
    editor.select(title());
    const el = focused(html);
    for (const key of ['Delete', 'Backspace']) press(key, el);
    expect(readMah(editor)).toBe(start);
    press('d', el, { ctrlKey: true });
    await wait();
    expect(readMah(editor).match(/<h1>/g)).toHaveLength(2);
    press('z', el, { ctrlKey: true });
    await wait();
    expect(readMah(editor)).toBe(start);
    press('z', el, { ctrlKey: true, shiftKey: true });
    await wait();
    expect(readMah(editor).match(/<h1>/g)).toHaveLength(2);
  });

  test('Delete removes the block from the canvas, and from Layers', async () => {
    editor.select(title());
    press('Delete', document.body);
    expect(readMah(editor)).not.toContain('<h1>');
    editor.UndoManager.undo();
    await wait();
    editor.select(title());
    press('Delete', focused('<div data-canvas-keys><div role="treeitem" tabindex="-1"></div></div>', '[role]'));
    expect(readMah(editor)).not.toContain('<h1>');
  });
});

describe('undo and the selection', () => {
  test('a deleted block that comes back is selected again; redo leaves nothing gone selected', async () => {
    const h1 = title();
    editor.select(h1);
    editor.runCommand('core:component-delete');
    await wait();
    expect(editor.getSelected()).toBeFalsy();
    editor.UndoManager.undo();
    await wait();
    expect(editor.getSelectedAll()).toEqual([title()]);
    expect(readMah(editor)).toContain('<h1>One</h1>');
    editor.UndoManager.redo();
    await wait();
    expect(editor.getSelectedAll()).toEqual([]);
  });

  test('a copy taken back: the block it was made from; done again: the copy', async () => {
    const h1 = title();
    editor.select(h1);
    editor.runCommand('tlb-clone');
    await wait();
    const copy = editor.getSelected();
    expect(copy).not.toBe(h1);
    editor.UndoManager.undo();
    await wait();
    expect(editor.getSelectedAll()).toEqual([h1]);
    editor.UndoManager.redo();
    await wait();
    expect(editor.getSelected()?.index()).toBe(1);
  });

  test('undoing something else keeps the selection as it is', async () => {
    const [box] = editor.getWrapper()!.components().models;
    editor.select(title());
    title().components('Three');
    await wait();
    editor.select(box);
    editor.UndoManager.undo();
    await wait();
    expect(editor.getSelectedAll()).toEqual([box]);
  });
});

describe('the right-click menu', () => {
  test('a selected component stays the target over its parts; else what is under the pointer', async () => {
    const card = all('mahl-include')[0];
    const part = card.components().at(0).components().at(0);
    // Nothing is drawn here: what the canvas would have.
    const cardEl = document.body.appendChild(document.createElement('div'));
    const target = cardEl.appendChild(Object.assign(document.createElement('p'), { __gjsv: { model: part } }));
    vi.spyOn(card, 'getEl').mockReturnValue(cardEl);
    const frame = document.createElement('iframe');
    vi.spyOn(editor.Canvas, 'getFrameEl').mockReturnValue(frame);
    const at = () => ({ target, path: [target, cardEl], frame, x: 0, y: 0, keyboard: false }) as any;
    // Parts can be selected once their component is.
    editor.select(card);
    await wait();
    const items = canvasItems(editor, at())!;
    expect(editor.getSelectedAll()).toEqual([card]);
    expect(items[0]).toMatchObject({ title: true, label: 'Card' });
    const other = title();
    editor.select(other);
    await wait();
    canvasItems(editor, at());
    expect(editor.getSelected()).not.toBe(other);
    vi.restoreAllMocks();
  });

  test('Design has its menu in whichever dock it is', () => {
    const off = providePlace({ id: 'email', priority: 1, active: () => true, commands: () => bind({ 'view.tab.elements': () => undefined }) });
    const el = focused('<div class="mjf-panel-host mjf-bottom"><div class="mjf-panel"></div></div>', '.mjf-panel');
    const [head] = placeItems({ target: el, path: [el, el.parentElement!] } as any);
    off();
    expect(head).toMatchObject({ title: true, label: 'Side panel' });
  });
});

test('a double-click on #if goes to its condition with Design in the bottom dock', async () => {
  const shell = mountShell(editor, {} as any);
  shell.dockHost.movePanel('design', 'bottom');
  loadMahSource(editor, { path: 'emails/T.mah', src: '<body>\n  #if($a)\n    <p>1</p>\n  #end\n</body>\n', files: {} });
  await wait(20);
  const line = all('mahl-directive')[0];
  editor.select(line);
  await vi.waitFor(() => expect(shell.bottom.querySelector('.mjf-panel :is(.mjf-cond-var, .mjf-tpl-code)')).toBeTruthy());
  expect(shell.right.querySelector('.mjf-panel')).toBeNull();
  const field = shell.bottom.querySelector<HTMLInputElement>('.mjf-panel .mjf-cond-var')!;
  const select = vi.spyOn(field, 'select');
  (editor.Components.getType('mahl-directive') as any).view.prototype.events.dblclick();
  expect(select).toHaveBeenCalled();
});

test('images are no wider than what they are in, on the canvas as in the email', () => {
  expect(canvasCss(editor)).toMatch(/:where\(\[data-mah-root\]\) img \{ max-width: 100%; height: auto; \}/);
});

test('the shelf of Elements opens on the canvas’s side of its dock', () => {
  const win = { width: 1280, height: 552 };
  expect(shelfPlace({ left: 968, right: 1280, top: 44, bottom: 528 }, win)).toEqual({ left: 548, top: 44, bottom: 24, width: 420, way: -1 });
  expect(shelfPlace({ left: 0, right: 280, top: 44, bottom: 528 }, win)).toEqual({ left: 280, top: 44, bottom: 24, width: 420, way: 1 });
  expect(shelfPlace({ left: 0, right: 1280, top: 300, bottom: 528 }, win, true)).toMatchObject({ bottom: 252, top: 8, way: 0 });
});

describe('links', () => {
  test('a bare domain gets https://, anything else stays as it was typed', () => {
    const cases = { 'example.com/shop': 'https://example.com/shop', ' www.acme.io ': 'https://www.acme.io', 'Example.COM?a=1#b': 'https://Example.COM?a=1#b', 'a.test:8080/x': 'https://a.test:8080/x', 'example.com/$id': 'https://example.com/$id', 'me@example.com': 'mailto:me@example.com', ' first.last+tag@mail.example.co.uk ': 'mailto:first.last+tag@mail.example.co.uk', 'me@example.com?subject=Hi': 'mailto:me@example.com?subject=Hi' };
    for (const [typed, saved] of Object.entries(cases)) expect(webAddress(typed), typed).toBe(saved);
    for (const v of ['', '$url', '${link}', '$!{link}/a.b', '$shop.url', '{{url}}', '#top', '#a.b', '/shop', './a.html', 'mailto:me@example.com', '$email', '${addr}', '$name@', 'tel:+44.20', 'sms:123', 'http://a.com', 'https://a.com', '//a.com/x', 'cid:logo', 'localhost']) expect(webAddress(v), v).toBe(v);
  });

  test('in the Design panel, shown as it was saved', () => {
    const b = createMahBinding(editor, title());
    const { el } = linkField(b);
    const field = el.querySelector<HTMLInputElement>('input[aria-label="Address"]')!;
    const enter = (v: string) => {
      field.value = v;
      field.dispatchEvent(new Event('change', { bubbles: true }));
      return [b.get('href').value, field.value];
    };
    expect(enter('example.com/shop')).toEqual(['https://example.com/shop', 'https://example.com/shop']);
    expect(enter('$url')).toEqual(['$url', '$url']);
  });

  describe('the popover', () => {
    let rte: any;
    let text: HTMLElement;
    const openLink = async () => {
      richTextActions(editor).find((a) => a.name === 'link')!.result(rte);
      await wait();
      return document.querySelector<HTMLElement>('.mahrt-pop')!;
    };
    beforeEach(() => {
      const host = document.body.appendChild(document.createElement('div'));
      host.innerHTML = '<div class="bar"></div><p contenteditable="true" tabindex="0">Shop here</p>';
      text = host.querySelector('p')!;
      const range = document.createRange();
      range.setStart(text.firstChild!, 0);
      range.setEnd(text.firstChild!, 4);
      document.getSelection()!.removeAllRanges();
      document.getSelection()!.addRange(range);
      rte = { doc: document, el: text, actionbar: host.querySelector('.bar') };
    });
    afterEach(() => document.querySelector('.mahrt-pop')?.remove());

    test('Escape: back in the text, with the same words selected', async () => {
      const pop = await openLink();
      expect(document.activeElement).toBe(pop.querySelector('input'));
      document.getSelection()!.removeAllRanges();
      press('Escape', pop.querySelector('input')!);
      expect(document.querySelector('.mahrt-pop')).toBeNull();
      expect(document.activeElement).toBe(text);
      expect(document.getSelection()!.toString()).toBe('Shop');
    });

    test('Apply writes the whole address', async () => {
      const pop = await openLink();
      pop.querySelector('input')!.value = 'www.acme.io';
      pop.querySelector<HTMLElement>('.mahrt-apply')!.click();
      expect(text.querySelector('a')!.getAttribute('href')).toBe('https://www.acme.io');
    });

    test('a link that runs code is refused, and says why until it is changed', async () => {
      const pop = await openLink();
      const input = pop.querySelector('input')!;
      const error = pop.querySelector<HTMLElement>('.mahrt-error')!;
      expect(error.hidden).toBe(true);
      for (const bad of ['javascript:alert(1)', 'java\u200bscript:alert(1)', 'VBScript:x', 'data:text/html,x']) {
        input.value = bad;
        pop.querySelector<HTMLElement>('.mahrt-apply')!.click();
        expect(text.querySelector('a'), bad).toBeNull();
        expect(error.hidden, bad).toBe(false);
        expect(error.textContent).toContain('Inboxes block');
      }
      input.value = 'me@example.com';
      input.dispatchEvent(new Event('input'));
      expect(error.hidden).toBe(true);
      pop.querySelector<HTMLElement>('.mahrt-apply')!.click();
      expect(text.querySelector('a')!.getAttribute('href')).toBe('mailto:me@example.com');
    });

    test('is all in the window: above the button when there is no room below', () => {
      const win = { width: 1280, height: 552 };
      const size = { width: 240, height: 150 };
      expect(popoverPlace({ left: 100, top: 60, bottom: 90 }, size, win)).toEqual({ left: 100, top: 96 });
      expect(popoverPlace({ left: 100, top: 460, bottom: 490 }, size, win)).toEqual({ left: 100, top: 304 });
      expect(popoverPlace({ left: 1200, top: 60, bottom: 90 }, size, win).left).toBe(1032);
      // Neither fits: as low as it goes, never past an edge.
      expect(popoverPlace({ left: -20, top: 60, bottom: 190 }, size, { width: 1280, height: 200 })).toEqual({ left: 8, top: 8 });
      expect(popoverPlace({ left: 0, top: 900, bottom: 930 }, size, win).top).toBe(394);
    });
  });
});

describe('a size taken away on one device', () => {
  const sizeOf = (css: string, line = '') => {
    loadMahSource(editor, { path: 'emails/T.mah', src: `<head>\n  <style>\n    ${css}\n  </style>\n</head>\n<body>\n  <p class="t"${line}>Hello</p>\n</body>\n`, files: {} });
    getResponsive(editor).setScope('mobile');
    const p = all('mahl-text')[0];
    // No layout here: what the page would say, from what is set.
    const own = () => getMahOverrides(editor, p).mobile || {};
    vi.spyOn(p, 'getEl').mockReturnValue(document.createElement('p'));
    vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({ fontSize: own()['font-size'] || '16px', lineHeight: own()['line-height'] || '24px' }) as any);
    return { own, b: textSizeBinding(editor, p, createMahBinding(editor, p)) };
  };
  afterEach(() => vi.restoreAllMocks());

  test('the line height that came with it goes as well', () => {
    const { own, b } = sizeOf('.x { color: red; }');
    b.set({ 'style:font-size': '20px' });
    expect(own()).toEqual({ 'font-size': '20px', 'line-height': '30px' });
    resetValue(b, ['style:font-size']);
    expect(own()).toEqual({});
  });

  test('also in an email opened again; one set by hand stays', () => {
    const auto = sizeOf('@media (max-width: 600px) { .t { font-size: 20px; line-height: 30px; } }');
    expect(auto.own()).toEqual({ 'font-size': '20px', 'line-height': '30px' });
    resetValue(auto.b, ['style:font-size']);
    expect(auto.own()).toEqual({});
    vi.restoreAllMocks();
    const byHand = sizeOf('@media (max-width: 600px) { .t { font-size: 20px; line-height: 44px; } }');
    resetValue(byHand.b, ['style:font-size']);
    expect(byHand.own()).toEqual({ 'line-height': '44px' });
  });
});

describe('Ctrl + wheel', () => {
  test('a notch is an eighth, a pinch is as fine as it was, and back is back', () => {
    expect(wheelZoomFactor(-120)).toBeGreaterThan(1.1);
    expect(wheelZoomFactor(-120)).toBeLessThan(1.15);
    expect(wheelZoomFactor(-120) * wheelZoomFactor(120)).toBeCloseTo(1, 10);
    expect(wheelZoomFactor(-2)).toBeCloseTo(1.02, 2);
  });

  test('what is under the pointer stays there, as far as the artboard goes', () => {
    // The point under it, from the artboard’s middle, in the email’s px.
    const under = (pan: number, from: number, scale: number) => (from - pan) / scale;
    const pan = anchoredPan(-40, 200, 1.5 / 1.25, 1000);
    expect(under(pan, 200, 1.5)).toBeCloseTo(under(-40, 200, 1.25), 10);
    expect(anchoredPan(-40, 5000, 1.2, 100)).toBe(-100);
    // All of it in view: in the middle.
    expect(anchoredPan(30, 200, 0.5, 0)).toBe(0);
  });

  test('on the canvas: one step in, the pan kept', () => {
    const el = editor.Canvas.getElement();
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: 700 });
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: 500 });
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 700, height: 500, right: 700, bottom: 500 }) as any;
    const stop = watchCanvasFit(editor);
    const wheel = (deltaY: number) => el.dispatchEvent(Object.assign(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }), { clientX: 600, clientY: 100, ctrlKey: true }));
    setCustomWidth(editor, 1000);
    setCanvasScale(editor, 1);
    wheel(-120);
    const [scale, x] = [getCanvasScale(editor), editor.Canvas.getCoords().x];
    wheel(-120);
    expect(getCanvasScale(editor) / scale).toBeCloseTo(1.127, 2);
    expect(editor.Canvas.getCoords().x).toBeLessThan(x);
    expect(x).toBeLessThan(0);
    stop();
  });
});
