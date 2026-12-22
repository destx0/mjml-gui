/**
 * An Alt+Tab-like switcher: hold Space, tap Tab to move along the tiles, let
 * go of Space to switch. The place in use comes first and the next one is
 * already picked, so a quick Space+Tab flips between two without showing it.
 * Esc cancels; a click on a tile picks it.
 */
import { h } from '../inspector/fields';
import { uiIcon, UiIconName } from '../icons';

export interface SwitcherItem {
  id: string;
  label: string;
  icon: UiIconName;
}

const CLS = 'mah-switcher';
/** A quicker press than this never sees the tiles. */
const SHOW_AFTER_MS = 130;

const CSS = `
.${CLS} { position: fixed; inset: 0; z-index: 10000; display: grid; place-items: center; animation: ${CLS}-in 70ms ease-out ${SHOW_AFTER_MS}ms both; }
.${CLS}-tiles { display: flex; gap: 6px; padding: 10px; border-radius: 16px; background: var(--mj-bg); border: 1px solid var(--mj-line); box-shadow: 0 24px 64px rgb(0 0 0 / .42), 0 4px 14px rgb(0 0 0 / .24); }
.${CLS}-tile { display: grid; justify-items: center; align-content: center; gap: 14px; width: 132px; height: 116px; padding: 0; border: 0; border-radius: 10px; background: none; color: var(--mj-fg-3); font: 500 13px/1 var(--mj-font); cursor: pointer; }
.${CLS}-tile svg { width: 34px; height: 34px; stroke-width: 1.4; }
.${CLS}-tile[aria-selected="true"] { background: var(--mj-active); color: var(--mj-fg); }
.${CLS}-tile[aria-selected="true"] svg { color: var(--mj-accent); }
@keyframes ${CLS}-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .${CLS} { animation-duration: 1ms; } }
`;

let current: { step: (by: number) => void; close: (pick?: boolean) => void } | null = null;

export const isSwitcherOpen = () => !!current;
/** Space was let go of: switches to the picked tile. */
export const releaseSwitcher = () => current?.close(true);
export const cancelSwitcher = () => current?.close();

/** A key while it is open. The palette's listeners send them: the focus stays where it was. */
export function switcherKey(e: KeyboardEvent, repeat = e.repeat) {
  if (!current) return;
  if (e.key === 'Escape') current.close();
  // Space pressed anew: its release was missed.
  else if (e.key === 'Enter' || (isSpaceBar(e) && !repeat)) current.close(true);
  else if (repeat) return;
  else if (e.key === 'Tab') current.step(e.shiftKey ? -1 : 1);
  else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') current.step(1);
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') current.step(-1);
}
const isSpaceBar = (e: KeyboardEvent) => e.key === ' ' || (e.code === 'Space' && e.key === 'Process');

/** Opens the switcher with the item after the first picked. */
export function openSwitcher(items: SwitcherItem[], onPick: (id: string) => void) {
  if (current) return;
  if (!document.querySelector(`style[data-${CLS}]`)) {
    const style = h('style', { [`data-${CLS}`]: '' });
    style.textContent = CSS;
    document.head.append(style);
  }

  let at = 0;
  const root = h('div', { class: CLS, role: 'listbox', 'aria-label': 'Switch to' });
  const tiles = h('div', { class: `${CLS}-tiles`, role: 'presentation' });
  const options = items.map((item, i) => {
    const tile = h('div', { class: `${CLS}-tile`, role: 'option' }, uiIcon(item.icon));
    tile.append(h('span', {}, item.label));
    tile.addEventListener('click', () => {
      at = i;
      current?.close(true);
    });
    tiles.append(tile);
    return tile;
  });
  root.append(tiles);
  // The focus stays where it was; a press beside the tiles cancels.
  root.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.target === root && current?.close();
  });

  current = {
    step: (by) => {
      at = (at + by + items.length) % items.length;
      options.forEach((o, i) => o.setAttribute('aria-selected', String(i === at)));
    },
    close: (pick) => {
      current = null;
      root.remove();
      pick && at > 0 && onPick(items[at].id);
    },
  };
  current.step(1);
  (document.fullscreenElement || document.body).append(root);
}
