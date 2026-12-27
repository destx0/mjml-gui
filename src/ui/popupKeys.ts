/**
 * The keyboard in every menu and popover of the app: closing one gives the
 * focus back to the button it was opened from, and the arrow keys, Home and
 * End walk through a menu; Tab stays inside a modal dialog. A popup that
 * handles these keys itself keeps doing so.
 */
const POPUP = '[role="menu"], [role="dialog"], [role="listbox"]';
const ITEMS = 'button, a[href], [role^="menuitem"], [role="option"]';

const openers = new WeakMap<Element, HTMLElement>();
/** Presses of Escape that close a popup: not for the canvas too. */
const forPopups = new WeakSet<Event>();
export const closesPopup = (e: Event | undefined) => !!e && forPopups.has(e);
let mounted = false;

/** Not while it fades out (`leave`; a dialog goes with what is behind it): for the keyboard it is gone already. */
const shown = (el: Element) => el.isConnected && el.getClientRects().length > 0 && !el.closest('[data-leaving]');
/** The same button, if the panel or bar around it was drawn again. */
const again = (el: HTMLElement) =>
  el.isConnected ? el : (Array.from(document.querySelectorAll<HTMLElement>(el.tagName)).find((x) => x.className === el.className && x.textContent === el.textContent && x.title === el.title) ?? el);
const usable = (el: HTMLElement) => shown(el) && !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true';

/** The whole popup, not a list inside it. */
const popupOf = (el: Element | null): HTMLElement | null => {
  const popup = el?.closest?.(POPUP) as HTMLElement | null | undefined;
  return popup ? popupOf(popup.parentElement) || popup : null;
};

function onFocusIn(e: FocusEvent) {
  const popup = popupOf(e.target as Element);
  const from = e.relatedTarget as HTMLElement | null;
  if (popup && from && !popup.contains(from)) openers.set(popup, from);
}

/** Tab goes round inside the topmost modal dialog. */
function stayInside(e: KeyboardEvent) {
  const modal = (Array.from(document.querySelectorAll('[aria-modal="true"]')) as HTMLElement[]).filter(shown).pop();
  if (!modal) return;
  const at = document.activeElement as HTMLElement | null;
  // Something opened over it (a menu, a list) has the focus.
  if (at && at !== document.body && !modal.contains(at) && popupOf(at)) return;
  const all = (Array.from(modal.querySelectorAll('button, a[href], input, textarea, select, iframe, [tabindex]')) as HTMLElement[]).filter((el) => usable(el) && el.tabIndex >= 0);
  if (!all.length) return;
  const [first, last] = [all[0], all[all.length - 1]];
  const inside = !!at && modal.contains(at);
  if (inside && at !== (e.shiftKey ? first : last) && !(e.shiftKey && at === modal)) return;
  e.preventDefault();
  (e.shiftKey ? last : first).focus();
}

function onKeyFirst(e: KeyboardEvent) {
  if (e.key === 'Tab') return stayInside(e);
  if (e.key === 'Escape' && Array.from(document.querySelectorAll(POPUP)).some(shown)) forPopups.add(e);
  if (e.key !== 'Escape' && e.key !== 'Enter' && e.key !== ' ') return;
  const popup = popupOf(document.activeElement);
  const opener = popup && openers.get(popup);
  if (!opener) return;
  // Enter's click comes after its key press.
  setTimeout(() => {
    const button = again(opener);
    const at = document.activeElement;
    const lost = !at || at === document.body || !!at.closest('[data-leaving]');
    lost && !shown(popup) && usable(button) && !button.closest('[inert]') && button.focus({ preventScroll: true });
  }, 60);
}

function onKeyLast(e: KeyboardEvent) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const at = document.activeElement as HTMLElement | null;
  // The colours and spacing tokens are lists of buttons too.
  const menu = popupOf(at);
  if (!menu?.matches('[role="menu"], .mjf-brand-pop') || at!.matches('input, textarea, select')) return;
  const items = (Array.from(menu.querySelectorAll(ITEMS)) as HTMLElement[]).filter(usable);
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(at!);
  const step = e.key === 'ArrowDown' ? i + 1 : i < 0 ? items.length - 1 : i - 1;
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (step + items.length) % items.length;
  items[next].focus();
}

export default function mountPopupKeys(): void {
  if (mounted || typeof document === 'undefined') return;
  mounted = true;
  document.addEventListener('focusin', onFocusIn);
  window.addEventListener('keydown', onKeyFirst, true);
  document.addEventListener('keydown', onKeyLast);
}
