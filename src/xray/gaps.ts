/** The space between two things, and what it is made of: margins, padding, borders, spacer rows, room left over. */
import { type Reader, bordersOf, contentBox, height, letters, marginOf, paddingOf, round, tagName, width } from './facts';
import type { Box, Gap, Item, Part, PartKind } from './types';

type Axis = 'x' | 'y';
const START = { x: 'l', y: 't' } as const;
const END = { x: 'r', y: 'b' } as const;
/** Index in [top, right, bottom, left]. */
const SIDE = { x: { start: 3, end: 1 }, y: { start: 0, end: 2 } } as const;
const NAME = { x: { start: 'left', end: 'right' }, y: { start: 'top', end: 'bottom' } } as const;

interface Claim {
  from: number;
  to: number;
  kind: PartKind;
  what: string;
  /** Lower wins; of two margins that meet, the larger one. */
  rank: number;
  size: number;
}

const overlap = (a: Box, b: Box, axis: Axis) => Math.min(a[END[axis]], b[END[axis]]) - Math.max(a[START[axis]], b[START[axis]]);

/** Which way two boxes are apart: down, across, or null when one is in or over the other. */
export function apart(a: Box, b: Box): Axis | null {
  const [dx, dy] = [-overlap(a, b, 'x'), -overlap(a, b, 'y')];
  if (dy >= -0.6 && (overlap(a, b, 'x') > 0 || dy >= dx)) return 'y';
  if (dx >= -0.6) return 'x';
  return null;
}

/** `b` comes under `a`, though a short line of it may not reach so far. */
const under = (a: Item, b: Item) => b.box.t - a.box.b >= -0.6 && (overlap(a.box, b.box, 'x') > 0.5 || (!!b.lane && overlap(a.box, { ...b.box, ...b.lane }, 'x') > 0.5));

/** From where to where a gap down is drawn: what the two have in common, or all of the upper one. */
export function sharedX(a: Box, b: Box): [number, number] {
  const [l, r] = [Math.max(a.l, b.l), Math.min(a.r, b.r)];
  return r > l ? [l, r] : a.t <= b.t ? [a.l, a.r] : [b.l, b.r];
}

/** Neither above nor beside each other (a button at the right, words at the left of the next row), but in rows that are. */
function rowsApart(r: Reader, one: Item, other: Item): boolean {
  const [a, b] = [one, other].map((i) => i.box);
  if (overlap(a, b, 'x') > 0 || overlap(a, b, 'y') > 0.6) return false;
  const common = commonOf(one.el, other.el);
  const [p, q] = [one, other].map((i) => Array.from(common.children).find((k) => k.contains(i.el)));
  return !!p && !!q && apart(r.rect(p), r.rect(q)) === 'y';
}

/** The gap from `a` to `b` (whichever way round they are), explained. Null when they overlap or one holds the other. */
export function gapBetween(r: Reader, one: Item, other: Item, items: Item[]): Gap | null {
  // Every answer about a thing asks for the same two of it again.
  const all = measured.get(items) ?? measured.set(items, new Map()).get(items)!;
  const of = all.get(one) ?? all.set(one, new Map()).get(one)!;
  let gap = of.get(other);
  if (gap === undefined) of.set(other, (gap = measure(r, one, other, items)));
  return gap;
}
const measured = new WeakMap<Item[], Map<Item, Map<Item, Gap | null>>>();

function measure(r: Reader, one: Item, other: Item, items: Item[]): Gap | null {
  const axis = under(one, other) || under(other, one) || rowsApart(r, one, other) ? 'y' : apart(one.box, other.box);
  if (!axis) return null;
  const [a, b] = one.box[START[axis]] <= other.box[START[axis]] ? [one, other] : [other, one];
  return spanOf(r, axis, a.box[END[axis]], b.box[START[axis]], a, b, items);
}

/** From a box's edge to what is in it. */
export function insetOf(r: Reader, box: Item, inner: Item, side: 'top' | 'left' | 'right' | 'bottom', items: Item[]): Gap {
  const axis: Axis = side === 'top' || side === 'bottom' ? 'y' : 'x';
  const w = box.borderWidths[['top', 'right', 'bottom', 'left'].indexOf(side)];
  // Where words end on a line says nothing: their block's edge does.
  if (axis === 'x' && inner.kind === 'text') inner = { ...inner, box: { ...inner.box, l: contentBox(r, inner.el).l, r: contentBox(r, inner.el).r } };
  return side === 'top' || side === 'left'
    ? spanOf(r, axis, box.box[START[axis]] + w, inner.box[START[axis]], null, inner, items, box.el)
    : spanOf(r, axis, inner.box[END[axis]], box.box[END[axis]] - w, inner, null, items, box.el);
}

export function spanOf(r: Reader, axis: Axis, from: number, to: number, a: Item | null, b: Item | null, items: Item[], within?: Element): Gap {
  const px = round(to - from);
  const gap: Gap = { px, axis, from, to, parts: [] };
  if (to - from < 0.4) return gap;
  const claims: Claim[] = [];
  const add = (f: number, t: number, kind: PartKind, what: string, rank: number) => t - f > 0.05 && t > from && f < to && claims.push({ from: Math.max(f, from), to: Math.min(t, to), kind, what, rank, size: t - f });
  const common = within ?? commonOf(a!.el, b!.el);
  const across: Axis = axis === 'y' ? 'x' : 'y';

  /* Outwards from each of the two, up to what holds both. */
  const climb = (item: Item, edge: 'end' | 'start') => {
    let depth = 0;
    const last = within ?? common;
    // The block two texts share, or a text's own cell: its padding counts too.
    for (let e: Element | null = item.el; e; e = e.parentElement) {
      const top = e === last;
      if (top && !within) break;
      const q = r.rect(e);
      const i = SIDE[axis][edge];
      const [m, p, w] = [marginOf(r, e)[i], paddingOf(r, e)[i], bordersOf(r, e)[i]];
      const side = NAME[axis][edge];
      const tag = tagName(r, e);
      // A button, image or box is measured from its own edge: its inside is not part of the gap.
      const inside = item.kind === 'text' || e !== item.el;
      const dir = edge === 'end' ? 1 : -1;
      const out = edge === 'end' ? q[END[axis]] : q[START[axis]];
      const span = (f: number, t: number, kind: PartKind, what: string, rank: number) => add(Math.min(f, t), Math.max(f, t), kind, what, rank);
      if (inside) {
        span(out - dir * w, out, 'border', `border-${side} of ${tag}`, 2);
        span(out - dir * (w + p), out - dir * w, 'padding', `padding-${side} of ${tag}`, 3);
        // What the element keeps free inside: a fixed height, a cell as tall as its neighbour.
        const width = r.css(e).getPropertyValue(axis === 'y' ? 'height' : 'width');
        if (depth || item.kind === 'text') span(edge === 'end' ? item.box[END[axis]] : item.box[START[axis]], out - dir * (w + p), 'space', `free ${axis === 'y' ? 'height' : 'width'} in ${tag}${/px$/.test(width) && authored(e, axis) ? ` (${axis === 'y' ? 'height' : 'width'} ${authored(e, axis)})` : ''}`, 20 + depth);
      }
      if (!top) span(out, out + dir * m, 'margin', `margin-${side} of ${tag}`, 4);
      if (top) break;
      depth++;
    }
  };
  if (a) climb(a, 'end');
  if (b) climb(b, 'start');

  /* A picture in a line of text stands on the line: under it is room for the tails of letters. */
  if (axis === 'y' && a?.kind === 'image' && r.css(a.el).display === 'inline' && r.css(a.el).verticalAlign === 'baseline') {
    let block = a.el.parentElement!;
    while (r.css(block).display === 'inline') block = block.parentElement!;
    const cs = r.css(block);
    const line = cs.lineHeight === 'normal' ? r.len(block, cs.fontSize) * 1.2 : r.len(block, cs.lineHeight);
    add(from, Math.min(from + line / 2, within || !block.contains(b!.el) ? contentBox(r, block).b : to), 'space', `room for letters under ${tagName(r, a.el)}, which stands in a line of text (display: block takes it away)`, 19);
  }

  /* What stands between them. */
  const band: Box = axis === 'y' ? { l: Math.max(a?.box.l ?? -1e9, b?.box.l ?? -1e9), r: Math.min(a?.box.r ?? 1e9, b?.box.r ?? 1e9), t: from, b: to } : { t: Math.max(a?.box.t ?? -1e9, b?.box.t ?? -1e9), b: Math.min(a?.box.b ?? 1e9, b?.box.b ?? 1e9), l: from, r: to };
  if (band[END[across]] <= band[START[across]]) {
    // Not under each other: look all the way across both.
    const both = [a?.box, b?.box].filter(Boolean) as Box[];
    band[START[across]] = Math.min(...both.map((q) => q[START[across]]));
    band[END[across]] = Math.max(...both.map((q) => q[END[across]]));
  }
  for (const it of items) {
    // Where it is first: that is quick, and a long email has thousands.
    if (it.box[START[axis]] < from - 0.6 || it.box[END[axis]] > to + 0.6 || overlap(it.box, band, across) <= 0) continue;
    if (it === a || it === b || (a && (it.el.contains(a.el) || a.el.contains(it.el))) || (b && (it.el.contains(b.el) || b.el.contains(it.el)))) continue;
    add(it.box[START[axis]], it.box[END[axis]], 'item', `${it.kind} ${it.n ? `#${it.n} ` : ''}${it.kind === 'box' || it.kind === 'line' ? it.name : `"${it.name.slice(0, 30)}"`}`.trim(), 1);
  }
  const between = (e: Element) => {
    let kids = Array.from(e.children);
    // Rows and cells stand in their order: of a thousand rows only those from the one to the other.
    if (a && b && /^(TBODY|TR)$/.test(e.tagName)) {
      const ends = [a, b].map((i) => kids.findIndex((k) => k.contains(i.el))).filter((i) => i >= 0);
      if (ends.length === 2) kids = kids.slice(Math.min(...ends), Math.max(...ends) + 1);
    }
    for (const kid of kids) {
      if ((a && kid.contains(a.el)) || (b && kid.contains(b.el))) {
        between(kid);
        continue;
      }
      if (kid.tagName === 'BR') {
        // The empty line a break makes is the height of a line of the text around it: whatever nothing else explains.
        const y = r.rect(kid);
        if (axis === 'y' && y.t >= from - 12 && y.b <= to + 12) add(from, to, 'spacer', `line break ${tagName(r, kid)}`, 18);
        continue;
      }
      const q = r.rect(kid);
      const size = axis === 'y' ? height(q) : width(q);
      if (size < 0.4 || q[START[axis]] < from - 0.6 || q[END[axis]] > to + 0.6 || overlap(q, band, across) <= 0) {
        if (size >= 0.4 && r.css(kid).display !== 'none' && overlap(q, { ...band }, axis) > 0) between(kid);
        continue;
      }
      // Words of a thing that is not between the two, only above or below: nothing empty.
      if (!letters(kid.textContent || '')) add(q[START[axis]], q[END[axis]], 'spacer', `empty ${tagName(r, makes(r, kid, axis))}`, 5);
      const m = marginOf(r, kid);
      add(q[START[axis]] - m[SIDE[axis].start], q[START[axis]], 'margin', `margin-${NAME[axis].start} of ${tagName(r, kid)}`, 6);
      add(q[END[axis]], q[END[axis]] + m[SIDE[axis].end], 'margin', `margin-${NAME[axis].end} of ${tagName(r, kid)}`, 6);
    }
  };
  between(common);

  /* Every pixel goes to the closest cause; what has none is said to have none. */
  const cuts = [...new Set([from, to, ...claims.flatMap((c) => [c.from, c.to])])].sort((x, y) => x - y);
  let spacing = '';
  for (let e: Element | null = a?.el ?? b!.el; e && !spacing; e = e.parentElement) if (e.tagName === 'TABLE' && r.css(e).borderCollapse !== 'collapse' && parseFloat(r.css(e).borderSpacing) > 0) spacing = `border-spacing of ${tagName(r, e)}`;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [f, t] = [cuts[i], cuts[i + 1]];
    if (t - f < 0.05) continue;
    const mid = (f + t) / 2;
    const best = claims.filter((c) => c.from <= mid && c.to >= mid).sort((x, y) => x.rank - y.rank || (x.kind === 'margin' ? y.size - x.size : 0))[0];
    const part: Part = best ? { kind: best.kind, what: best.what, from: f, to: t, px: 0 } : { kind: spacing ? 'space' : 'unknown', what: spacing || 'no property found', from: f, to: t, px: 0 };
    const prev = gap.parts[gap.parts.length - 1];
    if (prev && prev.kind === part.kind && prev.what === part.what) prev.to = t;
    else gap.parts.push(part);
  }
  gap.parts.forEach((p) => (p.px = round(p.to - p.from)));
  gap.parts = gap.parts.filter((p) => p.px >= 0.2);
  return gap;
}

/** What gives an empty thing its size: the cell in an empty row, not the row. */
function makes(r: Reader, e: Element, axis: Axis): Element {
  const size = (x: Element) => (axis === 'y' ? height(r.rect(x)) : width(r.rect(x)));
  for (;;) {
    const kids = Array.from(e.children).filter((k) => size(k) > 0.4 && Math.abs(size(k) - size(e)) < 0.6);
    const next = kids.find((k) => authored(k, axis)) ?? kids[0];
    if (!next) return e;
    e = next;
  }
}

/** The height or width written on the element itself. */
const authored = (e: Element, axis: Axis) => {
  const name = axis === 'y' ? 'height' : 'width';
  return (e as HTMLElement).style?.[name] || e.getAttribute(name) || '';
};

function commonOf(a: Element, b: Element): Element {
  let e: Element = a;
  while (!e.contains(b)) e = e.parentElement!;
  return e;
}

/** A gap across that is mostly the unused end of a line of text: nobody set it. */
export const ragged = (g: Gap) => g.axis === 'x' && g.parts.some((p) => p.kind === 'space' && p.px > 24);

type Near = Map<Item, { below?: Item; right?: Item }>;
/** Of the lists asked about: each thing's properties ask again, and a long email has hundreds. */
const known = new WeakMap<Item[], Near>();

/** The nearest thing below and to the right of each, among those in the same box. */
export function neighbours(items: Item[]): Near {
  const had = known.get(items);
  if (had) return had;
  const out: Near = new Map();
  const inBox = new Map<Item | null, Item[]>();
  for (const it of items) (inBox.get(it.parent) ?? inBox.set(it.parent, []).get(it.parent)!).push(it);
  for (const it of items) {
    const next: { below?: Item; right?: Item } = {};
    for (const o of inBox.get(it.parent)!) {
      if (o === it) continue;
      const dx = o.box.l - it.box.r;
      if (under(it, o) && (!next.below || o.box.t < next.below.box.t - 0.5)) next.below = o;
      if (dx >= -0.6 && overlap(it.box, o.box, 'y') > 0.5 && (!next.right || o.box.l < next.right.box.l - 0.5)) next.right = o;
    }
    out.set(it, next);
  }
  known.set(items, out);
  return out;
}
