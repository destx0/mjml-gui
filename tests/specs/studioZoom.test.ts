/** Studio's preview opens fitted and keeps that size: panels and the window never rescale it, Fit does it once. */
import { createZoomController } from '../../src/htmlTools/studio/zoomController';

/** Desktop previews are 600 wide here (no such client: the default). */
const WIDTH = 600;

describe('Studio’s preview zoom', () => {
  let resized: () => void;
  let stage: HTMLElement;
  let slots: HTMLElement;
  let room = 480;
  const RO = globalThis.ResizeObserver;

  beforeEach(() => {
    room = 480;
    globalThis.ResizeObserver = class {
      constructor(fn: () => void) {
        resized = fn;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    } as any;
    stage = document.createElement('div');
    slots = document.createElement('div');
    stage.append(slots);
    Object.defineProperty(stage, 'clientWidth', { get: () => room, configurable: true });
    document.body.append(stage);
  });
  afterEach(() => {
    stage.remove();
    globalThis.ResizeObserver = RO;
  });

  const setup = (zoom: number | null = null, labels = () => false) => {
    const ui: any = { prefs: { zoom, gridZoom: 0.3 }, settings: { view: 'one', current: 'none' }, els: { stage, slots }, zoom: null };
    const saved: (number | null)[] = [];
    let over: number | null = null;
    const zoomCtrl = createZoomController({ ui, getCurrent: () => ({}) as any, overWidth: () => over, persistPrefs: () => saved.push(ui.prefs.zoom), paintWidthGrips: () => {}, xrayLabels: labels, fitted: () => {} });
    const draw = (width = WIDTH) => {
      slots.innerHTML = `<div data-kind="one" data-client-width="${width}"><div class="mjcp-sheet"><div class="mjcp-layer"><img></div></div></div>`;
      zoomCtrl.fitVisible();
    };
    return {
      ui,
      saved,
      zoomCtrl,
      draw,
      /** A splitter, a panel or the window. */
      resizeTo(px: number) {
        room = px;
        resized();
        zoomCtrl.fitVisible();
      },
      widen: (w: number | null) => ((over = w), zoomCtrl.fitVisible()),
      sheet: () => (slots.querySelector('.mjcp-sheet') as HTMLElement).style.width,
      transform: () => (slots.querySelector('.mjcp-layer') as HTMLElement).style.transform,
    };
  };

  test('fits when it opens, and stays so whatever the pane’s size', () => {
    const z = setup();
    z.draw();
    expect(z.ui.zoom).toMatchObject({ label: '80%', fit: true, title: 'Fits the width · click for actual size' });
    expect([z.sheet(), z.transform()]).toEqual(['480px', 'scale(0.8)']);
    for (const px of [300, 0, 900]) {
      z.resizeTo(px);
      expect(z.ui.zoom.label).toBe('80%');
      expect([z.sheet(), z.transform()]).toEqual(['480px', 'scale(0.8)']);
      expect(z.ui.zoom).toMatchObject({ fit: false, title: 'Click to fit the width' });
    }
    // Another email, another width: still that size.
    z.draw();
    expect(z.sheet()).toBe('480px');
    z.widen(1000);
    expect(z.zoomCtrl.currentZoom()).toBe(0.8);
    // Nothing was chosen: the next time it opens fitted again.
    expect(z.ui.prefs.zoom).toBeNull();
  });

  test('a widescreen inbox opens fitted; the others keep theirs', () => {
    const z = setup();
    z.draw();
    z.ui.settings.current = 'gmail.wide';
    z.draw(1440);
    expect([z.ui.zoom.label, z.sheet()]).toEqual(['33%', '480px']);
    z.resizeTo(900);
    expect(z.ui.zoom.label).toBe('33%');
    z.ui.settings.current = 'none';
    z.draw();
    expect(z.ui.zoom.label).toBe('80%');
  });

  test('settles with the first drawing, not before the pane has its size', () => {
    const z = setup();
    room = 200;
    z.zoomCtrl.fitVisible();
    room = 480;
    z.draw();
    expect(z.ui.zoom.label).toBe('80%');
  });

  test('Fit fits once, and holds', () => {
    const z = setup();
    z.draw();
    z.resizeTo(300);
    z.zoomCtrl.setZoomTo(null);
    expect(z.ui.zoom).toMatchObject({ label: '50%', fit: true });
    z.resizeTo(540);
    expect(z.ui.zoom.label).toBe('50%');
    // The percentage in the status bar: fit, then actual size.
    z.zoomCtrl.resetZoom();
    expect(z.ui.zoom.label).toBe('90%');
    expect(z.ui.prefs.zoom).toBeNull();
    z.zoomCtrl.resetZoom();
    expect(z.ui.zoom.label).toBe('100%');
    expect(z.ui.prefs.zoom).toBe(1);
    z.zoomCtrl.resetZoom();
    expect(z.ui.zoom.label).toBe('90%');
    expect(z.saved).toEqual([null, null, 1, null]);
  });

  test('steps go from the size it has; a chosen zoom stays too', () => {
    const z = setup();
    z.draw();
    z.zoomCtrl.stepZoom(1);
    expect(z.ui.zoom.label).toBe('90%');
    z.resizeTo(200);
    expect(z.ui.zoom.label).toBe('90%');

    const chosen = setup(0.67);
    chosen.draw();
    chosen.resizeTo(480);
    expect(chosen.sheet()).toBe('402px');
  });

  test('the X-ray’s labels stand beside the email where both are readable, and leaving it brings the size back', () => {
    let labels = false;
    const t = setup(null, () => labels);
    room = 960;
    t.draw(820);
    expect(t.transform()).toBe('');
    labels = true;
    t.zoomCtrl.fitVisible();
    expect(t.sheet()).toBe('776px');
    expect(stage.hasAttribute('data-xray-labels')).toBe(true);
    labels = false;
    t.zoomCtrl.fitVisible();
    expect(t.sheet()).toBe('820px');
    // A small laptop: the email keeps its size, labels come up by pointing.
    t.zoomCtrl.setZoomTo(null);
    room = 446;
    labels = true;
    t.zoomCtrl.fitVisible();
    expect(t.sheet()).toBe('446px');
    expect(stage.hasAttribute('data-xray-labels')).toBe(false);
  });
});
