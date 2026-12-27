/**
 * Small UI kit for the workspace: dialogs (prompt / confirm / custom), popup
 * menus and toasts — themed with the editor tokens.
 */
import { uiIcon, UiIconName } from '../../icons';
import { el, esc } from '../../core/dom';
import { pref } from '../../settings/preferences';
import { leave } from '../../ui/feel';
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
export function dialog(opts: { title: string; body?: Node | string; buttons: DialogButton[]; wide?: boolean; onOpen?: (root: HTMLElement) => void; /** Before a button closes it; false: it stays open. */ canClose?: (value: string) => boolean | Promise<boolean> }) {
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
    let asking = false;
    const close = async (value: string) => {
      if (value && opts.canClose) {
        if (asking) return;
        asking = true;
        const ok = await Promise.resolve(opts.canClose(value)).finally(() => (asking = false));
        if (!ok) return;
      }
      if (!back.isConnected) return;
      document.removeEventListener('keydown', onKey, true);
      leave(back, {});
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

export async function prompt(title: string, opts: { value?: string; label?: string; placeholder?: string; ok?: string; cancel?: string; hint?: string; /** Does it; a message why it can't stays under the field, with what was typed. */ submit?: (value: string) => string | undefined | Promise<string | undefined> } = {}) {
  const input = el('input', { class: `${W}-input`, type: 'text', value: opts.value || '', placeholder: opts.placeholder || '', 'aria-label': opts.label || title });
  const body = el('div', { class: `${W}-field` });
  opts.label && body.append(el('label', { class: `${W}-label` }, opts.label));
  body.append(input);
  opts.hint && body.append(el('p', { class: `${W}-hint` }, opts.hint));
  const problem = el('p', { class: `${W}-problem`, role: 'alert', id: `${W}-problem`, hidden: '' });
  opts.submit && body.append(problem);
  const say = (why = '') => {
    problem.textContent = why;
    problem.hidden = !why;
    input.toggleAttribute('data-bad', !!why);
    input.setAttribute('aria-invalid', String(!!why));
    why ? input.setAttribute('aria-describedby', problem.id) : input.removeAttribute('aria-describedby');
  };
  const canClose = async () => {
    const why = await opts.submit?.(input.value.trim());
    why && (say(why), input.focus());
    return !why;
  };
  // Nothing typed: nothing to do, and the button says so.
  const onOpen = (root: HTMLElement) => {
    const ok = root.querySelector<HTMLButtonElement>(`.${W}-btn-primary`)!;
    const sync = () => (ok.disabled = !input.value.trim());
    input.addEventListener('input', () => (sync(), say()));
    sync();
  };
  const result = await dialog({ title, body, buttons: [{ label: opts.cancel || 'Cancel', value: '' }, { label: opts.ok || 'OK', value: 'ok', primary: true }], onOpen, canClose: opts.submit ? canClose : undefined });
  const value = input.value.trim();
  return result === 'ok' && value ? value : null;
}

export async function confirm(title: string, message: string, ok = 'OK', danger = false) {
  return (await dialog({ title, body: el('p', {}, message), buttons: [{ label: 'Cancel', value: '' }, { label: ok, value: 'ok', primary: !danger, danger }] })) === 'ok';
}

/* ---------------- menus ---------------- */
export { menu } from './menu';
export type { MenuAnchor } from './menu';
export type { MenuItem } from '../../core/contextMenu';

/* ---------------- toasts ---------------- */
type ToastOptions = {
  action?: string;
  onAction?: () => void;
  /** `done`: something was finished (a tick); `busy`: it is being done. */
  kind?: 'info' | 'done' | 'busy' | 'error';
  ms?: number;
  /** It went away and its action was not taken. */
  onGone?: () => void;
};
const TOAST_ICONS: Record<NonNullable<ToastOptions['kind']>, UiIconName> = { info: 'info', done: 'check', busy: 'spinner', error: 'alert' };

export function toast(message: string, opts: ToastOptions = {}): void {
  openToast(message, opts);
}

/** Something was done that can be taken back for a few seconds; `gone` once it no longer can. */
export const undoToast = (message: string, undo: () => unknown, gone?: () => void) =>
  toast(message, {
    kind: 'done',
    action: 'Undo',
    ms: 8000,
    onGone: gone,
    onAction: () => void Promise.resolve(undo()).catch((err) => toast(`Couldn't undo: ${err?.message || err}`, { kind: 'error' })),
  });

/** A toast that can be taken away early (a "working…" message): returns its remover. */
export function openToast(message: string, opts: ToastOptions = {}): () => void {
  ensureWorkspaceStyles();
  let host = document.querySelector<HTMLElement>(`.${W}-toasts`);
  if (!host) {
    host = el('div', { class: `${W}-toasts`, role: 'status', 'aria-live': 'polite' });
    document.body.append(host);
  }
  host.dataset.place = pref('toastPlace');
  const kind = opts.kind ?? 'info';
  const t = el('div', { class: `${W}-toast ${W}-toast-${kind}${kind === 'done' ? ' mj-done' : ''}` }, icon(TOAST_ICONS[kind]), el('span', {}, message));
  const pace = { short: 0.6, normal: 1, long: 2.5 }[pref('toastTime')];
  let left = (opts.ms ?? (kind === 'error' ? 7000 : 3500)) * pace;

  let timer: ReturnType<typeof setTimeout>;
  let since = 0;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    leave(t, { transform: 'translateY(4px) scale(.98)' }, 140);
  };
  const run = () => {
    clearTimeout(timer);
    since = Date.now();
    timer = setTimeout(() => {
      close();
      opts.onGone?.();
    }, left);
  };
  if (opts.action) {
    const b = el('button', { type: 'button', class: `${W}-toast-action` }, opts.action);
    b.addEventListener('click', () => {
      close();
      opts.onAction?.();
    });
    const time = el('span', { class: `${W}-toast-time`, 'aria-hidden': 'true' });
    time.style.animationDuration = `${left}ms`;
    t.append(b, time);
  }
  // Being read, or about to be pressed: it stays.
  const held = () => t.matches(':hover') || t.contains(document.activeElement);
  const hold = () => {
    clearTimeout(timer);
    since && (left -= Date.now() - since);
    since = 0;
  };
  const go = () => closed || since || held() || run();
  t.addEventListener('pointerenter', hold);
  t.addEventListener('focusin', hold);
  t.addEventListener('pointerleave', () => setTimeout(go));
  t.addEventListener('focusout', () => setTimeout(go));
  host.append(t);
  run();
  return close;
}
