/**
 * What the Design panel is laid out with: categories (the rail's), sections
 * that fold, and rows of a name and its fields. What was folded stays folded,
 * from block to block and from day to day.
 */
import { createPrefStore } from '../core/storage';
import { uiIcon } from '../icons';
import { categoryOf } from './categories';
import { CLS, type Field, escapeHtml, h } from './fields';

export interface Section {
  el: HTMLElement;
  content: HTMLElement;
}

/* ---------- folds ---------- */

/** Sections by `category/title`: open or not, where that isn't how they start. */
const folds = createPrefStore<{ open: Record<string, boolean> }>('mahmail.design.folds', () => ({ open: {} }), (raw, base) => ({ open: raw.open && typeof raw.open === 'object' ? raw.open : base.open }));

const FOLDS = `.${CLS}-sec-collapsible`;
const keyOf = (sec: HTMLElement) => sec.dataset.fold || '';

/** Fold or unfold; `keep`: next time too. */
export function setFold(sec: HTMLElement, open: boolean, keep = true): void {
  sec.toggleAttribute('data-open', open);
  sec.firstElementChild?.setAttribute('aria-expanded', String(open));
  const key = keyOf(sec);
  if (keep && key) folds.set({ open: { ...folds.get().open, [key]: open } });
}

/** Unfolds everything around something, so it can be seen. */
export function unfoldAround(node: Element): void {
  for (let sec = node.closest<HTMLElement>(FOLDS); sec; sec = sec.parentElement?.closest<HTMLElement>(FOLDS) ?? null) sec.hasAttribute('data-open') || setFold(sec, true, false);
}

/** Only this one open; all of them again where it already is the only one. */
export function soloFold(sec: HTMLElement): void {
  const all = Array.from(sec.closest(`.${CLS}-scroll`)?.querySelectorAll<HTMLElement>(FOLDS) || [sec]);
  // What it is in, and what is in it, is part of it.
  const others = all.filter((s) => s !== sec && !s.contains(sec) && !sec.contains(s));
  const alone = sec.hasAttribute('data-open') && others.every((s) => !s.hasAttribute('data-open'));
  others.forEach((s) => setFold(s, alone));
  setFold(sec, true);
}

/** Something is about to be shown: sent from it, the panel unfolds what it is in (and ends a search that hides it). */
export const evReveal = 'mjf-reveal';
export const reveal = (node: Element) => node.dispatchEvent(new CustomEvent(evReveal, { bubbles: true }));

/* ---------- sections ---------- */

export function section(title: string): Section {
  const el = h('section', { class: `${CLS}-sec` });
  el.appendChild(h('div', { class: `${CLS}-sec-head` }, `<span class="${CLS}-sec-title">${escapeHtml(title)}</span>`));
  const content = h('div', { class: `${CLS}-sec-body` });
  el.appendChild(content);
  return { el, content };
}

/** Makes a section fold by its head. `key`: what it is remembered by; `open`: how it starts. */
export function collapsible({ el }: { el: HTMLElement }, { key = '', open = true }: { key?: string; open?: boolean } = {}): void {
  el.classList.add(`${CLS}-sec-collapsible`);
  if (key) el.dataset.fold = key;
  const head = el.firstElementChild as HTMLElement;
  head.setAttribute('role', 'button');
  head.tabIndex = 0;
  head.prepend(h('span', { class: `${CLS}-chev ${CLS}-sec-chev`, 'aria-hidden': 'true' }, uiIcon('chevron')));
  setFold(el, (key ? folds.get().open[key] : undefined) ?? open, false);
  head.addEventListener('click', (ev) => {
    if (ev.ctrlKey || ev.metaKey) return soloFold(el);
    setFold(el, !el.hasAttribute('data-open'));
    // Seen to open: only by hand, never while the panel is filled for another block.
    const body = head.nextElementSibling;
    body?.classList.add('mj-unfold');
    body?.addEventListener('animationend', (e) => e.target === body && body.classList.remove('mj-unfold'), { once: true });
  });
  head.addEventListener('keydown', (ev) => {
    if (ev.target !== head || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    ev.ctrlKey || ev.metaKey ? soloFold(el) : setFold(el, !el.hasAttribute('data-open'));
  });
}

/** One category's sections, for the rail to go to. */
export function categoryEl(id: string): HTMLElement {
  return h('div', { class: `${CLS}-cat-sec`, id: `mjf-cat-${id}`, 'data-cat': id, role: 'group', 'aria-label': categoryOf(id)?.label });
}

/* ---------- rows ---------- */

const resets = new WeakMap<Element, () => void>();
/** Takes away what a row sets, if it can. */
export const resetOf = (row: Element | null | undefined): (() => void) | undefined => (row ? resets.get(row) : undefined);

/** A name and its fields side by side. The name drags the number, and puts it back. */
export function rowOf(label: string, fields: Field[], ...items: (Field | HTMLElement)[]): HTMLElement {
  const row = h('div', { class: `${CLS}-row` });
  const lab = row.appendChild(h('div', { class: `${CLS}-row-lab` }));
  if (label) lab.appendChild(h('span', { class: `${CLS}-row-name` }, escapeHtml(label)));
  // What its fields are for: they don't say it themselves (ui/tooltip.ts).
  const about = items.map((item) => (item instanceof HTMLElement ? item : item.el).querySelector('input, select, textarea, [role="radiogroup"], [role="group"]')?.getAttribute('aria-label') || '');
  const help = about.filter((text, i) => / /.test(text) && text.toLowerCase() !== label.toLowerCase() && about.indexOf(text) === i);
  if (help.length) lab.title = help.join('\n');
  const own = items.filter((item): item is Field => !(item instanceof HTMLElement));
  const [scrub, ...others] = own.flatMap((item) => item.scrubBy || []);
  if (scrub && !others.length && label) {
    lab.classList.add(`${CLS}-row-drag`);
    scrub(lab);
  }
  const back = own.flatMap((item) => item.reset || []);
  if (back.length && label) {
    const reset = () => back.forEach((run) => run());
    resets.set(row, reset);
    lab.tabIndex = -1;
    const mark = (ev: Event) => (ev.target as Element).closest(`.${CLS}-devs`);
    lab.addEventListener('click', (ev) => mark(ev) || lab.focus({ preventScroll: true }));
    lab.addEventListener('dblclick', (ev) => mark(ev) || reset());
    lab.addEventListener('keydown', (ev) => {
      if (ev.target !== lab || (ev.key !== 'Backspace' && ev.key !== 'Delete')) return;
      // The key would delete the block.
      ev.preventDefault();
      ev.stopPropagation();
      reset();
    });
  }
  const holder = items.length > 1 ? h('div', { class: `${CLS}-row2` }) : row;
  items.forEach((item) => {
    const field = item instanceof HTMLElement ? undefined : item;
    field && fields.push(field);
    holder.appendChild(field ? field.el : (item as HTMLElement));
  });
  holder !== row && row.appendChild(holder);
  return row;
}
