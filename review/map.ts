/** Where a problem is, as a map: test cases down, inboxes across. */
import { B, C, STAND, type Stand, T, keyOf, placesOf, plural, standOf } from './logic';
import type { Inbox, Problem, Review } from './types';

export const groupOf = (b: Inbox) => b.group ?? (b.id.startsWith('outlook') ? 'Outlook' : b.name);
/** The inboxes by their brand, in the order of the review. */
export const inboxGroups = (rv: Review) => [...new Set(rv.inboxes.map(groupOf))].map((name) => ({ name, list: rv.inboxes.filter((b) => groupOf(b) === name) }));

export interface MapCell {
  inbox: Inbox;
  stand: Stand;
  /** How many spots; 0: not here, or not the same number in every case of the row. */
  n: number;
}
export interface MapRow {
  cases: number[];
  cells: MapCell[];
}
/** Where it is, and where it was before the last fixes. */
const allOf = (p: Problem) => [...placesOf(p), ...(p.before ?? []), ...(p.changed ?? []).flatMap((c) => c.at)];

/** Per template it is in: the cases that have it. */
export function templatesIn(rv: Review, p: Problem): { t: number; cases: number[] }[] {
  const all = allOf(p);
  return rv.templates.map((_, t) => ({ t, cases: [...new Set(all.filter((a) => a[T] === t).map((a) => a[C]))].sort((a, b) => a - b) })).filter((x) => x.cases.length);
}

/** The rows of a template: those that have it first. `same`: all its cases in one row, when nothing tells them apart. */
export function mapOf(rv: Review, p: Problem, t: number): { rows: MapRow[]; has: number; same: MapRow | null } {
  const inboxes = inboxGroups(rv).flatMap((g) => g.list);
  const count = (list: Problem['at']) => list.reduce((m, a) => m.set(keyOf(a), (m.get(keyOf(a)) ?? 0) + 1), new Map<string, number>());
  const [now, was] = [count(placesOf(p)), count(p.before ?? [])];
  const row = (c: number): MapRow => ({
    cases: [c],
    cells: inboxes.map((inbox) => {
      const at = { t, c, client: inbox.id };
      const stand = standOf(p, at);
      // What is settled stands nowhere any more, and is still where it was.
      const n = now.get(keyOf(at)) ?? was.get(keyOf(at)) ?? 0;
      return { inbox, stand, n: stand === 'same' && p.state !== 'settled' ? 0 : n };
    }),
  });
  const rows = rv.templates[t].cases.map((_, c) => row(c));
  const here = (r: MapRow) => r.cells.some((c) => c.stand !== 'same' || c.n);
  const first = rows.filter(here);
  const look = (r: MapRow) => r.cells.map((c) => c.stand + !!c.n).join();
  const same = first.length === rows.length && rows.length > 1 && rows.every((r) => look(r) === look(rows[0]));
  return {
    rows: [...first, ...rows.filter((r) => !here(r))],
    has: first.length,
    same: same ? { cases: rows.map((r) => r.cases[0]), cells: rows[0].cells.map((c, i) => ({ ...c, n: rows.every((r) => r.cells[i].n === c.n) ? c.n : 0 })) } : null,
  };
}

const ofAll = (n: number, of: number, word: string) => (of === 1 ? '' : n === of ? `All ${plural(of, word)}` : `${n} of ${plural(of, word)}`);
/** The map in a line, for when it is folded. */
export function mapText(rv: Review, p: Problem): string {
  const all = allOf(p);
  const ts = templatesIn(rv, p);
  const one = ts.length === 1;
  const first = one ? ofAll(ts[0].cases.length, rv.templates[ts[0].t].cases.length, 'case') : ofAll(ts.length, rv.templates.length, 'template');
  const second = ofAll(new Set(all.map((a) => a[B])).size, rv.inboxes.length, 'inbox');
  return [first, first ? second.replace(/^All/, 'all') : second].filter(Boolean).join(', ') || '1 case, 1 inbox';
}
export const cellText = (c: MapCell) => (c.stand === 'same' ? (c.n ? 'Settled' : 'Not here') : `${STAND[c.stand].text}${c.n > 1 && c.stand !== 'fixed' ? `, ${c.n} times` : ''}`);
