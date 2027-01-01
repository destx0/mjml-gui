/**
 * One short line in the corner the messages are in (ui/toast.ts), for a moment: a value just set by a
 * key ("Opacity 50%"), or the faster way to what was just clicked. A new one
 * takes the place of the last. It never takes the pointer or the focus.
 */
import { pref } from '../settings/preferences';
import { leave } from './feel';
import { spaced } from './spacing/scale';

const ID = 'mj-hint';
const CSS = `
#${ID} {
  position: fixed; z-index: 3100; left: 50%; bottom: 44px; translate: -50% 0; pointer-events: none;
  display: flex; align-items: center; gap: 8px; max-width: calc(100vw - 32px); padding: 7px 12px;
  font: 500 12px/1.3 var(--mj-font-ui, system-ui, sans-serif); white-space: nowrap; font-variant-numeric: tabular-nums;
  --mj-from: 6px; animation: mj-pop var(--mj-mid, .18s) var(--mj-ease, ease-out);
}
#${ID}[data-place="right"] { left: auto; right: 16px; translate: none; }
#${ID}[data-place="left"] { left: 16px; translate: none; }
/* With a window open it stands under it, on the status bar: never on the window's last row. */
#${ID}[data-low] { bottom: 8px; }
#${ID} .mj-hint-keys { display: flex; gap: 3px; }
@media (max-width: 640px) { #${ID} { white-space: normal; } #${ID} .mj-hint-keys { flex: none; } }
/* A message there moves up for it. */
.mjws-toasts { transition: translate var(--mj-mid, .18s) var(--mj-ease, ease-out); }
body.${ID}-on .mjws-toasts:not([data-place="top"]) { translate: 0 -42px; }
`;

let timer: ReturnType<typeof setTimeout> | undefined;
let watch: ReturnType<typeof setInterval> | undefined;

const windowOpen = () => [...document.querySelectorAll<HTMLElement>('.gjs-mdl-container, [aria-modal="true"]')].some((el) => el.style.display !== 'none');

export function showHint(text: string, { keys = [], ms = 1400 }: { keys?: string[]; ms?: number } = {}): void {
  if (typeof document === 'undefined') return;
  if (!document.getElementById(`${ID}-css`)) {
    const style = document.createElement('style');
    style.id = `${ID}-css`;
    style.textContent = spaced(CSS);
    document.head.appendChild(style);
  }
  const was = document.getElementById(ID);
  const el = document.createElement('div');
  el.id = ID;
  el.setAttribute('role', 'status');
  el.dataset.place = pref('toastPlace');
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
  // A window may open while it shows: what it teaches is often just that.
  const place = () => {
    // The page went away under it (a test's end).
    if (typeof document === 'undefined') return clearInterval(watch);
    el.toggleAttribute('data-low', windowOpen());
  };
  place();
  clearInterval(watch);
  watch = setInterval(place, 100);
  const { body } = document;
  body.classList.add(`${ID}-on`);
  clearTimeout(timer);
  timer = setTimeout(() => {
    clearInterval(watch);
    leave(el, { transform: 'translateY(4px)' }, 140);
    body.classList.remove(`${ID}-on`);
  }, ms);
}
