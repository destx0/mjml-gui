/** How tall the headers are: Settings, the stylesheet, and the right-click menu of everything in a header. */
import { placeItems } from '../../src/contextMenu/places';
import type { MenuItem } from '../../src/core/contextMenu';
import { PREF_FIELDS, appPreferences, readField } from '../../src/settings/preferences';
import { HEADER_SIZES, headerControl } from '../../src/ui/headerHeight';
import { uiPrefsCss } from '../../src/ui/uiPrefs';

afterEach(() => void appPreferences.reset());

const menuOf = (html: string, at: string): MenuItem[] => {
  document.body.innerHTML = html;
  const path: Element[] = [];
  for (let e = document.querySelector(at); e; e = e.parentElement) path.push(e);
  return placeItems({ target: path[0], path, frame: null, keyboard: false, x: 0, y: 0 });
};
const sizes = (items: MenuItem[]) => items.find((i) => i.label === 'Header height')?.items as MenuItem[] | undefined;

test('0 leaves it to the Look; any other is never too small to use', () => {
  const read = (v: unknown) => readField(PREF_FIELDS.headerHeight, v);
  expect([read(0), read(3), read(30), read(500)]).toEqual([0, 26, 30, 72]);
  expect(uiPrefsCss(appPreferences.get())).not.toContain('--mj-topbar-h');
  HEADER_SIZES.filter((s) => s.px).forEach(({ px }) => {
    expect(headerControl(px) % 2).toBe(0);
    expect(px - headerControl(px)).toBeGreaterThanOrEqual(6);
  });
});

test.each([
  ['a page', '<header class="mah-header"><i id="x"></i></header>'],
  ['the editor', '<div class="gjs-pn-commands"><i id="x"></i></div>'],
  ['the editor’s right half', '<div class="gjs-pn-options"><i id="x"></i></div>'],
])('right-click on the header of %s offers it, and choosing works at once', (_, html) => {
  const list = sizes(menuOf(html, '#x'))!;
  expect(list.map((i) => i.label)).toEqual(expect.arrayContaining(['Slimmest', 'Slim', 'Normal', 'Tall', 'Tallest']));
  expect(list.find((i) => i.checked)?.label).toBe('Normal');
  list.find((i) => i.label === 'Slimmest')!.run!();
  expect(uiPrefsCss(appPreferences.get())).toContain('--mj-topbar-h: 28px !important');
  expect(sizes(menuOf(html, '#x'))!.find((i) => i.checked)?.label).toBe('Slimmest');
});

test('not where there is no header', () => {
  expect(sizes(menuOf('<p id="x"></p>', '#x'))).toBeUndefined();
});
