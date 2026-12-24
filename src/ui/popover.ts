/**
 * Popover menu positioned under an anchor element or at a viewport point.
 * Leaf UI primitive so panels, canvasDesk, and token pickers don't cycle.
 */
import { UiIconName, uiIcon } from '../icons';
import { leave } from './feel';

/** A small popover menu under `anchor`; closes on outside click, Esc or pick. */
export type PopoverItem =
  | {
      label: string;
      icon?: UiIconName;
      /** A color dot in place of the icon. */
      swatch?: string;
      checked?: boolean;
      key?: string;
      mono?: boolean;
      run: () => void;
    }
  | { heading: string }
  | 'sep';

/** A menu under `anchor`, or at a point (a right-click). */
export function popoverMenu(anchor: HTMLElement | { x: number; y: number } | undefined, items: PopoverItem[]) {
  document.querySelector('.mjml-menu')?.remove();
  const menu = document.createElement('div');
  menu.className = 'mjml-menu';
  menu.setAttribute('role', 'menu');
  items.forEach((item) => {
    if (item === 'sep') return menu.appendChild(document.createElement('hr'));
    if ('heading' in item) {
      const head = document.createElement('div');
      head.className = 'mjml-menu-heading';
      head.textContent = item.heading;
      return menu.appendChild(head);
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', item.checked === undefined ? 'menuitem' : 'menuitemcheckbox');
    item.checked !== undefined && b.setAttribute('aria-checked', String(item.checked));
    b.innerHTML = `${item.icon ? uiIcon(item.icon) : item.swatch ? '<i class="mjml-menu-swatch"></i>' : ''}<span></span>${item.checked ? `<span class="mjml-menu-check">${uiIcon('check')}</span>` : item.key ? `<span class="mjml-menu-key">${item.key}</span>` : ''}`;
    (b.querySelector('span') as HTMLElement).textContent = item.label;
    item.swatch && ((b.querySelector('.mjml-menu-swatch') as HTMLElement).style.background = item.swatch);
    item.mono && b.classList.add('mjml-menu-mono');
    b.addEventListener('click', () => {
      close();
      item.run();
    });
    menu.appendChild(b);
  });
  document.body.appendChild(menu);
  const w = menu.offsetWidth;
  if (anchor && !(anchor instanceof HTMLElement)) {
    const hgt = menu.offsetHeight;
    menu.style.top = `${Math.max(8, Math.min(anchor.y, innerHeight - hgt - 8))}px`;
    menu.style.left = `${Math.max(8, Math.min(anchor.x, innerWidth - w - 8))}px`;
  } else {
    const rect = anchor?.getBoundingClientRect();
    const below = (rect?.bottom ?? 44) + 6;
    const over = (rect?.top ?? 0) - 6;
    // Where it fits: above what opened it when the page ends below.
    const up = menu.offsetHeight > innerHeight - below - 8 && over > innerHeight - below;
    const room = up ? over - 8 : innerHeight - below - 8;
    menu.style.top = `${up ? Math.max(8, over - menu.offsetHeight) : below}px`;
    menu.style.setProperty('--mj-origin', up ? 'bottom right' : 'top right');
    up && menu.style.setProperty('--mj-from', '4px');
    menu.style.maxHeight = `${Math.max(120, room)}px`;
    menu.style.left = `${Math.max(8, Math.min((rect?.right ?? w) - w, innerWidth - w - 8))}px`;
  }
  const el = anchor instanceof HTMLElement ? anchor : undefined;
  const onDown = (e: Event) => !menu.contains(e.target as Node) && !el?.contains(e.target as Node) && close();
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), close());
  function close() {
    leave(menu, {}, 80);
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
  }
  setTimeout(() => {
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
  });
  (menu.querySelector('button') as HTMLElement | null)?.focus();
  return close;
}
