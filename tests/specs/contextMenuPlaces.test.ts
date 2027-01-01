/** What a right-click is about: the thing in the code, the part of a page, and how a menu shows a name and a strip. */
import { type CodeThing, thingAt } from '../../src/contextMenu/codeThing';
import { placeItems } from '../../src/contextMenu/places';
import { type MenuItem, SEP, tidy, titled } from '../../src/core/contextMenu';
import { providePlace } from '../../src/core/palette';
import { bind } from '../../src/palette/catalog';
import { menu } from '../../src/workspace/ui/menu';

describe('the thing in the code', () => {
  /** `|` is where the pointer is. */
  const at = (marked: string, language = 'mah'): CodeThing | null => thingAt(marked.replace('|', ''), marked.indexOf('|'), language);
  test.each([
    ['<p class="le|ad big">', 'class', 'lead'],
    ['<p class="lead b|ig">', 'class', 'big'],
    ['  .card .ti|tle {', 'class', 'title'],
    ['<se|ction class="a">', 'tag', 'section'],
    ['</Mast|head>', 'tag', 'Masthead'],
    ['Hi ${order.na|me}, hello', 'variable', '$order.name'],
    ['Hi $!order.na|me!', 'variable', '$order.name'],
    ['#if($a) x #el|se', 'directive', '#else'],
    ['<p style="color: red; padd|ing: 4px">', 'property', 'padding'],
    ['<p style="color: r|ed; padding: 4px">', 'property', 'color'],
    ['<p style="color: #a1b|2c3">', 'color', '#a1b2c3'],
    ['<a href="https://exa|mple.com/a?b=1">', 'url', 'https://example.com/a?b=1'],
    ['<img src="cid:he|ro" alt="">', 'attribute', 'src'],
  ])('%s', (line, kind, name) => expect(at(line)).toMatchObject({ kind, name }));

  test('words are nothing in particular', () => {
    expect(at('<p>Just some wo|rds: here</p>')).toBeNull();
    expect(at('  |')).toBeNull();
  });
  test('a stylesheet: properties and classes, no tags or variables', () => {
    expect(at('  border-ra|dius: 4px;', 'css')).toMatchObject({ kind: 'property', name: 'border-radius' });
    expect(at('  color: var(--in|k);', 'css')).toMatchObject({ kind: 'property', name: 'color' });
    expect(at('  width: 1.5e|m;', 'css')).toMatchObject({ kind: 'property', name: 'width' });
  });
});

describe('the parts of a page', () => {
  let off: () => void;
  beforeEach(() => {
    off = providePlace({ id: 'studio', priority: 70, active: () => true, commands: () => bind({ 'studio.copy': () => undefined, 'studio.format': () => undefined, 'studio.new': () => undefined, 'studio.dark': () => undefined, 'go.projects': () => undefined }) });
    document.body.innerHTML =
      '<div class="mhw"><header data-top><button aria-label="mahMail: all projects" id="brand"></button><span data-file id="file">Offer.html</span></header><div data-code-head id="head"><i id="inner"></i></div><div class="mhw-stage" id="stage"></div><p id="else"></p></div>';
  });
  afterEach(() => off());
  const items = (id: string): MenuItem[] => {
    const path: Element[] = [];
    for (let e = document.getElementById(id) as Element | null; e; e = e.parentElement) path.push(e);
    return placeItems({ target: path[0], path, frame: null, keyboard: false, x: 0, y: 0 });
  };

  test('each says what it is, and offers its own', () => {
    expect(items('brand')[0]).toMatchObject({ title: true, label: 'mahMail' });
    expect(items('file')[0]).toMatchObject({ title: true, label: 'Offer.html' });
    expect(items('inner').map((i) => i.label)).toContain('Format');
    expect(items('stage')[0].label).toBe('Preview');
    // Nothing smaller there: the page.
    expect(items('else')[0].label).toBe('Studio');
    const said = ['brand', 'file', 'inner', 'stage', 'else'].map((id) => items(id).map((i) => i.label).join());
    expect(new Set(said).size).toBe(5);
  });
});

test('Undo and Redo of the email editor have a menu of their own, whatever keys their names say', () => {
  const off = providePlace({ id: 'email', priority: 70, active: () => true, commands: () => bind({ 'edit.undo': () => undefined, 'edit.redo': () => undefined, 'version.changes': () => undefined }) });
  document.body.innerHTML = '<div class="gjs-pn-options"><span role="button" aria-label="Undo (Ctrl+Z)"></span><span role="button" aria-label="Redo (Ctrl+Shift+Z)"></span></div>';
  document.querySelectorAll('[role="button"]').forEach((b) => {
    const [name, ...rest] = placeItems({ target: b, path: [b, b.parentElement!, document.body], frame: null, keyboard: false, x: 0, y: 0 });
    expect(name).toMatchObject({ title: true, label: 'Undo and redo' });
    expect(rest.length).toBeGreaterThan(1);
  });
  off();
});

describe('a name and a strip', () => {
  afterEach(() => document.querySelectorAll('.mjws-menu').forEach((m) => m.remove()));
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const press = (key: string) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  test('a name alone is no menu, and has no line under it', () => {
    expect(tidy([titled('Text'), SEP])).toEqual([]);
    expect(tidy([titled('Text'), SEP, { label: 'a' }]).map((i) => i.label)).toEqual(['Text', 'a']);
    expect(tidy([{ label: '', strip: [] }, { label: 'a' }])).toHaveLength(1);
  });

  test('up and down take the strip as one stop, left and right go along it', async () => {
    const ran: string[] = [];
    const run = (x: string) => () => void ran.push(x);
    menu({ left: 9, right: 9, top: 9, bottom: 9 }, [titled('Text', 'tText'), { label: '', strip: [{ label: 'Cut', icon: 'cut', run: run('cut') }, { label: 'Copy', icon: 'copy', run: run('copy') }] }, { label: 'Delete', run: run('delete') }]);
    await tick();
    press('ArrowDown');
    expect(document.activeElement?.textContent?.trim()).toBe('Cut');
    press('ArrowRight');
    expect(document.activeElement?.textContent?.trim()).toBe('Copy');
    press('ArrowDown');
    expect(document.activeElement?.textContent).toBe('Delete');
    press('ArrowUp');
    (document.activeElement as HTMLElement).click();
    expect(ran).toHaveLength(1);
    expect(['cut', 'copy']).toContain(ran[0]);
  });
});
