/**
 * One tooltip for the whole app, from the `title` attributes already on
 * controls. Explanations live here instead of as paragraphs in the panels:
 * hover (or keyboard focus) shows them right away, in the app's style.
 *
 * The native tooltip is held off by moving `title` to `data-mj-tip` while
 * the element is hovered; it goes back on leave, so code that sets or reads
 * `title` keeps working. Icon-only controls keep their name: the title is
 * copied to `aria-label` when there's no other.
 */
const ID = 'mj-tip';
const STASH = 'data-mj-tip';

const CSS = `
#${ID} {
  position: fixed; z-index: 2147483000; max-width: 260px; padding: 5px 8px; border-radius: 6px; pointer-events: none;
  background: var(--mj-tip-bg, #1e2326); color: var(--mj-tip-fg, #d3c6aa);
  box-shadow: 0 0 0 1px var(--mj-line-2, rgba(211,198,170,.14)), 0 4px 12px rgba(0,0,0,.35);
  font: 500 11px/15px var(--mj-font, system-ui, sans-serif); white-space: pre-line; overflow-wrap: anywhere;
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
  /** Moving between controls right after a tooltip shows the next at once. */
  let warmUntil = 0;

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
      tip.hasAttribute('data-show') && (warmUntil = Date.now() + 400);
      restore(current);
      current.removeAttribute('aria-describedby');
    }
    current = null;
    tip.removeAttribute('data-show');
  };

  const show = (el: HTMLElement) => {
    const text = el.getAttribute(STASH);
    // A menu is open: the tooltip of the button under the pointer would lie over it.
    if (!text || current !== el || !el.isConnected || el.getAttribute('aria-expanded') === 'true') return;
    if (!el.closest('[role="menu"]') && doc.querySelector('[role="menu"]')?.getClientRects().length) return;
    tip.textContent = text;
    el.setAttribute('aria-describedby', ID);
    place(el);
    tip.setAttribute('data-show', '');
  };

  const enter = (target: EventTarget | null) => {
    const el = (target as Element | null)?.closest?.('[title]:not(iframe), [data-mj-tip]') as HTMLElement | null;
    if (el === current) return;
    hide();
    if (!el) return;
    const text = el.getAttribute('title') || el.getAttribute(STASH);
    if (!text?.trim()) return;
    el.setAttribute(STASH, text);
    el.removeAttribute('title');
    if (!el.getAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', text);
    current = el;
    timer = setTimeout(() => show(el), Date.now() < warmUntil ? 0 : 450);
  };

  doc.addEventListener('pointerover', (e) => (e as PointerEvent).pointerType !== 'touch' && enter(e.target), true);
  doc.addEventListener('focusin', (e) => (e.target as Element)?.matches?.(':focus-visible') && enter(e.target), true);
  doc.addEventListener('pointerdown', hide, true);
  doc.addEventListener('keydown', (e) => e.key === 'Escape' && current && hide(), true);
  doc.addEventListener('focusout', (e) => e.target === current && hide(), true);
  doc.addEventListener('scroll', hide, true);
  doc.documentElement.addEventListener('pointerleave', hide);
  // The hovered control can be re-rendered away (panels redraw on edits).
  typeof MutationObserver !== 'undefined' &&
    new MutationObserver(() => current && !current.isConnected && hide()).observe(doc.body, { childList: true, subtree: true });
}
