/** The drawings on empty screens. Drawn in tools/cute-scenes/scenes.mjs, which writes these files. */
import badge from './badge.svg?raw';
import blank from './blank.svg?raw';
import component from './component.svg?raw';
import defaults from './defaults.svg?raw';
import detective from './detective.svg?raw';
import folder from './folder.svg?raw';
import image from './image.svg?raw';
import review from './review.svg?raw';
import route from './route.svg?raw';
import search from './search.svg?raw';
import shield from './shield.svg?raw';
import studio from './studio.svg?raw';

export const SCENES = { badge, blank, component, defaults, detective, folder, image, review, route, search, shield, studio };
export type SceneName = keyof typeof SCENES;

const STYLE = /<style>([\s\S]*?)<\/style>/;

/** The drawing with gradients and cut-outs of its own: two on a page may be the same one. Its motion is in the page's head, not among a button's words. */
export const sceneSvg = (name: SceneName, own: string): string =>
  SCENES[name].replace(STYLE, '').replace(/ id="([\w-]+)"/g, ` id="$1-${own}"`).replace(/url\(#([\w-]+)\)/g, `url(#$1-${own})`).replace(/href="#([\w-]+)"/g, `href="#$1-${own}"`);

/** How `name` moves, once a page. */
export function ensureSceneMotion(name: SceneName): void {
  if (typeof document === 'undefined' || document.head.querySelector(`style[data-mah-scene="${name}"]`)) return;
  const style = document.createElement('style');
  style.setAttribute('data-mah-scene', name);
  style.textContent = STYLE.exec(SCENES[name])?.[1] ?? '';
  document.head.append(style);
}
