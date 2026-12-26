/**
 * Search in the Design panel: type a property ("radius", "letter spacing",
 * "padding-top", "hover") and only its fields stay, from every section,
 * folded ones too. CSS properties without a field of their own get one
 * under "More CSS".
 */
import { says } from '../core/fuzzy';
import type { Binding } from './binding';
import { CSS_PROPS } from '../mah/cssProps';
import { uiIcon } from '../icons';
import { CLS, DRAG_HINT, Field, colorField, escapeHtml, h, textField } from './fields';

/** Other names for the settings that aren't CSS. */
const WORDS: Record<string, string> = {
  href: 'url address',
  gap: 'gutter spacing between',
  valign: 'vertical align position',
  align: 'horizontal position',
  height: 'min-height tall size',
  width: 'size wide',
  'stack-at': 'breakpoint mobile responsive',
  'stack-on': 'stack under beside side by side columns mobile tablet desktop responsive layout',
  'full-at': 'mobile responsive full width',
  'hide-on': 'hide visibility mobile desktop responsive',
  'mah:show-when': 'show when condition if velocity hide personalise',
  'mah:defaults': 'default preset new',
  'phone-text': 'mobile font size minimum 16px',
  'link-underline': 'text-decoration link',
  'link-hover': 'link color rollover',
  'link-color': 'link colour',
  id: 'anchor id',
  alt: 'alternative text accessibility',
  src: 'image picture url',
};

const norm = (s: string) => s.toLowerCase().replace(/colour/g, 'color').replace(/centre/g, 'center').replace(/[-_:]+/g, ' ').replace(/\s+/g, ' ').trim();
export const searchWords = (query: string) => norm(query).split(' ').filter(Boolean);
/** Every word starts a word of `text` ("text al" finds "text align"); `loose`: or is a slip away from one ("pading"). */
export const matchesWords = (text: string, words: string[], loose = false) => {
  const t = ` ${norm(text)}`;
  return words.every((w) => t.includes(` ${w}`) || (loose && says([w], t, true)));
};

function wordsOf(row: Element): string {
  const out: string[] = [row.querySelector(`.${CLS}-row-lab`)?.textContent || '', row.getAttribute('title') || ''];
  row.querySelectorAll('[aria-label], [title], [placeholder]').forEach((n) => out.push(n.getAttribute('aria-label') || '', n.getAttribute('title') || ''));
  row.querySelectorAll(`.${CLS}-toggle-lab, .${CLS}-btn, option, .mah-chip`).forEach((n) => out.push(n.textContent || ''));
  row.querySelectorAll('[data-attr]').forEach((n) => {
    const raw = n.getAttribute('data-attr') || '';
    const name = raw.replace(/^style:/, '');
    out.push(name, CSS_PROPS[name]?.words || '', WORDS[raw] || WORDS[name] || '');
  });
  // What can be done with a number says nothing about which it is.
  return out.join(' ').split(DRAG_HINT).join(' ');
}

export interface PanelSearch {
  el: HTMLElement;
  /** Filter what's in `scroller` (after a render or an update). */
  apply(scroller: HTMLElement | null, binding: Binding | null): void;
  /** Values changed: refresh the fields search added. */
  update(): void;
  focus(): void;
}

export function createPanelSearch(onChange: () => void): PanelSearch {
  const el = h('div', { class: `mjf-search ${CLS}-find` });
  const box = h('label', { class: `${CLS}-input` });
  const input = h('input', { type: 'search', placeholder: 'Search any property', 'aria-label': 'Search properties', spellcheck: 'false' });
  box.append(h('span', { class: `${CLS}-lab ${CLS}-lab-static` }, uiIcon('search')), input);
  el.appendChild(box);
  let scroller: HTMLElement | null = null;
  let extra: { el: HTMLElement; key: string; fields: Field[] } | null = null;
  const none = h('div', { class: 'mjf-empty-search' });

  const clear = (root: HTMLElement) => {
    root.removeAttribute('data-finding');
    root.querySelectorAll('[data-miss], [data-hit]').forEach((n) => (n.removeAttribute('data-miss'), n.removeAttribute('data-hit')));
    extra?.el.remove();
    extra = null;
    none.remove();
  };

  /** Fields for the CSS properties that match and have none in the panel. */
  const paintExtra = (root: HTMLElement, words: string[], query: string, binding: Binding | null, loose: boolean) => {
    const has = new Set(Array.from(root.querySelectorAll('[data-attr^="style:"]')).filter((n) => !extra?.el.contains(n)).map((n) => n.getAttribute('data-attr')!.slice(6)));
    const typed = query.trim().toLowerCase();
    const names = !binding
      ? []
      : Object.keys(CSS_PROPS)
          .filter((p) => !has.has(p) && matchesWords(`${p} ${CSS_PROPS[p].words || ''}`, words, loose))
          .sort((a, b) => Number(!norm(a).startsWith(words[0])) - Number(!norm(b).startsWith(words[0])) || a.length - b.length)
          .slice(0, 8);
    // A property we don't list, typed in full.
    if (binding && !names.length && !has.has(typed) && /^-?[a-z]+(-[a-z]+)+$/.test(typed)) names.push(typed);
    const key = names.join();
    if (extra && extra.key === key && extra.el.parentElement === root) return names.length;
    extra?.el.remove();
    extra = null;
    if (!names.length) return 0;
    const sec = h('section', { class: `${CLS}-sec`, 'data-hit': '' }, `<div class="${CLS}-sec-head"><span class="${CLS}-sec-title">${uiIcon('code')}More CSS</span></div>`);
    const body = h('div', { class: `${CLS}-sec-body` });
    const fields = names.map((p) => {
      const spec = CSS_PROPS[p] || {};
      const f = spec.color ? colorField(binding!, { attr: `style:${p}`, title: p, placeholder: 'None' }) : textField(binding!, { attr: `style:${p}`, title: p, placeholder: 'None', mono: true });
      if (spec.values && !spec.color) {
        const id = `mjf-css-${p}`;
        f.el.querySelector('input')?.setAttribute('list', id);
        f.el.appendChild(h('datalist', { id }, spec.values.map((v) => `<option value="${escapeHtml(v)}"></option>`).join('')));
      }
      const row = h('div', { class: `${CLS}-row ${CLS}-row-css`, 'data-hit': '' });
      row.append(h('div', { class: `${CLS}-row-lab ${CLS}-mono`, title: p }, escapeHtml(p)), f.el);
      body.appendChild(row);
      return f;
    });
    sec.appendChild(body);
    root.appendChild(sec);
    extra = { el: sec, key, fields };
    return names.length;
  };

  const apply = (root: HTMLElement | null, binding: Binding | null, loose = false): void => {
    scroller = root;
    if (!root) return;
    const words = searchWords(input.value);
    if (!words.length) return clear(root);
    root.setAttribute('data-finding', '');
    const mark = (n: Element, hit: boolean) => (n.toggleAttribute('data-hit', hit), n.toggleAttribute('data-miss', !hit));
    const own = (n: Element) => !!extra?.el.contains(n);
    let hits = 0;
    const sections = Array.from(root.querySelectorAll(`.${CLS}-sec`)).filter((s) => !own(s));
    // Innermost first: a section shows when something in it does.
    sections.reverse().forEach((sec) => {
      const title = sec.querySelector(`.${CLS}-sec-title`)?.textContent || '';
      const rows = Array.from(sec.querySelectorAll(`.${CLS}-row`)).filter((r) => r.closest(`.${CLS}-sec`) === sec && !r.parentElement?.closest(`.${CLS}-row`));
      let any = false;
      rows.forEach((r) => {
        const hit = matchesWords(`${title} ${wordsOf(r)}`, words, loose);
        mark(r, hit);
        any = any || hit;
      });
      // Sections drawn another way (checks, client preview): all or nothing.
      if (!rows.length) any = matchesWords(sec.textContent || '', words, loose);
      any = any || !!sec.querySelector(`.${CLS}-sec[data-hit]`);
      mark(sec, any);
      if (any) hits++;
    });
    hits += paintExtra(root, words, input.value, binding, loose);
    if (!hits && !loose) return apply(root, binding, true);
    if (hits) none.remove();
    else {
      none.textContent = `Nothing here is called “${input.value.trim()}”`;
      root.appendChild(none);
    }
  };

  input.addEventListener('input', onChange);
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      if (!input.value) return input.blur();
      input.value = '';
      onChange();
    } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      const field = Array.from(scroller?.querySelectorAll<HTMLElement>(`.${CLS}-row[data-hit] :is(input:not([type=color]):not([tabindex="-1"]), select, textarea, button)`) || []).find((f) => f.offsetParent !== null);
      field?.focus();
    }
  });

  return {
    el,
    apply,
    update: () => extra?.fields.forEach((f) => f.update()),
    focus: () => (input.focus(), input.select()),
  };
}

export const PANEL_SEARCH_CSS = `
.${CLS}-find { position: static; padding: 8px 12px; border-bottom: 1px solid var(--mj-line); }
[data-finding] [data-miss] { display: none !important; }
[data-finding] .${CLS}-sec-collapsible[data-hit] > .${CLS}-sec-body { display: grid; }
.${CLS}-row-css { grid-template-columns: minmax(64px, 40%) minmax(0, 1fr); }
`;
