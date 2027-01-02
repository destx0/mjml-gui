import { XRAY_SETS, loadPrefs, xraySetOf } from '../../src/htmlTools/studio/types';
import { createXray } from '../../src/htmlTools/studio/xray/overlay';
import { linesOf, settle } from '../../src/htmlTools/studio/xray/label';

const text = (over = {}): any => ({
  kind: 'text', box: { l: 0, t: 0, r: 200, b: 24 }, fill: { color: '#FFFFFF' }, corners: [0, 0, 0, 0], border: '', borderColor: '',
  runs: [{ text: 'Hi', size: 16, line: 24, weight: 700, italic: false, family: 'Arial', color: '#333333' }], ...over,
});
const said = (it: any, layers: any) => linesOf(it, layers).map((l) => l.map((p) => p.text).join(' '));

describe('the X-ray in Studio', () => {
  test('a label says what is switched on, and only that', () => {
    expect(said(text(), XRAY_SETS.properties)).toEqual(['200 × 24', '16/24 Arial bold #333333', 'on #FFFFFF']);
    expect(said(text(), ['fonts'])).toEqual(['16/24 Arial bold']);
    expect(said(text(), XRAY_SETS.distances)).toEqual([]);
    const button = text({ kind: 'button', corners: [8, 8, 8, 8], border: '1 solid #000000', borderColor: '#000000' });
    expect(said(button, ['colours', 'corners'])).toEqual(['Button #333333', 'on #FFFFFF', 'border 1 #000000', 'corners 8']);
    expect(said(text({ kind: 'image', runs: [] }), ['fonts', 'corners'])).toEqual([]);
  });

  test('labels keep their order and apart, as near as they get to their things', () => {
    expect(settle([0, 100], [20, 20], 4)).toEqual([0, 100]);
    expect(settle([100, 100], [20, 20], 4)).toEqual([88, 112]);
    const tops = settle([0, 5, 10, 200], [30, 30, 30, 30], 4);
    expect(tops).toEqual([0, 34, 68, 200]);
  });

  describe('its switches', () => {
    const setup = (prefs: any = {}) => {
      const ui: any = { prefs: { xray: false, xrayLayers: XRAY_SETS.all.slice(), ...prefs }, settings: { view: 'one', current: 'gmail' }, els: {} };
      const calls: string[] = [];
      const xray = createXray({ ui, getCurrent: () => ({}) as any, target: () => null, reveal: () => true, showPreview: () => calls.push('preview'), showOne: () => (calls.push('one'), (ui.settings.view = 'one')), refit: () => calls.push('refit'), persistPrefs: () => calls.push('saved'), say: (t) => calls.push(t) });
      return { ui, xray, calls };
    };

    test('all at once, distances alone, properties alone, or any one of them', () => {
      const { ui, xray } = setup();
      expect(xray.labelled()).toBe(false);
      xray.set('distances');
      expect(ui.prefs).toMatchObject({ xray: true, xrayLayers: ['distances', 'edges'] });
      // Numbers only: the email keeps the whole width.
      expect(xray.labelled()).toBe(false);
      xray.set('properties');
      expect(xray.labelled()).toBe(true);
      expect(xray.shows('properties')).toBe(true);
      xray.toggleLayer('fonts');
      expect(ui.prefs.xrayLayers).toEqual(['sizes', 'colours', 'corners']);
      expect(xraySetOf(ui.prefs.xrayLayers)).toBe('');
      xray.toggleLayer('distances');
      expect(ui.prefs.xrayLayers).toEqual(['distances', 'sizes', 'colours', 'corners']);
      xray.dispose();
    });

    test('the last one off turns it off, and it comes back as it was', () => {
      const { ui, xray } = setup({ xray: true, xrayLayers: ['fonts'] });
      xray.toggleLayer('fonts');
      expect(ui.prefs).toMatchObject({ xray: false, xrayLayers: ['fonts'] });
      xray.toggle();
      expect(ui.prefs).toMatchObject({ xray: true, xrayLayers: ['fonts'] });
      xray.dispose();
    });

    test('from All it goes to one inbox; on a real Outlook it says why nothing is drawn', () => {
      const { ui, xray, calls } = setup();
      ui.settings.view = 'all';
      xray.toggle();
      expect(calls).toContain('one');
      xray.toggle();
      ui.settings.current = 'outlook.real';
      xray.toggle();
      expect(xray.labelled()).toBe(false);
      expect(calls.some((c) => /emulated/.test(c))).toBe(true);
      xray.dispose();
    });
  });

  test('what it showed is remembered; nonsense is everything', () => {
    localStorage.setItem('mahmail.studio', JSON.stringify({ xray: true, xrayLayers: ['corners', 'distances', 'x'], v: 3 }));
    expect(loadPrefs()).toMatchObject({ xray: true, xrayLayers: ['distances', 'corners'] });
    // Saved before there were distances to the edges: they come with the others.
    localStorage.setItem('mahmail.studio', JSON.stringify({ xrayLayers: ['corners', 'distances'], v: 2 }));
    expect(loadPrefs().xrayLayers).toEqual(['distances', 'edges', 'corners']);
    localStorage.setItem('mahmail.studio', JSON.stringify({ xrayLayers: 'fonts' }));
    expect(loadPrefs()).toMatchObject({ xray: false, xrayLayers: XRAY_SETS.all });
    localStorage.removeItem('mahmail.studio');
  });
});
