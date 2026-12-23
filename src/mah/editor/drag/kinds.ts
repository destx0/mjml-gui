/**
 * What the blocks of a .mah email are, for dragging: their kind, their
 * content, and where they sit. Works on components on the canvas and on the
 * definitions of new ones (a block from Elements, a picture from disk).
 */
import type { Component } from 'grapesjs';
import type { MahAttr } from '../../ast';
import { px } from '../../lower';
import { T } from '../convert';
import { directiveKind } from '../logic';

/** A component, or the definition of one that isn't in the email yet. */
export type Item = Component | Record<string, any>;

export type Kind =
  | 'heading'
  | 'text'
  | 'image'
  | 'button'
  | 'list'
  | 'item'
  | 'quote'
  | 'table'
  | 'tr'
  | 'cell'
  | 'section'
  | 'box'
  | 'row'
  | 'col'
  | 'grid'
  | 'menu'
  | 'social'
  | 'video'
  | 'use'
  | 'line'
  | 'other';

export const isComponent = (item: Item): item is Component => typeof (item as any)?.get === 'function';
export const prop = (item: Item, name: string): any => (isComponent(item) ? item.get(name) : item[name]);
export const tagOf = (item: Item): string => String(prop(item, 'mahTag') || '');
export const typeOf = (item: Item): string => String(prop(item, 'type') || '');
export const attrsOf = (item: Item): MahAttr[] => (prop(item, 'mahAttrs') as MahAttr[]) || [];
export const attrOf = (item: Item, name: string) => attrsOf(item).find((a) => a.name === name)?.value;
export const hasAttr = (item: Item, name: string) => attrsOf(item).some((a) => a.name === name);

const isFrozen = (c: Component) => !!c.get('mahFrozen');
const isBlank = (c: Component) => c.get('type') === 'textnode' && !String(c.get('content') ?? '').trim();
/** The blocks in a component, without what's drawn for it (a component's own chrome) and the space between them. */
export const kids = (c: Component): Component[] => c.components().models.filter((x: Component) => !isFrozen(x) && !isBlank(x));
export const itemsIn = (item: Item): Item[] => (isComponent(item) ? kids(item) : (item.components as Item[]) || []);

export function kindOf(item: Item): Kind {
  const type = typeOf(item);
  const tag = tagOf(item);
  if (type === T.directive || type === T.comment) return 'line';
  if (type === T.btn) return 'button';
  if (type === T.row) return 'row';
  if (type === T.col) return 'col';
  if (type === T.include) return 'use';
  if (type === T.prim) return tag as Kind;
  if (tag === 'blockquote') return 'quote';
  if (type === T.box) return tag === 'section' ? 'section' : 'box';
  if (tag === 'img') return 'image';
  if (tag === 'ul' || tag === 'ol') return 'list';
  if (tag === 'li') return 'item';
  if (tag === 'table') return 'table';
  if (tag === 'tr') return 'tr';
  if (tag === 'td' || tag === 'th') return 'cell';
  if (/^h[1-6]$/.test(tag)) return 'heading';
  if (type === T.text) return isSpacer(item) ? 'line' : 'text';
  if (tag === 'hr' || tag === 'raw') return 'line';
  return 'other';
}

/** The Spacer block: text in name only. */
export const isSpacer = (item: Item) => tagOf(item) === 'div' && !contentOf(item).replace(/&nbsp;|\s| /g, '');

/** What people call it. */
const NAMES: Partial<Record<Kind, string>> = {
  heading: 'Heading', text: 'Text', image: 'Picture', button: 'Button', list: 'List', item: 'List item', quote: 'Quote', table: 'Table', tr: 'Table row', section: 'Section', box: 'Box', row: 'Columns', col: 'Column',
  grid: 'Grid', menu: 'Menu', social: 'Social icons', video: 'Video',
};
export function nameOf(item: Item): string {
  const kind = kindOf(item);
  if (kind === 'use') return tagOf(item) === 'include' ? 'Component' : tagOf(item);
  if (tagOf(item) === 'hr') return 'Divider';
  return NAMES[kind] || (typeOf(item) === T.directive ? 'Velocity' : 'Block');
}

export const isDirective = (item: Item) => typeOf(item) === T.directive;
const directive = (item: Item | undefined) => (item && isDirective(item) ? directiveKind(String(prop(item, 'mahValue') || '')) : undefined);

/** A new `#if` or `#foreach` from Elements: its lines, with sample content between. */
export const isNewLogic = (items: Item[]) => items.length > 1 && !isComponent(items[0]) && ['if', 'foreach'].includes(directive(items[0])!) && directive(items[items.length - 1]) === 'end';

/** One block with its own condition or loop around it, and nothing else in there. */
export function conditional(items: Item[]): Item | undefined {
  const [opener, block, closer] = items;
  return items.length === 3 && isComponent(block) && !isDirective(block) && ['if', 'foreach'].includes(directive(opener)!) && directive(closer) === 'end' ? block : undefined;
}

/** Inner source of a text block. */
export function contentOf(item: Item): string {
  if (!isComponent(item)) return String(item.content ?? '');
  const inner = item.components();
  // After rich-text editing the text is in children.
  return inner.length ? inner.map((c: Component) => c.toHTML()).join('') : String(item.get('content') ?? '');
}
/** The same without markup, as an attribute or a button's label can hold it. */
export const plainOf = (item: Item) => contentOf(item).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

export const isTextual = (item: Item) => ['heading', 'text', 'item'].includes(kindOf(item));

/** Pictures up to this wide are icons. */
export const ICON_MAX = 120;
export const imageWidth = (item: Item): number | undefined => px(attrOf(item, 'width'));
export const isIcon = (item: Item) => kindOf(item) === 'image' && (imageWidth(item) ?? 600) <= ICON_MAX;

/** Lists of blocks can hold this one: everything but what only lives in a table or a list. */
export const isBlock = (item: Item) => !['col', 'tr', 'cell', 'item'].includes(kindOf(item));

/** Blocks go in it freely, one under the other. */
export function holdsBlocks(c: Component): boolean {
  const type = typeOf(c);
  if (type === 'wrapper' || type === T.box || type === T.col || type === T.slot) return true;
  // Also the cells of a layout table (`<td>` with blocks in it, not text).
  return type === T.el && !c.get('mahInline') && (kindOf(c) === 'other' || kindOf(c) === 'cell') && !/^(tbody|thead|tfoot)$/.test(tagOf(c)) && c.get('droppable') !== false;
}

export const isInside = (c: Component, other: Component): boolean => {
  for (let p: Component | undefined = c; p; p = p.parent()) if (p === other) return true;
  return false;
};

/** The nearest ancestor (or itself) that passes. */
export function closest(c: Component | undefined, test: (c: Component) => boolean): Component | undefined {
  let p = c;
  while (p && !test(p)) p = p.parent();
  return p;
}

/** The box a block belongs to as part of a card (a section is a band of the email, not a card). */
export const cardOf = (c: Component): Component | undefined => closest(c.parent(), (p) => kindOf(p) === 'box' || typeOf(p) === 'wrapper' || kindOf(p) === 'section' || typeOf(p) === T.slot) as Component | undefined;

/** Path of child positions from `root` down to `c`. */
export function pathFrom(root: Component, c: Component): number[] {
  const path: number[] = [];
  for (let p: Component | undefined = c; p && p !== root; p = p.parent()) path.unshift(kids(p.parent()!).indexOf(p));
  return path;
}
export const atPath = (root: Component, path: number[]): Component | undefined => path.reduce<Component | undefined>((c, i) => c && kids(c)[i], root);

/** Same build: the same tags in the same places. */
export const shapeOf = (c: Component): string => `${tagOf(c) || typeOf(c)}(${kindOf(c) === 'use' || typeOf(c) === T.prim ? '' : kids(c).map(shapeOf).join()})`;
