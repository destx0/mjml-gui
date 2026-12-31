/** Words under the icons of the rails, and the drawings of the empty screens. */
import { readFileSync, readdirSync } from 'node:fs';
import { createRail } from '../../src/inspector/rail';
import { appPreferences } from '../../src/settings/preferences';
import { appearance } from '../../src/settings/schema/app';
import { createRailBar } from '../../src/ui/dock/railBar';
import { SCENES, type SceneName, ensureSceneMotion, sceneSvg } from '../../src/ui/kit/scenes';
import { BAR_LABEL, barLabel, barLabelsCss, fitBarLabels } from '../../src/ui/barLabels';
import { RAIL_LABEL, labelsRoom, railLabelsCss, railLabelsItem } from '../../src/ui/railLabels';
import { uiPrefsCss } from '../../src/ui/uiPrefs';

afterEach(() => void appPreferences.reset());

test('on from the start; the setting and the right-click turn them off, and the right dock gives their room back', () => {
  expect(uiPrefsCss(appPreferences.get())).toContain(railLabelsCss(true));
  expect(labelsRoom()).toBeGreaterThan(0);
  const setting = appearance.find((s) => s.id === 'railLabels')!;
  expect(setting.get()).toBe(true);
  expect(railLabelsItem().checked).toBe(true);
  railLabelsItem().run!();
  expect(setting.get()).toBe(false);
  expect(railLabelsItem().checked).toBe(false);
  expect(uiPrefsCss(appPreferences.get())).toContain(railLabelsCss(false));
  expect(railLabelsCss(false)).toContain('display: none');
  expect(labelsRoom()).toBe(0);
});

test('every rail writes its word; the button’s own name stays the full one', () => {
  const bar = createRailBar({ side: 'left', label: 'Left', edge: 'left', onSelect: () => {} });
  bar.setItems([{ id: 'files', label: 'Files', icon: 'folder' }]);
  bar.setBadge('files', '3');
  expect(bar.el.querySelector(`.${RAIL_LABEL}`)!.textContent).toBe('Files');
  expect(bar.el.querySelector('.mj-dock-rail-badge')!.textContent).toBe('3');
  bar.destroy();
  const rail = createRail({ label: 'Parts', edge: 'left', onPick: () => {} });
  rail.setTabs([{ id: 'size', label: 'Size & spacing', short: 'Size', icon: 'layout' }, { id: 'a', label: 'A < B', icon: 'code' }]);
  expect([...rail.el.querySelectorAll(`.${RAIL_LABEL}`)].map((l) => l.textContent)).toEqual(['Size', 'A < B']);
  expect(rail.el.querySelector('button')!.getAttribute('aria-label')).toBe('Size & spacing');
});

test('each drawing: two on a page share no id, and its motion is no words of what it is in', () => {
  const names = Object.keys(SCENES) as SceneName[];
  expect(names.map((n) => `${n}.svg`).sort()).toEqual(readdirSync('src/ui/kit/scenes').filter((f) => f.endsWith('.svg')).sort());
  const drawn = readFileSync('tools/cute-scenes/scenes.mjs', 'utf8');
  names.forEach((name) => {
    expect(drawn).toContain(`      ${name}: [`);
    const ids = (own: string) => [...sceneSvg(name, own).matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    const all = [...ids('a'), ...ids('b')];
    expect(new Set(all).size).toBe(all.length);
    for (const [, ref] of sceneSvg(name, 'a').matchAll(/url\(#([^)]+)\)/g)) expect(ids('a')).toContain(ref);
    expect(sceneSvg(name, 'a')).not.toContain('<style');
    ensureSceneMotion(name);
    ensureSceneMotion(name);
    const css = document.head.querySelectorAll(`style[data-mah-scene="${name}"]`);
    expect(css).toHaveLength(1);
    expect(css[0].textContent).toContain('@keyframes');
    expect(css[0].textContent).toContain('prefers-reduced-motion');
  });
});

test('the bottom bar: words where they cut nothing off, icons alone in the part that has no room', () => {
  expect(uiPrefsCss(appPreferences.get())).toContain(barLabelsCss(true));
  expect(barLabelsCss(false)).toContain(`.${BAR_LABEL}`);
  const bar = document.createElement('footer');
  bar.innerHTML = `<div><button>${barLabel('Files')}</button></div><div><button>${barLabel('Dark')}</button></div>`;
  const [roomy, narrow] = [...bar.children] as HTMLElement[];
  // 90 px of buttons in a part of 100, and in one of 60 where a name is cut already.
  const measured = (el: HTMLElement, room: number, icons: number) => {
    Object.defineProperty(el, 'clientWidth', { get: () => room });
    Object.defineProperty(el, 'scrollWidth', { get: () => icons + (el.hasAttribute('data-tight') ? 0 : 30) });
  };
  measured(roomy, 100, 60);
  measured(narrow, 60, 64);
  fitBarLabels(bar, [roomy, narrow]);
  expect([roomy, narrow].map((p) => p.hasAttribute('data-tight'))).toEqual([false, true]);
});
