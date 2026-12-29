/**
 * Artwork at the foot of Studio: under the preview, and in the side panel
 * where its list ends. The drawn ones are in the theme's colours and change with
 * it; the painted ones are pictures, downloaded when chosen (./download). Which one, or none: Settings → Appearance, or a right-click on the
 * preview's desk or the files.
 */
import { type MenuItem, SEP } from '../../core/contextMenu';
import { appPreferences, onPref, pref } from '../../settings/preferences';
import { currentThemeId, getThemePalette, onThemeChange } from '../theme';
import { ALL_ARTS, type FootArtChoice, FOOT_ARTS, type FootArtId, paintedArt } from './arts';
import { artUrl, loadArt, onArts } from './download';
import { ART_HEIGHT, ART_WIDTH, footArtSvg } from './scenes';

const STYLE_ATTR = 'data-mah-foot-art';
/** As tall as it is drawn, less in a low window, and never narrower than the preview. */
const WIDTH = `max(100%, calc(min(${ART_HEIGHT}px, 34vh) * ${(ART_WIDTH.wide / ART_HEIGHT).toFixed(4)}))`;

/** Where a painted strip has its subject for the side panel: x 300 of 1600, in a panel about 205 wide. */
const PANEL_AT = '14%';

const url = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** '' without one. Not in All, where the names of the inboxes are on the desk itself. */
export function footArtCss(id: FootArtChoice, themeId: string): string {
  const theme = getThemePalette(themeId);
  if (id === 'off' || !theme) return '';
  if (paintedArt(id)) {
    const picture = artUrl(id);
    if (!picture) return '';
    return (
      `.mhw-stage:not([data-view="all"]) { background: url("${picture}") 65% 100% / ${WIDTH} auto no-repeat; }\n` +
      `.mhw-foot { background: url("${picture}") ${PANEL_AT} 100% / cover no-repeat; }`
    );
  }
  const drawn = id as FootArtId;
  return (
    `.mhw-stage:not([data-view="all"]) { background: ${url(footArtSvg(drawn, 'wide', theme))} 65% 100% / ${WIDTH} auto no-repeat; }\n` +
    `.mhw-foot { background: ${url(footArtSvg(drawn, 'panel', theme))} 50% 100% / cover no-repeat; }`
  );
}

let users = 0;
let stop: (() => void) | null = null;

function paint() {
  const id = pref('studioArt');
  // Chosen in the palette or a menu, or an older picture replaced: it comes by itself.
  if (paintedArt(id) && !artUrl(id)) void loadArt(id);
  show();
}

/** Doesn't ask for the picture: a failed download must not start the next. */
function show() {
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
    const offs = [onPref(['studioArt'], paint), onThemeChange(paint), onArts(show)];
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

const choice = ({ id, label }: { id: FootArtChoice; label: string }): MenuItem => ({ label, checked: id === pref('studioArt') || undefined, run: () => (appPreferences.set({ studioArt: id }), void loadArt(id)) });

export const footArtItem = (): MenuItem => ({
  label: 'Artwork',
  icon: 'tImage',
  items: [choice({ id: 'off', label: 'Off' }), ...FOOT_ARTS.map(choice), SEP, ...ALL_ARTS.slice(FOOT_ARTS.length).map(choice)],
});
