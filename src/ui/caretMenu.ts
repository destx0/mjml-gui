/**
 * A suggestion list at the text caret (the `/` block menu, `$` variables):
 * typing keeps going into the text, the list filters as you type, and the
 * caller forwards ↑ ↓ Enter Esc. Leaf UI primitive.
 */
import { UiIconName, uiIcon } from '../icons';

export interface CaretItem {
  label: string;
  /** Extra words the filter matches (not shown). */
  keywords?: string;
  hint?: string;
  icon?: UiIconName;
  mono?: boolean;
  group?: string;
  run: () => void;
}

export interface CaretMenu {
  /** Show the items matching `query` (none: the menu closes itself). */
  filter(query: string): void;
  /** ↑ ↓ Enter Tab Esc: handled → true (the caller prevents the default). */
  key(e: KeyboardEvent): boolean;
  close(): void;
  readonly open: boolean;
}

const CSS = `
.mah-caret-menu {
  position: fixed; z-index: 1001; width: 248px; max-height: 300px; overflow: auto; padding: 4px; box-sizing: border-box;
  background: var(--mj-bg-1, #2d353b); color: var(--mj-fg, #d3c6aa); border-radius: 8px;
  box-shadow: 0 8px 28px rgba(0,0,0,.38), 0 0 0 1px var(--mj-line, rgba(255,255,255,.08));
  font: 12px/1.3 var(--mj-font, system-ui, sans-serif);
}
.mah-caret-group { padding: 6px 8px 2px; font-size: 10px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--mj-fg-3, #859289); }
.mah-caret-item { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 8px; border: 0; border-radius: 5px; background: none; color: inherit; text-align: left; font: inherit; cursor: pointer; }
.mah-caret-item svg { width: 15px; height: 15px; flex: none; color: var(--mj-fg-3, #859289); }
.mah-caret-item[aria-selected="true"] { background: var(--mj-accent-soft, rgba(167,192,128,.18)); }
.mah-caret-item .mono { font-family: var(--mj-mono, ui-monospace, monospace); }
.mah-caret-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mah-caret-hint { color: var(--mj-fg-3, #859289); font-size: 10.5px; flex: none; }
.mah-caret-empty { padding: 8px; color: var(--mj-fg-3, #859289); }
`;

export function caretMenu(at: { x: number; y: number }, items: CaretItem[], opts: { onClose?: () => void; empty?: string } = {}): CaretMenu {
  if (!document.head.querySelector('style[data-mah-caret]')) {
    const style = document.createElement('style');
    style.setAttribute('data-mah-caret', '');
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  document.querySelector('.mah-caret-menu')?.remove();
  const el = document.createElement('div');
  el.className = 'mah-caret-menu';
  el.setAttribute('role', 'listbox');
  document.body.appendChild(el);
  let shown: CaretItem[] = [];
  let active = 0;
  let open = true;

  const place = () => {
    const h = el.offsetHeight;
    const w = el.offsetWidth;
    const below = at.y + 6;
    el.style.top = `${below + h > innerHeight - 8 ? Math.max(8, at.y - h - 24) : below}px`;
    el.style.left = `${Math.max(8, Math.min(at.x, innerWidth - w - 8))}px`;
  };

  const paint = () => {
    el.innerHTML = '';
    if (!shown.length) {
      const empty = document.createElement('div');
      empty.className = 'mah-caret-empty';
      empty.textContent = opts.empty || 'No matches';
      el.appendChild(empty);
    }
    let group: string | undefined;
    shown.forEach((item, i) => {
      if (item.group && item.group !== group) {
        group = item.group;
        const g = document.createElement('div');
        g.className = 'mah-caret-group';
        g.textContent = group;
        el.appendChild(g);
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mah-caret-item';
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', String(i === active));
      b.innerHTML = `${item.icon ? uiIcon(item.icon) : ''}<span class="mah-caret-label${item.mono ? ' mono' : ''}"></span>${item.hint ? '<span class="mah-caret-hint"></span>' : ''}`;
      (b.querySelector('.mah-caret-label') as HTMLElement).textContent = item.label;
      item.hint && ((b.querySelector('.mah-caret-hint') as HTMLElement).textContent = item.hint);
      // Keep the caret in the text.
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => pick(i));
      el.appendChild(b);
    });
    place();
    (el.querySelector('[aria-selected="true"]') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
  };

  const close = () => {
    if (!open) return;
    open = false;
    el.remove();
    document.removeEventListener('pointerdown', outside, true);
    opts.onClose?.();
  };
  const pick = (i: number) => {
    const item = shown[i];
    close();
    item?.run();
  };
  const outside = (e: Event) => !el.contains(e.target as Node) && close();
  setTimeout(() => open && document.addEventListener('pointerdown', outside, true));

  const api: CaretMenu = {
    filter(query: string) {
      const q = query.trim().toLowerCase();
      shown = q ? items.filter((it) => `${it.label} ${it.keywords || ''} ${it.group || ''}`.toLowerCase().includes(q)) : items.slice();
      active = 0;
      paint();
    },
    key(e: KeyboardEvent) {
      if (!open) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!shown.length) return true;
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
        paint();
        return true;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        if (!shown.length) return false;
        pick(active);
        return true;
      }
      if (e.key === 'Escape') {
        close();
        return true;
      }
      return false;
    },
    close,
    get open() {
      return open;
    },
  };
  api.filter('');
  return api;
}
