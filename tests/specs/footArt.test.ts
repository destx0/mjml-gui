/** The artwork at the foot of Studio: every scene in every theme, the setting, and how much room it takes. */
import { appPreferences, DEFAULT_APP_PREFERENCES } from '../../src/settings/preferences';
import { SETTINGS } from '../../src/settings/schema';
import { footArtCss, footArtItem, mountFootArt } from '../../src/ui/footArt';
import { FOOT_ARTS } from '../../src/ui/footArt/arts';
import { artHeight, contentBottom } from '../../src/ui/footArt/room';
import { ART_HEIGHT, footArtSvg } from '../../src/ui/footArt/scenes';
import { applyTheme } from '../../src/ui/theme';
import { OMARCHY_THEMES } from '../../src/ui/themesData';

const sheet = () => document.head.querySelector('style[data-mah-foot-art]');

afterEach(() => {
  appPreferences.set({ studioArt: 'off' });
  applyTheme('everforest');
});

test.each(FOOT_ARTS.map((a) => a.id))('%s: valid in every theme, and in its own colours', (id) => {
  const seen = new Set<string>();
  for (const theme of OMARCHY_THEMES)
    for (const size of ['wide', 'panel'] as const) {
      const svg = footArtSvg(id, size, theme);
      expect(svg).not.toMatch(/NaN|undefined|Infinity|https?:\/\/(?!www\.w3\.org)/);
      seen.add(svg);
    }
  expect(seen.size).toBe(OMARCHY_THEMES.length * 2);
  const doc = new DOMParser().parseFromString(footArtSvg(id, 'wide', OMARCHY_THEMES[0]), 'image/svg+xml');
  expect(doc.querySelector('parsererror')).toBeNull();
});

test('off at first; the setting and the menu offer the same ones', () => {
  expect(DEFAULT_APP_PREFERENCES().studioArt).toBe('off');
  expect(footArtCss('off', 'everforest')).toBe('');
  const control = SETTINGS.find((s) => s.id === 'studioArt')!.control;
  const labels = ['Off', ...FOOT_ARTS.map((a) => a.label)];
  expect(control.kind === 'choice' && control.options.map((o) => o.label)).toEqual(labels);
  const items = footArtItem().items as { label: string; checked?: boolean; run: () => void }[];
  expect(items.map((i) => i.label)).toEqual(labels);
  items[3].run();
  expect(appPreferences.get().studioArt).toBe('lake');
  expect((footArtItem().items as typeof items).filter((i) => i.checked).map((i) => i.label)).toEqual(['Autumn lake']);
});

test('while Studio is open it follows the setting and the theme, and leaves nothing behind', () => {
  const off = mountFootArt();
  expect(sheet()).toBeNull();
  appPreferences.set({ studioArt: 'harbour' });
  const night = sheet()!.textContent;
  applyTheme('everforest-light');
  expect(sheet()!.textContent).not.toBe(night);
  appPreferences.set({ studioArt: 'off' });
  expect(sheet()).toBeNull();
  appPreferences.set({ studioArt: 'town' });
  expect(sheet()).not.toBeNull();
  // Two Studios: until the last one closes.
  const second = mountFootArt();
  off();
  off();
  expect(sheet()).not.toBeNull();
  second();
  expect(sheet()).toBeNull();
  appPreferences.set({ studioArt: 'camp' });
  expect(sheet()).toBeNull();
});

test('it takes what a list leaves free, and nothing when that is little or the list scrolls', () => {
  expect(artHeight(40)).toBe(0);
  expect(artHeight(180)).toBe(166);
  expect(artHeight(900)).toBe(ART_HEIGHT);

  document.body.innerHTML = '<div id="p"><div id="host"></div><i id="art">x</i></div>';
  const panel = document.getElementById('p')!;
  const root = document.getElementById('host')!.attachShadow({ mode: 'open' });
  root.innerHTML = '<div id="s" style="overflow-y:auto"><p>one</p><p>two</p></div>';
  const box = (el: Element, bottom: number) => {
    el.getBoundingClientRect = () => ({ top: 0, bottom, left: 0, right: 10, width: 10, height: bottom }) as DOMRect;
    el.getClientRects = () => [1] as unknown as DOMRectList;
  };
  [panel, ...panel.querySelectorAll('*'), root.querySelector('div')!].forEach((el) => box(el, 600));
  root.querySelectorAll('p').forEach((p, i) => box(p, 30 + i * 24));
  // Rows in a shadow root count; the artwork itself and empty boxes don't.
  expect(contentBottom(panel, document.getElementById('art')!)).toBe(54);
  const list = root.getElementById('s')!;
  Object.defineProperty(list, 'scrollHeight', { value: 2000 });
  Object.defineProperty(list, 'clientHeight', { value: 600 });
  expect(contentBottom(panel, document.getElementById('art')!)).toBe(Infinity);
});

test('it is found in Appearance, where the look of the app is', () => {
  const s = SETTINGS.find((x) => x.id === 'studioArt')!;
  expect([s.section, s.group]).toEqual(['appearance', 'Artwork']);
});
