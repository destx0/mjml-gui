/**
 * One short line at the bottom of the app, for a moment: a value just set by a
 * key ("Opacity 50%"), or the faster way to what was just clicked. A new one
 * takes the place of the last. It never takes the pointer or the focus.
 */
import { leave } from './feel';

const ID = 'mj-hint';
const CSS = `
#${ID} {
  position: fixed; z-index: 3100; left: 50%; bottom: 44px; translate: -50% 0; pointer-events: none;
  display: flex; align-items: center; gap: 8px; max-width: calc(100vw - 32px); padding: 7px 12px; border-radius: 9px;
  background: var(--mj-bg-2, #2d353b); color: var(--mj-fg, #d3c6aa); box-shadow: 0 0 0 1px var(--mj-line-2, #475258), 0 6px 20px rgb(0 0 0 / .28);
  font: 500 12px/1.3 var(--mj-font, system-ui, sans-serif); white-space: nowrap; font-variant-numeric: tabular-nums;
  --mj-from: 6px; animation: mj-pop var(--mj-mid, .18s) var(--mj-ease, ease-out);
}
#${ID} kbd { min-width: 20px; padding: 2px 6px; border-radius: 5px; background: var(--mj-bg-3, #3d484d); font: inherit; text-align: center; }
#${ID} .mj-hint-keys { display: flex; gap: 3px; }
/* A message there moves up for it. */
.mjws-toasts { transition: translate var(--mj-mid, .18s) var(--mj-ease, ease-out); }
body.${ID}-on .mjws-toasts:not([data-place="top"]) { translate: 0 -42px; }
`;

let timer: ReturnType<typeof setTimeout> | undefined;

export function showHint(text: string, { keys = [], ms = 1400 }: { keys?: string[]; ms?: number } = {}): void {
  if (typeof document === 'undefined') return;
  if (!document.getElementById(`${ID}-css`)) {
    const style = document.createElement('style');
    style.id = `${ID}-css`;
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const was = document.getElementById(ID);
  const el = document.createElement('div');
  el.id = ID;
  el.setAttribute('role', 'status');
  // Only the first arrives: after it the text changes in place.
  if (was) el.style.animation = 'none';
  was?.remove();
  el.append(text);
  if (keys.length) {
    const box = el.appendChild(document.createElement('span'));
    box.className = 'mj-hint-keys';
    keys.forEach((k) => (box.appendChild(document.createElement('kbd')).textContent = k));
  }
  (document.fullscreenElement || document.body).appendChild(el);
  const { body } = document;
  body.classList.add(`${ID}-on`);
  clearTimeout(timer);
  timer = setTimeout(() => {
    leave(el, { transform: 'translateY(4px)' }, 140);
    body.classList.remove(`${ID}-on`);
  }, ms);
}
