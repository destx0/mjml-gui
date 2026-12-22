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
.${CLS} { position: fixed; inset: 0; z-index: 10000; display: grid; place-items: center; outline: none; animation: ${CLS}-in 70ms ease-out ${SHOW_AFTER_MS}ms both; }
.${CLS}-tiles { display: flex; gap: 6px; padding: 10px; border-radius: 16px; background: var(--mj-bg); border: 1px solid var(--mj-line); box-shadow: 0 24px 64px rgb(0 0 0 / .42), 0 4px 14px rgb(0 0 0 / .24); }
.${CLS}-tile { display: grid; justify-items: center; align-content: center; gap: 14px; width: 132px; height: 116px; padding: 0; border: 0; border-radius: 10px; background: none; color: var(--mj-fg-3); font: 500 13px/1 var(--mj-font); cursor: pointer; }
.${CLS}-tile svg { width: 34px; height: 34px; stroke-width: 1.4; }
.${CLS}-tile[aria-selected="true"] { background: var(--mj-active); color: var(--mj-fg); }
.${CLS}-tile[aria-selected="true"] svg { color: var(--mj-accent); }
@keyframes ${CLS}-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .${CLS} { animation-duration: 1ms; } }
`;

let current: { step: (by: number) => void } | null = null;

/** Opens the switcher on the item after the first, or moves it on when it is open. */
export function switchHeld(items: SwitcherItem[], onPick: (id: string) => void) {
  if (current) return current.step(1);
  if (!document.querySelector(`style[data-${CLS}]`)) {
    const style = h('style', { [`data-${CLS}`]: '' });
    style.textContent = CSS;
    document.head.append(style);
  }

  let at = 0;
  const before = document.activeElement as HTMLElement | null;
  const root = h('div', { class: CLS, tabindex: '-1', role: 'listbox', 'aria-label': 'Switch to' });
  const tiles = h('div', { class: `${CLS}-tiles`, role: 'presentation' });
  const options = items.map((item, i) => {
    const tile = h('div', { class: `${CLS}-tile`, role: 'option', id: `${CLS}-${item.id}` }, uiIcon(item.icon));
    tile.append(h('span', {}, item.label));
    tile.addEventListener('click', () => close(i));
    tiles.append(tile);
    return tile;
  });
  root.append(tiles);

  const step = (by: number) => {
    at = (at + by + items.length) % items.length;
    options.forEach((o, i) => o.setAttribute('aria-selected', String(i === at)));
    root.setAttribute('aria-activedescendant', options[at].id);
  };
  /** Switches to a tile; -1 stays. */
  function close(pick: number, refocus = true) {
    if (!current) return;
    current = null;
    root.remove();
    if (refocus && before?.isConnected) {
      if (before.tagName === 'IFRAME') (before as HTMLIFrameElement).contentWindow?.focus();
      else before.focus({ preventScroll: true });
    }
    if (pick > 0) onPick(items[pick].id);
  }

  root.addEventListener('keydown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') close(-1);
    else if (e.key === 'Enter') close(at);
    else if (e.repeat) return;
    // Tab with Space alone comes in through the shortcut (switchHeld again).
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') step(1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) step(-1);
  });
  root.addEventListener('keyup', (e) => {
    e.stopPropagation();
    if (e.key !== ' ') return;
    e.preventDefault();
    close(at);
  });
  // Keep the keys here while a tile is pressed; a press beside them cancels.
  root.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.target === root && close(-1);
  });
  // Off to another window or place: nothing was picked.
  root.addEventListener('blur', () => close(-1, !document.hasFocus()));

  current = { step };
  step(1);
  (document.fullscreenElement || document.body).append(root);
  root.focus({ preventScroll: true });
}
