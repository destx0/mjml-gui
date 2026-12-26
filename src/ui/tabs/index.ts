/** A panel's tabs: put in the order you want, some hidden, those with no room in the 3-dot menu. */
import { uiIcon } from '../../icons';
import { mountComponent } from '../kit';
import { ensureUiStyles } from '../styles';
import TabsMenu from './TabsMenu.svelte';
import { dragOrder } from './dragOrder';
import { type TabBarId, type TabInfo, inOrder, moveTab, showTab, tabStore } from './tabOrder';

export type { TabBarId } from './tabOrder';
export interface TabSource {
  tabs: () => TabInfo[];
  active: () => string;
  go: (id: string) => void;
}
const sources = new Map<TabBarId, TabSource>();
/** The bar's own list, for its menu; until the returned function is called. */
export function provideTabs(bar: TabBarId, source: TabSource): () => void {
  sources.set(bar, source);
  return () => void (sources.get(bar) === source && sources.delete(bar));
}

let close: (() => void) | undefined;
/** Its menu; again: closed. */
export function openTabsMenu(bar: TabBarId, anchor: Element): void {
  const source = sources.get(bar);
  const again = close && anchor.getAttribute('aria-expanded') === 'true';
  close?.();
  if (!source || again) return;
  anchor.setAttribute('aria-expanded', 'true');
  const menu = mountComponent(TabsMenu, { bar, tabs: source.tabs(), active: source.active(), go: source.go, anchor: anchor.getBoundingClientRect(), onclose: () => close?.() });
  close = () => {
    close = undefined;
    anchor.setAttribute('aria-expanded', 'false');
    menu.destroy();
  };
}
/** The menu of the bar on screen (the command). */
export const tabsButton = (bar: TabBarId): HTMLElement | null => Array.from(document.querySelectorAll<HTMLElement>(`[data-tabs-of="${bar}"]`)).find((b) => b.getClientRects().length > 0) ?? null;

export const hideTab = (bar: TabBarId, id: string): void => {
  const store = tabStore(bar);
  store.set(showTab(store.get(), id, false));
};

export function tabsDots(bar: TabBarId): HTMLButtonElement {
  ensureUiStyles();
  const dots = document.createElement('button');
  dots.type = 'button';
  dots.className = 'mj-tabs-dots';
  dots.title = 'Show, hide and reorder these tabs';
  dots.dataset.tabsOf = bar;
  dots.setAttribute('aria-label', dots.title);
  dots.setAttribute('aria-haspopup', 'menu');
  dots.setAttribute('aria-expanded', 'false');
  dots.innerHTML = uiIcon('more');
  // The press that closes an open menu must not open it again.
  dots.addEventListener('pointerdown', (e) => e.stopPropagation());
  dots.addEventListener('click', () => openTabsMenu(bar, dots));
  return dots;
}

/**
 * Order and visibility for a bar of plain buttons (each with its id as
 * `data-st`). The open one always shows. `room`: how wide the buttons may be;
 * without it they all fit. Returns what draws them again.
 */
export function arrangeTabs(bar: TabBarId, host: HTMLElement, source: TabSource, room?: () => number): { paint: () => void; destroy: () => void } {
  const store = tabStore(bar);
  const all = () => Array.from(host.querySelectorAll<HTMLElement>(':scope > [data-st]'));
  const paint = () => {
    const saved = store.get();
    const buttons = all();
    const order = inOrder(saved, buttons.map((b) => b.dataset.st!)).map((id) => buttons.find((b) => b.dataset.st === id)!);
    // What else is in the bar stays after them.
    if (order.some((b, i) => b !== buttons[i])) {
      const rest = buttons[buttons.length - 1].nextSibling;
      order.forEach((b) => host.insertBefore(b, rest));
    }
    const active = source.active();
    const off = (b: HTMLElement, on: boolean) => b.toggleAttribute('data-off', on);
    order.forEach((b) => off(b, saved.hidden.includes(b.dataset.st!) && b.dataset.st !== active));
    const max = room?.() ?? 0;
    if (max <= 0) return;
    // From the end, those there is no room for.
    for (let i = order.length - 1; i >= 0 && host.scrollWidth > max; i--) if (order[i].dataset.st !== active) off(order[i], true);
  };
  const stops = [
    provideTabs(bar, source),
    store.subscribe(paint),
    dragOrder(host, {
      axis: 'x',
      move: (id, index) => void store.set(moveTab(store.get(), all().map((x) => x.dataset.st!), id, index)),
    }),
  ];
  paint();
  return { paint, destroy: () => stops.forEach((stop) => stop()) };
}
