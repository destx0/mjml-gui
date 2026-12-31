/** Studio's inboxes, in a card or docked at the right, and the drawer's rail of icons. */
import { flushSync } from 'svelte';
import { placeItems } from '../../src/contextMenu/places';
import { openStudio } from '../../src/htmlTools/studio';
import { CLIENTS_WIDTH, PREVIEW_MIN, type PanesOf, clientsDock, leftWidth, paneRange, previewMin } from '../../src/htmlTools/studio/panes';
import { PREFS_KEY, loadPrefs, savePrefs } from '../../src/htmlTools/studio/types';
import { resetImageMemory } from '../../src/htmlTools/imageLibrary';
import { resetMemoryFiles } from '../../src/htmlTools/store';
import { availableCommands } from '../../src/core/palette';
import { allThemeTokens, contrastRatio } from '../../src/ui/themeTokens';
import { drawEmail } from '../../src/clientPreview/draw';

vi.mock('../../src/clientPreview/models', () => ({ loadModels: vi.fn(() => Promise.resolve({})) }));
vi.mock('../../src/clientPreview/draw', async (original) => ({
  ...(await original<typeof import('../../src/clientPreview/draw')>()),
  drawEmail: vi.fn(async (_m: unknown, layer: HTMLElement) => {
    const frame = layer.ownerDocument.createElement('iframe');
    layer.appendChild(frame);
    return { frame, findings: { ready: 'ok', approximate: false, diagnostics: [], removed: [], missing: [], fonts: [], error: null } };
  }),
}));
beforeAll(async () => {
  await Promise.all([import('../../src/htmlTools/tools'), import('../../src/production')]);
});

describe('the panes in a window', () => {
  beforeEach(() => localStorage.clear());
  const panes = (prefs: Partial<PanesOf['prefs']> = {}, more: Partial<PanesOf> = {}): PanesOf => ({ prefs: { ...loadPrefs(), clientsPlace: 'right', ...prefs }, mode: 'input', drawerOn: true, empty: false, ...more });
  const preview = (p: PanesOf, room: number) => room - leftWidth(p, room) - (clientsDock(p, room) ?? 0);

  test('the preview’s least room: alone, beside the card, beside the panel', () => {
    expect(previewMin(panes({ right: false }), 1280)).toBe(PREVIEW_MIN);
    expect(previewMin(panes({ clientsPlace: 'float' }), 1280)).toBe(560);
    expect(previewMin(panes(), 1280)).toBe(PREVIEW_MIN + 264);
    expect(previewMin(panes({ clientsW: 400 }), 1600)).toBe(PREVIEW_MIN + 400);
  });

  test.each([1600, 1440, 1280, 1100, 1024])('docked at %i px, the preview keeps it, however wide the rest was left', (room) => {
    for (const mode of ['input', 'split'])
      for (const clientsW of [220, 264, 420])
        for (const drawerOn of [true, false]) {
          const p = panes({ clientsW, leftW: 1400, splitW: 1800 }, { mode, drawerOn });
          expect(clientsDock(p, room)).toBeGreaterThanOrEqual(CLIENTS_WIDTH[0]);
          expect(preview(p, room)).toBeGreaterThanOrEqual(PREVIEW_MIN);
        }
  });

  test('too narrow for all of it: the card, and what was chosen stays chosen', () => {
    const p = panes();
    expect(clientsDock(p, 1015)).toBeNull();
    expect(clientsDock(p, 1016)).toBe(220);
    expect(clientsDock(p, 1280)).toBe(264);
    expect(p.prefs).toMatchObject({ clientsPlace: 'right', clientsW: 264 });
    // Without the files there is room again.
    expect(clientsDock({ ...p, drawerOn: false }, 1015)).toBe(264);
    expect([clientsDock(panes({ right: false }), 1600), clientsDock(panes({}, { empty: true }), 1600), clientsDock(panes({ clientsPlace: 'float' }), 1600)]).toEqual([null, null, null]);
  });

  test('how far the inboxes go', () => {
    expect(paneRange(panes(), 'clients', 1600)).toEqual([220, 420]);
    expect(paneRange(panes(), 'clients', 1100)).toEqual([220, 304]);
  });
});

test('the rail’s icons and its number can be read in every theme', () => {
  allThemeTokens().forEach(({ id, vars }) => {
    const on = (fg: string, bg: string) => [id, fg, bg, contrastRatio(vars[fg], vars[bg]) >= 4.5];
    for (const [fg, bg] of [['--mj-fg-2', '--mj-bg-2'], ['--mj-accent', '--mj-canvas'], ['--mj-warn', '--mj-canvas'], ['--mj-warn', '--mj-bg-2']]) expect(on(fg, bg)).toEqual([id, fg, bg, true]);
  });
});

describe('Studio', () => {
  const editor = {} as any;
  const flush = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  const $ = (sel: string) => (flushSync(), document.querySelector(sel) as HTMLElement);
  const $$ = (sel: string) => (flushSync(), Array.from(document.querySelectorAll<HTMLElement>(sel)));
  const kept = () => JSON.parse(localStorage.getItem(PREFS_KEY)!);
  const width = (px: number) => {
    Object.defineProperty(window, 'innerWidth', { value: px, configurable: true, writable: true });
    window.dispatchEvent(new Event('resize'));
    flushSync();
  };
  const press = (el: HTMLElement, key: string, init: KeyboardEventInit = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
  const command = (id: string) => availableCommands().find((c) => c.id === id)!;
  const was = window.innerWidth;
  let page: ReturnType<typeof openStudio> | null = null;
  const start = async () => {
    page = openStudio(editor);
    await flush();
    await page.addFiles([{ name: 'a.html', type: 'text/html', text: async () => '<html><body><p>Hi</p></body></html>' } as unknown as File]);
    await flush(20);
  };

  beforeEach(() => {
    localStorage.clear();
    resetMemoryFiles();
    resetImageMemory();
    (global as any).fetch = vi.fn(async () => ({ ok: true, json: async () => ({ enabled: false }) }));
    width(1600);
  });
  afterEach(() => {
    page?.close();
    page = null;
    width(was);
    (global as any).fetch = undefined;
  });

  test('from the card to a panel at the right and back: the same inboxes, the same place in them, nothing drawn again', async () => {
    savePrefs({ ...loadPrefs(), clientsPlace: 'float' });
    await start();
    const stage = () => $('.mhw-stage').style.paddingRight;
    const card = () => $('[data-clients-card]');
    expect(card().dataset.clientsCard).toBe('float');
    expect(card().parentElement).toBe($('.mhw-center'));
    expect(stage()).toContain('36px');
    // Somewhere in it: another brand looked at, the characters' settings unfolded, scrolled down.
    $('[data-clients-card] [role="tab"][aria-label="Gmail"]').click();
    $('[data-clients-card] [aria-label="Fix characters settings"]').click();
    card().scrollTop = 40;
    card().dispatchEvent(new Event('scroll'));
    const slot = $('.mhw-stage-slots > :not([hidden])');
    const drawn = vi.mocked(drawEmail).mock.calls.length;

    $('[data-clients-place]').focus();
    expect($('[data-clients-place]').title).toMatch(/^Dock to right/);
    $('[data-clients-place]').click();
    await flush(20);
    expect($$('[data-clients-card]')).toHaveLength(1);
    expect(card().dataset.clientsCard).toBe('right');
    // A column of the page, beside the preview and what is under it.
    expect(card().parentElement).toBe($('.mhw-center').parentElement);
    expect(card().parentElement!.style.gridTemplateColumns).toBe('560px minmax(0, 1fr) 264px');
    expect(stage()).toBe('20px');
    const same = () => {
      expect($('[data-clients-card] [role="tab"][aria-selected="true"]').getAttribute('aria-label')).toBe('Gmail');
      expect($('[data-chars]')).not.toBeNull();
      expect(card().scrollTop).toBe(40);
      expect($('.mhw-stage-slots > :not([hidden])')).toBe(slot);
      expect(vi.mocked(drawEmail)).toHaveBeenCalledTimes(drawn);
    };
    same();
    // The button is another one: the focus is on it.
    expect(document.activeElement).toBe($('[data-clients-place]'));
    expect($('[data-clients-place]').title).toMatch(/^Undock to pop-up/);
    expect(kept().clientsPlace).toBe('right');

    $('[data-clients-place]').click();
    await flush(20);
    expect(card().dataset.clientsCard).toBe('float');
    expect(kept().clientsPlace).toBe('float');
    same();
  });

  test('its width: with the keys, in its limits, kept', async () => {
    savePrefs({ ...loadPrefs(), clientsPlace: 'right' });
    await start();
    const line = () => $('[role="separator"][aria-label="Resize the inboxes"]');
    expect(['valuenow', 'valuemin', 'valuemax'].map((a) => line().getAttribute(`aria-${a}`))).toEqual(['264', '220', '420']);
    // To the left it grows.
    press(line(), 'ArrowLeft');
    expect(kept().clientsW).toBe(280);
    press(line(), 'ArrowRight', { shiftKey: true });
    expect(kept().clientsW).toBe(220);
    press(line(), 'End');
    expect(kept().clientsW).toBe(420);
    page!.close();
    page = null;
    await start();
    expect($('[data-clients-card]').parentElement!.style.gridTemplateColumns).toMatch(/ 420px$/);
    press(line(), 'Enter');
    expect(kept().clientsW).toBe(264);
  });

  test('a narrow window floats them, a wider one docks them again', async () => {
    savePrefs({ ...loadPrefs(), clientsPlace: 'right' });
    await start();
    const place = () => $('[data-clients-card]').dataset.clientsCard;
    expect(place()).toBe('right');
    width(900);
    expect(place()).toBe('float');
    expect($('[data-clients-place]').title).toContain('no room');
    expect($('[role="separator"][aria-label="Resize the inboxes"]')).toBeNull();
    width(1280);
    expect(place()).toBe('right');
    expect(loadPrefs().clientsPlace).toBe('right');
  });

  test('hidden and shown by the header’s button, wherever they are', async () => {
    savePrefs({ ...loadPrefs(), clientsPlace: 'right' });
    await start();
    $('[data-clients]').click();
    expect($('[data-clients-card="right"]')).toBeNull();
    expect($('[data-clients-card]')?.hidden ?? true).toBe(true);
    $('[data-clients]').click();
    expect($('[data-clients-card="right"]')).not.toBeNull();
  });

  test('docked by default, once also where “float” was only the old default', () => {
    expect(loadPrefs().clientsPlace).toBe('right');
    localStorage.setItem(PREFS_KEY, JSON.stringify({ clientsPlace: 'float', leftW: 600 }));
    expect(loadPrefs()).toMatchObject({ clientsPlace: 'right', leftW: 600 });
    savePrefs({ ...loadPrefs(), clientsPlace: 'float' });
    expect(loadPrefs().clientsPlace).toBe('float');
  });

  test('from the palette: named for what it does', async () => {
    savePrefs({ ...loadPrefs(), clientsPlace: 'float' });
    await start();
    expect(command('studio.clientsPlace').title).toBe('Dock inboxes panel');
    for (const word of ['emulator', 'clients', 'inboxes', 'dock', 'popup']) expect(`${command('studio.clientsPlace').keywords}`).toContain(word);
    command('studio.clientsPlace').run!('');
    expect($('[data-clients-card]').dataset.clientsCard).toBe('right');
    expect(command('studio.clientsPlace').title).toBe('Float inboxes card');
  });

  test('the drawer’s rail: on any edge, its keys along it, one stop for Tab', async () => {
    await start();
    const drawer = () => $('[data-drawer]');
    const rail = () => $('[data-drawer] [role="tablist"]');
    const tabs = () => $$('[data-drawer] [role="tab"]');
    expect([drawer().dataset.edge, rail().getAttribute('aria-orientation')]).toEqual(['left', 'vertical']);
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1, -1, -1]);
    // Each has its name under it, and what it is for in its tooltip.
    expect(tabs().every((t) => t.textContent!.trim() === t.getAttribute('aria-label') && !!t.title)).toBe(true);
    press(tabs()[0], 'ArrowDown');
    expect([drawer().dataset.drawer, document.activeElement === tabs()[1]]).toEqual(['outline', true]);
    press(tabs()[1], 'ArrowRight');
    expect(drawer().dataset.drawer).toBe('outline');
    press(tabs()[1], 'End');
    expect(drawer().dataset.drawer).toBe('graph');
    press(tabs()[4], 'ArrowDown');
    expect(drawer().dataset.drawer).toBe('files');
    // Already there: it doesn't close.
    press(tabs()[0], 'Home');
    expect(drawer().hidden).toBe(false);

    command('studio.rail.bottom').run!('');
    expect([drawer().dataset.edge, rail().getAttribute('aria-orientation'), kept().drawerRail]).toEqual(['bottom', 'horizontal', 'bottom']);
    press(tabs()[0], 'ArrowRight');
    expect(drawer().dataset.drawer).toBe('outline');
    expect(command('studio.rail.bottom').checked).toBe(true);
  });

  test('no title over the drawer’s views: the rail ends in its menu and close, the files’ buttons stand by their filter', async () => {
    await start();
    const rail = $('[data-rail]');
    const end = rail.lastElementChild!;
    expect(Array.from(end.querySelectorAll('button'), (b) => b.getAttribute('aria-label'))).toEqual(['Show, hide and reorder these tabs', 'Hide this side panel']);
    expect($('[data-drawer] [role="tablist"]').contains(end)).toBe(false);
    expect($('[data-drawer] [role="tabpanel"]').getAttribute('aria-label')).toBe('Files');
    expect($('[data-tree-tools] [data-add]').closest('[hidden]')).toBeNull();
    press($$('[data-drawer] [role="tab"]')[0], 'ArrowDown');
    expect($('[data-tree-tools] [data-add]').closest('[hidden]')).toBeTruthy();
    $('[data-drawer-close]').click();
    await new Promise((r) => setTimeout(r));
    expect($('[data-drawer]').hidden).toBe(true);
  });

  test('its right-click menu has the edges', async () => {
    await start();
    const path: Element[] = [];
    for (let e: Element | null = $('[data-rail]'); e; e = e.parentElement) path.push(e);
    const items = placeItems({ target: path[0], path, frame: null, keyboard: false, x: 0, y: 0 });
    const edges = items.find((i) => i.label === 'Rail position')!.items;
    const list = typeof edges === 'function' ? edges() : edges!;
    expect(list.map((i) => [i.label, !!i.checked])).toEqual([['Left', true], ['Right', false], ['Top', false], ['Bottom', false]]);
    list[1].run!();
    expect($('[data-drawer]').dataset.edge).toBe('right');
  });
});
