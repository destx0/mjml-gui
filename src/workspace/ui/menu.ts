/**
 * The app's popup menu: under a button, or at the pointer (a right-click).
 * Items may open more items beside them. At a point it takes the focus, so the
 * arrow keys, Enter, Escape and the first letters of an item work at once.
 */
import type { MenuItem } from '../../core/contextMenu';
import { el } from '../../core/dom';
import { uiIcon } from '../../icons';
import { leave } from '../../ui/feel';
import { ensureWorkspaceStyles } from './styles';

const W = 'mjws';
const EDGE = 8;
/** Passing over a row on the way to a submenu doesn't close it at once. */
const SUBMENU_MS = 140;
/** …and on a straight way to one that is open, only a rest this long does. */
const AIM_MS = 260;
const TYPE_AHEAD_MS = 700;
/** The pointer rests on a row this long before its preview comes; from one to the next it is quicker. */
const PREVIEW_MS = 450;
const PREVIEW_NEXT_MS = 120;

export type MenuAnchor = HTMLElement | { left: number; right: number; top: number; bottom: number };
export interface MenuOptions {
  align?: 'left' | 'right';
  onClose?: () => void;
  /** Runs before the picked item does, and when Escape closes it: gives the focus back. */
  restore?: () => void;
}

interface Level {
  box: HTMLElement;
  /** The row of the level before that opened this one. */
  from: HTMLElement | null;
}

interface Point {
  x: number;
  y: number;
}
/** Is the pointer on its way from `a` through `b` to the near side of `box`? Then the rows it crosses aren't meant. */
export function headsFor(a: Point, b: Point, box: { left: number; right: number; top: number; bottom: number }, slack = 12): boolean {
  const right = box.left >= a.x - 1 || (box.left + box.right) / 2 > a.x;
  const gone = right ? b.x - a.x : a.x - b.x;
  const far = right ? box.left - a.x : a.x - box.right;
  if (gone <= 0 || far <= 0) return false;
  // Where this way would meet that side.
  const y = a.y + ((b.y - a.y) * far) / gone;
  return y >= box.top - slack && y <= box.bottom + slack;
}

let openMenu: (() => void) | null = null;
export const closeMenu = () => openMenu?.();

const ico = (html: string) => {
  const span = el('span', { class: `${W}-ico` });
  span.innerHTML = html;
  return span;
};

/** A popup menu under (or beside) `anchor`. */
export function menu(anchor: MenuAnchor, items: MenuItem[], opts: MenuOptions = {}) {
  ensureWorkspaceStyles();
  openMenu?.();
  const anchorEl = anchor instanceof HTMLElement ? anchor : null;
  const at = anchorEl ? anchorEl.getBoundingClientRect() : (anchor as Exclude<MenuAnchor, HTMLElement>);
  const atPoint = !anchorEl && at.left === at.right && at.top === at.bottom;
  const host = document.fullscreenElement && !(anchorEl && !document.fullscreenElement.contains(anchorEl)) ? document.fullscreenElement : document.body;
  const levels: Level[] = [];
  let closed = false;
  let timer = 0;
  let peekTimer = 0;
  let unpeek: (() => void) | null = null;

  const hidePeek = () => {
    clearTimeout(peekTimer);
    unpeek?.();
    unpeek = null;
  };
  /** Shows what a row would bring, beside all the lists that are open. */
  function peek(item: MenuItem, btn: HTMLElement) {
    const wait = unpeek ? PREVIEW_NEXT_MS : PREVIEW_MS;
    clearTimeout(peekTimer);
    if (!item.preview) return hidePeek();
    peekTimer = window.setTimeout(() => {
      hidePeek();
      if (closed || !btn.isConnected) return;
      const own = btn.closest(`.${W}-menu`)!.getBoundingClientRect();
      const all = levels.map((l) => l.box.getBoundingClientRect());
      const [left, right] = [Math.min(...all.map((r) => r.left)), Math.max(...all.map((r) => r.right))];
      unpeek = item.preview!(btn.getBoundingClientRect(), new DOMRect(left, own.top, right - left, own.height));
    }, wait);
  }

  const later = (fn: () => void) => {
    clearTimeout(timer);
    timer = window.setTimeout(fn, SUBMENU_MS);
  };
  let was: Point | null = null;
  /** What the row under the pointer would do, held back while the pointer is on its way to the open submenu. */
  let held: { act: () => void; depth: number; box: HTMLElement } | null = null;
  let heldTimer = 0;
  const letGo = (act: boolean) => {
    clearTimeout(heldTimer);
    const h = held;
    held = null;
    h?.box.removeAttribute('data-aim');
    act && h?.act();
  };
  const aims = (depth: number, to: Point) => !!was && !!levels[depth + 1] && headsFor(was, to, levels[depth + 1].box.getBoundingClientRect());
  /** The pointer came to a row: at once, or once it is clear that it didn't just pass over it. */
  const arrive = (e: PointerEvent, depth: number, box: HTMLElement, act: () => void) => {
    letGo(false);
    if (!aims(depth, { x: e.clientX, y: e.clientY })) return act();
    clearTimeout(timer);
    held = { act, depth, box };
    box.setAttribute('data-aim', '');
    heldTimer = window.setTimeout(() => letGo(true), AIM_MS);
  };
  const onMove = (e: PointerEvent) => {
    const to = { x: e.clientX, y: e.clientY };
    // A few pixels say more about the way than one.
    if (was && Math.hypot(to.x - was.x, to.y - was.y) < 3) return;
    if (held) {
      if (aims(held.depth, to)) {
        clearTimeout(heldTimer);
        heldTimer = window.setTimeout(() => letGo(true), AIM_MS);
      } else letGo(true);
    }
    was = to;
  };

  const closeFrom = (depth: number) => {
    levels.length > depth && hidePeek();
    while (levels.length > depth) {
      const gone = levels.pop()!;
      leave(gone.box, {}, 80);
      gone.from?.setAttribute('aria-expanded', 'false');
    }
  };

  function pick(item: MenuItem) {
    close();
    opts.restore?.();
    const done = item.run?.();
    if (done && typeof (done as Promise<unknown>).then === 'function') (done as Promise<unknown>).then(undefined, (err) => console.error('[mahMail] menu item failed', err));
  }

  function draw(list: MenuItem[], depth: number, label?: string): HTMLElement {
    // Room for check marks only where there can be some.
    const checks = list.some((i) => i.checked !== undefined && !i.strip);
    const box = el('div', { class: `${W}-menu${checks ? '' : ` ${W}-menu-plain`}`, role: 'menu', tabindex: '-1', 'data-file-tree-context-menu-root': 'true', ...(label ? { 'aria-label': label } : {}) });
    list.forEach((item) => {
      if (item.separator) return box.append(el('div', { class: `${W}-menu-sep`, role: 'separator' }));
      if (item.title) {
        const row = el('div', { class: `${W}-menu-title` });
        if (item.iconHtml || item.icon) row.append(ico(item.iconHtml || uiIcon(item.icon!)));
        row.append(el('span', { class: `${W}-menu-title-name` }, item.label), el('span', { class: `${W}-menu-hint` }, item.hint || ''));
        return box.append(row);
      }
      if (item.strip) {
        const strip = el('div', { class: `${W}-menu-strip`, role: 'group' });
        item.strip.forEach((i) => {
          const b = el('button', { type: 'button', role: 'menuitem', class: `${W}-menu-item ${W}-menu-tool${i.danger ? ` ${W}-danger` : ''}`, disabled: i.disabled, title: i.hint ? `${i.label} (${i.hint})` : i.label });
          b.append(ico(i.iconHtml || uiIcon(i.icon!)), el('span', { class: `${W}-menu-label` }, i.label));
          b.addEventListener('pointerenter', (e) => {
            if (e.pointerType === 'touch') return;
            arrive(e, depth, box, () => {
              atPoint && !i.disabled && b.focus({ preventScroll: true });
              later(() => closeFrom(depth + 1));
              hidePeek();
            });
          });
          b.addEventListener('click', () => pick(i));
          strip.append(b);
        });
        return box.append(strip);
      }
      if (item.heading) return box.append(el('div', { class: `${W}-menu-head` }, item.label));
      const more = item.items;
      const btn = el('button', {
        type: 'button',
        role: item.checked === undefined ? 'menuitem' : 'menuitemcheckbox',
        class: `${W}-menu-item${item.danger ? ` ${W}-danger` : ''}`,
        disabled: item.disabled,
        ...(item.checked === undefined ? {} : { 'aria-checked': String(item.checked) }),
        ...(more ? { 'aria-haspopup': 'menu', 'aria-expanded': 'false' } : {}),
      });
      checks && btn.append(el('span', { class: `${W}-menu-check` }, item.checked ? ico(uiIcon('check')) : ''));
      if (item.swatch) {
        const dot = el('span', { class: `${W}-menu-swatch` });
        dot.style.background = item.swatch;
        btn.append(dot);
      } else if (item.iconHtml || item.icon) btn.append(ico(item.iconHtml || uiIcon(item.icon!)));
      btn.append(el('span', { class: `${W}-menu-label` }, item.label));
      item.hint && btn.append(el('span', { class: `${W}-menu-hint` }, item.hint));
      if (more) {
        const chevron = ico(uiIcon('chevron'));
        chevron.classList.add(`${W}-menu-more`);
        btn.append(chevron);
      }
      const openSub = (focus: boolean) => {
        clearTimeout(timer);
        if (levels[depth + 1]?.from === btn) return void (focus && step(levels[depth + 1].box, 1));
        closeFrom(depth + 1);
        const sub = draw(typeof more === 'function' ? more() : more!, depth + 1, item.label);
        btn.setAttribute('aria-expanded', 'true');
        host.append(sub);
        levels.push({ box: sub, from: btn });
        beside(sub, btn);
        focus && step(sub, 1);
      };
      btn.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'touch') return;
        arrive(e, depth, box, () => {
          // One highlighted row: the pointer's.
          atPoint && !item.disabled && btn.focus({ preventScroll: true });
          later(() => (more && !item.disabled ? openSub(false) : closeFrom(depth + 1)));
          peek(item, btn);
        });
      });
      // With the arrow keys too.
      btn.addEventListener('focus', () => btn.matches(':hover') || peek(item, btn));
      btn.addEventListener('click', () => (more ? openSub(true) : pick(item)));
      (btn as HTMLElement & { openSub?: () => void }).openSub = more && !item.disabled ? () => openSub(true) : undefined;
      box.append(btn);
    });
    box.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    // What was right-clicked keeps its state: text being written in the canvas, a popover.
    box.addEventListener('mousedown', (e) => {
      if (!atPoint) return;
      e.stopPropagation();
      e.preventDefault();
    });
    box.addEventListener('pointerenter', () => {
      if (!depth) return;
      clearTimeout(timer);
      letGo(false);
    });
    return box;
  }

  const rows = (box: HTMLElement) => Array.from(box.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
  const stripOf = (node: Element | null) => node?.closest<HTMLElement>(`.${W}-menu-strip`) || null;
  /** Focuses the row `by` further on, round the ends. A strip of icons is one row: the way in is its first. */
  function step(box: HTMLElement, by: 1 | -1) {
    const mine = stripOf(document.activeElement);
    const btns = rows(box).filter((b) => {
      const strip = stripOf(b);
      return !strip || (strip === mine ? b === document.activeElement : b === rows(strip)[0]);
    });
    const now = btns.indexOf(document.activeElement as HTMLButtonElement);
    btns[now < 0 ? (by > 0 ? 0 : btns.length - 1) : (now + by + btns.length) % btns.length]?.focus();
  }

  /** Beside its row, on the side with room. */
  function beside(box: HTMLElement, btn: HTMLElement) {
    const r = btn.getBoundingClientRect();
    const w = box.offsetWidth;
    const right = r.right + 2;
    box.style.left = `${Math.max(EDGE, right + w <= innerWidth - EDGE ? right : r.left - w - 2 >= EDGE ? r.left - w - 2 : innerWidth - w - EDGE)}px`;
    box.style.top = `${Math.max(EDGE, Math.min(r.top - 4, innerHeight - box.offsetHeight - EDGE))}px`;
  }

  /** It opens out of the corner that touches what opened it. */
  const grows = (box: HTMLElement, up: boolean, left: boolean) => {
    box.style.setProperty('--mj-origin', `${up ? 'bottom' : 'top'} ${left ? 'right' : 'left'}`);
    up && box.style.setProperty('--mj-from', '4px');
  };

  const main = draw(items, 0);
  host.append(main);
  levels.push({ box: main, from: null });
  const w = main.offsetWidth;
  const h = main.offsetHeight;
  if (atPoint) {
    // The corner at the pointer; upwards or leftwards when that side has the room.
    const left = at.left + w <= innerWidth - EDGE ? at.left : at.left - w;
    const top = at.top + h <= innerHeight - EDGE ? at.top : at.top - h;
    grows(main, top < at.top, left < at.left);
    main.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - w - EDGE))}px`;
    main.style.top = `${top >= EDGE ? top : Math.max(EDGE, innerHeight - h - EDGE)}px`;
  } else {
    const left = opts.align === 'right' ? at.right - w : at.left;
    main.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - w - EDGE))}px`;
    const below = at.bottom + 4;
    // Below the button, or above it when only that side has room; else the larger side, scrolling.
    const roomBelow = innerHeight - EDGE - below;
    const roomAbove = at.top - 12;
    const up = h > roomBelow && roomAbove > roomBelow;
    grows(main, up, opts.align === 'right');
    main.style.maxHeight = `${Math.max(120, up ? roomAbove : roomBelow)}px`;
    main.style.top = `${up ? Math.max(EDGE, at.top - main.offsetHeight - 4) : below}px`;
  }

  const inMenu = (node: EventTarget | null) => levels.some((l) => l.box.contains(node as Node));
  const onDown = (e: MouseEvent) => !inMenu(e.target) && !anchorEl?.contains(e.target as Node) && close();

  let typed = '';
  let typedAt = 0;
  /** Goes to the next row that starts with what is typed. */
  function typeAhead(box: HTMLElement, key: string) {
    const now = performance.now();
    typed = now - typedAt > TYPE_AHEAD_MS ? key : typed + key;
    typedAt = now;
    // The same letter again and again: one row further each time.
    const text = /^(.)\1+$/.test(typed) ? key : typed;
    const btns = rows(box);
    const from = btns.indexOf(document.activeElement as HTMLButtonElement) + (text.length === 1 ? 1 : 0);
    const order = btns.slice(Math.max(0, from)).concat(btns.slice(0, Math.max(0, from)));
    order.find((b) => b.querySelector(`.${W}-menu-label`)!.textContent!.toLowerCase().startsWith(text))?.focus();
  }

  const onKey = (e: KeyboardEvent) => {
    const depth = Math.max(
      0,
      levels.findIndex((l) => l.box.contains(document.activeElement)),
    );
    const level = levels[depth];
    const eat = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    const back = () => {
      closeFrom(depth);
      level.from?.focus();
    };
    if (e.key === 'Escape') {
      eat();
      if (depth) return back();
      close();
      return opts.restore?.();
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      eat();
      return step(level.box, e.key === 'ArrowDown' ? 1 : -1);
    }
    // Along a strip of icons.
    const strip = stripOf(document.activeElement);
    if (strip && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      eat();
      const btns = rows(strip);
      return btns[(btns.indexOf(document.activeElement as HTMLButtonElement) + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length]?.focus();
    }
    if (e.key === 'ArrowRight') {
      const row = document.activeElement as (HTMLElement & { openSub?: () => void }) | null;
      if (!row?.openSub || !level.box.contains(row)) return void (atPoint && eat());
      eat();
      return row.openSub();
    }
    if (e.key === 'ArrowLeft' && (depth || atPoint)) {
      eat();
      return void (depth && back());
    }
    if (!atPoint && !inMenu(document.activeElement)) return;
    if (e.key === 'Home' || e.key === 'End') {
      eat();
      const btns = rows(level.box);
      return btns[e.key === 'Home' ? 0 : btns.length - 1]?.focus();
    }
    if (e.key === 'Tab') {
      eat();
      close();
      return opts.restore?.();
    }
    if (e.key === 'Enter' || (e.key === ' ' && !typed)) return e.stopPropagation();
    // The page's own keys (Delete, D…) rest while a menu is open.
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      eat();
      return typeAhead(level.box, e.key.toLowerCase());
    }
    if (atPoint && !/^(Control|Shift|Alt|Meta)$/.test(e.key)) e.stopPropagation();
  };
  // A click into a frame (the canvas, a preview) isn't heard here: the window loses the focus.
  const onBlur = () => close();

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    letGo(false);
    document.removeEventListener('pointermove', onMove, true);
    document.removeEventListener('mousedown', onDown, true);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', onBlur);
    closeFrom(0);
    hidePeek();
    anchorEl?.removeAttribute('aria-expanded');
    openMenu = null;
    opts.onClose?.();
  }
  document.addEventListener('pointermove', onMove, true);
  openMenu = close;
  anchorEl?.setAttribute('aria-expanded', 'true');
  atPoint && main.focus({ preventScroll: true });
  setTimeout(() => {
    if (closed) return;
    document.addEventListener('mousedown', onDown, true);
    // Before a dialog under it hears Escape.
    window.addEventListener('keydown', onKey, true);
    if (!atPoint) return;
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onBlur);
  });
  return close;
}
