/**
 * A rail: one icon per part of a long panel, on any of its four edges. A click
 * scrolls there; scrolling says where one is (`spyScroll`). It knows nothing of
 * the panel it is for: `mjf-work[data-edge]` holds a `mjf-rail` and what it
 * scrolls (css/rail.ts), so other panels can have one too.
 */
import { type UiIconName, uiIcon } from '../icons';
import type { RailEdge } from '../settings/preferences';
import { railLabel } from '../ui/railLabels';
import { CLS, escapeHtml, h } from './fields';

export type { RailEdge };
export const RAIL_EDGES: { id: RailEdge; label: string; icon: UiIconName }[] = [
  { id: 'left', label: 'Left', icon: 'panelLeft' },
  { id: 'right', label: 'Right', icon: 'panelRight' },
  { id: 'top', label: 'Top', icon: 'panelTop' },
  { id: 'bottom', label: 'Bottom', icon: 'panelBottom' },
];
const isRow = (edge: RailEdge) => edge === 'top' || edge === 'bottom';

export interface RailTab {
  id: string;
  label: string;
  /** Under its icon, where the label is too long. */
  short?: string;
  icon: UiIconName;
  /** The element it leads to. */
  controls?: string;
}
export interface RailMark {
  /** Something in it is set. */
  set?: boolean;
  /** How many values of it are a device's own. */
  count?: number;
  /** A search finds nothing in it. */
  dim?: boolean;
  /** Said after its name. */
  says?: string;
}

export interface Rail {
  el: HTMLElement;
  setTabs(tabs: RailTab[]): void;
  setActive(id: string): void;
  active(): string;
  mark(id: string, mark: RailMark): void;
  setEdge(edge: RailEdge): void;
}

export function createRail(o: { label: string; edge: RailEdge; onPick(id: string): void }): Rail {
  const el = h('div', { class: `${CLS}-rail`, role: 'tablist', 'aria-label': o.label });
  let edge = o.edge;
  let now = '';
  const tabs = () => Array.from(el.querySelectorAll<HTMLButtonElement>(`.${CLS}-cat`));
  const tab = (id: string) => tabs().find((t) => t.dataset.cat === id);

  const setActive = (id: string) => {
    now = id;
    tabs().forEach((t) => {
      const on = t.dataset.cat === id;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
  };
  const setEdge = (next: RailEdge) => {
    edge = next;
    el.dataset.edge = next;
    el.setAttribute('aria-orientation', isRow(next) ? 'horizontal' : 'vertical');
  };
  el.addEventListener('keydown', (e) => {
    const list = tabs();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const keys = isRow(edge) ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    const to = { [keys[0]]: at - 1, [keys[1]]: at + 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    // Arrow keys move the selected block elsewhere.
    e.stopPropagation();
    const next = list[(to + list.length) % list.length];
    next.focus();
    next.click();
  });
  setEdge(edge);

  return {
    el,
    setTabs(list) {
      el.innerHTML = '';
      list.forEach((t) => {
        const btn = h(
          'button',
          { type: 'button', role: 'tab', class: `${CLS}-cat`, 'data-cat': t.id, 'aria-label': t.label, title: t.label, 'aria-controls': t.controls },
          `${uiIcon(t.icon)}${railLabel(t.short || t.label)}<span class="${CLS}-cat-n" aria-hidden="true"></span>`,
        );
        btn.addEventListener('click', () => {
          setActive(t.id);
          o.onPick(t.id);
        });
        el.appendChild(btn);
      });
      setActive(list.some((t) => t.id === now) ? now : list[0]?.id || '');
    },
    setActive,
    active: () => now,
    mark(id, { set, count = 0, dim, says }) {
      const t = tab(id);
      if (!t) return;
      t.toggleAttribute('data-set', !!set);
      t.toggleAttribute('data-dim', !!dim);
      t.querySelector(`.${CLS}-cat-n`)!.innerHTML = count ? escapeHtml(String(count)) : '';
      t.title = [t.getAttribute('aria-label'), says].filter(Boolean).join('\n');
    },
    setEdge,
  };
}

/* ---------- where one is ---------- */

export interface ScrollSpy {
  goTo(id: string, smooth?: boolean): void;
  /** What there is changed size or place: look again. */
  update(): void;
  destroy(): void;
}

export interface ScrollBox {
  top: number;
  height: number;
  full: number;
}

/**
 * Which part one is at: the one at the top edge. Near the end the parts can't
 * get up there any more, so the line that counts moves down with the scrolling
 * and the last part has its turn too.
 */
export function partAt(parts: { id: string; top: number }[], { top, height, full }: ScrollBox): string {
  const max = Math.max(0, full - height);
  const left = Math.max(0, max - top);
  const span = Math.min(height, max);
  const line = top + 8 + (span && left < span ? (1 - left / span) * (height - 8) : 0);
  return (parts.filter((p) => p.top <= line).pop() || parts[0])?.id || '';
}

const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Follows `scroller` through its `[data-cat]` parts, and goes to one. */
export function spyScroll(scroller: HTMLElement, onActive: (id: string) => void): ScrollSpy {
  const parts = () => {
    const all = Array.from(scroller.children).filter((n): n is HTMLElement => n instanceof HTMLElement && !!n.dataset.cat);
    // A search can leave some with nothing in them.
    const seen = all.filter((p) => p.offsetHeight > 0);
    return seen.length ? seen : all;
  };
  const topOf = (p: HTMLElement) => p.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  /** Gone to by a click: it is the active one until one scrolls away by hand. */
  let held: { id: string; to: number; there: boolean } | undefined;

  const look = () => {
    if (held) return onActive(held.id);
    const all = parts();
    if (all.length) onActive(partAt(all.map((p) => ({ id: p.dataset.cat!, top: topOf(p) })), { top: scroller.scrollTop, height: scroller.clientHeight, full: scroller.scrollHeight }));
  };
  const onScroll = () => {
    if (held) {
      const near = Math.abs(scroller.scrollTop - held.to) < 2;
      if (near) held.there = true;
      else if (held.there) held = undefined;
    }
    look();
  };
  const byHand = () => void (held = undefined);
  scroller.addEventListener('scroll', onScroll, { passive: true });
  scroller.addEventListener('wheel', byHand, { passive: true });
  scroller.addEventListener('touchstart', byHand, { passive: true });

  return {
    goTo(id, smooth = true) {
      const part = parts().find((p) => p.dataset.cat === id);
      if (!part) return;
      const to = Math.max(0, Math.min(topOf(part), scroller.scrollHeight - scroller.clientHeight));
      held = { id, to, there: Math.abs(scroller.scrollTop - to) < 2 };
      onActive(id);
      if (smooth && !still() && scroller.scrollTo) scroller.scrollTo({ top: to, behavior: 'smooth' });
      else scroller.scrollTop = to;
      if (!smooth) return;
      // Where all of it fits, nothing moves: it says where it is.
      part.setAttribute('data-arrived', '');
      setTimeout(() => part.removeAttribute('data-arrived'), 700);
    },
    update: look,
    destroy() {
      scroller.removeEventListener('scroll', onScroll);
      scroller.removeEventListener('wheel', byHand);
      scroller.removeEventListener('touchstart', byHand);
    },
  };
}
