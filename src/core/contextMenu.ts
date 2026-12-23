/**
 * What a right-click offers: any element may say what can be done with it
 * (`setContext`, or `{@attach context(…)}` in Svelte), and features that draw
 * in frames or by class name add a source for the whole page (`provideMenu`).
 * A leaf module (no feature imports); src/contextMenu listens and opens it.
 */
import type { UiIconName } from '../icons';

export interface MenuItem {
  label: string;
  icon?: UiIconName;
  /** An icon of its own (an inbox's mark), instead of `icon`. */
  iconHtml?: string;
  /** A color dot in place of the icon. */
  swatch?: string;
  hint?: string;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  separator?: boolean;
  heading?: boolean;
  /** Opens these beside it instead of running. */
  items?: MenuItem[] | (() => MenuItem[]);
  run?: () => unknown;
}

export const SEP: MenuItem = { label: '', separator: true };

/** Where it was asked for. */
export interface MenuAt {
  /** What is under the pointer, also inside a frame or a shadow root. */
  target: Element;
  /** From the target outwards, in its own document. */
  path: Element[];
  /** The frame the target is in; null in the page itself. */
  frame: HTMLIFrameElement | null;
  /** Asked with the Menu key or Shift+F10: about what has the focus. */
  keyboard: boolean;
  /** On screen, in the page's coordinates. */
  x: number;
  y: number;
}

export type MenuSource = (at: MenuAt) => MenuItem[] | null | undefined | false;

const sources = new WeakMap<Element, MenuSource>();

/** What a right-click on `el` offers; its inside too, unless something there has its own. */
export function setContext(el: Element, source: MenuSource): () => void {
  sources.set(el, source);
  return () => void (sources.get(el) === source && sources.delete(el));
}

/** The same, as a Svelte attachment: `<div {@attach context(() => [...])}>`. */
export const context = (source: MenuSource) => (el: Element) => setContext(el, source);

/** What the innermost element that has something to offer says. */
export function contextOf(at: MenuAt): MenuItem[] {
  for (const el of at.path) {
    const items = sources.get(el)?.(at);
    if (items && items.length) return items;
  }
  return [];
}

const global: { priority: number; source: MenuSource }[] = [];

/** A source for everything; the highest `priority` that answers wins, with nothing to say (null, an empty list) the next is asked. */
export function provideMenu(source: MenuSource, priority = 0): () => void {
  const entry = { priority, source };
  global.push(entry);
  global.sort((a, b) => b.priority - a.priority);
  return () => {
    const i = global.indexOf(entry);
    if (i >= 0) global.splice(i, 1);
  };
}

export function providedMenu(at: MenuAt): MenuItem[] {
  for (const { source } of global) {
    const items = source(at);
    if (items && items.length) return items;
  }
  return [];
}

/** A place to open a menu at, as `menu()` takes it. */
export const pointOf = (x: number, y: number) => ({ left: x, right: x, top: y, bottom: y });

/** For a card or row with a ⋯ menu: the same menu at the pointer. */
export const sameMenu = (open: (anchor: ReturnType<typeof pointOf>) => unknown) => (e: MouseEvent) => {
  e.preventDefault();
  // From the keyboard there is no pointer: under what has the focus.
  const r = (e.target as Element).getBoundingClientRect();
  open(e.button === 2 || e.clientX || e.clientY ? pointOf(e.clientX, e.clientY) : pointOf(r.left + 12, r.bottom));
};

/** Without separators at the ends, or two in a row. */
export function tidy(items: (MenuItem | null | undefined | false)[]): MenuItem[] {
  const out: MenuItem[] = [];
  items.forEach((i) => {
    if (!i || (i.separator && (!out.length || out[out.length - 1].separator))) return;
    out.push(i);
  });
  while (out.length && out[out.length - 1].separator) out.pop();
  return out;
}
