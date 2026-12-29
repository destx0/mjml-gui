/**
 * Artwork at the foot of Studio: under the preview, and in the side panel
 * where its list ends. It is drawn in the theme's colours, so it changes with
 * the theme. Which one, or none: Settings → Appearance, or a right-click on the
 * preview's desk or the files.
 */
import type { MenuItem } from '../../core/contextMenu';
import { appPreferences, onPref, pref } from '../../settings/preferences';
import { currentThemeId, getThemePalette, onThemeChange } from '../theme';
import { FOOT_ARTS, type FootArtChoice } from './arts';
import { ART_HEIGHT, ART_WIDTH, footArtSvg } from './scenes';

const STYLE_ATTR = 'data-mah-foot-art';
/** As tall as it is drawn, less in a low window, and never narrower than the preview. */
const WIDTH = `max(100%, calc(min(${ART_HEIGHT}px, 34vh) * ${(ART_WIDTH.wide / ART_HEIGHT).toFixed(4)}))`;

const url = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** '' without one. Not in All, where the names of the inboxes are on the desk itself. */
export function footArtCss(id: FootArtChoice, themeId: string): string {
  const theme = getThemePalette(themeId);
  if (id === 'off' || !theme) return '';
  return (
    `.mhw-stage:not([data-view="all"]) { background: ${url(footArtSvg(id, 'wide', theme))} 65% 100% / ${WIDTH} auto no-repeat; }\n` +
    `.mhw-foot { background: ${url(footArtSvg(id, 'panel', theme))} 50% 100% / cover no-repeat; }`
  );
}

let users = 0;
let stop: (() => void) | null = null;

function paint() {
  const css = footArtCss(pref('studioArt'), currentThemeId());
  let style = document.head.querySelector<HTMLStyleElement>(`style[${STYLE_ATTR}]`);
  if (!css) return style?.remove();
  if (!style) {
    style = document.createElement('style');
    style.setAttribute(STYLE_ATTR, '');
    document.head.append(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

/** Shows the chosen one while Studio is there, and follows the setting and the theme. Gives back how to stop. */
export function mountFootArt(): () => void {
  if (!users++) {
    const offs = [onPref(['studioArt'], paint), onThemeChange(paint)];
    stop = () => {
      offs.forEach((off) => off());
      document.head.querySelector(`style[${STYLE_ATTR}]`)?.remove();
    };
    paint();
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (!--users) stop?.();
  };
}

export const footArtItem = (): MenuItem => ({
  label: 'Artwork',
  icon: 'tImage',
  items: [{ id: 'off' as const, label: 'Off' }, ...FOOT_ARTS].map(({ id, label }): MenuItem => ({ label, checked: id === pref('studioArt') || undefined, run: () => appPreferences.set({ studioArt: id }) })),
});
