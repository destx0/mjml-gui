/**
 * Small UI kit for the workspace: dialogs (prompt / confirm / custom), popup
 * menus and toasts — themed with the editor tokens.
 */
import { uiIcon, UiIconName } from '../../icons';
import { el, esc } from '../../core/dom';
import { pref } from '../../settings/preferences';
import { ensureWorkspaceStyles } from './styles';

export { el, esc };
export const W = 'mjws';

export const icon = (name: UiIconName) => {
  const span = el('span', { class: `${W}-ico` });
  span.innerHTML = uiIcon(name);
  return span;
};

/* ---------------- relative time ---------------- */
const clockOpts = () => (pref('clock') === 'auto' ? {} : { hour12: pref('clock') === '12' });
/** The day and time; only the time today. */
export function exactTime(ms: number, now = Date.now()) {
  const at = new Date(ms);
  const time = at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', ...clockOpts() });
  if (at.toDateString() === new Date(now).toDateString()) return time;
  return `${at.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: now - ms > 300 * 864e5 ? 'numeric' : undefined })}, ${time}`;
}
export function ago(ms: number, now = Date.now()) {
  if (!ms) return '';
  if (pref('timeStyle') === 'exact') return exactTime(ms, now);
  const s = Math.round((now - ms) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? 'yesterday' : `${d} days ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d > 300 ? 'numeric' : undefined });
}

/* ---------------- dialogs ---------------- */
export interface DialogButton {
  label: string;
  value: string;
  primary?: boolean;
  danger?: boolean;
}

/** A modal; resolves with the clicked button's value (`''` on Esc / backdrop). */
export function dialog(opts: { title: string; body?: Node | string; buttons: DialogButton[]; wide?: boolean; onOpen?: (root: HTMLElement) => void }) {
  ensureWorkspaceStyles();
  return new Promise<string>((resolve) => {
    const back = el('div', { class: `${W}-backdrop` });
    const box = el('div', { class: `${W}-dialog${opts.wide ? ` ${W}-dialog-wide` : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title });
    box.append(el('h2', { class: `${W}-dialog-title` }, opts.title));
    if (opts.body) {
      const body = el('div', { class: `${W}-dialog-body` });
      typeof opts.body === 'string' ? (body.innerHTML = opts.body) : body.append(opts.body);
      box.append(body);
    }
    const actions = el('div', { class: `${W}-dialog-actions` });
    const close = (value: string) => {
      document.removeEventListener('keydown', onKey, true);
      back.remove();
      resolve(value);
    };
    opts.buttons.forEach((b) => {
      const btn = el('button', { type: 'button', class: `${W}-btn${b.primary ? ` ${W}-btn-primary` : ''}${b.danger ? ` ${W}-btn-danger` : ''}` }, b.label);
      btn.addEventListener('click', () => close(b.value));
      actions.append(btn);
    });
    box.append(actions);
    back.append(box);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close('');
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement) && !(e.target instanceof HTMLButtonElement)) {
        const primary = opts.buttons.find((b) => b.primary);
        if (primary) {
          e.preventDefault();
          if (box.querySelector<HTMLButtonElement>(`.${W}-btn-primary`)?.disabled) return;
          close(primary.value);
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('mousedown', (e) => e.target === back && close(''));
    document.body.append(back);
    opts.onOpen?.(box);
    const focusable = box.querySelector<HTMLElement>('input, textarea, select') || box.querySelector<HTMLElement>(`.${W}-btn-primary, .${W}-dialog-actions button`);
    setTimeout(() => {
      focusable?.focus();
      focusable instanceof HTMLInputElement && focusable.select();
    });
  });
}

export async function prompt(title: string, opts: { value?: string; label?: string; placeholder?: string; ok?: string; cancel?: string; hint?: string } = {}) {
  const input = el('input', { class: `${W}-input`, type: 'text', value: opts.value || '', placeholder: opts.placeholder || '', 'aria-label': opts.label || title });
  const body = el('div', { class: `${W}-field` });
  opts.label && body.append(el('label', { class: `${W}-label` }, opts.label));
  body.append(input);
  opts.hint && body.append(el('p', { class: `${W}-hint` }, opts.hint));
  // Nothing typed: nothing to do, and the button says so.
  const onOpen = (root: HTMLElement) => {
    const ok = root.querySelector<HTMLButtonElement>(`.${W}-btn-primary`)!;
    const sync = () => (ok.disabled = !input.value.trim());
    input.addEventListener('input', sync);
    sync();
  };
  const result = await dialog({ title, body, buttons: [{ label: opts.cancel || 'Cancel', value: '' }, { label: opts.ok || 'OK', value: 'ok', primary: true }], onOpen });
  const value = input.value.trim();
  return result === 'ok' && value ? value : null;
}

export async function confirm(title: string, message: string, ok = 'OK', danger = false) {
  return (await dialog({ title, body: el('p', {}, message), buttons: [{ label: 'Cancel', value: '' }, { label: ok, value: 'ok', primary: !danger, danger }] })) === 'ok';
}

/* ---------------- menus ---------------- */
export interface MenuItem {
  label: string;
  icon?: UiIconName;
  hint?: string;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  heading?: boolean;
  run?: () => void;
}

let openMenu: (() => void) | null = null;

export type MenuAnchor = HTMLElement | { left: number; right: number; top: number; bottom: number };

/** A popup menu under (or beside) `anchor`. */
export function menu(anchor: MenuAnchor, items: MenuItem[], opts: { align?: 'left' | 'right'; onClose?: () => void } = {}) {
  ensureWorkspaceStyles();
  openMenu?.();
  const box = el('div', { class: `${W}-menu`, role: 'menu', 'data-file-tree-context-menu-root': 'true' });
  const anchorEl = anchor instanceof HTMLElement ? anchor : null;
  items.forEach((item) => {
    if (item.separator) return box.append(el('div', { class: `${W}-menu-sep`, role: 'separator' }));
    if (item.heading) return box.append(el('div', { class: `${W}-menu-head` }, item.label));
    const btn = el('button', { type: 'button', role: 'menuitem', class: `${W}-menu-item${item.danger ? ` ${W}-danger` : ''}`, disabled: item.disabled });
    btn.append(el('span', { class: `${W}-menu-check` }, item.checked ? icon('check') : ''));
    item.icon && btn.append(icon(item.icon));
    btn.append(el('span', { class: `${W}-menu-label` }, item.label));
    item.hint && btn.append(el('span', { class: `${W}-menu-hint` }, item.hint));
    btn.addEventListener('click', () => {
      close();
      item.run?.();
    });
    box.append(btn);
  });
  document.body.append(box);
  const r = anchorEl ? anchorEl.getBoundingClientRect() : (anchor as { left: number; right: number; top: number; bottom: number });
  const w = box.offsetWidth;
  const left = opts.align === 'right' ? r.right - w : r.left;
  box.style.left = `${Math.max(8, Math.min(left, innerWidth - w - 8))}px`;
  const below = r.bottom + 4;
  // Below the button, or above it when only that side has room; else the larger side, scrolling.
  const roomBelow = innerHeight - 8 - below;
  const roomAbove = r.top - 12;
  const up = box.offsetHeight > roomBelow && roomAbove > roomBelow;
  box.style.maxHeight = `${Math.max(120, up ? roomAbove : roomBelow)}px`;
  box.style.top = `${up ? Math.max(8, r.top - box.offsetHeight - 4) : below}px`;
  const onDown = (e: MouseEvent) => !box.contains(e.target as Node) && !(anchorEl && anchorEl.contains(e.target as Node)) && close();
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const btns = Array.from(box.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
      const at = btns.indexOf(document.activeElement as HTMLButtonElement);
      btns[(at + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length]?.focus();
    }
  };
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('mousedown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    box.remove();
    anchorEl?.removeAttribute('aria-expanded');
    openMenu = null;
    opts.onClose?.();
  }
  setTimeout(() => {
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
  });
  anchorEl?.setAttribute('aria-expanded', 'true');
  openMenu = close;
  return close;
}

/* ---------------- toasts ---------------- */
type ToastOptions = { action?: string; onAction?: () => void; kind?: 'info' | 'error'; ms?: number };

export function toast(message: string, opts: ToastOptions = {}): void {
  openToast(message, opts);
}

/** A toast that can be taken away early (a "working…" message): returns its remover. */
export function openToast(message: string, opts: ToastOptions = {}): () => void {
  ensureWorkspaceStyles();
  let host = document.querySelector<HTMLElement>(`.${W}-toasts`);
  if (!host) {
    host = el('div', { class: `${W}-toasts`, role: 'status', 'aria-live': 'polite' });
    document.body.append(host);
  }
  host.dataset.place = pref('toastPlace');
  const t = el('div', { class: `${W}-toast${opts.kind === 'error' ? ` ${W}-toast-error` : ''}` }, el('span', {}, message));
  if (opts.action) {
    const b = el('button', { type: 'button', class: `${W}-toast-action` }, opts.action);
    b.addEventListener('click', () => {
      t.remove();
      opts.onAction?.();
    });
    t.append(b);
  }
  host.append(t);
  const pace = { short: 0.6, normal: 1, long: 2.5 }[pref('toastTime')];
  setTimeout(() => t.remove(), (opts.ms ?? (opts.kind === 'error' ? 7000 : 3500)) * pace);
  return () => t.remove();
}
