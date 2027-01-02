/**
 * Where the pointer is, as a place for what's dragged: under or above a block,
 * beside it, or on it. Reads positions measured before (never the page), and
 * the email as it was when the drag began, not the preview on the canvas.
 */
import type { Component } from 'grapesjs';
import { T, includeSlotsOf } from '../convert';
import { directiveKind, isEmptyBranch } from '../directives';
import { Item, attrOf, holdsBlocks, isComponent, isNewLogic, isTextual, kids, kindOf, typeOf } from './kinds';
import { accepts, canBeside } from './place';

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}

export type Mode = 'before' | 'after' | 'inside' | 'left' | 'right' | 'on';
export interface Spot {
  mode: Mode;
  target: Component;
  /** The block the pointer is on or next to: what Tab combines with. */
  near?: Component;
  /** While the pointer is in here, this stays the answer (a result on the canvas moves things). */
  zone?: Rect;
  /** A dragged branch takes the place of this one of its own condition (`branch.ts`). */
  branch?: number;
}

/** The block the pointer went for, where it was before it moved aside. */
export interface Aim {
  leaf: Component;
  rect: Rect;
}

/** The canvas as last measured, and the email under the preview. */
export interface Scene {
  /** Where the pictures and buttons were before anything was previewed. */
  wasAt?: Map<Component, Rect>;
  root: Component;
  items: Item[];
  rectOf(c: Component): Rect | undefined;
  /** Dragged, or put there by the preview. */
  isMoving(c: Component): boolean;
  /** Its parent before the drag. */
  parentOf(c: Component): Component | undefined;
  /** The blocks in it before the drag. */
  listOf(c: Component): Component[];
  /** Not made by the preview. */
  isBase(c: Component): boolean;
  /** The block a preview's result stands for. */
  standsFor(c: Component): Component | undefined;
  /** Where the sections were when the drag began, and the blocks that hold no others. */
  sections?: Map<Component, Rect>;
  blocks?: Map<Component, Rect>;
  /** The pointer went this far sideways since the drag began (none: from outside the email). */
  sideways?: number;
}

export const contains = (r: Rect, p: Point, by = 0) => p.x >= r.left - by && p.x <= r.left + r.width + by && p.y >= r.top - by && p.y <= r.top + r.height + by;

const NOWHERE: Rect = { left: 0, top: 0, width: -1, height: -1 };

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** What's inside a component as places: a component's own drawing has only its content areas. */
function parts(c: Component): Component[] {
  const kind = kindOf(c);
  if (kind === 'use') return includeSlotsOf(c);
  if (typeOf(c) === T.prim || typeOf(c) === T.text || typeOf(c) === T.btn || kind === 'image') return [];
  return kids(c).filter((k) => typeOf(k) !== 'textnode' && typeOf(k) !== T.comment);
}

const isEnd = (c: Component) => typeOf(c) === T.directive && directiveKind(String(c.get('mahValue') || '')) === 'end';

const isAcross = (c: Component) => ['row', 'tr'].includes(kindOf(c));

interface Hit {
  /** The deepest block under the pointer. */
  leaf: Component;
  /** In its blank space, next to this one of its blocks. */
  near?: Component;
  after?: boolean;
}

/** The dragged blocks are under the pointer: nothing changes. */
const STAY = 'stay' as const;

function find(scene: Scene, c: Component, p: Point): Hit | typeof STAY {
  const list = parts(c)
    .map((k) => ({ k, r: scene.rectOf(k) }))
    .filter((x): x is { k: Component; r: Rect } => !!x.r && (x.r.width > 0 || x.r.height > 0));
  const under = list.find((x) => contains(x.r, p));
  if (under) {
    if (scene.isMoving(under.k)) return STAY;
    const real = scene.standsFor(under.k);
    if (real) return { leaf: real };
    return find(scene, under.k, p);
  }
  const across = isAcross(c);
  const others = list.filter((x) => !scene.isMoving(x.k));
  let best: { k: Component; d: number; after: boolean } | undefined;
  others.forEach(({ k, r }) => {
    const [from, to, at] = across ? [r.left, r.left + r.width, p.x] : [r.top, r.top + r.height, p.y];
    const d = at < from ? from - at : at > to ? at - to : 0;
    // A condition's lines take no room: just under what it shows is after its `#end`.
    const ends = !across && best && d === best.d && at > to && isEnd(k);
    if (!best || d < best.d || ends) best = { k: scene.standsFor(k) || k, d, after: at > (from + to) / 2 };
  });
  if (!scene.isBase(c)) {
    // A wrapper of the preview: the block in it is what counts.
    if (!best) return STAY;
    return scene.isBase(best.k) ? { leaf: best.k } : find(scene, best.k, p);
  }
  return best && scene.isBase(best.k) ? { leaf: c, near: best.k, after: best.after } : { leaf: c };
}

/** The block itself, or the nearest one around it that these can stand before or after. */
function placeable(scene: Scene, c: Component): Component | undefined {
  let b: Component | undefined = c;
  while (b) {
    const parent = scene.parentOf(b);
    if (!parent) return undefined;
    if (accepts(parent, scene.items) && kindOf(parent) !== 'row') return b;
    b = parent;
  }
  return undefined;
}

/** The block these can be put next to: itself, or the list, table or quote it's part of. */
function besideable(scene: Scene, c: Component): Component | undefined {
  let b: Component | undefined = c;
  while (b && ['item', 'tr', 'cell'].includes(kindOf(b))) b = scene.parentOf(b);
  const parent = b && scene.parentOf(b);
  return b && parent && canBeside(b, scene.items) && (kindOf(b) === 'col' || holdsBlocks(parent)) ? b : undefined;
}

/** The column that moves as a whole: dragged itself, or by all that's in it (a card). */
export function ownColumn(items: Item[], parentOf: (c: Component) => Component | undefined, listOf: (c: Component) => Component[]): Component | undefined {
  if (!items.every(isComponent)) return undefined;
  const list = items as Component[];
  const [first] = list;
  const col = list.length === 1 && kindOf(first) === 'col' ? first : parentOf(first);
  const row = col && kindOf(col) === 'col' ? parentOf(col) : undefined;
  if (!col || !row || kindOf(row) !== 'row' || listOf(row).filter((c) => kindOf(c) === 'col').length < 2) return undefined;
  return col === first || (list.every((c) => parentOf(c) === col) && listOf(col).every((c) => list.includes(c))) ? col : undefined;
}

/** Over its own row a column changes places with the one the pointer is on. */
function amongColumns(scene: Scene, p: Point): Spot | typeof STAY | undefined {
  const own = ownColumn(scene.items, scene.parentOf, scene.listOf);
  const row = own && scene.parentOf(own);
  const inRow = row && scene.rectOf(row);
  if (!own || !row || !inRow || !contains(inRow, p)) return undefined;
  const cols = scene.listOf(row).filter((c) => kindOf(c) === 'col');
  const boxes = cols.map((c) => ({ c, r: scene.rectOf(c) })).filter((x): x is { c: Component; r: Rect } => !!x.r && x.r.width > 0);
  // Stacked, on a phone: one under the other.
  const down = boxes.length > 1 && boxes[1].r.top >= boxes[0].r.top + boxes[0].r.height - 1 && Math.abs(boxes[1].r.left - boxes[0].r.left) < 2;
  const under = boxes.find((x) => contains(x.r, p));
  if (!under) return undefined;
  if (under.c === own) return STAY;
  const { c, r } = under;
  // Its top and bottom: above and below what's in it.
  if (!down && (p.y < r.top + r.height * 0.22 || p.y > r.top + r.height * 0.78)) return undefined;
  const past = down ? p.y > r.top + r.height / 2 : p.x > r.left + r.width / 2;
  const inside = scene.listOf(c);
  const near = inside.length === 1 ? inside[0] : undefined;
  const others = cols.filter((x) => x !== own);
  const i = others.indexOf(c) + (past ? 1 : 0);
  const start = cols.indexOf(own);
  if (i === start) return { mode: 'before', target: scene.items[0] as Component, near };
  return i > start ? { mode: 'right', target: others[i - 1], near } : { mode: 'left', target: others[i], near };
}

/**
 * @param slow the pointer is choosing: it can also be on a block, or beside it
 * @param aim blocks move out of the way of a passing pointer. One that then
 *   stops where a block just was, meant that block.
 */
export function spotAt(scene: Scene, p: Point, slow: boolean, aim?: Aim): Spot | undefined {
  const { root } = scene;
  const column = amongColumns(scene, p);
  if (column) return column === STAY ? undefined : column;
  const hit = find(scene, root, p);
  if (slow && aim && contains(aim.rect, p) && (hit === STAY || hit.near || hit.leaf === aim.leaf)) {
    const spot = onBlock(scene, p, aim.leaf, aim.rect);
    if (spot) return spot;
  }
  if (slow && (hit === STAY || hit.near)) {
    // On its own preview or just under it, which pushed away the picture this was going next to.
    // Past the end of a line of icons: next to the closest of them.
    const inLine = (c: Component) => attrOf(scene.parentOf(scene.parentOf(c) ?? c) ?? c, 'width') === 'auto';
    const far = (r: Rect) => Math.abs(p.x - r.left - r.width / 2);
    const all = Array.from(scene.wasAt || []).sort((a, b) => far(a[1]) - far(b[1]));
    for (const [c, r] of all) {
      const spot = !scene.isMoving(c) && (hit === STAY || hit.near === c || inLine(c) || !isShort(hit.near!)) && nextTo(scene, p, c, r);
      if (spot) return spot;
    }
  }
  if (hit === STAY || hit.near) {
    const spot = whereItWas(scene, p, slow && hit !== STAY);
    if (spot) return spot;
  }
  if (hit === STAY) {
    // On the preview of a drop outside the sections, back where one was.
    const outside = kids(root).some((c) => scene.isMoving(c) && contains(scene.rectOf(c) ?? NOWHERE, p));
    return outside ? stillIn(scene, p) : undefined;
  }
  const { leaf } = hit;
  const half = (c: Component): Mode => {
    const r = scene.rectOf(c)!;
    // The space of an empty branch is part of its line: all of it but its edge is in the branch.
    const line = isComponent(c) && isEmptyBranch(c) ? Math.min(r.height, 10) : r.height;
    return isEnd(c) || p.y > r.top + line / 2 ? 'after' : 'before';
  };
  const next = (c: Component, near = c): Spot | undefined => {
    const b = placeable(scene, c);
    return b && scene.rectOf(b) ? { mode: half(b), target: b, near } : undefined;
  };

  if (leaf === root) {
    if (!hit.near) return { mode: 'inside', target: root };
    const inIt = (hit.after && underEnd(scene, p, hit.near)) || stillIn(scene, p, hit.near);
    if (inIt) return inIt;
    return accepts(root, scene.items) ? { mode: hit.after ? 'after' : 'before', target: hit.near, near: hit.near } : next(hit.near);
  }
  const r = scene.rectOf(leaf);
  if (!r) return undefined;
  // A component's own drawing, around its content area, isn't blank: on it is on the component.
  const blank = (!!hit.near && kindOf(leaf) !== 'use') || (parts(leaf).every((c) => scene.isMoving(c)) && (holdsBlocks(leaf) || kindOf(leaf) === 'row'));
  const on = slow && (blank ? ((hit.near && nextTo(scene, p, hit.near, scene.rectOf(hit.near))) ?? beside(scene, p, leaf, r, 12)) : onBlock(scene, p, leaf, r));
  if (on) return on;
  const under = rowEdge(scene, p, leaf);
  if (under) return under;
  if (blank) {
    // Its own edge: before or after it. Further in: among what's in it.
    // A box's own padding is wide enough to aim at: under a card is not in it.
    // But the half of it next to what's in it is in it, or nothing could go under its last row.
    const most = kindOf(leaf) === 'box' ? Math.min(16, r.height * 0.2) : Math.min(10, r.height * 0.15);
    // The preview, when it is in here, is part of it.
    const all = hit.near ? (parts(leaf).map(scene.rectOf).filter((x) => x && x.height > 0) as Rect[]) : [];
    const above = Math.min(most, ...all.map((x) => Math.max(0, x.top - r.top) / 2));
    const below = Math.min(most, ...all.map((x) => Math.max(0, r.top + r.height - x.top - x.height) / 2));
    const outer = p.y < r.top + above || p.y > r.top + r.height - below;
    if (kindOf(leaf) === 'row' && hit.near) return { mode: hit.after ? 'right' : 'left', target: hit.near, near: leaf };
    if (!outer && accepts(leaf, scene.items)) {
      return hit.near ? { mode: hit.after ? 'after' : 'before', target: hit.near, near: hit.near } : { mode: 'inside', target: leaf, near: leaf };
    }
    if (kindOf(leaf) === 'col' && hit.near) return next(hit.near);
    return next(leaf, hit.near ?? leaf);
  }
  return next(leaf);
}

/** Goes between sections as it is. */
const isOwnSection = (i: Item) => ['box', 'use'].includes(kindOf(i));

/** A section got shorter, or moved up, when the dragged block left it: where it was still counts as in it. */
function stillIn(scene: Scene, p: Point, near?: Component): Spot | undefined {
  const all = scene.listOf(scene.root);
  const section = all.find((c) => contains(scene.sections?.get(c) ?? NOWHERE, p));
  if (!section || scene.isMoving(section) || scene.items.some(isOwnSection) || !accepts(section, scene.items)) return undefined;
  const list = scene.listOf(section).filter((c) => !scene.isMoving(c));
  const first = (!!near && all.indexOf(near) < all.indexOf(section)) || (near === section && p.y < (scene.rectOf(section)?.top ?? 0));
  const target = first ? list[0] : list[list.length - 1];
  return target && { mode: first ? 'before' : 'after', target, near: target };
}

/**
 * On no block, but on where one was when the drag began: the preview pushed it
 * away from under the pointer, or what is dragged left a hole above it. On the
 * preview itself only above or below it: that is what one sees there.
 */
function whereItWas(scene: Scene, p: Point, slow: boolean): Spot | undefined {
  for (const [c, r] of scene.blocks || []) {
    if (!contains(r, p) || scene.isMoving(c)) continue;
    const on = slow ? onBlock(scene, p, c, r) : undefined;
    if (on) return on;
    return placeable(scene, c) === c ? { mode: p.y > r.top + r.height / 2 ? 'after' : 'before', target: c, near: c } : undefined;
  }
  return undefined;
}

/** So far under a section still counts as its end. */
const UNDER_END = 18;
/**
 * Just under a section that ends with an `#end`, a line that takes no room in
 * it to aim at; or under the last one, where nothing else is.
 */
function underEnd(scene: Scene, p: Point, section: Component): Spot | undefined {
  const r = scene.rectOf(section);
  const last = scene.listOf(section).filter((c) => !scene.isMoving(c)).pop();
  if (!r || !last || !(isEnd(last) || section === scene.listOf(scene.root).filter((c) => !scene.isMoving(c)).pop()) || p.y > r.top + r.height + UNDER_END || scene.items.some(isOwnSection) || !accepts(section, scene.items)) return undefined;
  return { mode: 'after', target: last, near: last };
}

/** The very top and bottom of a row, whatever column it's over: before and after the row. */
function rowEdge(scene: Scene, p: Point, leaf: Component): Spot | undefined {
  let row: Component | undefined = leaf;
  while (row && kindOf(row) !== 'row') row = scene.parentOf(row);
  const r = row && scene.rectOf(row);
  const parent = row && scene.parentOf(row);
  if (!row || !r || !parent || r.height < 24 || !accepts(parent, scene.items)) return undefined;
  const edge = clamp(r.height * 0.12, 5, 12);
  if (p.y >= r.top && p.y < r.top + edge) return { mode: 'before', target: row, near: leaf };
  return p.y <= r.top + r.height && p.y > r.top + r.height - edge ? { mode: 'after', target: row, near: leaf } : undefined;
}

/** So far from a small picture or button is still next to it. */
const NEXT_TO = 140;
/** Can leave its line partly empty. */
export const isShort = (c: Component) => ['image', 'button'].includes(kindOf(c));
/** In the empty space at the side of a block that doesn't fill its line (a small picture, a button). */
function sideOf(c: Component, r: Rect, p: Point): 'left' | 'right' | undefined {
  if (!isShort(c) || p.y < r.top || p.y > r.top + r.height) return undefined;
  const right = r.left + r.width;
  return p.x < r.left && p.x > r.left - NEXT_TO ? 'left' : p.x > right && p.x < right + NEXT_TO ? 'right' : undefined;
}

/** There: next to it. */
function nextTo(scene: Scene, p: Point, near: Component, r?: Rect): Spot | undefined {
  const side = r && sideOf(near, r, p);
  const target = side && besideable(scene, near);
  if (!r || !target) return undefined;
  return { mode: side, target, near, zone: { left: side === 'left' ? r.left - NEXT_TO : r.left + r.width, top: r.top, width: NEXT_TO, height: r.height } };
}

const sideWidth = (r: Rect) => clamp(r.width * 0.18, 10, 96);

/** On the left or right edge of a block, when the pointer went that way on purpose. */
function beside(scene: Scene, p: Point, leaf: Component, own: Rect, width?: number): Spot | undefined {
  const target = besideable(scene, leaf);
  const r = target && (target === leaf ? own : scene.rectOf(target));
  if (!target || !r || !contains(r, p)) return undefined;
  const w = width ?? sideWidth(r);
  const { sideways } = scene;
  const zone = { top: r.top, height: r.height, width: w };
  if (p.x < r.left + w && (sideways === undefined || sideways < -24)) return { mode: 'left', target, near: leaf, zone: { ...zone, left: r.left } };
  if (p.x > r.left + r.width - w && (sideways === undefined || sideways > 24)) return { mode: 'right', target, near: leaf, zone: { ...zone, left: r.left + r.width - w } };
  return undefined;
}

/** Beside a block, or on its middle. */
function onBlock(scene: Scene, p: Point, leaf: Component, r: Rect): Spot | undefined {
  if (typeOf(leaf) === T.directive) return undefined;
  const side = beside(scene, p, leaf, r);
  if (side) return side;
  // A new condition mostly goes above or below: around a block only from its very middle.
  // One line of text: a third each for above, on and below, or its edges are too thin to aim at.
  const edge = isNewLogic(scene.items) ? r.height * 0.36 : Math.min(r.height * 0.35, 28);
  const zone = { left: r.left, top: r.top + edge, width: r.width, height: r.height - 2 * edge };
  if (!contains(zone, p)) return undefined;
  // On to one of its sides is a new answer.
  const strip = besideable(scene, leaf) ? sideWidth(r) : 0;
  return { mode: 'on', target: leaf, near: leaf, zone: { ...zone, left: r.left + strip, width: r.width - 2 * strip } };
}

/** Texts go into lists as items: worth saying. */
export const placeLabel = (spot: Spot, items: Item[], parent?: Component): string => {
  if (spot.mode === 'left' || spot.mode === 'right') return kindOf(spot.target) === 'col' || (parent && kindOf(parent) === 'col') ? 'New column' : 'Side by side';
  if (parent && kindOf(parent) === 'list' && items.every(isTextual) && !items.every((i) => kindOf(i) === 'item')) return items.length > 1 ? 'List items' : 'List item';
  if (parent && /^(table|tbody|thead|tfoot)$/.test(String(parent.get('mahTag'))) && !items.every((i) => kindOf(i) === 'tr')) return 'New table row';
  return '';
};
