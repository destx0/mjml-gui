/**
 * Problem list of the code view: every problem in the file (errors,
 * warnings, CSS, Compatibility, Velocity) in source order. Opens from the
 * status bar's counts; a click (or ↑/↓) selects the problem in the code and
 * keeps the list open so you can step through them; Enter goes to the code.
 * Ignorable ones offer "Ignore line" / "Ignore file" (an ignore comment).
 */
import { uiIcon } from '../icons';
import type { Problem } from './errorLens';

export interface ProblemsListOptions {
  problems: () => Problem[];
  reveal: (p: Problem) => void;
  /** Add an ignore comment; leave out where ignoring isn't offered. */
  ignore?: (p: Problem, scope: 'line' | 'file') => void;
  /** Called with a repaint function; returns the unsubscribe. */
  subscribe?: (repaint: () => void) => () => void;
  /** Focus the code editor (Enter / Escape). */
  focusCode?: () => void;
}

const P = 'mjml-probs';
let closeOpen: (() => void) | null = null;

export const PROBLEMS_CSS = `
.${P} { position: fixed; z-index: 1001; width: 400px; max-width: calc(100vw - 16px); max-height: min(460px, 70vh); display: flex; flex-direction: column;
  border-radius: 10px; background: var(--mj-bg, #232429); color: var(--mj-fg); font: 12px/17px var(--mj-font, sans-serif);
  box-shadow: 0 0 0 1px var(--mj-line-2, rgba(255,255,255,.1)), 0 12px 32px rgba(0,0,0,.35); }
.${P}-top { display: flex; align-items: center; gap: 8px; padding: 10px 12px 8px; }
.${P}-title { font-weight: 600; flex: 1; }
.${P}-count { color: var(--mj-fg-3); font-size: 12px; font-variant-numeric: tabular-nums; }
.${P}-step { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 5px;
  background: none; color: var(--mj-fg-2); cursor: pointer; }
.${P}-step:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${P}-step svg { width: 14px; height: 14px; }
.${P}-step--up svg { transform: rotate(180deg); }
.${P}-list { overflow: auto; padding: 0 6px 6px; outline: none; }
.${P}-empty { padding: 4px 6px 8px; color: var(--mj-fg-3); }
.${P}-row { display: grid; grid-template-columns: 10px 1fr auto; align-items: start; gap: 9px; padding: 5px 6px; border-radius: 5px; cursor: pointer; color: var(--mj-fg-2); }
.${P}-row:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${P}-row.is-active { background: var(--mj-bg-3, var(--mj-hover)); color: var(--mj-fg); }
.${P}-row::before { content: ''; width: 7px; height: 7px; margin-top: 5px; border-radius: 50%; background: var(--mj-danger, #e67e80); }
.${P}-row--warning::before { background: var(--mj-warn, #dbbc7f); border-radius: 1px; transform: rotate(45deg) scale(.85); }
.${P}-row--info::before { background: var(--mj-fg-3); }
.${P}-msg { overflow-wrap: anywhere; }
.${P}-meta { display: block; color: var(--mj-fg-3); font-size: 12px; font-variant-numeric: tabular-nums; }
.${P}-acts { display: flex; gap: 2px; visibility: hidden; }
.${P}-row:hover .${P}-acts, .${P}-row.is-active .${P}-acts, .${P}-acts:focus-within { visibility: visible; }
.${P}-ign { height: 20px; padding: 0 6px; border: 0; border-radius: 4px; background: none; color: var(--mj-fg-3); font: 500 12px var(--mj-font, sans-serif); cursor: pointer; white-space: nowrap; }
.${P}-ign:hover { background: var(--mj-bg, #232429); color: var(--mj-fg); }
.${P}-step:focus-visible, .${P}-ign:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: 1px; }
`;

export function ensureProblemStyles() {
  if (typeof document === 'undefined' || document.head.querySelector('style[data-mjml-probs]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjml-probs', '');
  style.textContent = PROBLEMS_CSS;
  document.head.appendChild(style);
}

const h = (tag: string, cls: string, text?: string) => {
  const n = document.createElement(tag);
  n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Whether the list is open (one at a time). */
export const isProblemsListOpen = () => !!closeOpen;
export const closeProblemsList = () => closeOpen?.();

export function openProblemsList(anchor: HTMLElement, opts: ProblemsListOptions): () => void {
  closeOpen?.();
  ensureProblemStyles();
  const pop = h('div', P);
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Problems');

  const top = h('div', `${P}-top`);
  const count = h('span', `${P}-count`);
  const step = (dir: 1 | -1) => {
    const b = h('button', `${P}-step ${P}-step--${dir < 0 ? 'up' : 'down'}`) as HTMLButtonElement;
    b.type = 'button';
    b.innerHTML = uiIcon('chevron');
    b.title = dir < 0 ? 'Previous problem (↑)' : 'Next problem (↓)';
    b.setAttribute('aria-label', b.title);
    b.addEventListener('click', () => move(dir));
    return b;
  };
  top.append(h('span', `${P}-title`, 'Problems'), count, step(-1), step(1));

  const list = h('div', `${P}-list`);
  list.setAttribute('role', 'listbox');
  list.tabIndex = 0;
  pop.append(top, list);

  let items: Problem[] = [];
  let active = -1;
  const key = (p: Problem) => `${p.line}:${p.column}:${p.source}:${p.message}`;

  const paint = () => {
    const prevKey = items[active] ? key(items[active]) : '';
    items = opts.problems();
    active = prevKey ? items.findIndex((p) => key(p) === prevKey) : -1;
    const of = (s: Problem['severity']) => items.filter((p) => p.severity === s).length;
    count.textContent = [plural(of('error'), 'error'), plural(of('warning'), 'warning'), of('info') ? plural(of('info'), 'note') : ''].filter(Boolean).join(' · ');
    list.textContent = '';
    if (!items.length) {
      list.appendChild(h('div', `${P}-empty`, 'No problems in this file.'));
      return;
    }
    items.forEach((p, i) => {
      const row = h('div', `${P}-row ${P}-row--${p.severity}${i === active ? ' is-active' : ''}`);
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(i === active));
      const body = h('div', `${P}-msg`, p.message);
      body.appendChild(h('span', `${P}-meta`, [`Line ${p.line}`, p.source, p.rule && p.rule !== p.source ? p.rule : ''].filter(Boolean).join(' · ')));
      const acts = h('div', `${P}-acts`);
      if (p.rule && opts.ignore) {
        const ign = (scope: 'line' | 'file', label: string, title: string) => {
          const b = h('button', `${P}-ign`, label) as HTMLButtonElement;
          b.type = 'button';
          b.title = title;
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            opts.ignore!(p, scope);
          });
          return b;
        };
        acts.append(
          ign('line', 'Ignore line', `Add <!-- mah-ignore-next-line ${p.rule} --> above this line`),
          ign('file', 'Ignore file', `Add <!-- mah-ignore ${p.rule} --> to the file: ${p.rule} is never reported here`),
        );
      }
      row.append(body, acts);
      row.addEventListener('click', () => select(i));
      list.appendChild(row);
    });
  };

  const select = (i: number) => {
    if (!items.length) return;
    active = (i + items.length) % items.length;
    Array.from(list.children).forEach((row, n) => {
      row.classList.toggle('is-active', n === active);
      row.setAttribute('aria-selected', String(n === active));
      n === active && (row as HTMLElement).scrollIntoView?.({ block: 'nearest' });
    });
    opts.reveal(items[active]);
  };
  const move = (dir: 1 | -1) => select(active < 0 ? (dir > 0 ? 0 : items.length - 1) : active + dir);

  paint();
  document.body.appendChild(pop);
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth || 400;
  pop.style.left = `${Math.max(8, Math.min(r.right - w, globalThis.innerWidth - w - 8))}px`;
  if (r.top > globalThis.innerHeight / 2) pop.style.bottom = `${globalThis.innerHeight - r.top + 6}px`;
  else pop.style.top = `${r.bottom + 6}px`;
  list.focus();

  const off = opts.subscribe?.(paint);
  const onDown = (e: Event) => !pop.contains(e.target as Node) && !anchor.contains(e.target as Node) && close();
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      anchor.focus();
    } else if (pop.contains(document.activeElement) && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      move(e.key === 'ArrowDown' ? 1 : -1);
    } else if (pop.contains(document.activeElement) && e.key === 'Enter' && active >= 0 && !(e.target as HTMLElement).closest('button')) {
      e.preventDefault();
      close();
      opts.reveal(items[active]);
      opts.focusCode?.();
    }
  };
  setTimeout(() => document.addEventListener('mousedown', onDown, true));
  document.addEventListener('keydown', onKey, true);
  function close() {
    off?.();
    document.removeEventListener('mousedown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    pop.remove();
    closeOpen = null;
  }
  closeOpen = close;
  return close;
}
