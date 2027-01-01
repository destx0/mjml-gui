/** Icon packs are files of their own: what is drawn while one is fetched, and which one wins. */
import { UI_ICON_NAMES, applyIconPack, currentIconPack, drawnPack, loadIconPack, onIconPackLoad, readIconPack, uiIcon } from '../../src/icons';
import { DUOTONE } from '../../src/icons/duotone';
import { _resetIconPackState } from '../../src/icons/packs';

afterEach(() => {
  applyIconPack('cute', true);
  _resetIconPackState();
  document.body.innerHTML = '';
});

test('the list of names is the list of drawings', () => {
  expect([...UI_ICON_NAMES].sort()).toEqual(Object.keys(DUOTONE).sort());
});

test('a pack that isn’t there yet: the default is drawn, then it, in place', async () => {
  document.body.innerHTML = uiIcon('mail', 'mine');
  expect(applyIconPack('line', true)).toBe('line');
  // Remembered at once, shown once it can be drawn.
  expect(readIconPack()).toBe('line');
  expect(currentIconPack()).toBe('cute');
  expect(uiIcon('mail', '', 'line')).toContain('data-pack="cute"');
  const told = vi.fn();
  const off = onIconPackLoad(told);
  expect(await loadIconPack('line')).toBe(true);
  off();
  expect(told).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(currentIconPack()).toBe('line'));
  const svg = document.querySelector('svg.mine')!;
  expect(svg.getAttribute('data-pack')).toBe('line');
  expect(drawnPack('line')).toBe('line');
});

test('the pack asked for last wins, however long the one before it takes', async () => {
  applyIconPack('solid');
  applyIconPack('cute');
  await loadIconPack('solid');
  await new Promise((r) => setTimeout(r));
  expect(currentIconPack()).toBe('cute');
  expect(document.documentElement.getAttribute('data-mah-icons')).toBe('cute');
});
