import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdDeviceCustom } from '../../src/commands';
import { cmdExportMenu } from '../../src/commands/exportMenu';
import {
  CANVAS_DEVICE_KEY,
  CANVAS_WIDTH_KEY,
  CANVAS_WIDTH_MIN,
  canvasSnapTargets,
  clampCanvasWidth,
  resolveMaxWidth,
  layoutCanvas,
  watchCanvasFit,
  setCanvasScale,
  getCanvasScale,
  getFitScale,
  fitScaleFor,
  readStoredCanvasScale,
  CANVAS_SCALE_KEY,
  snapCanvasWidth,
  decorateFrameWrapper,
  getCurrentCanvasWidth,
  parseWidthPx,
  readStoredCanvasWidth,
  restoreDevice,
  trackDevice,
  setCustomWidth,
} from '../../src/canvasResize';

describe('canvasResize helpers', () => {
  beforeEach(() => {
    global.localStorage.removeItem(CANVAS_WIDTH_KEY);
  });

  afterEach(() => {
    global.localStorage.removeItem(CANVAS_WIDTH_KEY);
  });

  test('clampCanvasWidth respects min and max', () => {
    expect(clampCanvasWidth(100, 1200)).toBe(CANVAS_WIDTH_MIN);
    expect(clampCanvasWidth(2000, 1200)).toBe(1200);
    expect(clampCanvasWidth(520, 1200)).toBe(520);
  });

  test('parseWidthPx handles px strings, numbers and fluid empty', () => {
    expect(parseWidthPx('600px')).toBe(600);
    expect(parseWidthPx('320')).toBe(320);
    expect(parseWidthPx(480)).toBe(480);
    expect(parseWidthPx('')).toBeNull();
    expect(parseWidthPx(null)).toBeNull();
  });

  test('snap targets: phones, breakpoints and the 600px email', () => {
    expect(canvasSnapTargets({ tablet: 480, desktop: 768 })).toEqual([
      { px: 320, label: 'Mobile 320' },
      { px: 375, label: 'Mobile 375' },
      { px: 480, label: 'Breakpoint' },
      { px: 600, label: 'Email 600' },
      { px: 768, label: 'Breakpoint' },
    ]);
    // A breakpoint on a preset width is listed once, as the breakpoint.
    expect(canvasSnapTargets({ tablet: 600, desktop: 900 }).filter((t) => t.px === 600)).toEqual([{ px: 600, label: 'Breakpoint' }]);
  });

  test('magnetic snapping within ±5px; Alt bypasses; Shift steps by 10px', () => {
    const targets = canvasSnapTargets({ tablet: 480, desktop: 768 });
    expect(snapCanvasWidth(597, targets)).toEqual({ width: 600, snap: 'Email 600' });
    expect(snapCanvasWidth(485, targets)).toEqual({ width: 480, snap: 'Breakpoint' });
    expect(snapCanvasWidth(486, targets)).toEqual({ width: 486, snap: null });
    expect(snapCanvasWidth(700, targets)).toEqual({ width: 700, snap: null });
    expect(snapCanvasWidth(597.4, targets, { alt: true })).toEqual({ width: 597, snap: null });
    expect(snapCanvasWidth(593, targets, { shift: true })).toEqual({ width: 590, snap: null });
    expect(snapCanvasWidth(596, targets, { shift: true })).toEqual({ width: 600, snap: null });
  });

  test('resolveMaxWidth keeps the 24px gutters on both sides', () => {
    const stub = (clientWidth: number) => {
      const el = document.createElement('div');
      Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => clientWidth });
      return { Canvas: { getElement: () => el } };
    };
    expect(resolveMaxWidth(stub(1000))).toBe(952);
    // Narrow canvas: never below the minimum width.
    expect(resolveMaxWidth(stub(300))).toBe(CANVAS_WIDTH_MIN);
  });

  test('fitScaleFor scales a viewport wider than the canvas, never a fitting or fluid one', () => {
    expect(fitScaleFor(600, 952)).toBe(1);
    expect(fitScaleFor(null, 952)).toBe(1);
    expect(fitScaleFor(952, 952)).toBe(1);
    expect(fitScaleFor(1280, 952)).toBe(0.743);
    expect(fitScaleFor(1920, 100)).toBe(0.1);
  });

  test('stored canvas scale: none by default, clamped', () => {
    global.localStorage.removeItem(CANVAS_SCALE_KEY);
    expect(readStoredCanvasScale()).toBeNull();
    global.localStorage.setItem(CANVAS_SCALE_KEY, 'junk');
    expect(readStoredCanvasScale()).toBeNull();
    global.localStorage.setItem(CANVAS_SCALE_KEY, '0.75');
    expect(readStoredCanvasScale()).toBe(0.75);
    global.localStorage.setItem(CANVAS_SCALE_KEY, '9');
    expect(readStoredCanvasScale()).toBe(3);
    global.localStorage.removeItem(CANVAS_SCALE_KEY);
  });

  test('readStoredCanvasWidth ignores missing and invalid values', () => {
    expect(readStoredCanvasWidth()).toBeNull();
    global.localStorage.setItem(CANVAS_WIDTH_KEY, 'junk');
    expect(readStoredCanvasWidth()).toBeNull();
    global.localStorage.setItem(CANVAS_WIDTH_KEY, '100');
    expect(readStoredCanvasWidth()).toBeNull();
  });
});

describe('canvasResize editor wiring', () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    global.localStorage.removeItem(CANVAS_WIDTH_KEY);
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(() => {
    editor.destroy();
    global.localStorage.removeItem(CANVAS_WIDTH_KEY);
    global.localStorage.removeItem(CANVAS_DEVICE_KEY);
  });

  test('registers the custom device command', () => {
    expect(editor.Commands.get(cmdDeviceCustom)).toBeTruthy();
  });

  test('setCustomWidth creates/selects Custom device and persists', () => {
    const applied = setCustomWidth(editor, 520, { max: 1200 });
    expect(applied).toBe(520);
    // DeviceManager stores the id; lookup works by id or name.
    expect(editor.Devices.getSelected()?.get('name')).toBe('Custom');
    expect(editor.Devices.get('Custom')?.get('width')).toBe('520px');
    expect(global.localStorage.getItem(CANVAS_WIDTH_KEY)).toBe('520');
  });

  test('setCustomWidth clamps below the minimum', () => {
    expect(setCustomWidth(editor, 50, { max: 1200 })).toBe(CANVAS_WIDTH_MIN);
  });

  test('custom command falls back to stored width', () => {
    global.localStorage.setItem(CANVAS_WIDTH_KEY, '700');
    editor.runCommand(cmdDeviceCustom);
    expect(editor.Devices.getSelected()?.get('name')).toBe('Custom');
    expect(editor.Devices.get('Custom')?.get('width')).toBe('700px');
  });

  test('decorateFrameWrapper adds grips only once, nothing on the frame bar', () => {
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div data-frame-top></div><div data-frame-left></div><div data-frame-right></div>`;
    document.body.appendChild(wrap);
    const slots = {
      elLeft: wrap.querySelector('[data-frame-left]'),
      elRight: wrap.querySelector('[data-frame-right]'),
    };
    decorateFrameWrapper(editor, slots as any, { max: 1200 });
    decorateFrameWrapper(editor, slots as any, { max: 1200 });
    expect(wrap.querySelectorAll('.mjml-frame-grip')).toHaveLength(2);
    // Width readout lives in the top bar control only.
    expect(wrap.querySelector('[data-frame-top]')!.childNodes).toHaveLength(0);
    wrap.remove();
  });

  const pointer = (type: string, clientX: number, target: EventTarget = document) =>
    target.dispatchEvent(new MouseEvent(type, { clientX, bubbles: true, button: 0 }));

  test('frame grip keeps the edge under the cursor (centered frame → 2×dx)', () => {
    setCustomWidth(editor, 600, { max: 1200 });
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div data-frame-left></div><div data-frame-right></div>`;
    document.body.appendChild(wrap);
    const elRight = wrap.querySelector('[data-frame-right]') as HTMLElement;
    const elLeft = wrap.querySelector('[data-frame-left]') as HTMLElement;
    decorateFrameWrapper(editor, { elRight, elLeft }, { max: 1200 });

    pointer('pointerdown', 1000, elRight);
    pointer('pointermove', 1050);
    // live drag shows a size label and does not persist yet
    expect(wrap.querySelector('.mjml-frame-size.is-on')?.textContent).toBe('700 px');
    expect(global.localStorage.getItem(CANVAS_WIDTH_KEY)).toBe('600');
    pointer('pointerup', 1050);
    expect(getCurrentCanvasWidth(editor)).toBe(700);
    expect(global.localStorage.getItem(CANVAS_WIDTH_KEY)).toBe('700');
    expect(wrap.querySelector('.mjml-frame-size.is-on')).toBeFalsy();

    // left grip: dragging left grows
    pointer('pointerdown', 100, elLeft);
    pointer('pointermove', 50);
    pointer('pointerup', 50);
    expect(getCurrentCanvasWidth(editor)).toBe(800);
    wrap.remove();
  });

  test('dragging snaps to breakpoints with a live HUD; Alt keeps 1px control', () => {
    setCustomWidth(editor, 800, { max: 1200 });
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div data-frame-left></div><div data-frame-right></div>`;
    document.body.appendChild(wrap);
    const elRight = wrap.querySelector('[data-frame-right]') as HTMLElement;
    decorateFrameWrapper(editor, { elRight }, { max: 1200 });
    const move = (clientX: number, init: MouseEventInit = {}) =>
      document.dispatchEvent(new MouseEvent('pointermove', { clientX, bubbles: true, button: 0, ...init }));

    pointer('pointerdown', 1000, elRight);
    move(983); // 800 - 2×17 = 766 → pulled to the 768 breakpoint
    expect(wrap.querySelector('.mjml-frame-size.is-on')?.textContent).toBe('768 px');
    expect(wrap.querySelector('.mjml-frame-hud.is-on')).toBeTruthy();
    expect(wrap.querySelector('.mjml-frame-tier')?.textContent).toBe('Tablet');
    const snap = wrap.querySelector('.mjml-frame-snap') as HTMLElement;
    expect(snap.hidden).toBe(false);
    expect(snap.textContent).toBe('Breakpoint');
    expect(wrap.classList.contains('mjml-frame-resizing')).toBe(true);
    expect(elRight.getAttribute('aria-valuenow')).toBe('768');
    expect(elRight.getAttribute('aria-valuemin')).toBe(String(CANVAS_WIDTH_MIN));
    expect(elRight.getAttribute('aria-valuemax')).toBe('1024'); // the window, with no canvas laid out

    move(983, { altKey: true });
    expect(wrap.querySelector('.mjml-frame-size')?.textContent).toBe('766 px');
    expect(snap.hidden).toBe(true);
    move(986, { shiftKey: true }); // 772 → 770 by 10px steps
    expect(wrap.querySelector('.mjml-frame-size')?.textContent).toBe('770 px');
    expect(snap.hidden).toBe(true);
    pointer('pointerup', 986);
    expect(getCurrentCanvasWidth(editor)).toBe(770);
    expect(wrap.classList.contains('mjml-frame-resizing')).toBe(false);
    expect(wrap.querySelector('.mjml-frame-hud.is-on')).toBeFalsy();

    // Arrow keys stay exact: no magnet.
    elRight.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(getCurrentCanvasWidth(editor)).toBe(802);
    wrap.remove();
  });

  describe('width and zoom are separate', () => {
    let canvasWidth = 0;
    beforeEach(() => {
      global.localStorage.removeItem(CANVAS_SCALE_KEY);
      canvasWidth = 748; // 700 between the gutters
      Object.defineProperty(editor.Canvas.getElement(), 'clientWidth', { configurable: true, get: () => canvasWidth });
      layoutCanvas(editor);
    });
    afterEach(() => global.localStorage.removeItem(CANVAS_SCALE_KEY));

    const rightGrip = () => {
      const wrap = document.createElement('div');
      wrap.innerHTML = `<div data-frame-right></div>`;
      const elRight = wrap.querySelector('[data-frame-right]') as HTMLElement;
      document.body.appendChild(wrap);
      decorateFrameWrapper(editor, { elRight });
      return elRight;
    };
    const drag = (grip: HTMLElement, dx: number) => {
      pointer('pointerdown', 0, grip);
      pointer('pointermove', dx);
      pointer('pointerup', dx);
    };

    test('a grip dragged past the sidebars stops there, at the same zoom', () => {
      setCanvasScale(editor, 1);
      setCustomWidth(editor, 600);
      const grip = rightGrip();
      drag(grip, 400);
      expect(getCurrentCanvasWidth(editor)).toBe(700);
      expect(getCanvasScale(editor)).toBe(1);
      expect(editor.Canvas.getZoom()).toBe(100);
      // Zoomed out there is room for more px.
      setCanvasScale(editor, 0.5);
      drag(grip, 1000);
      expect(getCurrentCanvasWidth(editor)).toBe(1400);
      expect(getCanvasScale(editor)).toBe(0.5);
      grip.parentElement!.remove();
    });

    test('a wider typed width overflows; a drag from there never makes it wider', () => {
      setCanvasScale(editor, 1);
      setCustomWidth(editor, 1024);
      expect(getCanvasScale(editor)).toBe(1);
      expect(editor.Canvas.getElement().classList.contains('mjml-canvas-overflow')).toBe(true);
      const grip = rightGrip();
      drag(grip, 100);
      expect(getCurrentCanvasWidth(editor)).toBe(1024);
      drag(grip, -100);
      expect(getCurrentCanvasWidth(editor)).toBe(824);
      grip.parentElement!.remove();
    });

    test('Fit is done once: width and sidebars leave the zoom alone after it', () => {
      setCustomWidth(editor, 1000);
      setCanvasScale(editor, 'fit');
      expect(getCanvasScale(editor)).toBe(0.7);
      setCustomWidth(editor, 1400);
      expect(getCanvasScale(editor)).toBe(0.7);
      canvasWidth = 448;
      layoutCanvas(editor);
      expect(getCanvasScale(editor)).toBe(0.7);
      expect(getFitScale(editor)).toBe(0.285);
      setCustomWidth(editor, 320);
      expect(getCanvasScale(editor)).toBe(0.7);
    });

    test('an email opens fitted, until the first thing the user does', () => {
      const stop = watchCanvasFit(editor);
      // Desktop (1024) as it opened, in 700, then with a sidebar less.
      expect(getCanvasScale(editor)).toBe(0.683);
      canvasWidth = 948;
      layoutCanvas(editor);
      expect(getCanvasScale(editor)).toBe(0.878);
      globalThis.dispatchEvent(new Event('pointerdown'));
      canvasWidth = 748;
      layoutCanvas(editor);
      expect(getCanvasScale(editor)).toBe(0.878);
      stop();
    });
  });

  test('double-click on a frame grip goes back to Desktop', () => {
    setCustomWidth(editor, 800, { max: 1200 });
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div data-frame-right></div>`;
    const elRight = wrap.querySelector('[data-frame-right]') as HTMLElement;
    decorateFrameWrapper(editor, { elRight }, { max: 1200 });
    elRight.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(editor.Devices.getSelected()?.get('id')).toBe('desktop');
  });

  test('remembers the last device id', () => {
    trackDevice(editor);
    editor.setDevice('Tablet');
    expect(global.localStorage.getItem(CANVAS_DEVICE_KEY)).toBe('tablet');
  });

  test('getCurrentCanvasWidth reflects the selected device', () => {
    setCustomWidth(editor, 560, { max: 1200 });
    expect(getCurrentCanvasWidth(editor)).toBe(560);
  });
});

describe('device restore on load', () => {
  const boot = (cb: (editor: Editor) => void) => (done: () => void) => {
    const editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => {
      restoreDevice(editor);
      cb(editor);
      editor.destroy();
      global.localStorage.removeItem(CANVAS_WIDTH_KEY);
      global.localStorage.removeItem(CANVAS_DEVICE_KEY);
      done();
    });
  };

  test('a stored width alone no longer forces Custom', () => new Promise<void>((done) => {
    global.localStorage.setItem(CANVAS_WIDTH_KEY, '700');
    boot((editor) => expect(editor.Devices.getSelected()?.get('id')).toBe('desktop'))(done);
  }));

  test('restores Custom at the stored width when it was the last device', () => new Promise<void>((done) => {
    global.localStorage.setItem(CANVAS_WIDTH_KEY, '700');
    global.localStorage.setItem(CANVAS_DEVICE_KEY, 'custom');
    boot((editor) => {
      expect(editor.Devices.getSelected()?.get('id')).toBe('custom');
      expect(getCurrentCanvasWidth(editor)).toBe(700);
    })(done);
  }));

  test('restores a preset device', () => new Promise<void>((done) => {
    global.localStorage.setItem(CANVAS_DEVICE_KEY, 'tablet');
    boot((editor) => expect(editor.Devices.getSelected()?.get('id')).toBe('tablet'))(done);
  }));
});

describe('top bar', () => {
  let editor: Editor;

  beforeEach(() => new Promise<void>((done) => {
    editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  }));

  afterEach(() => editor.destroy());

  test('options: history | export, more menu — no preview or send buttons (they live in the app menu)', () => {
    const ids = editor.Panels.getPanel('options')!.get('buttons')!.map((b: any) => b.get('id'));
    expect(ids).toEqual(['undo', 'redo', cmdExportMenu, 'mjml-more']);
    const sep = (id: string) => String(editor.Panels.getButton('options', id)?.get('className')).includes('mjml-sep');
    expect(sep(cmdExportMenu)).toBe(true);
    expect(sep('undo')).toBe(false);
  });

  test('undo/redo are disabled until there is history', () => {
    const undo = editor.Panels.getButton('options', 'undo')!;
    const redo = editor.Panels.getButton('options', 'redo')!;
    expect(undo.get('disable')).toBe(true);
    expect(redo.get('disable')).toBe(true);
    editor.getWrapper()!.append('<div></div>');
    editor.trigger('update');
    expect(undo.get('disable')).toBe(false);
    editor.UndoManager.undo();
    expect(redo.get('disable')).toBe(false);
  });

  test('core buttons use the same SVG icon set as the plugin', () => {
    ['mjml-more'].forEach((id) => {
      const btn = editor.Panels.getButton('options', id)!;
      expect(btn.get('className')).not.toMatch(/\bfa\b/);
      expect(btn.get('label')).toContain('<svg');
    });
  });
});
