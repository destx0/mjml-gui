/**
 * Messages, in a corner of the app. Several lie on top of each other, the
 * newest in front; pointing at them (or going there with Tab) spreads them
 * out, and their time waits meanwhile. Each has a ✕, and Clear all is there
 * for more than one.
 */
import { uiIcon, type UiIconName } from '../../icons';
import { el } from '../../core/dom';
import { pref } from '../../settings/preferences';
import { leave } from '../../ui/feel';
import { ensureWorkspaceStyles } from './styles';

const W = 'mjws';

export type ToastOptions = {
  action?: string;
  onAction?: () => void;
  /** `done`: something was finished (a tick); `busy`: it is being done. */
  kind?: 'info' | 'done' | 'busy' | 'error';
  ms?: number;
  /** It went away and its action was not taken. */
  onGone?: () => void;
};
const ICONS: Record<NonNullable<ToastOptions['kind']>, UiIconName> = { info: 'info', done: 'check', busy: 'spinner', error: 'alert' };
/** Seen behind the first one, while they lie on each other. */
const BEHIND = 2;
/** More than these at once: the oldest goes. */
const MOST = 8;
const GAP = 8;

interface Toast {
  el: HTMLElement;
  close: () => void;
  /** Away without its action. */
  dismiss: () => void;
  hold: () => void;
  go: () => void;
}
interface Stack {
  host: HTMLElement;
  clear: HTMLButtonElement;
  /** Newest first. */
  all: Toast[];
  open: boolean;
}
let stack: Stack | null = null;

function layout(s: Stack) {
  const { host, clear, all } = s;
  const down = host.dataset.place === 'top' ? 1 : -1;
  const front = all[0]?.el.scrollHeight || 0;
  host.toggleAttribute('data-open', s.open);
  let y = 0;
  all.forEach(({ el: t }, i) => {
    const behind = !s.open && i > 0;
    t.toggleAttribute('data-behind', behind);
    // Under the first one none has buttons to reach; those further back aren't seen at all.
    t.inert = behind;
    t.style.zIndex = String(MOST - i);
    // As tall as the first, however much it says.
    t.style.height = behind ? `${front}px` : '';
    t.style.translate = `0 ${down * (behind ? Math.min(i, BEHIND) * 7 : y)}px`;
    t.style.scale = behind ? String(1 - Math.min(i, BEHIND) * 0.05) : '';
    t.style.opacity = behind && i > BEHIND ? '0' : '';
    y += t.scrollHeight + GAP;
  });
  clear.hidden = !s.open || all.length < 2;
  clear.style.translate = `0 ${down * y}px`;
  // Between them, and beside Clear all, the pointer is still on the messages.
  host.style.height = s.open ? `${y + (clear.hidden ? 0 : 30)}px` : `${front}px`;
}

function stackOf(): Stack {
  if (stack?.host.isConnected) return stack;
  const host = el('div', { class: `${W}-toasts`, role: 'status', 'aria-live': 'polite' });
  const clear = el('button', { type: 'button', class: `${W}-toasts-clear`, hidden: '' }, 'Clear all');
  host.append(clear);
  document.body.append(host);
  const s: Stack = { host, clear, all: [], open: false };
  const spread = (open: boolean) => {
    if (s.open !== open) {
      s.open = open;
      layout(s);
    }
    s.all.forEach((t) => (open ? t.hold() : t.go()));
  };
  // Being read, or about to be pressed: they stay.
  const away = () => setTimeout(() => host.matches(':hover') || host.contains(document.activeElement) || spread(false));
  host.addEventListener('pointerenter', () => spread(true));
  host.addEventListener('focusin', () => spread(true));
  // A finger is off the screen again right away: a tap elsewhere puts them together.
  host.addEventListener('pointerleave', (e) => e.pointerType !== 'touch' && away());
  host.addEventListener('focusout', away);
  document.addEventListener('pointerdown', (e) => s.open && !host.contains(e.target as Node) && away());
  clear.addEventListener('click', () => {
    s.all.slice().forEach((t) => t.dismiss());
    spread(false);
  });
  return (stack = s);
}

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
  const s = stackOf();
  s.host.dataset.place = pref('toastPlace');
  const kind = opts.kind ?? 'info';
  const ico = el('span', { class: `${W}-ico` });
  ico.innerHTML = uiIcon(ICONS[kind]);
  const t = el('div', { class: `${W}-toast ${W}-toast-${kind}${kind === 'done' ? ' mj-done' : ''}` }, ico, el('span', { class: `${W}-toast-text` }, message));
  const pace = { short: 0.6, normal: 1, long: 2.5 }[pref('toastTime')];
  let left = (opts.ms ?? (kind === 'error' ? 7000 : 3500)) * pace;

  let timer: ReturnType<typeof setTimeout>;
  let since = 0;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    const at = s.all.indexOf(self);
    const focused = t.contains(document.activeElement);
    s.all.splice(at, 1);
    leave(t, { transform: s.host.dataset.place === 'top' ? 'translateY(-6px)' : `translateX(${s.host.dataset.place === 'left' ? -16 : 16}px)` }, 140);
    // With the keyboard: on to the next one.
    if (focused) (s.all[at] ?? s.all[at - 1])?.el.querySelector<HTMLElement>(`.${W}-toast-x`)?.focus();
    if (!s.all.length) s.open = false;
    layout(s);
  };
  const dismiss = () => {
    if (closed) return;
    close();
    opts.onGone?.();
  };
  const self: Toast = {
    el: t,
    close,
    dismiss,
    hold: () => {
      clearTimeout(timer);
      since && (left -= Date.now() - since);
      since = 0;
    },
    go: () => {
      if (closed || since) return;
      since = Date.now();
      timer = setTimeout(dismiss, left);
    },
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
  const x = el('button', { type: 'button', class: `${W}-toast-x`, title: 'Dismiss', 'aria-label': 'Dismiss' });
  x.innerHTML = uiIcon('close');
  x.addEventListener('click', dismiss);
  t.append(x);

  s.host.append(t);
  s.all.unshift(self);
  s.all.slice(MOST).forEach((old) => old.dismiss());
  layout(s);
  if (!s.open) self.go();
  return close;
}
