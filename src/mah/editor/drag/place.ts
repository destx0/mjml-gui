/**
 * Putting blocks somewhere: under each other in a box or column, as
 * columns next to a block, as items of a list or rows of a table. Each place
 * takes them the way it needs them (a list makes items of texts).
 */
import type { Component, Editor } from 'grapesjs';
import { px } from '../../lower';
import { losesBlocks } from '../boardGuard';
import { T } from '../convert';
import { besideFromHere } from '../rowLayout';
import { getMahState } from '../state';
import { fitInto, hugIcons, shareWidths, simplify } from './fit';
import { Item, attrOf, attrsOf, contentOf, holdsBlocks, imageWidth, isComponent, isDirective, isIcon, isTextual, itemsIn, kids, kindOf, plainOf } from './kinds';

/** What is dropped, and what's known about the canvas before the drop. */
export interface Load {
  editor: Editor;
  /** Fresh items for one try: the dragged components, copies of them, or new definitions. */
  items: Item[];
  /** Room for content inside a component, px. */
  widthOf: (c: Component) => number;
  /** How wide a picture is by itself, when known. */
  naturalOf?: (c: Component) => number | undefined;
}

export type Side = 'left' | 'right';

export const emailWidth = (editor: Editor) => px(getMahState(editor)?.body?.find((a) => a.name === 'width')?.value) ?? 600;

export const textDef = (tag: string, content: string, attrs: { name: string; value: string | null }[] = []) => ({ type: T.text, tagName: tag, mahTag: tag, mahAttrs: attrs, content });
export const colDef = (width = '') => ({ type: T.col, tagName: 'td', mahTag: 'col', mahAttrs: width ? [{ name: 'width', value: width }] : [] });
export const rowDef = (attrs: Record<string, string | null> = { gap: '16px' }) => ({
  type: T.row,
  tagName: 'table',
  mahTag: 'row',
  mahAttrs: Object.entries(attrs).map(([name, value]) => ({ name, value })),
});

/** Put one item at a position; returns the component. */
export function put(parent: Component, item: Item, at = parent.components().length): Component {
  if (isComponent(item) && item.collection) {
    item.move(parent, { at });
    return item;
  }
  const added = parent.components().add(item as any, { at }) as unknown as Component | Component[];
  return Array.isArray(added) ? added[0] : added;
}

/** An item whose content went into something else. */
export const used = (item: Item) => isComponent(item) && item.collection && item.remove();

/** Definitions are copied: adding one changes it. */
export const copyOf = (item: Item): Item => (isComponent(item) ? item.clone() : JSON.parse(JSON.stringify(item)));

/** Attributes worth keeping when a text changes its tag. */
const textLook = (item: Item) => attrsOf(item).filter((a) => a.name === 'class' || a.name === 'style' || a.name === 'align');

const cellsOf = (table: Component): number => {
  let count = 0;
  table.onAll((c) => {
    if (kindOf(c) === 'tr') count = Math.max(count, kids(c).length);
  });
  return count || 1;
};

/** The table a row or cell is in, or the table itself. */
export function tableOf(c: Component): Component | undefined {
  let p: Component | undefined = c;
  while (p && kindOf(p) !== 'table') p = p.parent();
  return p;
}

const isRowHolder = (c: Component) => ['table', 'other'].includes(kindOf(c)) && !!tableOf(c) && /^(table|tbody|thead|tfoot)$/.test(String(c.get('mahTag')));

/** Next to the variants of a component, side by side: it would not be kept. */
const refuses = (parent: Component): boolean => {
  const editor = (parent as unknown as { em?: { getEditor?: () => Editor } }).em?.getEditor?.();
  return !!editor && losesBlocks(editor, parent);
};

/** Can these go directly in `parent`? */
export function accepts(parent: Component, items: Item[]): boolean {
  const kind = kindOf(parent);
  if (parent.get('mahFrozen') || refuses(parent)) return false;
  if (items.some((i) => isComponent(i) && (i === parent || holds(i, parent)))) return false;
  // A condition or loop goes along with what's in it.
  const blocks = items.filter((i) => !isDirective(i));
  if (kind === 'list') return !!blocks.length && blocks.every((i) => isTextual(i) || kindOf(i) === 'list');
  if (isRowHolder(parent)) return !!blocks.length && blocks.every((i) => kindOf(i) === 'tr' || (isTextual(i) && kindOf(i) !== 'item'));
  if (kind === 'row') return items.every((i) => kindOf(i) !== 'tr');
  return holdsBlocks(parent);
}

const holds = (outer: Component, inner: Component) => {
  for (let p: Component | undefined = inner; p; p = p.parent()) if (p === outer) return true;
  return false;
};

/** The items as `parent` takes them. What they were made from is taken away. */
export function asPartsOf(parent: Component, items: Item[]): Item[] {
  const kind = kindOf(parent);
  if (kind === 'list') {
    return items.flatMap((i): Item[] => {
      if (kindOf(i) === 'item' || isDirective(i)) return [i];
      if (kindOf(i) === 'list') return itemsIn(i).slice();
      return [textDef('li', contentOf(i))];
    });
  }
  if (isRowHolder(parent)) {
    const count = cellsOf(tableOf(parent)!);
    return items.map((i) =>
      kindOf(i) === 'tr' || isDirective(i) ? i : { type: T.el, tagName: 'tr', mahTag: 'tr', mahAttrs: [], components: Array.from({ length: count }, (_, k) => textDef('td', k ? '&nbsp;' : contentOf(i))) },
    );
  }
  return items.flatMap((i): Item[] => {
    const own = kindOf(i);
    if (own === 'item') return [textDef('p', contentOf(i), textLook(i))];
    if (own === 'col') return itemsIn(i).slice();
    if (own === 'tr') return [textDef('p', itemsIn(i).map(plainOf).filter(Boolean).join(' · '))];
    return [i];
  });
}

/** Where the dragged components were; tidied once they're somewhere else. */
export function origins(items: Item[]): Component[] {
  const out = new Set<Component>();
  items.forEach((i) => isComponent(i) && i.parent() && out.add(i.parent()!));
  return Array.from(out);
}

/** Run a change that takes `items` from where they are, then tidy up there. */
export function moving<R>(load: Load, change: () => R): R {
  const from = origins(load.items);
  const result = change();
  from.forEach((c) => c.collection && simplify(c));
  return result;
}

/** Between the blocks of a box, column, list or table. */
export function placeIn(load: Load, parent: Component, at: number): Component[] {
  const { items } = load;
  if (kindOf(parent) === 'row') return placeColumns(load, parent, at);
  const room = load.widthOf(parent);
  const first = items.find(isComponent) as Component | undefined;
  const was = first?.parent() ? load.widthOf(first.parent()!) : undefined;
  return moving(load, () => {
    // Follows the block that is there now, whatever is taken from before it.
    const next = parent.components().at(at) as Component | undefined;
    const dragged = new Set(items);
    let anchor = next;
    while (anchor && dragged.has(anchor)) anchor = parent.components().at(anchor.index() + 1) as Component | undefined;
    const placed = asPartsOf(parent, items).map((i) => put(parent, i, anchor ? anchor.index() : parent.components().length));
    items.forEach((i) => !placed.includes(i as Component) && used(i));
    placed.forEach((c) => fitInto(c, room, was, load.naturalOf?.(c)));
    return placed;
  });
}

/** A new picture in a line of icons: as big as the one before it. */
function likeTheOthers(row: Component, items: Item[]): Item[] {
  const icons = kids(row).map((c) => (kids(c).length === 1 ? kids(c)[0] : undefined));
  const like = icons[icons.length - 1];
  if (!like || !icons.every((i) => i && isIcon(i))) return items;
  const size = attrsOf(like).filter((a) => a.name === 'width' || a.name === 'height');
  return items.map((i) => (isComponent(i) || kindOf(i) !== 'image' || (imageWidth(i) && attrOf(i, 'src')) ? i : { ...i, mahAttrs: [...attrsOf(i).filter((a) => a.name !== 'width' && a.name !== 'height'), ...size.map((a) => ({ ...a }))] }));
}

/** Columns between the columns of a row. */
export function placeColumns(load: Load, row: Component, at: number): Component[] {
  const { items } = load;
  const room = row.parent() ? load.widthOf(row.parent()!) : load.widthOf(row);
  return moving(load, () => {
    const anchor = () => {
      let c = row.components().at(at) as Component | undefined;
      while (c && items.includes(c)) c = row.components().at(c.index() + 1) as Component | undefined;
      return c;
    };
    const next = anchor();
    const spot = () => (next?.collection ? next.index() : row.components().length);
    // A whole column of this row (dragged itself, or by all that's in it) keeps its width.
    const own = kids(row).find((c) => kindOf(c) === 'col' && kids(c).length === items.length && kids(c).every((k) => items.includes(k)));
    if (own) {
      if (next !== own) put(row, own, spot());
      return [own];
    }
    const cols = items.filter((i) => kindOf(i) === 'col');
    const rest = items.filter((i) => kindOf(i) !== 'col');
    const foreign = rest.length > 0 || cols.some((c) => !isComponent(c) || c.parent() !== row);
    const mine = cols.map((c) => put(row, c, spot()));
    const sized = likeTheOthers(row, rest);
    if (rest.length) {
      const blocks = sized.filter((i) => !isDirective(i));
      const icon = blocks.length === 1 && isIcon(blocks[0]) ? `${imageWidth(blocks[0])}px` : '';
      const col = put(row, colDef(icon), spot());
      const parts = asPartsOf(col, sized).map((i) => put(col, i));
      sized.forEach((i) => !parts.includes(i as Component) && used(i));
      mine.push(col);
    }
    if (foreign) shareWidths(row, mine);
    fitInto(row, room);
    foreign && hugIcons(row);
    return mine;
  });
}

/** A block side by side with the target: a new column next to its own, or a row of two. */
export function placeBeside(load: Load, target: Component, side: Side): Component[] {
  const parent = target.parent()!;
  const { items } = load;
  if (kindOf(target) === 'col') return placeColumns(load, parent, target.index() + (side === 'right' ? 1 : 0));
  // Alone in its column: that column is the block.
  if (kindOf(parent) === 'col' && kids(parent).filter((k) => !items.includes(k)).length === 1 && kindOf(parent.parent()!) === 'row') {
    return placeColumns(load, parent.parent()!, parent.index() + (side === 'right' ? 1 : 0));
  }
  const room = load.widthOf(parent);
  // On a tablet or phone: beside each other from there down, and as they were on the wider ones, in the same order.
  const here = besideFromHere(load.editor);
  const first = items.find(isComponent);
  const was = here && first?.parent() === parent ? (first.index() < target.index() ? 'left' : 'right') : side;
  return moving(load, () => {
    const blocks = items.filter((i) => !isDirective(i));
    const icon = isIcon(target) || (blocks.length === 1 && isIcon(blocks[0]));
    const row = put(parent, rowDef(here ? { gap: '16px', valign: 'middle', ...Object.fromEntries(Object.entries(here).filter(([, v]) => v !== '')), ...(was === side ? {} : { dir: 'rtl' }) } : icon ? { gap: '16px', valign: 'middle', 'no-stack': null } : { gap: '16px' }), target.index());
    if (target.get('mahBlank')) row.set('mahBlank', true);
    const own = put(row, colDef(isIcon(target) ? `${imageWidth(target)}px` : ''));
    put(own, target);
    const cols = placeColumns({ ...load, items }, row, was === 'left' ? 0 : 1);
    shareWidths(row);
    here || fitInto(row, room);
    return cols;
  });
}

/** Can the block stand next to others in columns? */
export const canBeside = (target: Component, items: Item[]): boolean =>
  !!target.parent() &&
  !['line', 'item', 'tr', 'cell', 'row'].includes(kindOf(target)) &&
  !items.every(isDirective) &&
  !items.some((i) => !isDirective(i) && ['line', 'tr', 'item'].includes(kindOf(i))) &&
  (kindOf(target) === 'col' || holdsBlocks(target.parent()!)) &&
  !refuses(target.parent()!);
