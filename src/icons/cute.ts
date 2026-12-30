/**
 * Cute: chunky, candy-coloured things that act out a short scene when their
 * button is pointed at; those with an empty front have a face. Drawn with
 * cute/pen.ts: `THINGS` are objects and pages, `SIGNS` arrows, text and boxes.
 * Each icon's keyframes come into the page with the icon (`ensureCuteMotion`).
 */
import { DUOTONE, type UiIconName } from './duotone';
import { MOVES, PARTS } from '../ui/feel';
import { type CuteIcon, icon } from './cute/pen';
import { SIGNS } from './cute/signs';
import { THINGS } from './cute/things';

const SCENES = { ...SIGNS, ...THINGS } as Record<UiIconName, NonNullable<(typeof SIGNS)[UiIconName]>>;
const NAMES = Object.keys(DUOTONE) as UiIconName[];

const made = new Map<UiIconName, CuteIcon>();
export function cuteIcon(name: UiIconName): CuteIcon {
  let it = made.get(name);
  if (!it) made.set(name, (it = icon(name, SCENES[name], DUOTONE[name].includes('mj-m'))));
  return it;
}

/** Drawn when asked for: most icons of a page are never on screen. */
export const CUTE = Object.defineProperties({}, Object.fromEntries(NAMES.map((name) => [name, { enumerable: true, get: () => cuteIcon(name).body }]))) as Record<UiIconName, string>;

/** What is pointed at when its icon plays. */
const HOST = ':is(button, a, summary, label, [role="option"], [role="menuitem"], [role="tab"], [role="radio"], .gjs-block):not(:disabled, [aria-disabled="true"], .gjs-disabled):hover';
const ICON = 'svg[data-pack="cute"]';
const list = (names: string[]) => names.map((i) => `[data-i="${i}"]`).join(', ');
const CSS = `
${ICON} { overflow: visible; }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  :is(${HOST} ${ICON}, ${ICON}:hover) .ck { animation: var(--ck); }
}
/* They move by themselves: not turned or pushed as a whole too (ui/feel.ts). */
${ICON}:is(${list(MOVES)}) { rotate: none !important; translate: none !important; scale: none !important; }
${ICON}:is(${list(PARTS)}) .mj-m { rotate: none !important; translate: none !important; }
`;

let style: HTMLStyleElement | null = null;
const inPage = new Set<UiIconName>();

/** The keyframes of `name`, once a page. */
export function ensureCuteMotion(name: UiIconName): void {
  if (typeof document === 'undefined') return;
  if (!style?.isConnected) {
    style = document.createElement('style');
    style.setAttribute('data-mah-cute', '');
    style.textContent = CSS;
    document.head.append(style);
    inPage.clear();
  }
  if (inPage.has(name)) return;
  inPage.add(name);
  const sheet = style.sheet;
  for (const rule of cuteIcon(name).css) sheet?.insertRule(rule, sheet.cssRules.length);
}
