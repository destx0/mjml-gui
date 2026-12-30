/** The canvas controls in the status bar: device, width, zoom, inbox and dark. */
import { flushSync } from 'svelte';
import grapesjs, { type Editor } from 'grapesjs';
import mahmail from '../../src';
import { CANVAS_WIDTH_KEY } from '../../src/canvasResize';
import { getClientPreview } from '../../src/clientPreview';
import { isDarkPreview } from '../../src/darkMode';
import { type DeviceBar, mountDeviceBar, WIDTH_PRESETS } from '../../src/deviceBar';
import { loadMahSource } from '../../src/mah/editor';
import { getResponsive } from '../../src/responsive';

describe('device bar', () => {
  let editor: Editor;
  let bar: DeviceBar;
  let viewport: HTMLElement;
  let lenses: HTMLElement;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => {
      loadMahSource(editor, { path: 'emails/T.mah', src: '<body>\n  <p>Hi</p>\n</body>\n', files: {} });
      viewport = document.body.appendChild(document.createElement('div'));
      lenses = document.body.appendChild(document.createElement('div'));
      bar = mountDeviceBar(editor, { canvasResize: { max: 1600 } } as any, { viewport, lenses });
      // The app's own, in its status bar: ours instead.
      if (!viewport.childElementCount) {
        bar.destroy();
        bar = mountDeviceBar(editor, { canvasResize: { max: 1600 } } as any, { viewport, lenses });
      }
      done();
    });
  }));

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve));
    bar.destroy();
    editor.destroy();
    viewport.remove();
    lenses.remove();
    localStorage.removeItem(CANVAS_WIDTH_KEY);
  });

  const tier = (id: string) => viewport.querySelector<HTMLButtonElement>(`[data-tier="${id}"]`)!;
  const checked = () => Array.from(viewport.querySelectorAll<HTMLElement>('[data-tier][aria-checked="true"]'), (b) => b.dataset.tier);
  const input = (part = 'width') => viewport.querySelector<HTMLInputElement>(`[data-viewport="${part}"] input`)!;
  const press = (el: HTMLElement) => (el.click(), flushSync());
  const type = async (value: string, part = 'width') => {
    input(part).value = value;
    input(part).dispatchEvent(new Event('change', { bubbles: true }));
    await Promise.resolve();
    flushSync();
  };
  const key = (el: HTMLElement, name: string, more: KeyboardEventInit = {}) => (el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, ...more })), flushSync());
  const menuOf = (part: string) => {
    press(viewport.querySelector<HTMLElement>(`[data-viewport="${part}"] button`)!);
    return menu()!;
  };
  const menu = () => document.querySelector<HTMLElement>('body > [role="menu"]');
  const width = () => editor.Devices.getSelected()?.get('width');

  test('one button a device, the current one lit and the only one Tab reaches', () => {
    expect(viewport.querySelectorAll('[data-tier]')).toHaveLength(3);
    expect(checked()).toEqual([getResponsive(editor).getTier()]);
    expect(Array.from(viewport.querySelectorAll<HTMLElement>('[data-tier]')).filter((b) => b.tabIndex === 0)).toHaveLength(1);
  });

  test('a device is picked with a click or the arrow keys', () => {
    press(tier('desktop'));
    expect(getResponsive(editor).getTier()).toBe('desktop');
    expect(checked()).toEqual(['desktop']);
    press(tier('tablet'));
    expect(checked()).toEqual(['tablet']);
    key(tier('tablet'), 'ArrowRight');
    expect(checked()).toEqual(['desktop']);
    expect(document.activeElement).toBe(tier('desktop'));
  });

  test('a typed width lights the device it falls into', async () => {
    await type('1200');
    expect(width()).toBe('1200px');
    expect(checked()).toEqual(['desktop']);
    await type('800');
    expect(checked()).toEqual(['tablet']);
    expect(input().value).toBe('800');
  });

  test('what isn’t a width goes back to what it was, one out of range to the limit', async () => {
    await type('800');
    await type('wide');
    expect(input().value).toBe('800');
    await type('9999');
    expect(input().value).toBe('1600');
  });

  test('↑ and ↓ nudge the width, Esc takes back what was typed', async () => {
    await type('600');
    input().focus();
    key(input(), 'ArrowUp', { shiftKey: true });
    expect(width()).toBe('610px');
    input().value = '99';
    key(input(), 'Escape');
    expect(input().value).toBe('610');
    expect(width()).toBe('610px');
  });

  test('the zoom is typed, picked, or set to fit', async () => {
    // Nothing is laid out here: what was asked for, not what came of it.
    const asked = () => (editor as any).__mjCanvasScale;
    await type('50', 'scale');
    expect(asked()).toBe(0.5);
    const rows = Array.from(menuOf('scale').querySelectorAll('button'));
    expect(rows[0].textContent).toContain('Fit to canvas');
    press(rows.find((r) => r.textContent!.trim() === '100%')!);
    expect(asked()).toBe(1);
    expect(menu()).toBeNull();
    await type('fit', 'scale');
    expect(asked()).not.toBe(0.5);
  });

  test('the usual widths: a pick sets it, closes the menu and is ticked next time', () => {
    const rows = Array.from(menuOf('width').querySelectorAll<HTMLElement>('[data-width]'));
    expect(rows).toHaveLength(WIDTH_PRESETS.length);
    press(rows.find((r) => r.dataset.width === '414')!);
    expect(width()).toBe('414px');
    expect(menu()).toBeNull();
    expect(menuOf('width').querySelector<HTMLElement>('[aria-checked="true"]')!.dataset.width).toBe('414');
  });

  test('a menu near the bottom opens upwards; Esc and a press elsewhere close it', () => {
    const chip = viewport.querySelector<HTMLElement>('[data-viewport="width"]')!;
    chip.getBoundingClientRect = () => new DOMRect(200, innerHeight - 28, 80, 24);
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(240);
    try {
      const el = menuOf('width');
      expect(el.style.top).toBe('');
      expect(parseFloat(el.style.bottom)).toBe(34);
    } finally {
      height.mockRestore();
    }
    key(document.body, 'Escape');
    expect(menu()).toBeNull();
    menuOf('width');
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    flushSync();
    expect(menu()).toBeNull();
  });

  test('an inbox is picked beside it, and dark mode switched', () => {
    const inboxes = lenses.querySelector<HTMLElement>('[data-viewport="client"]')!;
    press(inboxes);
    expect(menu()!.textContent).toContain('Compare all inboxes');
    press(menu()!.querySelector<HTMLElement>('.mjcp-client[data-id]')!);
    expect(getClientPreview(editor)).toBeTruthy();
    expect(menu()).toBeNull();
    expect(inboxes.getAttribute('aria-pressed')).toBe('true');
    expect(inboxes.textContent).toContain(getClientPreview(editor)!.name);
    press(inboxes);
    press(Array.from(menu()!.querySelectorAll('button')).find((b) => b.textContent!.includes('Editable canvas'))!);
    expect(getClientPreview(editor)).toBeNull();
    const dark = lenses.querySelector<HTMLElement>('[data-viewport="dark"]')!;
    press(dark);
    expect(isDarkPreview(editor)).toBe(true);
    expect(dark.getAttribute('aria-pressed')).toBe('true');
  });

  test('asked for again it is the same one; gone, it leaves nothing behind', () => {
    expect(mountDeviceBar(editor, {} as any, { viewport, lenses })).toBe(bar);
    menuOf('width');
    bar.destroy();
    flushSync();
    expect(viewport.childElementCount + lenses.childElementCount).toBe(0);
    expect(menu()).toBeNull();
  });
});
