/** What the X-ray shows of a drawn email: its things, and every distance around and between them. In email px. */
import { height, readItems, reader, round, width } from '../../../xray/facts';
import { bodyOf, edgeGaps, edgeRuns } from '../../../xray/edges';
import { gapBetween, insetOf, neighbours, ragged } from '../../../xray/gaps';
import type { Box, Gap, Item, Part } from '../../../xray/types';

/** A distance and where it is drawn: along its axis from `from` to `to`, across it from `lo` to `hi`. */
export interface Band {
  axis: 'x' | 'y';
  px: number;
  from: number;
  to: number;
  lo: number;
  hi: number;
  parts: Part[];
  /** Inside a thing, on this side. */
  side?: Side;
  of: Item[];
  /** To the email's side; `quiet`: only when it is pointed at. */
  edge?: { quiet: boolean };
}
type Side = 'top' | 'right' | 'bottom' | 'left';
const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];

export interface Measured {
  items: Item[];
  bands: Band[];
  /** From each thing to the email's two sides. */
  edges: Band[];
  /** Those two, where they aren't the screen's. */
  sides: number[];
  /** Frame px per email px: a phone shrinks the email. */
  scale: number;
}

/** Smaller is nothing one sees. */
const LEAST = 0.5;

const across = (axis: 'x' | 'y', a: Box, b: Box): [number, number] =>
  axis === 'y' ? [Math.max(a.l, b.l), Math.min(a.r, b.r)] : [Math.max(a.t, b.t), Math.min(a.b, b.b)];
const band = (g: Gap, a: Item, b: Item, side?: Side): Band => {
  const [lo, hi] = across(g.axis, a.box, b.box);
  return { axis: g.axis, px: g.px, from: g.from, to: g.to, lo, hi, parts: g.parts, side, of: [a, b] };
};

/** A button's own padding: the room between its edge and its words. */
function insideButton(it: Item): Band[] {
  const { box: b, padding: p, borderWidths: w } = it;
  return SIDES.map((side, i): Band => {
    const y = i % 2 === 0;
    const start = i === 0 || i === 3;
    const edge = start ? (y ? b.t : b.l) + w[i] : (y ? b.b : b.r) - w[i];
    const [from, to] = start ? [edge, edge + p[i]] : [edge - p[i], edge];
    return { axis: y ? 'y' : 'x', px: p[i], from, to, lo: y ? b.l : b.t, hi: y ? b.r : b.b, parts: [{ kind: 'padding', px: p[i], from, to, what: `padding-${side}` }], side, of: [it] };
  });
}

export function measure(doc: Document): Measured {
  const r = reader(doc, () => null);
  const { items } = readItems(r);
  const bands: Band[] = [];
  const near = neighbours(items);
  for (const it of items) {
    if (it.kind === 'button') bands.push(...insideButton(it));
    const kids = it.kind === 'box' ? items.filter((i) => i.parent === it) : [];
    if (kids.length) {
      for (const side of SIDES) {
        const at = (i: Item) => (side === 'top' ? i.box.t : side === 'left' ? i.box.l : side === 'right' ? -i.box.r : -i.box.b);
        const first = kids.reduce((a, b) => (at(b) < at(a) - 0.1 ? b : a));
        const g = insetOf(r, it, first, side, items);
        if (!ragged(g)) bands.push(band(g, it, first, side));
      }
    }
    const { below, right } = near.get(it)!;
    for (const o of [below, right]) {
      const g = o && gapBetween(r, it, o, items);
      if (g && !ragged(g)) bands.push(band(g, it, o));
    }
  }
  const edges = edgeRuns(r, items, items).flatMap(({ it, show }) => {
    const { left, right } = edgeGaps(r, it, items);
    return ([['left', left], ['right', right]] as const).map(([side, g]): Band => ({ axis: 'x', px: g.px, from: g.from, to: g.to, lo: it.box.t, hi: it.box.b, parts: g.parts, side, of: [it], edge: { quiet: !show[side] } }));
  });
  const body = bodyOf(r, items);
  return { items, edges: edges.filter((b) => b.px >= LEAST), sides: body.page ? [] : [body.l, body.r], bands: bands.filter((b) => b.px >= LEAST), scale: r.scale };
}

export const sizeText = (it: Pick<Item, 'box'>) => `${round(width(it.box))} × ${round(height(it.box))}`;
