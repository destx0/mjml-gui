/** Lists that open under a field: the stylesheet's classes, and the spacing tokens. */
import type { Editor } from 'grapesjs';
import { uiIcon } from '../../../icons';
import { CLS, type Field, escapeHtml, h } from '../../../inspector/fields';
import { searchClasses } from '../../../ui/classes/search';
import { type MahStyleClass, type StyleCategory, mahTokens, projectStyleClasses } from '../tokens';

const STYLE_ORDER: StyleCategory[] = ['Type', 'Buttons', 'Boxes', 'Utilities', 'Other'];

/** Class names the project stylesheet defines (simple `.name` selectors). */
export function projectClasses(editor: Editor): string[] {
  return projectStyleClasses(editor).map((c) => c.name);
}

/** Position a fixed popover near `anchor`, staying inside the viewport. */
function placePopover(pop: HTMLElement, anchor: HTMLElement, width: number): void {
  const r = anchor.getBoundingClientRect();
  const top = Math.min(Math.round(r.bottom + 4), Math.max(8, window.innerHeight - 280));
  const left = Math.max(8, Math.min(Math.round(r.right - width), window.innerWidth - width - 8));
  pop.style.top = `${top}px`;
  pop.style.left = `${left}px`;
}

/** Popover listing classes from `system.scss` grouped by kind, with visual previews. */
export function openStylePicker(
  editor: Editor,
  anchor: HTMLElement,
  getCurrent: () => string[],
  toggle: (name: string) => void,
): HTMLElement {
  document.querySelector('.mah-style-pop')?.remove();
  const doc = anchor.ownerDocument || document;
  const pop = h('div', { class: 'mah-style-pop', role: 'dialog', 'aria-label': 'Stylesheet classes' });
  const search = h('input', {
    type: 'text',
    class: 'mah-style-search',
    placeholder: 'Filter classes…',
    spellcheck: 'false',
    'aria-label': 'Filter stylesheet classes',
  }) as HTMLInputElement;
  const list = h('div', { class: 'mah-style-list' });
  pop.append(search, list);

  const classes = projectStyleClasses(editor);

  const close = () => {
    pop.remove();
    doc.removeEventListener('mousedown', outside, true);
    doc.removeEventListener('keydown', esc, true);
  };
  const outside = (ev: Event) => !pop.contains(ev.target as Node) && ev.target !== anchor && close();
  const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && close();

  const paint = () => {
    list.innerHTML = '';
    const active = new Set(getCurrent());
    const filtered = searchClasses(classes, search.value);

    if (!filtered.length) {
      list.appendChild(h('div', { class: 'mah-style-empty' }, classes.length ? 'No matching classes' : 'No classes in stylesheet'));
      return;
    }

    const byCat = new Map<StyleCategory, MahStyleClass[]>();
    filtered.forEach((c) => {
      const arr = byCat.get(c.category) || (byCat.set(c.category, []), byCat.get(c.category)!);
      arr.push(c);
    });

    STYLE_ORDER.forEach((cat) => {
      const items = byCat.get(cat);
      if (!items?.length) return;
      list.appendChild(h('div', { class: 'mah-style-group' }, escapeHtml(cat)));
      items.forEach((cls) => {
        const on = active.has(cls.name);
        const swatch = cls.background || cls.color;
        const btn = h(
          'button',
          {
            type: 'button',
            class: 'mah-style-item',
            'aria-pressed': String(on),
            title: Object.entries(cls.decls)
              .map(([k, v]) => `${k}: ${v}`)
              .join('; '),
          },
          `<span class="mah-style-check">${on ? '✓' : ''}</span>` +
            (swatch ? `<span class="mah-tok-sw" style="--sw:${escapeHtml(swatch)}"></span>` : '') +
            `<span class="mah-style-name">.${escapeHtml(cls.name)}</span>` +
            (cls.summary ? `<span class="mah-style-meta">${escapeHtml(cls.summary)}</span>` : ''),
        );
        btn.addEventListener('click', () => {
          toggle(cls.name);
          paint();
        });
        list.appendChild(btn);
      });
    });
  };

  search.addEventListener('input', paint);
  paint();
  placePopover(pop, anchor, 250);
  doc.body.appendChild(pop);
  doc.addEventListener('mousedown', outside, true);
  doc.addEventListener('keydown', esc, true);
  search.focus();
  return pop;
}

/** Popover listing spacing tokens from `tokens.scss`. */
export function openSpacingTokens(
  editor: Editor,
  anchor: HTMLElement,
  current: string,
  pick: (value: string) => void,
): HTMLElement {
  document.querySelector('.mah-space-pop')?.remove();
  const doc = anchor.ownerDocument || document;
  const pop = h('div', { class: `${CLS}-brand-pop mah-token-pop mah-space-pop`, role: 'dialog', 'aria-label': 'Spacing tokens' });
  const tokens = mahTokens(editor).spacing;
  const close = () => {
    pop.remove();
    doc.removeEventListener('mousedown', outside, true);
    doc.removeEventListener('keydown', esc, true);
  };
  const outside = (ev: Event) => !pop.contains(ev.target as Node) && ev.target !== anchor && close();
  const esc = (ev: KeyboardEvent) => ev.key === 'Escape' && close();

  const items = [{ name: '0', value: '0px' }, ...tokens];
  items.forEach((tok) => {
    const btn = h(
      'button',
      {
        type: 'button',
        class: 'mah-tok-item',
        title: `${tok.name}: ${tok.value}`,
        'aria-pressed': String(tok.value === current.trim()),
      },
      `<span class="mah-tok-name">${escapeHtml(tok.name)}</span><span class="mah-tok-val">${escapeHtml(tok.value)}</span>`,
    );
    btn.addEventListener('click', () => {
      pick(tok.value);
      close();
    });
    pop.appendChild(btn);
  });

  placePopover(pop, anchor, 190);
  doc.body.appendChild(pop);
  (pop.querySelector<HTMLElement>('[aria-pressed="true"]') || pop.querySelector('button'))?.focus();
  doc.addEventListener('mousedown', outside, true);
  doc.addEventListener('keydown', esc, true);
  return pop;
}

/** Attach a spacing token picker button next to a spacing field when `tokens.scss` has spacing tokens. */
export function withSpacingTokens(editor: Editor, field: Field, readCurrent: () => string, apply: (value: string) => void): Field {
  if (!mahTokens(editor).spacing.length) return field;
  const wrap = h('div', { class: 'mah-field-wrap' });
  const btn = h(
    'button',
    {
      type: 'button',
      class: `${CLS}-icon-btn mah-tok-btn`,
      title: 'Spacing tokens (tokens.scss)',
      'aria-label': 'Spacing tokens',
      'aria-haspopup': 'dialog',
    },
    uiIcon('ruler'),
  );
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    openSpacingTokens(editor, btn, readCurrent(), (val) => {
      apply(val);
      field.update();
    });
  });
  // Joined values have their tools beside them.
  const tools = field.el.querySelector(`:scope > .${CLS}-tools`);
  if (tools) {
    tools.append(btn);
    return field;
  }
  wrap.append(field.el, btn);
  return { ...field, el: wrap, update: () => field.update() };
}
