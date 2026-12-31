/** The Design panel: where settings are filed, its rail on four edges, putting values back, dragging numbers. */
import grapesjs, { Component, Editor } from 'grapesjs';
import mahmail from '../../src';
import { designItems } from '../../src/contextMenu/panel';
import { cmdGetSource } from '../../src/core/contracts';
import { DesignPanel, createDesignPanel } from '../../src/inspector';
import { BLOCK_CATEGORIES, EMAIL_CATEGORIES } from '../../src/inspector/categories';
import { RAIL_EDGES, createRail, partAt, spyScroll } from '../../src/inspector/rail';
import { loadMahSource } from '../../src/mah/editor';
import { LEFT_OVER } from '../../src/mah/editor/design/filing';
import { mahEmailSections, mahSections } from '../../src/mah/editor/inspector';
import { getResponsive } from '../../src/responsive';
import { appPreferences } from '../../src/settings/preferences';
import { showField } from '../../src/ui/showField';

const EVERY = `<head><title>T</title></head>
<body class="email" width="600">
  <box style="padding: 24px 16px; border-radius: 8px; border: 1px solid #111111">
    <h2 style="padding: 8px 4px">Title</h2>
    <p class="x">Text <a href="https://a.com">link</a></p>
    <ul><li>Item</li></ul>
    <blockquote>Quote</blockquote>
    <btn href="https://a.com" style="padding: 12px 24px">Go</btn>
    <a href="https://a.com"><img src="cid:a" alt="" width="100"></a>
    <hr style="border-top: 1px solid #cccccc">
    <div style="height: 20px; line-height: 20px"></div>
    <row gap="16px"><col width="50%"><p>One</p></col><col width="50%"><p>Two</p></col></row>
    <grid cols="2"><p>1</p><p>2</p></grid>
    <menu><a href="#">A</a></menu>
    <social><icon name="x" href="#" /></social>
    <video src="https://youtu.be/abc" />
    <table><tr><th>Head</th></tr><tr><td>Cell</td></tr></table>
    <raw><b>x</b></raw>
  </box>
</body>
`;
let editor: Editor;
let host: HTMLElement;
let panel: DesignPanel;
const settle = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const source = () => String(editor.runCommand(cmdGetSource));
const all = () => {
  const out: Component[] = [];
  editor.getWrapper()!.onAll((c) => void out.push(c));
  return out;
};
const byTag = (tag: string) => all().find((c) => c.get('mahTag') === tag)!;
const pick = async (tag?: string) => {
  editor.select(tag ? byTag(tag) : (undefined as any));
  await settle();
};
const q = <T extends HTMLElement = HTMLElement>(sel: string) => host.querySelector<T>(sel)!;
const scope = async (name: 'base' | 'desktop' | 'tablet' | 'mobile') => {
  getResponsive(editor).setScope(name);
  await settle();
};
const steps = () => editor.UndoManager.getStackGroup().length;

beforeEach(async () => {
  localStorage.clear();
  appPreferences.set({ designRail: 'left' });
  await new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });
  loadMahSource(editor, { path: 'emails/T.mah', src: EVERY, files: {} });
  host = document.body.appendChild(document.createElement('div'));
  panel = createDesignPanel(editor, host);
  await settle();
});
afterEach(() => (panel.destroy(), host.remove(), editor.destroy()));

describe('filing', () => {
  const titles = (el: Element) => Array.from(el.querySelectorAll('.mjf-sec-title'), (t) => t.firstChild?.textContent);
  test('every setting of every block has its place, none twice', () => {
    const tags = new Set(all().map((c) => String(c.get('mahTag') || '')).filter(Boolean));
    ['box', 'h2', 'p', 'ul', 'li', 'btn', 'a', 'img', 'hr', 'div', 'row', 'col', 'grid', 'menu', 'social', 'video', 'table', 'tr', 'td', 'th', 'raw'].forEach((t) => expect(tags).toContain(t));
    const ranks = BLOCK_CATEGORIES.map((c) => c.id as string);
    tags.forEach((tag) => {
      const { el } = mahSections(editor, byTag(tag));
      expect([tag, titles(el).includes(LEFT_OVER)]).toEqual([tag, false]);
      const cats = Array.from(el.querySelectorAll<HTMLElement>(':scope > [data-cat]'), (c) => c.dataset.cat!);
      expect(cats).toEqual(ranks.filter((id) => cats.includes(id)));
      // Whatever it is: when it shows, and how it is written.
      expect(cats).toEqual(expect.arrayContaining(['show', 'code']));
      // A row in a category is in a section of it.
      el.querySelectorAll('.mjf-row').forEach((r) => expect(r.closest('[data-cat] .mjf-sec')).toBeTruthy());
    });
  });
  test('the email’s too', () => {
    const { el } = mahEmailSections(editor);
    expect(titles(el)).not.toContain(LEFT_OVER);
    expect(Array.from(host.querySelectorAll<HTMLElement>('.mjf-cat'), (c) => c.dataset.cat)).toEqual(EMAIL_CATEGORIES.map((c) => c.id));
  });
  test('all of them are in one column to scroll, none behind a tab', async () => {
    await pick('btn');
    const cats = Array.from(q('.mjf-scroll').children) as HTMLElement[];
    expect(cats.map((c) => c.dataset.cat)).toEqual(['content', 'size', 'type', 'look', 'show', 'code']);
    q('.mjf-cat[data-cat="look"]').click();
    expect(cats.every((c) => c.isConnected && !c.hidden && c.style.display !== 'none')).toBe(true);
  });
});

describe('the rail', () => {
  test('on four edges, kept, with the arrows that fit', async () => {
    await pick('btn');
    const rail = q('.mjf-rail');
    expect([q('.mjf-work').dataset.edge, rail.getAttribute('aria-orientation')]).toEqual(['left', 'vertical']);
    for (const { id } of RAIL_EDGES) {
      appPreferences.set({ designRail: id });
      const row = id === 'top' || id === 'bottom';
      expect([q('.mjf-work').dataset.edge, rail.getAttribute('aria-orientation')]).toEqual([id, row ? 'horizontal' : 'vertical']);
      expect(JSON.parse(localStorage.getItem('mahmail.app.prefs') || '{}').designRail ?? 'left').toBe(id);
      q('.mjf-cat[data-cat="size"]').click();
      const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      q('.mjf-cat[data-cat="size"]').focus();
      press(row ? 'ArrowDown' : 'ArrowRight');
      expect((document.activeElement as HTMLElement).dataset.cat).toBe('size');
      press(row ? 'ArrowRight' : 'ArrowDown');
      expect((document.activeElement as HTMLElement).dataset.cat).toBe('type');
      expect(q('.mjf-cat[aria-selected="true"]').dataset.cat).toBe('type');
    }
  });
  test('its right-click menu moves it', async () => {
    await pick('btn');
    const target = q('.mjf-cat[data-cat="look"]');
    const path: Element[] = [];
    for (let e: Element | null = target; e; e = e.parentElement) path.push(e);
    const places = () => (designItems(editor, { target, path, frame: null, keyboard: false, x: 0, y: 0 }) as any[]).find((i) => i.label === 'Rail position').items as { label: string; checked: boolean; run: () => void }[];
    expect(places().map((i) => [i.label, i.checked])).toEqual([['Left', true], ['Right', false], ['Top', false], ['Bottom', false]]);
    places()[3].run();
    expect(q('.mjf-work').dataset.edge).toBe('bottom');
    expect(places()[3].checked).toBe(true);
  });
  test('says which part one is at; the last ones have their turn at the end', () => {
    const parts = [{ id: 'a', top: 0 }, { id: 'b', top: 400 }, { id: 'c', top: 900 }, { id: 'd', top: 960 }];
    const at = (top: number) => partAt(parts, { top, height: 300, full: 1000 });
    expect([at(0), at(300), at(395), at(700)]).toEqual(['a', 'a', 'b', 'd']);
    // All of it fits: the first.
    expect(partAt(parts.slice(0, 2), { top: 0, height: 900, full: 900 })).toBe('a');
  });
  test('scrolling moves the mark; going somewhere holds it until one scrolls on', () => {
    const box = document.createElement('div');
    const tops: Record<string, number> = { a: 0, b: 400, c: 800 };
    Object.keys(tops).forEach((id) => {
      const part = box.appendChild(document.createElement('div'));
      part.dataset.cat = id;
      part.getBoundingClientRect = () => ({ top: tops[id] - box.scrollTop }) as DOMRect;
    });
    box.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    Object.defineProperties(box, { clientHeight: { value: 300 }, scrollHeight: { value: 1200 } });
    const seen: string[] = [];
    const rail = createRail({ label: 'x', edge: 'left', onPick: (id) => spy.goTo(id, false) });
    rail.setTabs(['a', 'b', 'c'].map((id) => ({ id, label: id, icon: 'code' })));
    const spy = spyScroll(box, (id) => (seen.push(id), rail.setActive(id)));
    const scroll = (to: number) => ((box.scrollTop = to), box.dispatchEvent(new Event('scroll')));
    scroll(450);
    expect(rail.active()).toBe('b');
    rail.el.querySelector<HTMLElement>('[data-cat="c"]')!.click();
    expect([box.scrollTop, rail.active()]).toEqual([800, 'c']);
    scroll(800);
    scroll(100);
    expect(rail.active()).toBe('a');
    spy.destroy();
    scroll(450);
    expect(rail.active()).toBe('a');
  });
  test('a search dims what it finds nothing in; going there ends it', async () => {
    await pick('btn');
    const input = q<HTMLInputElement>('.mjf-search input');
    input.value = 'radius';
    input.dispatchEvent(new Event('input'));
    expect(Array.from(host.querySelectorAll<HTMLElement>('.mjf-cat:not([data-dim])'), (c) => c.dataset.cat)).toEqual(['look']);
    q('.mjf-cat[data-cat="size"]').click();
    expect(input.value).toBe('');
    expect(host.querySelectorAll('.mjf-cat[data-dim], [data-miss]')).toHaveLength(0);
  });
});

describe('folding', () => {
  const sec = (title: string) => Array.from(host.querySelectorAll<HTMLElement>('.mjf-sec-collapsible')).find((s) => s.querySelector('.mjf-sec-title')?.firstChild?.textContent === title)!;
  const click = (title: string, o: MouseEventInit = {}) => sec(title).querySelector('.mjf-sec-head')!.dispatchEvent(new MouseEvent('click', { bubbles: true, ...o }));
  test('is remembered from block to block; Ctrl+click leaves only that one', async () => {
    await pick('btn');
    click('Border');
    await pick('box');
    expect(sec('Border').hasAttribute('data-open')).toBe(false);
    // What is set in a folded one is counted.
    expect(sec('Border').querySelector('.mjf-sec-count')!.textContent).toBe('2');
    click('Spacing', { ctrlKey: true });
    expect(Array.from(host.querySelectorAll('.mjf-sec-collapsible[data-open] .mjf-sec-title'), (t) => t.firstChild!.textContent)).toEqual(['Spacing']);
    click('Spacing', { ctrlKey: true });
    expect(sec('Border').hasAttribute('data-open')).toBe(true);
  });
  test('showing a setting unfolds what it is in', async () => {
    await pick('p');
    sec('Letters').hasAttribute('data-open') && click('Letters');
    expect(sec('Letters').hasAttribute('data-open')).toBe(false);
    expect(await showField(editor, 'style:letter-spacing')).toBe(true);
    expect(sec('Letters').hasAttribute('data-open')).toBe(true);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Letter spacing');
  });
});

describe('putting a value back', () => {
  const set = async (sel: string, value: string) => {
    const input = q<HTMLInputElement>(`${sel} input`);
    input.value = value;
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const label = (attr: string) => q(`[data-attr="${attr}"]`).closest('.mjf-row')!.querySelector<HTMLElement>('.mjf-row-lab')!;

  test.each(['desktop', 'tablet', 'mobile'] as const)('↺ takes away a padding and corners of %s only', async (tier) => {
    const before = source();
    await pick('box');
    await scope(tier);
    await set('[data-attr="style:padding:left-right"]', '4');
    await set('[data-attr="style:border-radius"] .mjf-num', '2');
    expect(source()).toContain('@media');
    q('[data-attr="style:padding:left-right"] > .mjf-reset').click();
    await settle();
    expect(q('[data-attr="style:padding:left-right"]').hasAttribute('data-overridden')).toBe(false);
    expect(q<HTMLInputElement>('[data-attr="style:padding:left-right"] input').placeholder).toBe('16');
    q('[data-attr="style:border-radius"] .mjf-num > .mjf-reset').click();
    await settle();
    expect(source()).not.toContain('@media');
    expect(source()).toContain('padding: 24px 16px; border-radius: 8px; border: 1px solid #111111');
    expect(before).toContain('padding: 24px 16px');
  });
  test('double-click on its name, or Backspace there: what the block sets itself goes, the block stays', async () => {
    await pick('box');
    label('style:padding').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await settle();
    expect(source()).toContain('<box style="border-radius:8px;border:1px solid #111111">');
    const lab = label('style:border:sides');
    lab.focus();
    lab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    await settle();
    expect(source()).toContain('<box style="border-radius:8px">');
  });
});

describe('dragging a number', () => {
  const H = '[data-attr="style:padding:left-right"]';
  const point = (type: string, x: number, o: PointerEventInit = {}) => new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: x, ...o });
  const down = (el: Element, x = 100) => {
    el.dispatchEvent(point('pointerdown', x));
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    el.dispatchEvent(press);
    return press;
  };
  const to = (x: number, o: PointerEventInit = {}) => window.dispatchEvent(point('pointermove', x, o));
  const up = async (x: number) => {
    window.dispatchEvent(point('pointerup', x));
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    q(H).dispatchEvent(click);
    await settle();
    return click;
  };
  const value = () => q<HTMLInputElement>(`${H} input`).value;

  test('changes it, one step to undo, and leaves the cursor out of it', async () => {
    await pick('box');
    const before = source();
    const n = steps();
    expect(down(q(H)).defaultPrevented).toBe(true);
    to(101);
    expect(value()).toBe('16');
    // 3 px tell it from a click, then 2 px a step.
    for (let x = 103; x <= 123; x++) to(x);
    expect(value()).toBe('26');
    const click = await up(123);
    expect(click.defaultPrevented).toBe(true);
    expect(q(H).contains(document.activeElement)).toBe(false);
    expect(source()).toContain('padding:24px 26px');
    expect(steps()).toBe(n + 1);
    editor.UndoManager.undo();
    expect(source()).toBe(before);
  });
  test('Alt goes finer, Shift in tens', async () => {
    await pick('box');
    down(q(H));
    to(103);
    to(143, { altKey: true });
    expect(value()).toBe('18');
    to(151, { shiftKey: true });
    expect(value()).toBe('20');
    await up(151);
    expect(source()).toContain('padding:24px 20px');
  });
  const wheel = (deltaY: number, o: WheelEventInit = {}) => {
    const e = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...o });
    q(`${H} input`).dispatchEvent(e);
    return e;
  };
  test('the wheel: from the cursor on, a turn is one step to undo; Esc takes it back', async () => {
    await pick('box');
    const before = source();
    const n = steps();
    q(`${H} input`).focus();
    expect(wheel(-120).defaultPrevented).toBe(true);
    wheel(-120);
    wheel(-120);
    wheel(120);
    expect(value()).toBe('18');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(source()).toBe(before);
    wheel(-120);
    // Down to nothing and back: the way up starts at once.
    for (let i = 0; i < 40; i++) wheel(120);
    expect(value()).toBe('0');
    wheel(-120);
    await new Promise((r) => setTimeout(r, 560));
    await settle();
    expect(source()).toContain('padding:24px 1px');
    expect(steps()).toBe(n + 1);
    editor.UndoManager.undo();
    expect(source()).toBe(before);
  });
  test.each(['base', 'desktop', 'tablet', 'mobile'] as const)('Esc puts the source back letter for letter (%s)', async (name) => {
    await pick('box');
    await scope(name);
    const before = source();
    const n = steps();
    down(q(H));
    to(103);
    to(160);
    expect(source()).not.toBe(before);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(source()).toBe(before);
    await up(160);
    expect([source(), steps()]).toEqual([before, n]);
  });
  test('of a device: only its own value, one step', async () => {
    await pick('box');
    await scope('mobile');
    const before = source();
    down(q(H));
    to(103);
    to(83);
    to(99);
    await up(99);
    expect(source()).toMatch(/@media[^{]*max-width[^{]*\{[^}]*padding/);
    expect(source()).toContain('padding: 24px 16px; border-radius');
    editor.UndoManager.undo();
    expect(source()).toBe(before);
  });
  test('its name moves all sides together; a click still puts the cursor in the field', async () => {
    await pick('box');
    const lab = q('[data-attr="style:padding"]').closest('.mjf-row')!.querySelector('.mjf-row-lab')!;
    down(lab);
    to(103);
    to(113);
    await up(113);
    expect(source()).toContain('padding:29px 21px');
    q(H).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.activeElement).toBe(q(`${H} input`));
  });
  test('the email’s own numbers too', async () => {
    await pick();
    const before = source();
    const width = q('[data-attr="width"]');
    down(width);
    to(103);
    to(123);
    window.dispatchEvent(point('pointerup', 123));
    await settle();
    expect(source()).toContain('width="610"');
    editor.UndoManager.undo();
    expect(source()).toBe(before);
  });
});
