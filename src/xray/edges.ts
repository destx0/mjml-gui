/**
 * How far a thing is from the two sides of the whole email: every padding,
 * margin and free width around it added up, whatever it sits in.
 */
import { type Reader, contentBox, round, width } from './facts';
import { spanOf } from './gaps';
import type { Gap, Item } from './types';

/** Left and right, in email px. `page`: the whole screen, not a narrower email in the middle of it. */
export interface Body {
  l: number;
  r: number;
  page: boolean;
}

/** From here on a screen has room beside an email: on a phone its sides are the email's. */
const WIDE = 560;
/** Narrower is a column, a button or a picture. */
const LEAST = 300;
/** Less room than this beside it is padding. */
const ROOM = 40;

const known = new WeakMap<Item[], Body>();

/** The email's own sides: where most of it is in a column narrower than the screen, those of the column. */
export function bodyOf(r: Reader, items: Item[]): Body {
  const had = known.get(items);
  if (had) return had;
  const page: Body = { l: 0, r: round(r.doc.documentElement.clientWidth / r.scale), page: true };
  let body = page;
  const held = items.filter((i) => i.kind !== 'box');
  if (page.r >= WIDE && held.length) {
    const votes = new Map<string, { at: Body; n: number }>();
    for (const it of held) {
      const at = columnOf(r, it.el);
      if (!at) continue;
      const key = `${Math.round(at.l)}|${Math.round(at.r)}`;
      const v = votes.get(key) ?? { at, n: 0 };
      v.n++;
      votes.set(key, v);
    }
    const most = [...votes.values()].sort((a, b) => b.n - a.n)[0];
    if (most && most.n * 2 > held.length) body = most.at;
  }
  known.set(items, body);
  return body;
}

/** The outermost block around `el` that leaves room beside it: in the middle, or a table at the left. */
function columnOf(r: Reader, el: Element): Body | null {
  const way: Element[] = [];
  for (let e: Element | null = el; e && e.tagName !== 'BODY'; e = e.parentElement) way.unshift(e);
  let room = contentBox(r, r.doc.body);
  for (const e of way) {
    if (/^inline$|^contents$/.test(r.css(e).display)) continue;
    const b = r.rect(e);
    const [left, right] = [b.l - room.l, room.r - b.r];
    if (width(b) >= LEAST && left + right > ROOM && (Math.abs(left - right) <= 2 || (e.tagName === 'TABLE' && left < 2))) return { l: b.l, r: b.r, page: false };
    room = contentBox(r, e);
  }
  return null;
}

/** A thing's sides. Where words end on a line says nothing: a text's are those of its block, unless the words stick out. */
function sidesOf(r: Reader, it: Item): { l: number; r: number } {
  if (it.kind !== 'text') return it.box;
  const c = contentBox(r, it.el);
  return { l: Math.min(c.l, it.box.l), r: Math.max(c.r, it.box.r) };
}

export interface Edges {
  left: number;
  right: number;
  /** Where its own two sides are. */
  l: number;
  r: number;
}

export function edgesOf(r: Reader, it: Item, items: Item[]): Edges {
  const [body, s] = [bodyOf(r, items), sidesOf(r, it)];
  return { left: round(s.l - body.l), right: round(body.r - s.r), l: s.l, r: s.r };
}

/** The same two, with what each is made of. */
export function edgeGaps(r: Reader, it: Item, items: Item[]): { left: Gap; right: Gap } {
  const [body, s] = [bodyOf(r, items), sidesOf(r, it)];
  const own = { ...it, box: { ...it.box, l: s.l, r: s.r } };
  const all = r.doc.documentElement;
  return { left: spanOf(r, 'x', body.l, s.l, null, own, items, all), right: spanOf(r, 'x', s.r, body.r, own, null, items, all) };
}

/** Further down than this, px, the same number is drawn once more. */
const AGAIN = 480;

/**
 * Each thing's, from the top down, and which of its two are drawn: not the
 * number that is above it already, nor one that goes through something else
 * (the other column of a table). Those are for pointing at it.
 */
export function edgeRuns(r: Reader, some: Item[], items: Item[]): { it: Item; edges: Edges; show: { left: boolean; right: boolean } }[] {
  const body = bodyOf(r, items);
  const last = { left: { px: -1, y: 0 }, right: { px: -1, y: 0 } };
  const order = [...some].sort((a, b) => a.box.t - b.box.t || a.box.l - b.box.l);
  return order.map((it) => {
    const edges = edgesOf(r, it, items);
    const shows = (side: 'left' | 'right', from: number, to: number) => {
      const px = edges[side];
      const was = last[side];
      if (px < 1 || (Math.abs(px - was.px) < 1 && it.box.t - was.y < AGAIN)) return false;
      if (items.some((o) => o !== it && o.box.t < it.box.b - 1 && o.box.b > it.box.t + 1 && o.box.l < to - 1 && o.box.r > from + 1 && !o.el.contains(it.el) && !it.el.contains(o.el))) return false;
      last[side] = { px, y: it.box.t };
      return true;
    };
    return { it, edges, show: { left: shows('left', body.l, edges.l), right: shows('right', edges.r, body.r) } };
  });
}

/** `left 40 · right 40` */
export const edgesText = (e: Edges) => `left ${e.left} · right ${e.right}`;
