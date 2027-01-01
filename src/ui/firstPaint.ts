/**
 * The header on the very first frame: index.html draws it from what is kept
 * here (its colours and height in this theme and Look) before any script of
 * the app has loaded. Once the app's own is there, it goes.
 */
import { whenIdle } from '../core/idle';

/** This browser's own (settings/onDisk.ts doesn't pass it on). Read by index.html. */
export const FIRST_PAINT_KEY = 'mahmail.firstPaint';

const HEADER = '.mah-header, .gjs-pn-commands';

function keep(): void {
  const bar = Array.from(document.querySelectorAll<HTMLElement>(HEADER)).find((b) => b.offsetWidth);
  const mail = bar?.querySelector<HTMLElement>('.wm .mail, .mjws-wm-mail');
  const mah = bar?.querySelector<HTMLElement>('.wm .mah, .mjws-wm-mah');
  if (!bar || !mail || !mah) return;
  const css = getComputedStyle(bar);
  // Glass lets the page through: on its colour it is what it looked like.
  const bg = `${css.backgroundImage === 'none' ? '' : `${css.backgroundImage}, `}${css.backgroundColor}`;
  const line = css.borderBottomStyle === 'none' ? 'none' : `${css.borderBottomWidth} ${css.borderBottomStyle} ${css.borderBottomColor}`;
  try {
    localStorage.setItem(FIRST_PAINT_KEY, JSON.stringify({ h: bar.offsetHeight, bg, line, mah: getComputedStyle(mah).color, mail: getComputedStyle(mail).color }));
  } catch {
    // No room, or not allowed: the next start is as the first was.
  }
}

/** The app is on screen: the stand-in goes, and what the header looks like is kept for the next start. */
export function firstPaintDone(): void {
  document.getElementById('first-paint')?.remove();
  let off = whenIdle(keep, 3000);
  const look = document.documentElement;
  new MutationObserver(() => {
    off();
    off = whenIdle(keep, 3000);
  }).observe(look, { attributes: true, attributeFilter: ['data-mjml-theme', 'data-mjml-palette', 'data-mah-look'] });
}
