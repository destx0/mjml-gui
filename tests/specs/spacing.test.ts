/** Settings → Appearance → Spacing: what it does to a stylesheet, and where it can be chosen. */
import { placeItems } from '../../src/contextMenu/places';
import { buildLayoutsMenuItems } from '../../src/layouts/LayoutsMenu';
import { appPreferences } from '../../src/settings/preferences';
import { SPACINGS, spacingCss, treeRowHeight } from '../../src/ui/spacing';
import { scaleValue, spaced } from '../../src/ui/spacing/scale';
import { uiPrefsCss } from '../../src/ui/uiPrefs';

afterEach(() => void appPreferences.reset());

const gap = (v: string) => `calc(${v} * var(--mah-gap, 1))`;

test.each([
  ['height', '36px', 'calc(36px + var(--mah-bar, 0px))'],
  ['min-height', '28px !important', 'calc(28px + var(--mah-ctl, 0px)) !important'],
  ['height', 'calc(var(--spacing) * 9)', 'calc(calc(var(--spacing) * 9) + var(--mah-bar, 0px))'],
  ['padding', '0 8px', `0 ${gap('8px')}`],
  ['gap', 'calc(var(--spacing) * 1.5)', gap('calc(var(--spacing) * 1.5)')],
  ['margin-inline', 'calc(var(--spacing) * -2)', gap('calc(var(--spacing) * -2)')],
  ['--mj-topbar-h', '44px', 'calc(44px + var(--mah-bar, 0px))'],
  ['--ds-ctl', '28px', 'calc(28px + var(--mah-ctl, 0px))'],
])('%s: %s follows the setting', (prop, value, out) => expect(scaleValue(prop, value)).toBe(out));

test.each([
  ['height', '14px'], // an icon
  ['height', '100%'],
  ['height', '120px'], // a picture
  ['width', '28px'],
  ['padding', '0'],
  ['gap', '2px'],
  ['margin', '0 auto'],
  ['padding-left', '32px'], // room for an icon lying over it
  ['padding', 'calc(6px + var(--d) * 14px)'],
  ['height', 'var(--ds-ctl)'],
])('%s: %s stays', (prop, value) => expect(scaleValue(prop, value)).toBe(value));

test('in a stylesheet only declarations change', () => {
  const css = '@media (min-height: 40px) { .a:hover { padding: 4px 24px 4px 8px; line-height: 30px; max-height: 40px } }';
  expect(spaced(css)).toBe(`@media (min-height: 40px) { .a:hover { padding: ${gap('4px')} 24px ${gap('4px')} ${gap('8px')}; line-height: 30px; max-height: 40px } }`);
});

test('a control fits its bar at every step, and Normal changes nothing', () => {
  expect(spacingCss('normal')).toBe('');
  for (const { ctl, bar } of SPACINGS) expect(32 + bar - (26 + ctl)).toBeGreaterThanOrEqual(2);
});

test('the Layouts menu, a page header and a panel header offer it; choosing works at once', () => {
  document.body.innerHTML = '<header class="mah-header"></header><div class="mjf-tabs"></div><p></p>';
  const at = (s: string) => placeItems({ target: document.querySelector(s)!, path: [document.querySelector(s)!], frame: null, keyboard: false, x: 0, y: 0 });
  const spacing = (items: ReturnType<typeof at>) => items.find((i) => i.label === 'Spacing');
  expect(spacing(at('p'))).toBeUndefined();
  for (const items of [buildLayoutsMenuItems(), at('.mah-header'), at('.mjf-tabs')]) expect(spacing(items)).toBeTruthy();
  const list = spacing(at('.mjf-tabs'))!.items as { label: string; run: () => void }[];
  expect(list.map((i) => i.label)).toEqual(['Slimmest', 'Slimmer', 'Slim', 'Normal', 'Roomy', 'Roomiest']);
  list[0].run();
  expect(uiPrefsCss(appPreferences.get())).toContain('--mah-bar: -10px');
  expect(treeRowHeight()).toBe(18);
});
