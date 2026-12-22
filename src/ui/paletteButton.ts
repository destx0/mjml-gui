/**
 * The small "Search  Ctrl P" button in every page's header. It opens the
 * command palette; shown while there is one and Settings → General keeps it.
 */
import { hasPalette, openPalette } from '../core/palette';
import { uiIcon } from '../icons';
import { onPref, pref } from '../settings/preferences';

const CLS = 'mah-search';
/** The shortcut to show, given by the palette (it can be changed). */
let keys: string[] = [];

const CSS = `
.${CLS} { display: inline-flex; align-items: center; gap: 7px; flex: none; height: 28px; padding: 0 8px; border: 0; border-radius: 6px; background: var(--mj-raised, rgba(128,128,128,.14)); color: var(--mj-fg-3); font: 400 12px/1 var(--mj-font, inherit); cursor: pointer; white-space: nowrap; }
.${CLS}:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${CLS}:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
.${CLS}[hidden] { display: none; }
.${CLS} svg { width: 15px; height: 15px; flex: none; }
.${CLS} kbd { font: inherit; font-size: 11px; opacity: .75; }
@media (max-width: 1180px) { .${CLS} > span { display: none; } }
@media (max-width: 1020px) { .${CLS} > kbd { display: none; } }
`;

function paint(b: HTMLElement) {
  b.hidden = !hasPalette() || !pref('paletteSearchButton');
  const text = keys.join(keys.some((k) => k.length === 1 && !/[A-Z0-9]/i.test(k)) ? '' : '+');
  b.innerHTML = `${uiIcon('search')}<span>Search</span>${text ? `<kbd>${text}</kbd>` : ''}`;
  b.title = `Search files, commands and settings${text ? ` (${text})` : ''}`;
}
const all = () => (typeof document === 'undefined' ? [] : Array.from(document.querySelectorAll<HTMLElement>(`.${CLS}`)));

/** The palette is there, or its shortcut changed: every button on screen again. */
export function setPaletteKeys(next: string[]) {
  keys = next;
  all().forEach(paint);
}

let ready = false;
export function paletteButton(): HTMLButtonElement {
  if (!ready) {
    ready = true;
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    onPref(['paletteSearchButton'], () => all().forEach(paint));
  }
  const b = document.createElement('button');
  b.type = 'button';
  b.className = CLS;
  b.setAttribute('aria-label', 'Search files, commands and settings');
  b.addEventListener('click', () => openPalette(''));
  paint(b);
  return b;
}
