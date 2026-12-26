/**
 * What happens around a drop so everything still fits: columns share their
 * row, pictures and buttons stay inside what they're in, and what's left
 * behind turns back into simple blocks.
 */
import type { Component } from 'grapesjs';
import { px } from '../../lower';
import { getAttrs, readAttr, setAttrs } from '../attrs';
import { isOuter } from '../container';
import { T } from '../convert';
import { attrOf, attrsOf, hasAttr, imageWidth, isComponent, isIcon, Item, itemsIn, kids, kindOf, typeOf } from './kinds';

export const colsOf = (row: Component): Component[] => kids(row).filter((c) => typeOf(c) === T.col);

const round = (n: number) => `${Math.round(n * 100) / 100}%`;
const percent = (v: string | null | undefined) => {
  const m = /^\s*(\d+(?:\.\d+)?)%\s*$/.exec(v || '');
  return m ? Number(m[1]) : undefined;
};

/** Only pictures of one narrow width: a column for an icon keeps its pixels. */
const isFixed = (col: Component) => px(attrOf(col, 'width')) !== undefined;

/**
 * Share a row's width after a column came (`added`) or went: equal columns
 * stay equal, others keep their proportions, pixel columns their pixels.
 */
export function shareWidths(row: Component, added: Component[] = []): void {
  const cols = colsOf(row).filter((c) => !isFixed(c));
  if (cols.length === 0) return;
  // Next to a pixel column, or in a row as wide as its content, the rest take what's left.
  if (cols.length < colsOf(row).length || attrOf(row, 'width') === 'auto') return cols.length === 1 ? setAttrs(cols[0], { width: '' }) : undefined;
  const old = cols.filter((c) => !added.includes(c));
  const now = old.map((c) => percent(attrOf(c, 'width')));
  const total = now.reduce<number>((sum, w) => sum + (w ?? 0), 0);
  const equal = now.some((w) => w === undefined) || now.every((w) => Math.abs(w! - now[0]!) < 1.5);
  const share = 100 / cols.length;
  cols.forEach((c) => {
    const at = old.indexOf(c);
    const width = equal || at < 0 || !total ? share : (now[at]! / total) * share * old.length;
    readAttr(c, 'width') !== round(width) && setAttrs(c, { width: round(width) });
  });
}

/** A column's width was set: the others fill what is left of the row. */
export function fillRow(col: Component): void {
  const row = col.parent();
  if (!row || kindOf(row) !== 'row' || attrOf(row, 'width') === 'auto') return;
  const others = colsOf(row).filter((c) => c !== col && !isFixed(c));
  const now = others.map((c) => percent(attrOf(c, 'width')));
  // Without a width they already do.
  if (!others.length || now.some((w) => w === undefined)) return;
  const own = percent(attrOf(col, 'width'));
  if (own === undefined || colsOf(row).length > others.length + 1) return others.forEach((c) => setAttrs(c, { width: '' }));
  const total = now.reduce<number>((sum, w) => sum + w!, 0);
  if (own < 100 && total) others.forEach((c, i) => setAttrs(c, { width: round((now[i]! / total) * (100 - own)) }));
}

/** Up to this wide (px) pictures side by side are a line of icons. */
const LINE_ICON = 64;

/** A row of nothing but small icons: as wide as they are, instead of spread over the line. */
export function hugIcons(row: Component | undefined): void {
  if (!row || kindOf(row) !== 'row' || attrOf(row, 'width')) return;
  const cols = colsOf(row);
  const icons = cols.map((c) => kids(c)[0]);
  if (cols.length < 2 || !cols.every((c, i) => kids(c).length === 1 && kindOf(icons[i]) === 'image' && (imageWidth(icons[i]) ?? Infinity) <= LINE_ICON)) return;
  cols.forEach((c, i) => setAttrs(c, { width: `${imageWidth(icons[i])}px` }));
  setAttrs(row, { width: 'auto' });
}

/** Set by the card recipes: attributes they gave a box, to know it again (see `simplify`). */
export const MADE = 'mahMade';
export const madeKey = (attrs: Item) => JSON.stringify(attrsOf(attrs));

/** Does the box look like something of its own (a background, a border, a class…)? */
function hasOwnLook(c: Component): boolean {
  if (c.get(MADE) && c.get(MADE) === madeKey(c)) return false;
  return getAttrs(c).some((a) => {
    if (a.name === 'style') return /background|border|shadow/.test(a.value || '');
    return !['valign', 'gap', 'no-stack', 'stack-at', 'stack-on', 'tablet-at', 'fluid', 'width', 'align', 'dir'].includes(a.name);
  });
}

/** Put what's in `c` in its place. */
export function unwrap(c: Component): void {
  const parent = c.parent()!;
  kids(c).slice().forEach((k) => k.move(parent, { at: c.index() }));
  c.remove();
}

/**
 * Tidy up from where blocks were taken: empty columns, rows, lists and boxes
 * go, a row of one column and a plain box around one block open up.
 */
export function simplify(from: Component | undefined): void {
  let c = from;
  while (c && c.collection) {
    const parent: Component | undefined = c.parent();
    if (!parent) return;
    const kind = kindOf(c);
    const inside = kids(c);
    const taken = !inside.length;
    if (kind === 'col') {
      if (!taken) return;
      c.remove();
      shareWidths(parent);
    } else if (kind === 'row') {
      const cols = colsOf(c);
      if (!cols.length && taken) c.remove();
      else if (cols.length === 1 && inside.length === 1 && !hasOwnLook(c) && !hasOwnLook(cols[0])) {
        const [col] = cols;
        const only = kids(col);
        // A picture that filled its column fills the new place too: see `fitImages`.
        only.slice().forEach((k) => k.move(parent, { at: c!.index() }));
        c.remove();
      } else return c === from ? shareWidths(c) : undefined;
    } else if (kind === 'box' || kind === 'list' || kind === 'quote' || kind === 'tr' || kind === 'table') {
      // A band stays as it was made, unless there is nothing left of it.
      if (kind === 'box' && isOuter(c)) {
        if (!taken || hasOwnLook(c) || hasAttr(c, 'height')) return;
        c.remove();
      } else if (taken) c.remove();
      else if (kind === 'box' && inside.length === 1 && !hasOwnLook(c) && kindOf(inside[0]) !== 'row') unwrap(c);
      else return;
    } else return;
    c = parent;
  }
}

/** A picture's new width, its height in proportion. */
export const resized = (item: Item, width: number): Record<string, string> => {
  const w = imageWidth(item);
  const h = px(attrOf(item, 'height'));
  return { width: String(Math.round(width)), ...(h && w ? { height: String(Math.round((h * width) / w)) } : {}) };
};

/**
 * Pictures and buttons wider than their new place shrink to it. `was`: how
 * wide the place it came from was, so what filled that one fills this one.
 */
export function fitInto(item: Component, width: number, was?: number, natural?: number): void {
  if (item.get('mahTag') === 'box' && !isOuter(item) && (hasAttr(item, 'full-bleed') || hasAttr(item, 'max-width'))) setAttrs(item, { 'full-bleed': '', 'max-width': '' });
  if (!width) return;
  const kind = kindOf(item);
  const own = imageWidth(item);
  if (kind === 'image' && own) {
    const filled = !!was && own >= was * 0.9 && !isIcon(item);
    const next = own > width ? width : filled && width > own ? Math.max(own, Math.min(width, natural ?? own)) : own;
    if (Math.round(next) !== own) setAttrs(item, resized(item, next));
  } else if (kind === 'button' && own && own > width) setAttrs(item, { width: String(Math.floor(width)) });
  else if (kind === 'box' && own && own > width) setAttrs(item, { width: '' });
  else if (['box', 'other', 'quote'].includes(kind)) itemsIn(item).forEach((k) => isComponent(k) && fitInto(k, width, was, natural));
  else if (kind === 'row') {
    const cols = colsOf(item);
    const gap = px(attrOf(item, 'gap')) ?? 0;
    const fixed = cols.reduce((sum, c) => sum + (px(attrOf(c, 'width')) ?? 0), 0);
    const flex = cols.filter((c) => px(attrOf(c, 'width')) === undefined);
    cols.forEach((c, i) => {
      const w = attrOf(c, 'width');
      const share = px(w) ?? (percent(w) !== undefined ? (width * percent(w)!) / 100 : (width - fixed) / Math.max(1, flex.length));
      // Pixels are the content's own: the gap comes on top (it's the cell's padding).
      const room = Math.floor(share - (i && px(w) === undefined ? gap : 0));
      if (room > 24) kids(c).forEach((k) => fitInto(k, room, was, natural));
    });
  }
}
