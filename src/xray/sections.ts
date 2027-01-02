/** An email cut into parts small enough to look at: 1 to about 15 things each, in the order they are read. */
import { insides } from './facts';
import type { Item, Section, View } from './types';

const MOST = 15;

export function sectionsOf(view: Pick<View, 'items' | 'doc'>): Section[] {
  const { items, doc } = view;
  const held = insides(items);
  const inside = (e: Element) => held.get(e) ?? [];
  const stacked = (groups: Item[][]) => {
    let low = -Infinity;
    for (const g of groups) {
      if (Math.min(...g.map((i) => i.box.t)) < low - 2) return false;
      low = Math.max(...g.map((i) => i.box.b));
    }
    return true;
  };
  const cut = (e: Element): Item[][] => {
    const mine = inside(e);
    const own = mine.filter((i) => i.el === e);
    const kids = Array.from(e.children)
      .map((k) => ({ k, list: inside(k) }))
      .filter((q) => q.list.length);
    // Text straight in this element: its parts can't be told apart here.
    if (own.some((i) => i.kind === 'text') || !kids.length) return [mine];
    // The first cut is the email's own rows, however few things it has.
    if (kids.length === 1) {
      const parts = cut(kids[0].k);
      parts[0] = [...own, ...parts[0]];
      return parts;
    }
    if (!stacked(kids.map((q) => q.list))) return [mine];
    const parts = kids.flatMap((q) => (q.list.length > MOST ? cut(q.k) : [q.list]));
    parts[0] = [...own, ...parts[0]];
    return parts;
  };
  const parts = items.length ? cut(doc.body).filter((p) => p.length) : [];
  // Single things next to each other read as one part.
  const merged: Item[][] = [];
  for (const p of parts) {
    const prev = merged[merged.length - 1];
    if (prev && prev.length + p.length <= 10 && (prev.length < 3 || p.length < 3)) prev.push(...p);
    else merged.push([...p]);
  }
  // A long run without blocks of its own (60 paragraphs in one cell).
  const short = merged.flatMap((p) => (p.length <= MOST * 1.6 ? [p] : Array.from({ length: Math.ceil(p.length / MOST) }, (_, i) => p.slice(i * MOST, (i + 1) * MOST))));
  return short.map((p, i) => ({ id: `S${i + 1}`, name: titleOf(p), items: p.map((q) => q.n) }));
}

function titleOf(items: Item[]): string {
  // Not a bullet or a number in a circle.
  const texts = items.filter((i) => (i.kind === 'text' || i.kind === 'button') && /\p{L}{2}/u.test(i.name));
  const biggest = texts.reduce<Item | null>((a, b) => (!a || (b.runs[0]?.size ?? 0) > (a.runs[0]?.size ?? 0) + 1 ? b : a), null);
  const it = biggest ?? items.find((i) => i.kind === 'image') ?? items[0];
  const name = it.name || it.kind;
  return name.length > 48 ? `${name.slice(0, 47)}…` : name;
}
