import grapesjs, { Editor } from 'grapesjs';
import grapesJSMJML from '../../src';
import {
  ALT_MEASURE_CLASS,
  mountCanvasInspector,
  SPACING_KEY,
  computeMeasurements,
  getSpacingTarget,
  isSpacingGuidesOn,
  readBoxModel,
  setSpacingGuides,
  toRect,
} from '../../src/ui/canvasInspector';
import { decorateToolbar, TOOLBAR_ICONS } from '../../src/ui/canvasToolbar';
import { spacerHeightFor, SPACER_MIN } from '../../src/ui/spacerHandle';

const rect = (left: number, top: number, width: number, height: number) => toRect({ left, top, width, height });

describe('computeMeasurements', () => {
  test('selection nested in its container: four inner → outer distances on the midlines', () => {
    const m = computeMeasurements(rect(40, 50, 100, 20), rect(0, 0, 300, 200));
    expect(m.mode).toBe('nested');
    expect(m.guides).toEqual([]);
    const bySide = Object.fromEntries(m.segments.map((s) => [s.side, s]));
    expect(bySide.top).toMatchObject({ value: 50, x1: 90, x2: 90, y1: 0, y2: 50 });
    expect(bySide.right).toMatchObject({ value: 160, y1: 60, y2: 60, x1: 140, x2: 300 });
    expect(bySide.bottom).toMatchObject({ value: 130, x1: 90, y1: 70, y2: 200 });
    expect(bySide.left).toMatchObject({ value: 40, y1: 60, x1: 0, x2: 40 });
  });

  test('target nested in the selection measures from the target', () => {
    const m = computeMeasurements(rect(0, 0, 200, 100), rect(20, 10, 160, 80));
    expect(m.mode).toBe('nested');
    expect(m.segments.map((s) => [s.side, s.value])).toEqual([
      ['top', 10],
      ['right', 20],
      ['bottom', 10],
      ['left', 20],
    ]);
  });

  test('vertically separated with a shared span: one line through its middle', () => {
    // target above, overlapping x 50..200
    const m = computeMeasurements(rect(0, 100, 200, 50), rect(50, 20, 200, 40));
    expect(m.mode).toBe('apart');
    expect(m.segments).toEqual([{ side: 'top', x1: 125, y1: 60, x2: 125, y2: 100, value: 40 }]);
    expect(m.guides).toEqual([]);
    // target below
    const below = computeMeasurements(rect(0, 0, 200, 50), rect(0, 74, 200, 10));
    expect(below.segments).toEqual([{ side: 'bottom', x1: 100, y1: 50, x2: 100, y2: 74, value: 24 }]);
  });

  test('horizontally separated with a shared span', () => {
    const m = computeMeasurements(rect(0, 0, 100, 100), rect(130, 20, 50, 50));
    expect(m.segments).toEqual([{ side: 'right', x1: 100, y1: 45, x2: 130, y2: 45, value: 30 }]);
    const left = computeMeasurements(rect(200, 0, 100, 100), rect(0, 0, 184, 100));
    expect(left.segments).toEqual([{ side: 'left', x1: 184, y1: 50, x2: 200, y2: 50, value: 16 }]);
  });

  test('diagonal: lines through the selection centre with dashed extension guides', () => {
    const m = computeMeasurements(rect(0, 0, 100, 100), rect(200, 150, 50, 50));
    expect(m.segments).toEqual([
      { side: 'bottom', x1: 50, y1: 100, x2: 50, y2: 150, value: 50 },
      { side: 'right', x1: 100, y1: 50, x2: 200, y2: 50, value: 100 },
    ]);
    expect(m.guides).toEqual([
      // horizontal guide along the target's top edge, back to x=50
      { x1: 200, y1: 150, x2: 50, y2: 150 },
      // vertical guide along the target's left edge, up to y=50
      { x1: 200, y1: 150, x2: 200, y2: 50 },
    ]);
  });

  test('zero gap: touching elements give no line and no guide', () => {
    const m = computeMeasurements(rect(0, 100, 200, 50), rect(0, 40, 200, 60));
    expect(m.segments).toEqual([]);
    expect(m.guides).toEqual([]);
    const diag = computeMeasurements(rect(0, 100, 100, 50), rect(100, 40, 60, 60));
    expect(diag.segments).toEqual([]);
    expect(diag.guides).toEqual([]);
  });

  test('overlapping (not nested): offsets between matching edges', () => {
    const m = computeMeasurements(rect(0, 0, 100, 100), rect(50, 30, 100, 100));
    expect(m.mode).toBe('overlap');
    expect(m.segments.map((s) => [s.side, s.value])).toEqual([
      ['top', 30],
      ['bottom', 30],
      ['left', 50],
      ['right', 50],
    ]);
  });
});

describe('getSpacingTarget / readBoxModel', () => {
  const host = document.createElement('div');
  beforeAll(() => document.body.appendChild(host));
  afterAll(() => host.remove());
  const stub = (el: Element, type: string) => ({ getEl: () => el, get: (k: string) => (k === 'type' ? type : undefined) }) as any;

  test('content components (<tr>) carry their padding on the row cell', () => {
    host.innerHTML = `<table><tbody><tr id="t"><td style="padding: 10px 25px"><div>Hello</div></td></tr></tbody></table>`;
    const tr = host.querySelector('#t')!;
    const target = getSpacingTarget(stub(tr, 'mj-text'));
    expect(target?.tagName).toBe('TD');
    expect(readBoxModel(stub(tr, 'mj-text'))?.padding).toEqual({ top: 10, right: 25, bottom: 10, left: 25 });
  });

  test('sections: padding on the inner table cell, centring margins ignored', () => {
    host.innerHTML = `<div id="s" style="margin: 0px auto; max-width: 600px"><table><tbody><tr><td style="padding: 20px 0"></td></tr></tbody></table></div>`;
    const div = host.querySelector('#s')!;
    const model = readBoxModel(stub(div, 'mj-section'));
    expect(model?.el.tagName).toBe('TD');
    expect(model?.padding).toEqual({ top: 20, right: 0, bottom: 20, left: 0 });
    expect(model?.margin).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  test('full-width sections: padding cell nested deeper, child components skipped', () => {
    host.innerHTML = `<div id="f"><table><tbody><tr><td><div style="max-width: 600px"><table><tbody><tr>
      <td id="pad" style="padding: 40px 16px"><div id="child"><table><tbody><tr><td style="padding: 9px"></td></tr></tbody></table></div></td>
    </tr></tbody></table></div></td></tr></tbody></table></div>`;
    const div = host.querySelector('#f')!;
    expect(getSpacingTarget(stub(div, 'mj-section'))?.id).toBe('pad');
    // A child component's own padding is not the section's.
    host.querySelector('#pad')!.setAttribute('style', '');
    (host.querySelector('#child') as any).__gjsv = { model: {} };
    expect(getSpacingTarget(stub(div, 'mj-section'))).toBe(div);
  });

  test('columns without padding fall back to their own element', () => {
    host.innerHTML = `<div id="c"><table><tbody><tr><td style="vertical-align: top"></td></tr></tbody></table></div>`;
    const div = host.querySelector('#c')!;
    expect(getSpacingTarget(stub(div, 'mj-column'))).toBe(div);
  });

  test('padding on the element itself wins, and margins are read', () => {
    host.innerHTML = `<div id="w" style="padding: 4px 8px; margin: 6px 0 12px"><table><tbody><tr><td style="padding: 30px"></td></tr></tbody></table></div>`;
    const div = host.querySelector('#w')!;
    const model = readBoxModel(stub(div, 'mj-wrapper'));
    expect(model?.el).toBe(div);
    expect(model?.padding).toEqual({ top: 4, right: 8, bottom: 4, left: 8 });
    expect(model?.margin).toEqual({ top: 6, right: 0, bottom: 12, left: 0 });
  });

  test('no element → null', () => {
    expect(getSpacingTarget({ getEl: () => undefined, get: () => 'mj-text' } as any)).toBeNull();
    expect(readBoxModel(null)).toBeNull();
  });
});

describe('spacer handle math', () => {
  test('drag delta, Shift steps and the minimum', () => {
    expect(spacerHeightFor(20, 13)).toBe(33);
    expect(spacerHeightFor(20, 13, { shift: true })).toBe(32);
    expect(spacerHeightFor(20, -40)).toBe(SPACER_MIN);
  });
});

describe('toolbar decoration', () => {
  test('default buttons get mahMail icons, names and classes; custom ones are kept', () => {
    const custom = { label: 'X', command: 'custom-cmd' };
    let toolbar: any[] = [
      { label: TOOLBAR_ICONS.arrowUp, command: () => 'core:component-exit' },
      { label: 'm', command: 'tlb-move', attributes: { class: 'gjs-no-touch-actions', draggable: true } },
      { label: 'c', command: 'tlb-clone' },
      { label: 'd', command: 'tlb-delete' },
      custom,
    ];
    const cmp: any = { get: () => toolbar, set: (_: string, v: any[]) => (toolbar = v) };
    expect(decorateToolbar(cmp)).toBe(true);
    expect(toolbar[0].attributes.title).toBe('Select parent (Esc)');
    expect(toolbar[1].attributes).toMatchObject({ class: 'gjs-no-touch-actions mjml-tlb-move', title: 'Drag to reorder', draggable: true });
    expect(toolbar[2].attributes.title).toMatch(/^Duplicate \((⌘|Ctrl\+)D\)$/);
    expect(toolbar[3].attributes.class).toBe('mjml-tlb-delete');
    expect(toolbar[3].label).toContain('stroke-width="1.8"');
    expect(toolbar[4]).toBe(custom);
    // idempotent
    expect(decorateToolbar(cmp)).toBe(false);
  });
});

describe('canvas inspector in the editor', () => {
  let editor: Editor;

  beforeEach((done) => {
    global.localStorage.removeItem(SPACING_KEY);
    editor = grapesjs.init({ container: '#gjs', plugins: [grapesJSMJML] });
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });

  afterEach(async () => {
    // Let debounced selection updates settle before tearing down.
    await new Promise((resolve) => setTimeout(resolve));
    editor.destroy();
    global.localStorage.removeItem(SPACING_KEY);
    document.documentElement.classList.remove(ALT_MEASURE_CLASS);
  });

  test('spacing guides default on and persist when toggled', () => {
    expect(isSpacingGuidesOn()).toBe(true);
    const seen = jest.fn();
    editor.on('mjml:spacing-guides', seen);
    setSpacingGuides(editor, false);
    expect(isSpacingGuidesOn()).toBe(false);
    expect(global.localStorage.getItem(SPACING_KEY)).toBe('0');
    expect(seen).toHaveBeenCalledWith(false);
    setSpacingGuides(editor, true);
    expect(isSpacingGuidesOn()).toBe(true);
  });

  test('toolbar icons come from the plugin icon set', () => {
    const icons = (editor.getConfig() as any).icons;
    expect(icons.move).toBe(TOOLBAR_ICONS.move);
    expect(icons.delete).toBe(TOOLBAR_ICONS.delete);
  });

  test('selected components get a named toolbar', () => {
    const [text] = editor.getWrapper()!.append('<mj-text>Hi</mj-text>') as any[];
    editor.select(text);
    const toolbar = text.get('toolbar') as any[];
    const del = toolbar.find((b) => b.command === 'tlb-delete');
    expect(del?.attributes?.title).toBe('Delete (Del)');
    expect(del?.attributes?.class).toContain('mjml-tlb-delete');
  });

  test('Alt measures while held and can never get stuck', () => {
    const inspector = mountCanvasInspector(editor);
    const root = document.documentElement;
    const key = (type: string, init: KeyboardEventInit) => window.dispatchEvent(new KeyboardEvent(type, { bubbles: true, ...init }));
    // Nothing selected: Alt does nothing.
    key('keydown', { key: 'Alt', altKey: true });
    expect(root.classList.contains(ALT_MEASURE_CLASS)).toBe(false);

    const [text] = editor.getWrapper()!.append('<mj-text>Hi</mj-text>') as any[];
    editor.select(text);
    key('keydown', { key: 'Alt', altKey: true });
    expect(inspector.isMeasuring()).toBe(true);
    expect(root.classList.contains(ALT_MEASURE_CLASS)).toBe(true);
    key('keyup', { key: 'Alt' });
    expect(root.classList.contains(ALT_MEASURE_CLASS)).toBe(false);

    // Released outside the window / tab hidden.
    key('keydown', { key: 'Alt', altKey: true });
    window.dispatchEvent(new Event('blur'));
    expect(root.classList.contains(ALT_MEASURE_CLASS)).toBe(false);

    // Deselecting ends it too.
    key('keydown', { key: 'Alt', altKey: true });
    editor.select(undefined as any);
    expect(root.classList.contains(ALT_MEASURE_CLASS)).toBe(false);

    inspector.destroy();
    expect(document.body.contains(inspector.el)).toBe(false);
  });

  test('editor destroy removes the overlay', () => {
    const inspector = mountCanvasInspector(editor);
    expect(document.body.contains(inspector.el)).toBe(true);
    editor.destroy();
    expect(document.body.contains(inspector.el)).toBe(false);
    // afterEach destroys again: make that a no-op.
    editor = { destroy: () => {} } as any;
  });
});
