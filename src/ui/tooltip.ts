/**
 * One tooltip for the whole app, from the `title` attributes already on
 * controls. Explanations live here instead of as paragraphs in the panels:
 * resting on one (or keyboard focus) shows them, in the app's style. Passing
 * over, clicking, typing, dragging and scrolling don't, and fields never do.
 *
 * The native tooltip is held off by moving `title` to `data-mj-tip` while
 * the element is hovered; it goes back on leave, so code that sets or reads
 * `title` keeps working. Icon-only controls keep their name: the title is
 * copied to `aria-label` when there's no other.
 */
const ID = 'mj-tip';
const STASH = 'data-mj-tip';
/** How long the pointer rests on a control before it is explained. */
const REST = 1000;
/** A field is for working in: what it is for is told by its name beside it. Its value says the rest. */
const FIELD = 'input:not([type=checkbox], [type=radio], [type=file], [type=range]), textarea, select';
const isField = (el: Element) => el.matches(FIELD) || (el.matches('label, [data-scrub]') && !!el.querySelector(FIELD));

const CSS = `
#${ID} {
  position: fixed; z-index: 2147483000; max-width: 260px; padding: 5px 8px; pointer-events: none;
  font: 500 12px/15px var(--mj-font-ui, system-ui, sans-serif); white-space: pre-line; overflow-wrap: anywhere;
  opacity: 0; transform: translateY(2px); transition: opacity 90ms ease-out, transform 120ms cubic-bezier(.2,.8,.2,1);
}
#${ID}[data-show] { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) { #${ID} { transition: none; transform: none; } }
`;

let mounted = false;

export default function mountTooltips(doc: Document = document) {
  if (mounted || typeof window === 'undefined' || !doc.body) return;
  mounted = true;
  const style = doc.createElement('style');
  style.textContent = CSS;
  doc.head.appendChild(style);
  const tip = doc.createElement('div');
  tip.id = ID;
  tip.setAttribute('role', 'tooltip');
  doc.body.appendChild(tip);

  let current: HTMLElement | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let used = false;
  let at = { x: -1, y: -1 };

  const restore = (el: HTMLElement) => {
    const text = el.getAttribute(STASH);
    el.removeAttribute(STASH);
    if (text != null && !el.hasAttribute('title')) el.setAttribute('title', text);
  };

  const place = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const vw = doc.documentElement.clientWidth;
    const vh = doc.documentElement.clientHeight;
    let top = r.bottom + 6;
    if (top + h > vh - 6) top = r.top - h - 6;
    const left = Math.min(Math.max(6, r.left + r.width / 2 - w / 2), vw - w - 6);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(Math.max(6, top))}px`;
  };

  const hide = () => {
    timer && clearTimeout(timer);
    timer = null;
    if (current) {
      restore(current);
      current.removeAttribute('aria-describedby');
    }
    current = null;
    tip.removeAttribute('data-show');
  };

  const show = (el: HTMLElement) => {
    stash(el);
    const text = el.getAttribute(STASH);
    // A menu is open: the tooltip of the button under the pointer would lie over it.
    if (!text || current !== el || !el.isConnected || isField(el) || el.getAttribute('aria-expanded') === 'true') return;
    if (!el.closest('[role="menu"]') && doc.querySelector('[role="menu"]')?.getClientRects().length) return;
    tip.textContent = text;
    el.setAttribute('aria-describedby', ID);
    place(el);
    tip.setAttribute('data-show', '');
  };

  /** Off the screen until the pointer has left this control: it is being used, not wondered about. */
  const quiet = () => {
    timer && clearTimeout(timer);
    timer = null;
    tip.removeAttribute('data-show');
    current?.removeAttribute('aria-describedby');
    used = true;
  };

  /** Takes the title, so the browser's own tooltip doesn't come up either. */
  const stash = (el: HTMLElement) => {
    const text = el.getAttribute('title');
    if (!text) return;
    el.setAttribute(STASH, text);
    el.removeAttribute('title');
    if (!el.getAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', text);
  };

  const enter = (target: EventTarget | null) => {
    const el = (target as Element | null)?.closest?.('[title]:not(iframe), [data-mj-tip]') as HTMLElement | null;
    if (el === current) return;
    hide();
    if (!el || !(el.getAttribute('title') || el.getAttribute(STASH))?.trim()) return;
    stash(el);
    current = el;
    used = false;
  };
  const wait = (ms: number) => {
    if (!current || used || tip.hasAttribute('data-show')) return;
    const el = current;
    timer && clearTimeout(timer);
    timer = setTimeout(() => show(el), ms);
  };

  doc.addEventListener('pointerover', (e) => (e as PointerEvent).pointerType !== 'touch' && enter(e.target), true);
  // Only a pointer that was moved there and then rests asks for one: not a control that was drawn or scrolled under it.
  doc.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch' || (e.clientX === at.x && e.clientY === at.y)) return;
      at = { x: e.clientX, y: e.clientY };
      if (e.buttons) return quiet();
      // Its title can change while it is pointed at.
      current && stash(current);
      wait(REST);
    },
    true,
  );
  doc.addEventListener(
    'focusin',
    (e) => {
      if (!(e.target as Element)?.matches?.(':focus-visible') || (e.target as Element).matches('input, textarea, select, [contenteditable]')) return;
      enter(e.target);
      wait(REST);
    },
    true,
  );
  (['pointerdown', 'keydown', 'wheel'] as const).forEach((type) => doc.addEventListener(type, quiet, { capture: true, passive: true }));
  // Something else may scroll by itself.
  doc.addEventListener('scroll', (e) => current && (e.target as Node).contains(current) && quiet(), { capture: true, passive: true });
  doc.addEventListener('focusout', (e) => e.target === current && hide(), true);
  doc.documentElement.addEventListener('pointerleave', hide);
  // The hovered control can be re-rendered away (panels redraw on edits).
  typeof MutationObserver !== 'undefined' &&
    new MutationObserver(() => current && !current.isConnected && hide()).observe(doc.body, { childList: true, subtree: true });
}
