/** Placeholder pictures in every style, and the canvas following the one chosen. */
import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { loadMahSource } from '../../src/mah/editor';
import { cidPlaceholder, isPlaceholderImage, placeholderSvg } from '../../src/placeholder';
import { PLACEHOLDER_STYLES } from '../../src/placeholderArt';
import { DEFAULT_APP_PREFERENCES, appPreferences } from '../../src/settings/preferences';

afterEach(() => appPreferences.set({ placeholderStyle: 'landscape' }));

const svgOf = (uri: string) => decodeURIComponent(uri.split(',')[1]);

test('landscape at first; the chosen one after', () => {
  expect(DEFAULT_APP_PREFERENCES().placeholderStyle).toBe('landscape');
  expect(cidPlaceholder('cid:x', 200, 100)).toBe(cidPlaceholder('cid:x', 200, 100, 'landscape'));
  appPreferences.set({ placeholderStyle: 'faces' });
  expect(cidPlaceholder('cid:x', 200, 100)).toBe(cidPlaceholder('cid:x', 200, 100, 'faces'));
});

test.each(PLACEHOLDER_STYLES)('%s: valid at any size, the same for the same name', (style) => {
  for (const [w, h] of [[1, 1], [16, 16], [48, 48], [120, 80], [600, 300], [2000, 20], [20, 2000]]) {
    const svg = placeholderSvg(w, h, { style, seed: 'k7f2q' });
    expect(svg).toBe(placeholderSvg(w, h, { style, seed: 'k7f2q' }));
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull();
    expect(svg.length).toBeLessThan(9000);
  }
  expect(placeholderSvg(300, 200, { style, seed: 'a' })).not.toBe(placeholderSvg(300, 200, { style, seed: 'b' }));
  const uri = cidPlaceholder('cid:k7f2q', 300, 200, style);
  expect(isPlaceholderImage(uri)).toBe(true);
  // Safe in attributes and in CSS url().
  expect(uri).not.toMatch(/['()"]/);
  expect(svgOf(uri)).toContain('cid:k7f2q');
  expect(svgOf(uri)).toContain('300×200');
  expect(placeholderSvg(300, 200, { style, text: '' })).not.toContain('<text');
});

test('the canvas redraws at once, and neither the source nor undo knows', async () => {
  document.body.innerHTML = '<div id="gjs"></div>';
  const editor: Editor = grapesjs.init({ container: '#gjs', storageManager: false, plugins: [mahmail] });
  await new Promise<void>((done) => {
    editor.getModel().loadOnStart();
    editor.on('change:readyLoad', () => done());
  });
  const body = '<body width="600">\n<box><img src="cid:hero" width="300" height="100"></box>\n</body>\n';
  editor.UndoManager.skip(() => loadMahSource(editor, { path: 'emails/T.mah', src: body, files: {} }));
  let img: any;
  editor.getWrapper()!.onAll((c) => void (c.get('mahTag') === 'img' && (img = c)));
  // No frame is drawn here: its view by hand.
  const cmp = editor.Components as any;
  cmp.getTypes().forEach((t: any) => !t.view.getEvents && (t.view.getEvents = () => ({})));
  const View = cmp.getType(img.get('type')).view;
  img.view = new View({ model: img, config: { ...cmp.getConfig(), em: editor.getModel() }, componentTypes: cmp.componentTypes });
  img.view.render();
  const src = () => img.view.el.getAttribute('src');
  expect(src()).toBe(cidPlaceholder('cid:hero', 300, 100, 'landscape'));
  const undo = editor.UndoManager.getStack().length;
  appPreferences.set({ placeholderStyle: 'clouds' });
  expect(src()).toBe(cidPlaceholder('cid:hero', 300, 100, 'clouds'));
  expect(editor.UndoManager.getStack().length).toBe(undo);
  editor.destroy();
  expect(() => appPreferences.set({ placeholderStyle: 'blob' })).not.toThrow();
});
