import { flushSync } from 'svelte';
/**
 * PNG fixer: placement maths, names, stored settings, the zip writer, and
 * the page opening and closing as a command.
 */
import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import { DEFAULT_SETTINGS, FixSettings, IDENTITY, opaqueBounds, outputName, place, readSettings, resizeFrom, rotatedBox, snapCentre, uniqueNames } from '../../src/pngFixer/geometry';
import { cmdPngFixer, evPngFixer, openPngFixer } from '../../src/pngFixer/page';
import type { PngFixer } from '../../src/pngFixer/page';
import { PNG_RAILS_DEFAULT, PNG_RAIL_MIN, PNG_STAGE_MIN, RAILS_STORE_KEY, clampPngRails } from '../../src/pngFixer/settings';
import { crc32, zipStore } from '../../src/pngFixer/zip';

vi.mock('../../src/pngFixer/render', async (original) => {
  const real = await original<typeof import('../../src/pngFixer/render')>();
  // No image decoder here: every file is a blank 40 × 20.
  return { ...real, decode: async () => real.canvasOf(40, 20) };
});

const S = (patch: Partial<FixSettings> = {}): FixSettings => ({ ...DEFAULT_SETTINGS, fit: 'none', ...patch });
const size = { w: 50, h: 60 };

describe('PNG fixer placement', () => {
  test('1:1 pads a 50×60 source into 60×60, centred by default', () => {
    const p = place(S(), size, null, null);
    expect(p).toMatchObject({ x: 5, y: 0, dw: 50, dh: 60, clipped: false, centredX: true, centredY: true });
    expect(p.src).toEqual({ x: 0, y: 0, w: 50, h: 60 });
  });

  test('the 3×3 alignment: left, right, top and bottom', () => {
    expect(place(S({ ax: 0 }), size, null, null).x).toBe(0);
    expect(place(S({ ax: 2 }), size, null, null).x).toBe(10);
    const small = { w: 36, h: 52 };
    expect(place(S({ ay: 0 }), small, null, null).y).toBe(0);
    expect(place(S({ ay: 1 }), small, null, null).y).toBe(4);
    expect(place(S({ ay: 2 }), small, null, null).y).toBe(8);
  });

  test('a hand-moved position wins over the alignment', () => {
    expect(place(S({ ax: 2 }), size, null, { x: 3, y: -2 })).toMatchObject({ x: 3, y: -2, clipped: true });
  });

  test('contain, cover and stretch scale the source', () => {
    const wide = { w: 120, h: 40 };
    expect(place(S({ fit: 'contain' }), wide, null, null)).toMatchObject({ dw: 60, dh: 20, x: 0, y: 20, clipped: false });
    expect(place(S({ fit: 'cover' }), wide, null, null)).toMatchObject({ dw: 180, dh: 60, x: -60, y: 0, clipped: true });
    expect(place(S({ fit: 'stretch' }), wide, null, null)).toMatchObject({ dw: 60, dh: 60, x: 0, y: 0 });
  });

  test('a source bigger than the output at 1:1 is clipped', () => {
    expect(place(S(), { w: 96, h: 36 }, null, null)).toMatchObject({ x: -18, y: 12, clipped: true });
  });

  test('trim uses the opaque bounds', () => {
    const bounds = { x: 10, y: 5, w: 30, h: 40 };
    const p = place(S({ trim: true }), size, bounds, null);
    expect(p.src).toEqual(bounds);
    expect(p).toMatchObject({ x: 15, y: 10, dw: 30, dh: 40 });
    expect(place(S({ trim: false }), size, bounds, null).src.w).toBe(50);
  });

  test('an image\'s own scale works on top of the fit', () => {
    const p = place(S(), size, null, null, { ...IDENTITY, sx: 0.5, sy: 0.5 });
    expect(p).toMatchObject({ baseW: 50, baseH: 60, dw: 25, dh: 30, x: 18, y: 15 });
    // Contain fits first, then the image's scale.
    expect(place(S({ fit: 'contain' }), { w: 120, h: 40 }, null, null, { ...IDENTITY, sx: 2, sy: 2 })).toMatchObject({ dw: 120, dh: 40, x: -30, clipped: true });
  });

  test('a quarter turn swaps the box and keeps whole pixels', () => {
    const p = place(S(), size, null, null, { ...IDENTITY, rot: 90 });
    expect(p).toMatchObject({ dw: 50, dh: 60, bw: 60, bh: 50, x: 0, y: 5, cx: 30, cy: 30, rot: 90, clipped: false });
    // Contain fits the turned box: a 120×40 turned upright is 40×120, so 20×60.
    expect(place(S({ fit: 'contain' }), { w: 120, h: 40 }, null, null, { ...IDENTITY, rot: 270 })).toMatchObject({ dw: 60, dh: 20, bw: 20, bh: 60 });
    expect(place(S({ fit: 'stretch', w: 80 , h: 40 }), size, null, null, { ...IDENTITY, rot: 90 })).toMatchObject({ dw: 40, dh: 80, bw: 80, bh: 40 });
  });

  test('a free angle rounds its box up and is centred on it', () => {
    const p = place(S(), { w: 40, h: 40 }, null, null, { ...IDENTITY, rot: 45 });
    expect(p.bw).toBe(Math.ceil(40 * Math.SQRT2 - 1e-6));
    expect(p.cx).toBe(p.x + p.bw / 2);
    expect(p.clipped).toBe(false);
    expect(place(S(), size, null, null, { ...IDENTITY, rot: -90 }).rot).toBe(270);
    expect(rotatedBox(10, 20, 180)).toEqual({ w: 10, h: 20 });
  });

  test('resizing from a handle keeps the opposite side', () => {
    const p = { dw: 50, dh: 60, cx: 30, cy: 30, rot: 0 };
    // Right edge out by 10: wider, centre moves 5 right.
    expect(resizeFrom(p, 1, 0, 10, 0, false)).toEqual({ dw: 60, dh: 60, cx: 35, cy: 30 });
    // Top-left corner in, keeping proportions: smaller, centre moves towards the bottom right.
    const r = resizeFrom(p, -1, -1, 10, 12, true);
    expect(r.dw / r.dh).toBeCloseTo(50 / 60, 1);
    expect(r.cx).toBeGreaterThan(30);
    expect(r.cy).toBeGreaterThan(30);
    // Turned a quarter, the image's right edge points down: dragging down widens it.
    expect(resizeFrom({ ...p, rot: 90 }, 1, 0, 0, 10, false)).toMatchObject({ dw: 60, dh: 60 });
    // Never below a pixel.
    expect(resizeFrom(p, 1, 1, -500, -500, false)).toMatchObject({ dw: 1, dh: 1 });
  });

  test('dragging snaps to the centre within a pixel', () => {
    expect(snapCentre(6, 50, 60)).toBe(5);
    expect(snapCentre(4, 50, 60)).toBe(5);
    expect(snapCentre(7, 50, 60)).toBe(7);
  });

  test('opaque bounds, and the whole image when it is all transparent', () => {
    const w = 4;
    const h = 3;
    const data = new Uint8ClampedArray(w * h * 4);
    data[(1 * w + 1) * 4 + 3] = 255;
    data[(2 * w + 2) * 4 + 3] = 10;
    expect(opaqueBounds(data, w, h)).toEqual({ x: 1, y: 1, w: 2, h: 2 });
    expect(opaqueBounds(new Uint8ClampedArray(w * h * 4), w, h)).toEqual({ x: 0, y: 0, w, h });
  });
});

describe('PNG fixer names and settings', () => {
  test('output names from the pattern', () => {
    expect(outputName('{name}-{w}x{h}', 'icon-phone.png', 60, 60)).toBe('icon-phone-60x60.png');
    expect(outputName('{name}-{w}x{h}', 'icon.png', 60, 40, 2)).toBe('icon-120x80@2x.png');
    expect(outputName('', 'a.b.png', 24, 24)).toBe('a.b-24x24.png');
    expect(outputName('out/{name}', 'x.png', 1, 1)).toBe('out-x.png');
  });

  test('names in one zip are made unique', () => {
    expect(uniqueNames(['a.png', 'b.png', 'A.png', 'a.png'])).toEqual(['a.png', 'b.png', 'A (2).png', 'a (3).png']);
  });

  test('stored settings are checked field by field', () => {
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(readSettings({ w: 99999, h: -3, fit: 'zoom', ax: 2, ay: 7, bg: 'red', pattern: '  ' })).toEqual({ ...DEFAULT_SETTINGS, w: 4096, h: 1, ax: 2 });
    expect(readSettings({ bg: '#AABBCC', trim: true, link: false, ratio: false })).toMatchObject({ bg: '#AABBCC', trim: true, link: false, ratio: false });
  });
});

describe('PNG fixer zip', () => {
  test('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  test('a stored zip with its entries and central directory', () => {
    const a = new Uint8Array([1, 2, 3]);
    const b = new Uint8Array([4, 5]);
    const zip = zipStore([{ name: 'a.png', data: a }, { name: 'ü.png', data: b }]);
    const v = new DataView(zip.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    const end = zip.length - 22;
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    expect(v.getUint16(end + 10, true)).toBe(2);
    const cdOffset = v.getUint32(end + 16, true);
    expect(v.getUint32(cdOffset, true)).toBe(0x02014b50);
    // First entry's data follows its 30-byte header and name.
    expect(Array.from(zip.slice(30 + 5, 30 + 5 + 3))).toEqual([1, 2, 3]);
    expect(v.getUint32(14, true)).toBe(crc32(a));
    // UTF-8 names are flagged.
    const second = 30 + 5 + 3;
    expect(v.getUint16(second + 6, true) & 0x0800).toBe(0x0800);
    expect(new TextDecoder().decode(zip.slice(second + 30, second + 30 + v.getUint16(second + 26, true)))).toBe('ü.png');
  });
});

describe('PNG fixer page', () => {
  test('closed before it has loaded: nothing opens afterwards', async () => {
    const page = openPngFixer(editor);
    page.close();
    await page.ready;
    expect(document.querySelector('[data-page="png"], .page-overlay')).toBeNull();
  });

  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(() => editor.destroy());

  test('opens as a full-screen page with its empty state, and closes', async () => {
    const events: boolean[] = [];
    editor.on(evPngFixer, (open: boolean) => events.push(open));
    await (editor.runCommand(cmdPngFixer) as PngFixer).ready;
    const root = document.querySelector('[data-page="png"]') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.getAttribute('aria-label')).toBe('PNG fixer');
    // The shared header.
    expect(root.querySelector('header h1')!.textContent).toBe('PNG fixer');
    expect(root.querySelector('[data-empty]')).toBeTruthy();
    expect((root.querySelector('[data-download]') as HTMLButtonElement).disabled).toBe(true);
    // One panel: Canvas, Image (only once there is a PNG), Export.
    expect(Array.from(root.querySelectorAll('[data-settings] [data-section]')).map((e) => e.getAttribute('data-section'))).toEqual(['Canvas', 'Export']);
    // Running it again keeps the one page.
    editor.runCommand(cmdPngFixer);
    expect(document.querySelectorAll('[data-page="png"]').length).toBe(1);
    editor.stopCommand(cmdPngFixer);
    expect(document.querySelector('[data-page="png"]')).toBeNull();
    expect(events).toEqual([true, false]);
  });

  test('from a source in the list: R turns it, + and - size it, Up and Down pick another', async () => {
    const page = editor.runCommand(cmdPngFixer) as PngFixer;
    await page.ready;
    await page.addFiles(['a.png', 'b.png', 'c.png'].map((name) => new File(['x'], name, { type: 'image/png' })));
    flushSync();
    const rows = () => (flushSync(), Array.from(document.querySelectorAll<HTMLElement>('[data-sources] [role="option"]')));
    const press = (key: string, init: KeyboardEventInit = {}) => (document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })), flushSync());
    const picked = () => rows().findIndex((r) => r.getAttribute('aria-selected') === 'true');
    const field = (label: string) => document.querySelector<HTMLInputElement>(`[data-page="png"] input[aria-label="${label}"]`)!.value;
    rows()[0].click();
    rows()[0].focus();
    const [turn, width] = [field('Rotation'), Number(field('Image width'))];
    press('r');
    expect(field('Rotation')).not.toBe(turn);
    press('r', { shiftKey: true });
    expect(field('Rotation')).toBe(turn);
    press('+');
    expect(Number(field('Image width'))).toBeGreaterThan(width);
    press('-');
    expect(Number(field('Image width'))).toBe(width);
    press('ArrowDown');
    expect([picked(), rows().indexOf(document.activeElement as HTMLElement)]).toEqual([1, 1]);
    press('ArrowUp');
    press('ArrowUp');
    expect([picked(), rows().indexOf(document.activeElement as HTMLElement)]).toEqual([0, 0]);
    editor.stopCommand(cmdPngFixer);
    localStorage.removeItem('mah-png-fixer');
  });

  test('settings changed on the page are remembered', async () => {
    await (editor.runCommand(cmdPngFixer) as PngFixer).ready;
    const w = document.querySelector('input[aria-label="Output width"]') as HTMLInputElement;
    w.value = '48';
    w.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    // Linked: the height follows.
    expect(JSON.parse(localStorage.getItem('mah-png-fixer')!)).toMatchObject({ w: 48, h: 48 });
    expect((document.querySelector('input[aria-label="Output height"]') as HTMLInputElement).value).toBe('48');
    editor.stopCommand(cmdPngFixer);
    await (editor.runCommand(cmdPngFixer) as PngFixer).ready;
    expect((document.querySelector('input[aria-label="Output width"]') as HTMLInputElement).value).toBe('48');
    editor.stopCommand(cmdPngFixer);
    localStorage.removeItem('mah-png-fixer');
  });

  test('both side panels can be dragged, resized with keys, reset, clamped, and remembered', async () => {
    localStorage.removeItem(RAILS_STORE_KEY);
    // Clamping preserves >= PNG_STAGE_MIN for the stage even on narrow viewports.
    const narrow = clampPngRails({ left: 480, right: 480 }, 800);
    expect(narrow.left).toBeGreaterThanOrEqual(PNG_RAIL_MIN.left);
    expect(narrow.right).toBeGreaterThanOrEqual(PNG_RAIL_MIN.right);
    expect(800 - narrow.left - narrow.right).toBeGreaterThanOrEqual(PNG_STAGE_MIN);

    await (editor.runCommand(cmdPngFixer) as PngFixer).ready;
    flushSync();

    const leftRail = document.querySelector<HTMLElement>('[data-page="png"] aside[aria-label="Sources"]')!;
    const rightRail = document.querySelector<HTMLElement>('[data-page="png"] aside[aria-label="Settings"]')!;
    const leftHandle = document.querySelector<HTMLElement>('[data-page="png"] [role="separator"][aria-label="Resize sources panel"]')!;
    const rightHandle = document.querySelector<HTMLElement>('[data-page="png"] [role="separator"][aria-label="Resize settings panel"]')!;

    expect(leftRail.style.width).toBe(`${PNG_RAILS_DEFAULT.left}px`);
    expect(rightRail.style.width).toBe(`${PNG_RAILS_DEFAULT.right}px`);

    // Drag left splitter 60px right -> Sources widens by 60px.
    leftHandle.dispatchEvent(new PointerEvent('pointerdown', { clientX: 240, button: 0, bubbles: true }));
    leftHandle.dispatchEvent(new PointerEvent('pointermove', { clientX: 300, bubbles: true }));
    leftHandle.dispatchEvent(new PointerEvent('pointerup', { clientX: 300, bubbles: true }));
    flushSync();
    expect(leftRail.style.width).toBe(`${PNG_RAILS_DEFAULT.left + 60}px`);

    // Drag right splitter 40px left -> Settings widens by 40px.
    rightHandle.dispatchEvent(new PointerEvent('pointerdown', { clientX: 900, button: 0, bubbles: true }));
    rightHandle.dispatchEvent(new PointerEvent('pointermove', { clientX: 860, bubbles: true }));
    rightHandle.dispatchEvent(new PointerEvent('pointerup', { clientX: 860, bubbles: true }));
    flushSync();
    expect(rightRail.style.width).toBe(`${PNG_RAILS_DEFAULT.right + 40}px`);

    // Persisted across reopen.
    expect(JSON.parse(localStorage.getItem(RAILS_STORE_KEY)!)).toEqual({
      left: PNG_RAILS_DEFAULT.left + 60,
      right: PNG_RAILS_DEFAULT.right + 40,
    });
    editor.stopCommand(cmdPngFixer);
    await (editor.runCommand(cmdPngFixer) as PngFixer).ready;
    flushSync();
    expect(document.querySelector<HTMLElement>('[data-page="png"] aside[aria-label="Sources"]')!.style.width).toBe(`${PNG_RAILS_DEFAULT.left + 60}px`);
    expect(document.querySelector<HTMLElement>('[data-page="png"] aside[aria-label="Settings"]')!.style.width).toBe(`${PNG_RAILS_DEFAULT.right + 40}px`);

    // Keyboard resize & double-click reset on both handles.
    const nextLeft = document.querySelector<HTMLElement>('[data-page="png"] [role="separator"][aria-label="Resize sources panel"]')!;
    const nextRight = document.querySelector<HTMLElement>('[data-page="png"] [role="separator"][aria-label="Resize settings panel"]')!;
    nextLeft.focus();
    nextLeft.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    flushSync();
    expect(document.querySelector<HTMLElement>('[data-page="png"] aside[aria-label="Sources"]')!.style.width).toBe(`${PNG_RAILS_DEFAULT.left + 76}px`);
    nextLeft.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    flushSync();
    expect(document.querySelector<HTMLElement>('[data-page="png"] aside[aria-label="Sources"]')!.style.width).toBe(`${PNG_RAILS_DEFAULT.left}px`);

    nextRight.focus();
    nextRight.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    flushSync();
    expect(document.querySelector<HTMLElement>('[data-page="png"] aside[aria-label="Settings"]')!.style.width).toBe(`${PNG_RAILS_DEFAULT.right}px`);

    editor.stopCommand(cmdPngFixer);
    localStorage.removeItem(RAILS_STORE_KEY);
  });
});
