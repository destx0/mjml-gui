/**
 * Search in the Design panel: type a property ("radius", "letter spacing",
 * "padding-top", "hover"), or what people call it ("round", "bg"), and only
 * its fields stay, from every section, folded ones too. They keep their place;
 * Enter goes to the one that fits best. CSS properties without a field of
 * their own get one under "More CSS".
 */
import { cssWords } from '../core/cssWords';
import { type Fields, type Match, match, says } from '../core/fuzzy';
import type { Binding } from './binding';
import { CSS_PROPS } from '../mah/cssProps';
import { uiIcon } from '../icons';
import { CLS, type Field, colorField, h, escapeHtml, textField } from './fields';
import { rowOf, section } from './sections';

/** Other names for the settings that aren't CSS. */
const WORDS: Record<string, string> = {
  href: 'url address link to destination web page',
  height: 'min-height',
  'stack-at': 'breakpoint mobile responsive',
  'stack-on': 'stack under beside side by side columns mobile tablet desktop responsive layout',
  'full-at': 'mobile responsive full width',
  'stack-reverse': 'reverse order mobile responsive image first on top swap',
  'mobile-cols': 'grid columns mobile phone responsive',
  'dark-src': 'dark mode logo picture image swap',
  'outlook-width': 'outlook rounded corners square variable button width',
  'hide-on': 'hide visibility mobile desktop responsive',
  'mah:show-when': 'show when condition if velocity hide visible personalise dynamic logic',
  'mah:defaults': 'default preset new',
  'phone-text': 'mobile font size minimum 16px',
  'link-underline': 'text-decoration link',
  'link-hover': 'link color rollover',
  'link-color': 'link colour',
  id: 'anchor id',
  alt: 'alternative text accessibility description screen reader',
  src: 'image picture photo file url source cid',
};

const norm = (s: string) => s.toLowerCase().replace(/colour/g, 'color').replace(/centre/g, 'center').replace(/[-_:]+/g, ' ').replace(/\s+/g, ' ').trim();
export const searchWords = (query: string) => norm(query).split(' ').filter(Boolean);
/** Every word starts a word of `text` ("text al" finds "text align"); `loose`: or is a slip away from one ("pading"). */
export const matchesWords = (text: string, words: string[], loose = false) => {
  const t = ` ${norm(text)}`;
  return words.every((w) => t.includes(` ${w}`) || (loose && says([w], t, true)));
};

const hidden = (attr: string) => {
  const name = attr.replace(/^style:/, '');
  return `${name} ${CSS_PROPS[name]?.words || ''} ${cssWords(name)} ${WORDS[attr] || WORDS[name] || ''}`;
};

/** What a search looks in for a row: its label, its section, and everything else it is about. */
function rowFields(row: Element, section: string): Fields {
  const title = row.querySelector(`.${CLS}-row-lab`)?.textContent || '';
  const out: string[] = [row.getAttribute('title') || ''];
  row.querySelectorAll('[aria-label], [title], [placeholder]').forEach((n) => out.push(n.getAttribute('aria-label') || '', n.getAttribute('title') || ''));
  row.querySelectorAll(`.${CLS}-toggle-lab, .${CLS}-btn, option, .mah-chip`).forEach((n) => out.push(n.textContent || ''));
  row.querySelectorAll('[data-attr]').forEach((n) => out.push(hidden(n.getAttribute('data-attr') || '')));
  return { title: norm(title), category: norm(section), keywords: norm(out.join(' ')) };
}

/** A CSS property as a search sees it. */
export const propFields = (name: string): Fields => ({ title: norm(name), keywords: norm(hidden(`style:${name}`)) });

/** How forgiving: words start words; are inside one; have letters missing or slipped. Each only when the one before finds nothing. */
type Reach = 0 | 1 | 2;
export const findIn = (f: Fields, words: string[], reach: Reach): Match | null => {
  const m = match(words, f, reach < 2);
  return m && (m.far ?? 0) <= reach ? m : null;
};

export interface PanelSearch {
  el: HTMLElement;
  /** Filter what's in `scroller` (after a render or an update). */
  apply(scroller: HTMLElement | null, binding: Binding | null): void;
  /** Values changed: refresh the fields search added. */
  update(): void;
  focus(): void;
  /** What is searched for. */
  query(): string;
  /** Everything shows again. */
  clear(): void;
}

export function createPanelSearch(onChange: () => void): PanelSearch {
  const el = h('div', { class: 'mjf-search' });
  const box = h('label', { class: `${CLS}-input` });
  const input = h('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search properties', spellcheck: 'false' });
  box.append(h('span', { class: `${CLS}-lab ${CLS}-lab-static` }, uiIcon('search')), input);
  el.appendChild(box);
  let scroller: HTMLElement | null = null;
  let extra: { el: HTMLElement; key: string; fields: Field[] } | null = null;
  const none = h('div', { class: 'mjf-empty-search' });

  const clear = (root: HTMLElement) => {
    root.removeAttribute('data-finding');
    root.querySelectorAll('[data-miss], [data-hit]').forEach((n) => ['data-miss', 'data-hit', 'data-best'].forEach((a) => n.removeAttribute(a)));
    extra?.el.remove();
    extra = null;
    none.remove();
  };

  /** Fields for the CSS properties that match and have none in the panel. */
  const paintExtra = (root: HTMLElement, words: string[], query: string, binding: Binding | null, reach: Reach) => {
    const has = new Set(Array.from(root.querySelectorAll('[data-attr^="style:"]')).filter((n) => !extra?.el.contains(n)).map((n) => n.getAttribute('data-attr')!.slice(6)));
    const typed = query.trim().toLowerCase();
    const names = !binding
      ? []
      : Object.keys(CSS_PROPS)
          .flatMap((p) => {
            const m = has.has(p) ? null : findIn(propFields(p), words, reach);
            return m ? [{ p, score: m.score }] : [];
          })
          .sort((a, b) => b.score - a.score || a.p.length - b.p.length)
          .slice(0, 8)
          .map(({ p }) => p);
    // A property we don't list, typed in full.
    if (binding && !names.length && !has.has(typed) && /^-?[a-z]+(-[a-z]+)+$/.test(typed)) names.push(typed);
    const key = names.join();
    if (extra && extra.key === key && extra.el.parentElement === root) return names.length;
    extra?.el.remove();
    extra = null;
    if (!names.length) return 0;
    const { el: sec, content } = section('More CSS');
    const fields: Field[] = [];
    names.forEach((p) => {
      const spec = CSS_PROPS[p] || {};
      const f = spec.color ? colorField(binding!, { attr: `style:${p}`, title: p, placeholder: 'None' }) : textField(binding!, { attr: `style:${p}`, sizes: true, title: p, placeholder: 'None', mono: true });
      if (spec.values && !spec.color) {
        const id = `mjf-css-${p}`;
        f.el.querySelector('input')?.setAttribute('list', id);
        f.el.appendChild(h('datalist', { id }, spec.values.map((v) => `<option value="${escapeHtml(v)}"></option>`).join('')));
      }
      const row = rowOf(p, fields, f);
      row.classList.add(`${CLS}-row-css`);
      row.firstElementChild!.classList.add(`${CLS}-mono`);
      row.setAttribute('data-hit', '');
      content.appendChild(row);
    });
    sec.setAttribute('data-hit', '');
    root.appendChild(sec);
    extra = { el: sec, key, fields };
    return names.length;
  };

  const apply = (root: HTMLElement | null, binding: Binding | null, reach: Reach = 0): void => {
    scroller = root;
    if (!root) return;
    const words = searchWords(input.value);
    if (!words.length) return clear(root);
    root.setAttribute('data-finding', '');
    const mark = (n: Element, hit: boolean) => (n.toggleAttribute('data-hit', hit), n.toggleAttribute('data-miss', !hit));
    const own = (n: Element) => !!extra?.el.contains(n);
    let hits = 0;
    let top: { row: Element; score: number } | null = null;
    const sections = Array.from(root.querySelectorAll(`.${CLS}-sec`)).filter((s) => !own(s));
    // Innermost first: a section shows when something in it does.
    sections.reverse().forEach((sec) => {
      const title = sec.querySelector(`.${CLS}-sec-title`)?.textContent || '';
      const rows = Array.from(sec.querySelectorAll(`.${CLS}-row`)).filter((r) => r.closest(`.${CLS}-sec`) === sec && !r.parentElement?.closest(`.${CLS}-row`));
      let any = false;
      rows.forEach((r) => {
        const m = findIn(rowFields(r, title), words, reach);
        mark(r, !!m);
        r.removeAttribute('data-best');
        if (!m) return;
        any = true;
        // Sections come last first: of two alike, the upper one.
        if (!top || m.score >= top.score) top = { row: r, score: m.score };
      });
      // Sections drawn another way (checks, client preview): all or nothing.
      if (!rows.length) any = matchesWords(sec.textContent || '', words, reach > 0);
      any = any || !!sec.querySelector(`.${CLS}-sec[data-hit]`);
      mark(sec, any);
      if (any) hits++;
    });
    (top as { row: Element } | null)?.row.setAttribute('data-best', '');
    hits += paintExtra(root, words, input.value, binding, reach);
    if (!hits && reach < 2) return apply(root, binding, (reach + 1) as Reach);
    if (hits) none.remove();
    else {
      none.textContent = `Nothing here is called “${input.value.trim()}”`;
      root.appendChild(none);
    }
  };

  const reset = () => {
    input.value = '';
    onChange();
  };
  input.addEventListener('input', onChange);
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      if (!input.value) return input.blur();
      reset();
    } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      const field = (row: string) =>
        Array.from(scroller?.querySelectorAll<HTMLElement>(`.${CLS}-row${row} :is(input:not([type=color]):not([tabindex="-1"]), select, textarea, button)`) || []).find((f) => f.offsetParent !== null);
      (field('[data-best]') ?? field('[data-hit]'))?.focus();
    }
  });

  return {
    el,
    apply,
    update: () => extra?.fields.forEach((f) => f.update()),
    focus: () => (input.focus(), input.select()),
    query: () => input.value.trim(),
    clear: () => void (input.value && reset()),
  };
}

export const PANEL_SEARCH_CSS = `
[data-finding] [data-miss] { display: none !important; }
[data-finding] .${CLS}-sec-collapsible[data-hit] > .${CLS}-sec-body { display: grid; }
[data-finding] .${CLS}-sec-collapsible[data-hit] > .${CLS}-sec-head > .${CLS}-sec-chev { rotate: none; }
[data-finding] .${CLS}-row[data-hit] > .${CLS}-row-lab { color: var(--mj-fg); }
`;
