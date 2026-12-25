import { mountContextMenu } from '../../src/contextMenu';
import { placeItems } from '../../src/contextMenu/places';
import { type MenuItem, SEP, provideMenu, setContext, tidy } from '../../src/core/contextMenu';
import { providePlace } from '../../src/core/palette';
import { bind, flip } from '../../src/palette/catalog';
import { menu } from '../../src/workspace/ui/kit';

const tick = () => new Promise((r) => setTimeout(r, 5));
const rows = (level = 0) => Array.from(document.querySelectorAll('.mjws-menu')[level]?.querySelectorAll<HTMLButtonElement>('button') || []);
const labels = (level = 0) => rows(level).map((b) => b.querySelector('.mjws-menu-label')!.textContent);
const right = (el: Element, init: MouseEventInit = {}) => {
  const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, button: 2, clientX: 40, clientY: 40, view: window, ...init });
  el.dispatchEvent(e);
  return e;
};
const press = (key: string) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

describe('right-click menu', () => {
  let off: () => void;
  beforeEach(() => {
    document.body.innerHTML = '<main id="page"><div id="card"><b id="name">Name</b></div><p id="plain">Text</p><input id="field" value="hello"><a id="link" href="https://example.com/a">x</a></main>';
    off = mountContextMenu({ page: () => [{ label: 'Page' }], field: () => [{ label: 'More' }] });
  });
  afterEach(() => {
    off();
    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.querySelectorAll('.mjws-menu').forEach((m) => m.remove());
  });

  test('the innermost element with something to offer wins; elsewhere, the page', () => {
    setContext(document.getElementById('page')!, () => [{ label: 'Outer' }]);
    setContext(document.getElementById('card')!, () => [{ label: 'Card' }]);
    expect(right(document.getElementById('name')!).defaultPrevented).toBe(true);
    expect(labels()).toEqual(['Card']);
    right(document.getElementById('plain')!);
    expect(labels()).toEqual(['Outer']);
    right(document.body);
    expect(labels()).toEqual(['Page']);
  });

  test('an element with nothing to say leaves it to what is around it', () => {
    setContext(document.getElementById('card')!, () => null);
    right(document.getElementById('name')!);
    expect(labels()).toEqual(['Page']);
  });

  test('a field gets cut, copy, paste; a locked one only copy', () => {
    const field = document.getElementById('field') as HTMLInputElement;
    right(field);
    expect(labels()).toEqual(['Cut', 'Copy', 'Paste', 'Select all', 'Clear', 'More']);
    field.readOnly = true;
    right(field);
    expect(labels()).toEqual(['Copy', 'Select all', 'More']);
  });

  test('a link can be opened and copied, before the page’s own', () => {
    right(document.getElementById('link')!);
    expect(labels()).toEqual(['Open link in a new tab', 'Copy link', 'Page']);
  });

  test('Shift + right-click is the browser’s; a menu somebody opened stays theirs', () => {
    const name = document.getElementById('name')!;
    let heard = false;
    name.addEventListener('contextmenu', (e) => ((heard = true), e.preventDefault()));
    expect(right(name, { shiftKey: true }).defaultPrevented).toBe(false);
    expect(heard).toBe(false);
    right(name);
    expect(heard).toBe(true);
    expect(labels()).toEqual([]);
  });

  test('over a dialog, the page behind it has no say', () => {
    document.body.insertAdjacentHTML('beforeend', '<div aria-modal="true"><p id="inside">Sure?</p></div>');
    expect(right(document.getElementById('inside')!).defaultPrevented).toBe(true);
    expect(labels()).toEqual([]);
  });

  test('a source for everything comes before the element’s', () => {
    setContext(document.getElementById('card')!, () => [{ label: 'Card' }]);
    const gone = provideMenu(() => [{ label: 'Global' }]);
    right(document.getElementById('name')!);
    expect(labels()).toEqual(['Global']);
    gone();
    right(document.getElementById('name')!);
    expect(labels()).toEqual(['Card']);
  });
});

describe('the menu itself', () => {
  const at = { left: 10, right: 10, top: 10, bottom: 10 };
  afterEach(() => document.querySelectorAll('.mjws-menu').forEach((m) => m.remove()));

  test('keys: arrows, a submenu and back, first letters, Escape', async () => {
    const button = document.body.appendChild(document.createElement('button'));
    button.focus();
    const ran: string[] = [];
    const run = (x: string) => () => void ran.push(x);
    menu(at, [{ label: 'Copy', run: run('copy') }, SEP, { label: 'Move', items: () => [{ label: 'Up', run: run('up') }, { label: 'Down', run: run('down') }] }, { label: 'Delete', run: run('delete') }], { restore: () => button.focus() });
    await tick();
    press('ArrowDown');
    expect(document.activeElement?.textContent).toBe('Copy');
    press('m');
    expect(document.activeElement?.textContent).toBe('Move');
    press('ArrowRight');
    expect(labels(1)).toEqual(['Up', 'Down']);
    expect(document.activeElement?.textContent).toBe('Up');
    press('ArrowLeft');
    expect(labels(1)).toEqual([]);
    expect(document.activeElement?.textContent).toBe('Move');
    press('ArrowRight');
    press('ArrowDown');
    (document.activeElement as HTMLElement).click();
    expect(ran).toEqual(['down']);
    expect(document.activeElement).toBe(button);
    expect(document.querySelector('.mjws-menu')).toBeNull();

    menu(at, [{ label: 'Copy' }], { restore: () => button.focus() });
    await tick();
    let page = false;
    const hear = () => (page = true);
    document.body.addEventListener('keydown', hear);
    press('Escape');
    document.body.removeEventListener('keydown', hear);
    expect(document.querySelector('.mjws-menu')).toBeNull();
    expect(page).toBe(false);
    button.remove();
  });

  test('a press outside closes it, one inside is not heard by the page', async () => {
    menu(at, [{ label: 'Copy' }]);
    await tick();
    let heard = 0;
    const hear = () => heard++;
    document.addEventListener('mousedown', hear);
    rows()[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(heard).toBe(0);
    expect(rows().length).toBe(1);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(rows().length).toBe(0);
    document.removeEventListener('mousedown', hear);
  });

  test('no line at the ends, nor two in a row', () => {
    expect(tidy([SEP, null, { label: 'a' }, SEP, false, SEP, { label: 'b' }, SEP]).map((i) => i.label)).toEqual(['a', '', 'b']);
  });
});

test('a page offers its commands that work now, with their shortcuts and what is on', () => {
  const off = providePlace({ id: 'png', priority: 70, active: () => true, commands: () => bind({ 'png.copy': () => undefined, 'png.right': () => undefined, 'png.grid': flip(true, () => undefined), 'png.zip': null }) });
  const at = { target: document.body, path: [document.body], frame: null, keyboard: false, x: 0, y: 0 };
  const items = placeItems(at).filter((i) => !i.separator);
  expect(items.map((i) => i.label)).toEqual(['Image', 'Copy this PNG', 'Turn and flip', 'Pixel grid', 'All commands…']);
  expect((items[2].items as MenuItem[])[0]).toMatchObject({ label: 'Turn right', hint: 'R' });
  expect(items[3].checked).toBe(true);
  off();
});
