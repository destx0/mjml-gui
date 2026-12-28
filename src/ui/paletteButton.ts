/**
 * The small "Search  Ctrl P" button in every page's header. It opens the
 * command palette; shown while there is one and Settings → General keeps it.
 */
import { hasPalette, openPalette } from '../core/palette';
import { uiIcon } from '../icons';
import { onPref, pref } from '../settings/preferences';
import { spaced } from './spacing/scale';

const CLS = 'mah-search';
/** The shortcut to show, given by the palette (it can be changed). */
let keys: string[] = [];

const CSS = `
.${CLS} { display: inline-flex; align-items: center; gap: 7px; flex: none; height: var(--ds-ctl); padding: 0 8px; border: 0; color: var(--mj-fg-2); font: 400 12px/1 var(--mj-font-ui, inherit); cursor: pointer; white-space: nowrap; }
.${CLS}[hidden] { display: none; }
.${CLS} svg { width: 15px; height: 15px; flex: none; }
/* As tall as its letters' line, in the editor's bar and on the pages: in the middle of the button in both. */
.${CLS} > kbd { flex: none; height: 18px; font: 500 11px/18px var(--mj-font-ui, inherit); }
@media (max-width: 1400px) { .${CLS} > span { display: none; } }
@media (max-width: 1180px) { .${CLS} > kbd { display: none; } }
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
    style.textContent = spaced(CSS);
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
